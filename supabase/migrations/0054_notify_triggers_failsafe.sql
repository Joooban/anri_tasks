-- Hardening: the notification triggers (0048) run in the same transaction as
-- the task action that fired them. If one ever raised, it would ABORT the core
-- action — you couldn't complete a step, post a comment, cancel a task, or post
-- an announcement. Notifications are secondary, so wrap each trigger body so a
-- notification failure is swallowed (no notification) instead of breaking the
-- primary action. Logic is otherwise identical to 0048.

create or replace function notify_on_assignee_status() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_creator uuid;
  v_has_next boolean;
begin
  begin
    if tg_op = 'UPDATE' and new.status is not distinct from old.status then
      return null;
    end if;
    if new.status = 'active' then
      perform notify_assignee(new.task_id, 'step_assigned', new.assignee_type, new.department_id, new.profile_id, v_actor);
    elsif new.status = 'blocked' then
      select created_by into v_creator from tasks where id = new.task_id;
      perform notify_one(v_creator, 'step_blocked', new.task_id, null, v_actor);
    elsif new.status = 'done' then
      select exists(
        select 1 from task_assignees where task_id = new.task_id and step_order = new.step_order + 1
      ) into v_has_next;
      if not v_has_next then
        select created_by into v_creator from tasks where id = new.task_id;
        perform notify_one(v_creator, 'task_completed', new.task_id, null, v_actor);
      end if;
    end if;
  exception when others then
    null;
  end;
  return null;
end;
$$;

create or replace function notify_on_task_cancelled() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
      perform notify_participants(new.id, 'task_cancelled', auth.uid());
    end if;
  exception when others then
    null;
  end;
  return null;
end;
$$;

create or replace function notify_on_comment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    perform notify_participants(new.task_id, 'comment_added', new.author_id);
  exception when others then
    null;
  end;
  return null;
end;
$$;

create or replace function notify_on_announcement() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  begin
    insert into notifications (recipient_id, type, announcement_id, actor_id)
    select pr.id, 'announcement_posted', new.id, new.author_id
    from profiles pr
    where pr.deactivated_at is null
      and pr.id is distinct from new.author_id
      and (new.department_id is null or pr.department_id = new.department_id);
  exception when others then
    null;
  end;
  return null;
end;
$$;
