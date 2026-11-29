-- Group 1: limit wallet-id lookups (security review of the quote rate limit).
--
-- The first limit counted saved quotes, so lookups of unknown ids (which never become
-- quotes) were not counted, and parallel requests could all pass before any was saved.
-- lookup_gate() counts EVERY lookup attempt, found or not, and records it in the same
-- step under a per-account lock, before the wallet id is looked up.

create table public.lookup_attempts (
  id       bigint generated always as identity primary key,
  user_id  uuid not null references public.users(id) on delete cascade,
  at       timestamptz not null default now()
);
create index lookup_attempts_user_idx on public.lookup_attempts (user_id, at);

-- Returns true and records the attempt if the account is under p_max attempts in the window;
-- returns false (and records nothing) if it is at the cap.
create function public.lookup_gate(p_user_id uuid, p_window_minutes integer, p_max integer)
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  v_count integer;
begin
  perform pg_advisory_xact_lock(hashtext('lookup:' || p_user_id::text));
  select count(*) into v_count from public.lookup_attempts a
   where a.user_id = p_user_id and a.at > now() - make_interval(mins => p_window_minutes);
  if v_count >= p_max then
    return false;
  end if;
  insert into public.lookup_attempts (user_id) values (p_user_id);
  return true;
end
$$;

alter table public.lookup_attempts enable row level security;
revoke all on public.lookup_attempts from anon, authenticated;
grant select, insert, delete on public.lookup_attempts to service_role;

revoke all on function public.lookup_gate(uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.lookup_gate(uuid, integer, integer) to service_role;
