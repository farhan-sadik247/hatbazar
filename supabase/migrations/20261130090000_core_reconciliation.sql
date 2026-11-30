-- Core: reconciliation (the PDF's "money flow and reconciliation" pages, 3-5).
--
-- reconciliation() reads the ledger, the transactions, the orders and the payments in ONE
-- snapshot and checks that they agree. Read-only. Each check returns ok, what it expected
-- (from transactions or orders), what the ledger shows, and up to 20 problem rows.
--
--   1 trial_balance        total debits = total credits
--   2 fee_income           SYS-FEE balance = sum of fee_tk on successful transactions
--   3 mfs_clearing         MFS-CLR = refunds out − checkouts in (only those two touch it)
--   4 payments_match       every MFS order that was paid has exactly one successful checkout for
--                          the order total, the order points at it, and its payment was approved
--                          for exactly that total and captured once; orders never paid have none
--   5 escrow               ESCROW = totals of Bazar MFS orders paid / packed / out for delivery
--   6 seller_payable       each S-<seller> = Σ (goods − commission) of their delivered orders
--   7 store_revenue        SHOP-REV / SHOP-DLV = goods / delivery of Store orders that count as sold
--   8 bazar_delivery       MKT-DLV = delivery of delivered Bazar orders
--   9 cod_clearing         COD-CLR = − totals of COD orders the courier collected (delivered once)
--  10 merchant_takings     each MU-<shop> = its successful shop payments − its settlements

create function public.reconciliation()
returns jsonb
language plpgsql
stable
set search_path = ''
as $$
declare
  v_bal     jsonb;
  v_checks  jsonb := '[]'::jsonb;
  v_d       bigint;
  v_c       bigint;
  v_exp     bigint;
  v_act     bigint;
  v_exp2    bigint;
  v_act2    bigint;
  v_prob    jsonb;
begin
  select coalesce(jsonb_object_agg(code, balance), '{}'::jsonb) into v_bal from public.balances;

  -- 1. trial balance
  select total_debit, total_credit into v_d, v_c from public.ledger_totals();
  v_checks := v_checks || jsonb_build_object('check', 'trial_balance', 'ok', v_d = v_c,
    'what', 'Total debits equal total credits', 'expected', v_d, 'actual', v_c, 'problems', '[]'::jsonb);

  -- 2. fee income
  select coalesce(sum(fee), 0) into v_exp from public.transactions where status = 'success';
  v_act := coalesce((v_bal->>'SYS-FEE')::bigint, 0);
  v_checks := v_checks || jsonb_build_object('check', 'fee_income', 'ok', v_exp = v_act,
    'what', 'SYS-FEE balance = sum of fee_tk on successful transactions (refunds count negative)',
    'expected', v_exp, 'actual', v_act, 'problems', '[]'::jsonb);

  -- 3. MFS clearing
  select coalesce(sum(case when txn_type = 'refund' then amount else 0 end), 0)
       - coalesce(sum(case when txn_type = 'checkout' and method = 'mfs' then amount else 0 end), 0)
    into v_exp from public.transactions where status = 'success';
  v_act := coalesce((v_bal->>'MFS-CLR')::bigint, 0);
  v_checks := v_checks || jsonb_build_object('check', 'mfs_clearing', 'ok', v_exp = v_act,
    'what', 'MFS-CLR = refunds paid back − MFS checkouts collected',
    'expected', v_exp, 'actual', v_act, 'problems', '[]'::jsonb);

  -- 4. payments match orders
  with paid as (
    select o.id, o.total, o.txn_id,
           exists (select 1 from public.order_events e where e.order_id = o.id and e.status = 'paid') as was_paid
      from public.orders o where o.method = 'mfs'
  ), ok_checkouts as (
    select t.order_id, count(*) as n, min(t.id) as txn_id, min(t.amount) as amount, min(t.provider_ref) as payment_id
      from public.transactions t
     where t.txn_type = 'checkout' and t.method = 'mfs' and t.status = 'success'
     group by t.order_id
  ), issues as (
    select p.id as order_id,
           case
             when p.was_paid and coalesce(c.n, 0) <> 1 then format('%s successful checkouts (expected 1)', coalesce(c.n, 0))
             when not p.was_paid and coalesce(c.n, 0) > 0 then 'never paid, but has a successful checkout'
             when p.was_paid and c.amount <> p.total then format('checkout Tk %s, order total Tk %s', c.amount, p.total)
             when p.was_paid and p.txn_id is distinct from c.txn_id then 'the order does not point at its checkout'
             when p.was_paid and not exists (
               select 1 from public.payments y
                where y.id = c.payment_id and y.order_id = p.id and y.status = 'authorized'
                  and y.approved_amount = p.total and y.captured_at is not null)
               then 'no captured payment approved for exactly the total'
           end as problem
      from paid p left join ok_checkouts c on c.order_id = p.id
  )
  select coalesce(jsonb_agg(jsonb_build_object('order_id', order_id, 'problem', problem) order by order_id) filter (where problem is not null), '[]'::jsonb),
         count(*) filter (where problem is null), count(*)
    into v_prob, v_exp, v_act from issues;
  v_checks := v_checks || jsonb_build_object('check', 'payments_match', 'ok', jsonb_array_length(v_prob) = 0,
    'what', 'Every paid MFS order has exactly one successful checkout for its total, pointing at a payment approved for exactly that total and captured once; unpaid orders have none',
    'expected', v_act, 'actual', v_exp, 'problems', (select coalesce(jsonb_agg(x), '[]'::jsonb) from (select x from jsonb_array_elements(v_prob) x limit 20) s));

  -- 5. escrow
  select coalesce(sum(total), 0) into v_exp from public.orders
   where store = 'market' and method = 'mfs' and status in ('paid', 'packed', 'out_for_delivery');
  v_act := coalesce((v_bal->>'ESCROW')::bigint, 0);
  v_checks := v_checks || jsonb_build_object('check', 'escrow', 'ok', v_exp = v_act,
    'what', 'ESCROW = totals of Bazar MFS orders paid, packed or out for delivery (not yet confirmed)',
    'expected', v_exp, 'actual', v_act, 'problems', '[]'::jsonb);

  -- 6. seller payable
  with s as (
    select u.wallet_id,
           coalesce((select sum(o.subtotal - o.commission) from public.orders o where o.seller_id = u.id and o.status = 'delivered'), 0) as expected,
           coalesce((v_bal->>('S-' || u.wallet_id))::bigint, 0) as actual
      from public.users u where u.role = 'seller'
  )
  select coalesce(jsonb_agg(jsonb_build_object('seller', 'S-' || wallet_id, 'expected', expected, 'actual', actual)) filter (where expected <> actual), '[]'::jsonb),
         coalesce(sum(expected), 0), coalesce(sum(actual), 0)
    into v_prob, v_exp, v_act from s;
  v_checks := v_checks || jsonb_build_object('check', 'seller_payable', 'ok', jsonb_array_length(v_prob) = 0,
    'what', 'Each seller''s S- balance = goods − commission of their delivered orders (refunds taken back)',
    'expected', v_exp, 'actual', v_act, 'problems', v_prob);

  -- 7. Store revenue and delivery income
  select coalesce(sum(subtotal), 0), coalesce(sum(delivery), 0) into v_exp, v_exp2 from public.orders
   where store = 'shop'
     and ((method = 'mfs' and status in ('paid', 'packed', 'out_for_delivery', 'delivered'))
          or (method = 'cod' and status = 'delivered'));
  v_act := coalesce((v_bal->>'SHOP-REV')::bigint, 0);
  v_act2 := coalesce((v_bal->>'SHOP-DLV')::bigint, 0);
  v_checks := v_checks || jsonb_build_object('check', 'store_revenue', 'ok', v_exp = v_act and v_exp2 = v_act2,
    'what', 'SHOP-REV and SHOP-DLV = goods and delivery of Store orders sold (MFS paid or later, COD delivered; refunds taken back)',
    'expected', jsonb_build_object('SHOP-REV', v_exp, 'SHOP-DLV', v_exp2),
    'actual', jsonb_build_object('SHOP-REV', v_act, 'SHOP-DLV', v_act2), 'problems', '[]'::jsonb);

  -- 8. Bazar delivery income
  select coalesce(sum(delivery), 0) into v_exp from public.orders where store = 'market' and status = 'delivered';
  v_act := coalesce((v_bal->>'MKT-DLV')::bigint, 0);
  v_checks := v_checks || jsonb_build_object('check', 'bazar_delivery', 'ok', v_exp = v_act,
    'what', 'MKT-DLV = delivery charged on delivered Bazar orders',
    'expected', v_exp, 'actual', v_act, 'problems', '[]'::jsonb);

  -- 9. COD clearing
  select -coalesce(sum(o.total), 0) into v_exp from public.orders o
   where o.method = 'cod' and exists (select 1 from public.order_events e where e.order_id = o.id and e.status = 'delivered');
  v_act := coalesce((v_bal->>'COD-CLR')::bigint, 0);
  v_checks := v_checks || jsonb_build_object('check', 'cod_clearing', 'ok', v_exp = v_act,
    'what', 'COD-CLR = − totals of cash-on-delivery orders the courier collected (a refund goes back through the MFS, not the courier)',
    'expected', v_exp, 'actual', v_act, 'problems', '[]'::jsonb);

  -- 10. merchant takings
  with m as (
    select u.wallet_id,
           coalesce((select sum(t.amount) from public.transactions t where t.to_user = u.id and t.txn_type = 'merchant_pay' and t.status = 'success'), 0)
         - coalesce((select sum(t.amount) from public.transactions t where t.from_user = u.id and t.txn_type = 'settlement' and t.status = 'success'), 0) as expected,
           coalesce((v_bal->>('MU-' || u.wallet_id))::bigint, 0) as actual
      from public.users u where u.role = 'merchant'
  )
  select coalesce(jsonb_agg(jsonb_build_object('shop', 'MU-' || wallet_id, 'expected', expected, 'actual', actual)) filter (where expected <> actual), '[]'::jsonb),
         coalesce(sum(expected), 0), coalesce(sum(actual), 0)
    into v_prob, v_exp, v_act from m;
  v_checks := v_checks || jsonb_build_object('check', 'merchant_takings', 'ok', jsonb_array_length(v_prob) = 0,
    'what', 'Each shop''s MU- (unsettled takings) = its successful shop payments − its settlements',
    'expected', v_exp, 'actual', v_act, 'problems', v_prob);

  return jsonb_build_object(
    'checked_at', now(),
    'all_ok', not exists (select 1 from jsonb_array_elements(v_checks) c where not (c->>'ok')::boolean),
    'checks', v_checks);
end
$$;

revoke all on function public.reconciliation() from public, anon, authenticated;
grant execute on function public.reconciliation() to service_role;
