-- Super admin (core). An ops desk account (role 'admin') with one extra flag.
--
-- What the flag gives (enforced in the API, backend/lib/core/super-admin.ts):
--   * everything the ops desk can do;
--   * open ops desk accounts (POST /api/v1/admin/users with role 'admin');
--   * see super admin rows (people list, KYC list); every other account sees them hidden.
--
-- Who it is is never in the code or the repository: `npm run superadmin` reads the wallet id,
-- PIN and name from .env.local (SUPERADMIN_*) and sets the flag. See docs/API.md, "Super admin".
--
-- Privacy: the super admin's wallet id must never be readable by anyone else. Logs store the
-- actor's wallet id, so the two triggers below replace it with 'super-admin' BEFORE the row is
-- written, in every write path (API code, database functions, sign-in lines). The number is then
-- only ever in public.users, which the API filters.

alter table public.users add column super_admin boolean not null default false;

alter table public.users
  add constraint users_super_admin_is_admin check (not super_admin or role = 'admin');

create index users_super_admin_idx on public.users (wallet_id) where super_admin;

-- audit_log: actor and the free-text detail.
create function public.mask_super_admin_audit() returns trigger
language plpgsql
set search_path = public
as $$
declare
  w text;
begin
  for w in select u.wallet_id from public.users u where u.super_admin loop
    if new.actor = w then
      new.actor := 'super-admin';
    end if;
    new.detail := replace(new.detail, w, 'super-admin');
  end loop;
  return new;
end;
$$;

create trigger audit_log_mask_super_admin
  before insert on public.audit_log
  for each row execute function public.mask_super_admin_audit();

-- order_events: actor and note (an order's history is shown to its buyer and seller).
create function public.mask_super_admin_order_event() returns trigger
language plpgsql
set search_path = public
as $$
declare
  w text;
begin
  for w in select u.wallet_id from public.users u where u.super_admin loop
    if new.actor = w then
      new.actor := 'super-admin';
    end if;
    new.note := replace(new.note, w, 'super-admin');
  end loop;
  return new;
end;
$$;

create trigger order_events_mask_super_admin
  before insert on public.order_events
  for each row execute function public.mask_super_admin_order_event();

revoke all on function public.mask_super_admin_audit() from public, anon, authenticated;
revoke all on function public.mask_super_admin_order_event() from public, anon, authenticated;
