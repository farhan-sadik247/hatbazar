-- Group 4, part 4: the seller's listings.
--
-- restock_product(): adds to (or, with a negative number, removes from) a listing's stock in one
-- statement, so it cannot overwrite a checkout that reserves stock at the same moment (place_order()
-- locks the row too). Only the listing's own seller. Returns the new stock.
-- Errors: 'listing_not_found' (missing or another seller's), 'stock_below_zero:<stock now>'.

create function public.restock_product(p_product integer, p_seller uuid, p_add integer)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_stock integer;
begin
  select p.stock into v_stock from public.products p
   where p.id = p_product and p.seller_id = p_seller and p.store = 'market'
     for update;
  if v_stock is null then
    raise exception 'listing_not_found' using errcode = 'P0001';
  end if;
  if v_stock + p_add < 0 then
    raise exception 'stock_below_zero:%', v_stock using errcode = 'P0001';
  end if;
  update public.products set stock = stock + p_add where id = p_product returning stock into v_stock;
  return v_stock;
end
$$;

revoke all on function public.restock_product(integer, uuid, integer) from public, anon, authenticated;
grant execute on function public.restock_product(integer, uuid, integer) to service_role;
