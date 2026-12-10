-- supabase/migrations/0042_drafting_usage_limits.sql
-- Per-user daily cap on the Claude drafting assistant, so cost stays
-- bounded. Written only through the RPC below (RPC-only writes, this
-- project's convention); users may read their own row.
create table drafting_usage (
  profile_id uuid not null references profiles(id) on delete cascade,
  usage_date date not null default current_date,
  use_count int not null default 0,
  primary key (profile_id, usage_date)
);

alter table drafting_usage enable row level security;

create policy drafting_usage_select on drafting_usage for select
  to authenticated using (profile_id = auth.uid());

create policy drafting_usage_active_member_only on drafting_usage
  as restrictive for all to authenticated
  using (is_active_member()) with check (is_active_member());

create or replace function check_and_use_draft_quota_rpc() returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_limit constant int := 20; -- per user, per day
  v_count int;
begin
  if auth.uid() is null or not is_active_member() then
    raise exception 'Not authenticated';
  end if;

  insert into drafting_usage (profile_id, usage_date, use_count)
    values (auth.uid(), current_date, 1)
  on conflict (profile_id, usage_date)
    do update set use_count = drafting_usage.use_count + 1
      where drafting_usage.use_count < v_limit
  returning use_count into v_count;

  return v_count is not null;
end;
$$;

revoke execute on function check_and_use_draft_quota_rpc() from public, anon;
grant execute on function check_and_use_draft_quota_rpc() to authenticated;
