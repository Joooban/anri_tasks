-- supabase/migrations/0038_task_reference_numbers.sql
alter table tasks add column reference_number text unique;

create table task_reference_counters (
  year int primary key,
  next_seq int not null default 1
);

-- Assigns the next reference number for the given year atomically,
-- creating that year's counter row on first use. UPDATE ... RETURNING
-- on a single row is atomic under Postgres's MVCC — safe under concurrent
-- calls, which real same-instant task completions across departments make
-- a genuine case here, not a theoretical one.
create or replace function next_task_reference_number() returns text
language plpgsql security definer set search_path = public as $$
declare
  v_year int := extract(year from now())::int;
  v_seq int;
begin
  insert into task_reference_counters (year, next_seq) values (v_year, 2)
  on conflict (year) do update set next_seq = task_reference_counters.next_seq + 1
  returning next_seq - 1 into v_seq;

  return 'ANRI-TASK-' || v_year || '-' || lpad(v_seq::text, 6, '0');
end;
$$;

-- Only the terminal "task fully complete" branch changes — a cancelled
-- task, or a step that's merely done with more steps remaining, never
-- calls this.
create or replace function handle_task_assignee_status_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := coalesce(new.completed_by, old.completed_by);
  v_next task_assignees%rowtype;
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  case new.status
    when 'active' then
      perform log_audit(new.task_id, v_actor, 'step_activated', jsonb_build_object('step_order', new.step_order));
      update tasks set status = 'in_progress', updated_at = now()
        where id = new.task_id and status = 'to_do';

    when 'pending_approval' then
      perform log_audit(new.task_id, v_actor, 'step_pending_approval', jsonb_build_object('step_order', new.step_order));
      update tasks set status = 'pending_approval', updated_at = now() where id = new.task_id;

    when 'done' then
      perform log_audit(new.task_id, v_actor, 'step_completed', jsonb_build_object('step_order', new.step_order));

      select * into v_next from task_assignees
        where task_id = new.task_id and step_order = new.step_order + 1;

      if found then
        update task_assignees
          set status = 'active', started_at = now()
          where id = v_next.id;
        update tasks set status = 'in_progress', updated_at = now() where id = new.task_id;
      else
        update tasks
          set status = 'done', updated_at = now(), reference_number = next_task_reference_number()
          where id = new.task_id;
        perform log_audit(new.task_id, v_actor, 'task_completed', null);
      end if;

    when 'blocked' then
      perform log_audit(new.task_id, v_actor, 'step_blocked', jsonb_build_object('step_order', new.step_order, 'notes', new.notes));
      update tasks set status = 'blocked', updated_at = now() where id = new.task_id;

    when 'skipped' then
      perform log_audit(new.task_id, v_actor, 'step_skipped', jsonb_build_object('step_order', new.step_order));

    else
      null;
  end case;

  return new;
end;
$$;
