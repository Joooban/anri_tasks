-- Task templates: save a reusable relay chain (+ title/description/type/
-- visibility/personal flag) and apply it when creating a task. Deadline is not
-- templated — it's a specific per-task date chosen at creation.
--
-- Title/description are encrypted like real task content; name is a plaintext
-- label (shown in the picker, ordered by). Only task creators (non-employees)
-- can create/use templates; writes go through RPCs.

create table task_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  created_by uuid not null references profiles(id) on delete cascade,
  title text,
  description text,
  task_type_id uuid references task_types(id) on delete set null,
  chain jsonb not null default '[]'::jsonb,
  visibility jsonb not null default '[]'::jsonb,
  is_personal boolean not null default false,
  created_at timestamptz not null default now()
);

alter table task_templates enable row level security;

-- Any active member may read templates (they're shared scaffolds). Writes only
-- through the RPCs below.
create policy task_templates_select on task_templates
  for select to authenticated using (is_active_member());

revoke insert, update, delete on task_templates from authenticated, anon;

create or replace function create_task_template_rpc(
  p_name text, p_title text, p_description text, p_task_type_id uuid,
  p_chain jsonb, p_visibility jsonb, p_is_personal boolean
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_role text;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select role into v_role from profiles where id = auth.uid();
  if v_role = 'employee' then raise exception 'Not authorized to create templates'; end if;
  if length(coalesce(p_name, '')) = 0 then raise exception 'Template name is required'; end if;
  insert into task_templates (name, created_by, title, description, task_type_id, chain, visibility, is_personal)
  values (
    p_name, auth.uid(), p_title, p_description, p_task_type_id,
    coalesce(p_chain, '[]'::jsonb), coalesce(p_visibility, '[]'::jsonb), coalesce(p_is_personal, false)
  )
  returning id into v_id;
  return v_id;
end;
$$;
grant execute on function create_task_template_rpc(text, text, text, uuid, jsonb, jsonb, boolean) to authenticated;

create or replace function delete_task_template_rpc(p_id uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if not (
    is_boss_or_supervisor()
    or exists (select 1 from task_templates where id = p_id and created_by = auth.uid())
  ) then
    raise exception 'Not authorized to delete this template';
  end if;
  delete from task_templates where id = p_id;
end;
$$;
grant execute on function delete_task_template_rpc(uuid) to authenticated;
