-- Recurring tasks: a schedule points at a task template and a daily job creates
-- a task from it when due. Builds on task_templates (0052). The template must
-- have a title, since task creation here can't encrypt (it copies the template's
-- already-encrypted title/description straight onto the new task).

create table recurring_task_schedules (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references task_templates(id) on delete cascade,
  created_by uuid not null references profiles(id) on delete cascade,
  frequency text not null check (frequency in ('daily', 'weekly', 'monthly')),
  interval_count int not null default 1 check (interval_count >= 1),
  next_run_on date not null,
  active boolean not null default true,
  last_created_at timestamptz,
  created_at timestamptz not null default now()
);

alter table recurring_task_schedules enable row level security;
create policy recurring_select on recurring_task_schedules
  for select to authenticated using (is_active_member());
revoke insert, update, delete on recurring_task_schedules from authenticated, anon;

-- Create one task from a template, as the given creator. Mirrors create_task_rpc
-- (0031) but takes its data from the template and an explicit creator (no auth
-- context). Inserting the first step as 'active' fires the normal relay/audit/
-- notification triggers, so recurring tasks notify their assignees like any task.
create or replace function create_task_from_template(p_template_id uuid, p_creator uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_t task_templates%rowtype;
  v_dept uuid;
  v_task_id uuid;
  v_step jsonb;
  v_index int := 0;
  v_len int;
begin
  select * into v_t from task_templates where id = p_template_id;
  if not found then raise exception 'Template not found'; end if;
  if coalesce(v_t.title, '') = '' then raise exception 'Template has no title'; end if;
  v_len := jsonb_array_length(coalesce(v_t.chain, '[]'::jsonb));
  if v_len < 1 then raise exception 'Template has no assignee chain'; end if;

  select department_id into v_dept from profiles where id = p_creator;

  insert into tasks (title, description, task_type_id, created_by, creator_department_id, deadline, is_personal, status)
  values (v_t.title, v_t.description, v_t.task_type_id, p_creator, v_dept, null, v_t.is_personal, 'in_progress')
  returning id into v_task_id;

  for v_step in select * from jsonb_array_elements(v_t.chain)
  loop
    insert into task_assignees (task_id, step_order, assignee_type, department_id, profile_id, requires_confirmation, status, started_at)
    values (
      v_task_id, v_index + 1, v_step->>'assignee_type',
      (v_step->>'department_id')::uuid, (v_step->>'profile_id')::uuid,
      case when v_index = v_len - 1 then false else coalesce((v_step->>'requires_confirmation')::boolean, false) end,
      case when v_index = 0 then 'active' else 'pending' end,
      case when v_index = 0 then now() else null end
    );
    v_index := v_index + 1;
  end loop;

  insert into task_visibility (task_id, department_id, profile_id)
  select v_task_id, (v->>'department_id')::uuid, (v->>'profile_id')::uuid
  from jsonb_array_elements(coalesce(v_t.visibility, '[]'::jsonb)) as v;

  insert into audit_log (task_id, actor_id, action, details)
  values (v_task_id, p_creator, 'step_activated', jsonb_build_object('step_order', 1, 'recurring', true));

  return v_task_id;
end;
$$;

-- The daily job calls this (as the postgres role). Creates one task per due
-- schedule and advances next_run_on to the next future date (no backfilling of
-- multiple missed periods). A schedule that errors (e.g. its template lost its
-- title) is deactivated rather than blocking the rest.
create or replace function run_due_recurring_tasks()
returns integer language plpgsql security definer set search_path = public as $$
declare
  r recurring_task_schedules%rowtype;
  v_today date := (now() at time zone 'Asia/Manila')::date;
  v_next date;
  v_count int := 0;
begin
  for r in select * from recurring_task_schedules where active and next_run_on <= v_today
  loop
    begin
      perform create_task_from_template(r.template_id, r.created_by);
      v_next := r.next_run_on;
      loop
        v_next := case r.frequency
          when 'daily' then v_next + r.interval_count
          when 'weekly' then v_next + r.interval_count * 7
          when 'monthly' then (v_next + (r.interval_count || ' months')::interval)::date
        end;
        exit when v_next > v_today;
      end loop;
      update recurring_task_schedules
        set last_created_at = now(), next_run_on = v_next
        where id = r.id;
      v_count := v_count + 1;
    exception when others then
      update recurring_task_schedules set active = false where id = r.id;
    end;
  end loop;
  return v_count;
end;
$$;

-- Management RPCs (task creators only).
create or replace function create_recurring_schedule_rpc(
  p_template_id uuid, p_frequency text, p_interval int, p_start_on date
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_role text;
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  select role into v_role from profiles where id = auth.uid();
  if v_role = 'employee' then raise exception 'Not authorized'; end if;
  if p_frequency not in ('daily', 'weekly', 'monthly') then raise exception 'Invalid frequency'; end if;
  if coalesce(p_interval, 0) < 1 then raise exception 'Interval must be at least 1'; end if;
  if not exists (select 1 from task_templates where id = p_template_id and coalesce(title, '') <> '') then
    raise exception 'Pick a template that has a title';
  end if;
  insert into recurring_task_schedules (template_id, created_by, frequency, interval_count, next_run_on)
  values (p_template_id, auth.uid(), p_frequency, p_interval, greatest(p_start_on, (now() at time zone 'Asia/Manila')::date))
  returning id into v_id;
  return v_id;
end;
$$;
grant execute on function create_recurring_schedule_rpc(uuid, text, int, date) to authenticated;

create or replace function set_recurring_schedule_active_rpc(p_id uuid, p_active boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if not (is_boss_or_supervisor() or exists (select 1 from recurring_task_schedules where id = p_id and created_by = auth.uid())) then
    raise exception 'Not authorized';
  end if;
  update recurring_task_schedules set active = p_active where id = p_id;
end;
$$;
grant execute on function set_recurring_schedule_active_rpc(uuid, boolean) to authenticated;

create or replace function delete_recurring_schedule_rpc(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Not authenticated'; end if;
  if not (is_boss_or_supervisor() or exists (select 1 from recurring_task_schedules where id = p_id and created_by = auth.uid())) then
    raise exception 'Not authorized';
  end if;
  delete from recurring_task_schedules where id = p_id;
end;
$$;
grant execute on function delete_recurring_schedule_rpc(uuid) to authenticated;
