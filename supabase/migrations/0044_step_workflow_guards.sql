-- Security fix (F2): relay step state-machine bypass.
--
-- block_step_rpc and unblock_step_rpc never checked the step's current
-- status, and unblock unconditionally set the task back to 'in_progress'.
-- A later step's assignee (or a member of its department) could:
--   * blockStep(theirFutureStep) then unblockStep(theirFutureStep) to force
--     their step 'active' out of relay order (skipping earlier steps);
--   * run the same trick to re-open a 'done' step; and
--   * revive a CANCELLED task back to 'in_progress'.
-- Verified live. complete/confirm/finish already guard the STEP status but
-- not the TASK status, so they too could advance a cancelled task.
--
-- Fix: block only the currently-active step; unblock only a blocked step;
-- and reject every step transition on a cancelled task. Authorization and
-- all other behaviour are unchanged from 0014/0015/0016.

create or replace function public.block_step_rpc(p_assignee_id uuid, p_notes text)
 returns void language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_row task_assignees%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_row from task_assignees where id = p_assignee_id;
  if not found then
    raise exception 'Step not found';
  end if;

  if (select status from tasks where id = v_row.task_id) = 'cancelled' then
    raise exception 'This task has been cancelled';
  end if;

  if v_row.status <> 'active' then
    raise exception 'Only the active step can be blocked';
  end if;

  if not (
    is_boss_or_supervisor()
    or v_row.profile_id = auth.uid()
    or (v_row.department_id is not null and v_row.department_id = my_department_id())
  ) then
    raise exception 'Not authorized to block this step';
  end if;

  update task_assignees set status = 'blocked', notes = p_notes where id = p_assignee_id;
end;
$function$;

create or replace function public.unblock_step_rpc(p_assignee_id uuid)
 returns void language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_row task_assignees%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_row from task_assignees where id = p_assignee_id;
  if not found then
    raise exception 'Step not found';
  end if;

  if (select status from tasks where id = v_row.task_id) = 'cancelled' then
    raise exception 'This task has been cancelled';
  end if;

  if v_row.status <> 'blocked' then
    raise exception 'Only a blocked step can be resumed';
  end if;

  if not (
    is_boss_or_supervisor()
    or v_row.profile_id = auth.uid()
    or (v_row.department_id is not null and v_row.department_id = my_department_id())
  ) then
    raise exception 'Not authorized to resume this step';
  end if;

  update task_assignees set status = 'active' where id = p_assignee_id;
  update tasks set status = 'in_progress' where id = v_row.task_id;
end;
$function$;

create or replace function public.complete_step_rpc(p_assignee_id uuid)
 returns void language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_row task_assignees%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_row from task_assignees where id = p_assignee_id;
  if not found then
    raise exception 'Step not found';
  end if;

  if (select status from tasks where id = v_row.task_id) = 'cancelled' then
    raise exception 'This task has been cancelled';
  end if;

  if v_row.status <> 'active' then
    raise exception 'This step is not active';
  end if;

  if not (
    v_row.profile_id = auth.uid()
    or (v_row.department_id is not null and v_row.department_id = my_department_id())
  ) then
    raise exception 'Only this step''s assignee can complete it';
  end if;

  update task_assignees
    set status = case when v_row.requires_confirmation then 'pending_approval' else 'done' end,
        completed_at = now(),
        completed_by = auth.uid()
    where id = p_assignee_id;
end;
$function$;

create or replace function public.confirm_step_rpc(p_assignee_id uuid)
 returns void language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_row task_assignees%rowtype;
  v_next task_assignees%rowtype;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_row from task_assignees where id = p_assignee_id;
  if not found then
    raise exception 'Step not found';
  end if;

  if (select status from tasks where id = v_row.task_id) = 'cancelled' then
    raise exception 'This task has been cancelled';
  end if;

  if v_row.status <> 'pending_approval' then
    raise exception 'This step is not pending approval';
  end if;

  select * into v_next from task_assignees
    where task_id = v_row.task_id and step_order = v_row.step_order + 1;

  if not found then
    raise exception 'This step has no next assignee to confirm it — use "Finish anyway" instead';
  end if;

  if not (
    v_next.profile_id = auth.uid()
    or (v_next.department_id is not null and v_next.department_id = my_department_id())
  ) then
    raise exception 'Only the next step''s assignee can confirm this';
  end if;

  update task_assignees set status = 'done', completed_at = now(), completed_by = auth.uid()
    where id = p_assignee_id;
end;
$function$;

create or replace function public.finish_unconfirmable_step_rpc(p_assignee_id uuid)
 returns void language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_row task_assignees%rowtype;
  v_has_next boolean;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_row from task_assignees where id = p_assignee_id;
  if not found then
    raise exception 'Step not found';
  end if;

  if (select status from tasks where id = v_row.task_id) = 'cancelled' then
    raise exception 'This task has been cancelled';
  end if;

  if v_row.status <> 'pending_approval' then
    raise exception 'This step is not pending approval';
  end if;

  select exists(
    select 1 from task_assignees where task_id = v_row.task_id and step_order = v_row.step_order + 1
  ) into v_has_next;

  if v_has_next then
    raise exception 'This step has a next assignee — they need to confirm it, not you';
  end if;

  if not (
    v_row.profile_id = auth.uid()
    or (v_row.department_id is not null and v_row.department_id = my_department_id())
  ) then
    raise exception 'Only this step''s own assignee can finalize it';
  end if;

  update task_assignees set status = 'done', completed_at = now(), completed_by = auth.uid()
    where id = p_assignee_id;
end;
$function$;
