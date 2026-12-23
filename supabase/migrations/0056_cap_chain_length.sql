-- Hardening: the assignee chain and visibility list had no upper bound, so a
-- crafted request (or a direct PostgREST call to the RPC, bypassing the form's
-- zod check) could create a task with thousands of steps/viewers — an abuse/DoS
-- vector. Cap them in the RPCs (the real enforcement point). 25 steps / 50
-- viewers are well above any real relay workflow.

create or replace function create_task_rpc(
  p_title text,
  p_description text,
  p_task_type_id uuid,
  p_deadline timestamptz,
  p_is_personal boolean,
  p_chain jsonb,
  p_visibility jsonb
) returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  v_profile profiles%rowtype;
  v_task_id uuid;
  v_step jsonb;
  v_index int := 0;
  v_chain_length int;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_profile from profiles where id = auth.uid();
  if not found then
    raise exception 'No profile found for this account';
  end if;

  if v_profile.role = 'employee' then
    raise exception 'Employees cannot create tasks';
  end if;

  v_chain_length := jsonb_array_length(p_chain);
  if v_chain_length < 1 then
    raise exception 'At least one assignee is required';
  end if;
  if v_chain_length > 25 then
    raise exception 'Too many steps in the chain (25 max)';
  end if;
  if jsonb_array_length(coalesce(p_visibility, '[]'::jsonb)) > 50 then
    raise exception 'Too many visibility entries (50 max)';
  end if;

  insert into tasks (title, description, task_type_id, created_by, creator_department_id, deadline, is_personal, status)
  values (p_title, p_description, p_task_type_id, v_profile.id, v_profile.department_id, p_deadline, p_is_personal, 'in_progress')
  returning id into v_task_id;

  for v_step in select * from jsonb_array_elements(p_chain)
  loop
    insert into task_assignees (
      task_id, step_order, assignee_type, department_id, profile_id,
      requires_confirmation, status, started_at
    )
    values (
      v_task_id,
      v_index + 1,
      v_step->>'assignee_type',
      (v_step->>'department_id')::uuid,
      (v_step->>'profile_id')::uuid,
      case when v_index = v_chain_length - 1 then false else (v_step->>'requires_confirmation')::boolean end,
      case when v_index = 0 then 'active' else 'pending' end,
      case when v_index = 0 then now() else null end
    );
    v_index := v_index + 1;
  end loop;

  insert into task_visibility (task_id, department_id, profile_id)
  select v_task_id, (v->>'department_id')::uuid, (v->>'profile_id')::uuid
  from jsonb_array_elements(p_visibility) as v;

  insert into audit_log (task_id, actor_id, action, details)
  values (v_task_id, v_profile.id, 'step_activated', jsonb_build_object('step_order', 1));

  return v_task_id;
end;
$$;

-- Same caps on template creation (recurring tasks build from templates).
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
  if jsonb_array_length(coalesce(p_chain, '[]'::jsonb)) > 25 then
    raise exception 'Too many steps in the chain (25 max)';
  end if;
  if jsonb_array_length(coalesce(p_visibility, '[]'::jsonb)) > 50 then
    raise exception 'Too many visibility entries (50 max)';
  end if;
  insert into task_templates (name, created_by, title, description, task_type_id, chain, visibility, is_personal)
  values (
    p_name, auth.uid(), p_title, p_description, p_task_type_id,
    coalesce(p_chain, '[]'::jsonb), coalesce(p_visibility, '[]'::jsonb), coalesce(p_is_personal, false)
  )
  returning id into v_id;
  return v_id;
end;
$$;
