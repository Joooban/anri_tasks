-- Deadline reminders. A function the daily GitHub Action calls (over the
-- Session pooler, as the postgres role) to create "due soon" / "overdue"
-- notifications for open tasks with a deadline.
--
-- Recipients = the task's current active-step assignee(s) + the creator.
-- One reminder of each type per (task, recipient) ever, so a daily run never
-- spams: a task gets at most one "due soon" and later at most one "overdue"
-- per recipient. Not granted to authenticated — only the scheduled job (which
-- connects as postgres) runs it.
create or replace function create_deadline_reminders() returns integer
language plpgsql security definer set search_path = public as $$
declare
  v_count integer := 0;
begin
  with targets as (
    select
      t.id as task_id,
      case when t.deadline < now() then 'deadline_overdue' else 'deadline_soon' end as ntype,
      r.recipient
    from tasks t
    join lateral (
      select t.created_by as recipient
      union
      select ta.profile_id
        from task_assignees ta
        where ta.task_id = t.id and ta.status = 'active'
          and ta.assignee_type = 'individual' and ta.profile_id is not null
      union
      select pr.id
        from task_assignees ta
        join profiles pr on pr.department_id = ta.department_id
        where ta.task_id = t.id and ta.status = 'active'
          and ta.assignee_type = 'department' and pr.deactivated_at is null
    ) r on true
    where t.status not in ('done', 'cancelled')
      and t.deadline is not null
      and t.deadline < now() + interval '24 hours'
      and r.recipient is not null
  )
  insert into notifications (recipient_id, type, task_id, actor_id)
  select tg.recipient, tg.ntype, tg.task_id, null
  from targets tg
  where not exists (
    select 1 from notifications n
    where n.recipient_id = tg.recipient and n.task_id = tg.task_id and n.type = tg.ntype
  );
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
