-- Maintenance mode: a single, app-wide flag the proxy reads on each request.
-- When on, everyone except a President (boss_boss) is redirected to a static
-- /maintenance page. This is the softer companion to scripts/lockdown.mjs'
-- hard "deactivate everyone" switch: a banner and an auto-exemption for the
-- owner, instead of individual account deactivations.
--
-- Toggled only by the owner via scripts/lockdown.mjs (Management API /
-- service role, which bypasses RLS). Authenticated users may only READ it.

create table if not exists system_settings (
  -- A boolean primary key with a check constraint pins the table to exactly
  -- one row (id can only ever be true), so there is a single source of truth.
  id boolean primary key default true check (id),
  maintenance boolean not null default false,
  maintenance_message text,
  updated_at timestamptz not null default now()
);

insert into system_settings (id) values (true) on conflict (id) do nothing;

alter table system_settings enable row level security;

-- Any signed-in user may read the flag (the proxy needs it to decide whether
-- to show the maintenance page). No one gets insert/update/delete through
-- RLS — changes go through the service role / Management API only, matching
-- this project's "writes never through RLS WITH CHECK" rule.
drop policy if exists system_settings_select on system_settings;
create policy system_settings_select on system_settings
  for select to authenticated using (true);

revoke insert, update, delete on system_settings from authenticated, anon;

-- One cheap call the proxy makes per request: is maintenance on, and is the
-- current user exempt (a President)? Returned as a single jsonb object so the
-- client reads one value. SECURITY DEFINER with a pinned search_path, like
-- every other function in this schema.
create or replace function maintenance_gate() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'maintenance', coalesce((select maintenance from system_settings limit 1), false),
    'exempt', coalesce((select role = 'boss_boss' from profiles where id = auth.uid()), false)
  );
$$;

grant execute on function maintenance_gate() to authenticated;
