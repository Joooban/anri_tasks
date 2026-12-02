-- supabase/migrations/0040_task_reference_number_hardening.sql
-- Final-review fix wave for the task-completion PDF plan (0038-0039):
--
-- 1. handle_task_assignee_status_change()'s terminal "task fully complete"
--    branch could still flip a cancelled task back to 'done' (and consume a
--    reference number) via a cancel-then-complete-last-step path, and could
--    consume a second number on a done->blocked->active->done cycle on the
--    same task (reachable via block_step_rpc/unblock_step_rpc, which don't
--    gate on the step already being done). Both are closed below.
-- 2. next_task_reference_number() computed the year from now() in UTC,
--    which silently assigns the wrong year's sequence near the year
--    boundary once deployed somewhere that isn't UTC (same reasoning as
--    src/components/ui/local-datetime-field.tsx's comment on why
--    server-side UTC parsing breaks for this project's users). Switched to
--    Asia/Manila, this project's established convention for user-facing
--    dates.
-- 3. 0039 revoked RLS/EXECUTE access to task_reference_counters but left
--    the default table-level GRANT ALL in place, which includes TRUNCATE —
--    not reachable via PostgREST today, but RLS alone doesn't gate TRUNCATE,
--    so it's worth closing.

create or replace function next_task_reference_number() returns text
language plpgsql security definer set search_path = public as $$
declare
  v_year int := extract(year from now() at time zone 'Asia/Manila')::int;
  v_seq int;
begin
  insert into task_reference_counters (year, next_seq) values (v_year, 2)
  on conflict (year) do update set next_seq = task_reference_counters.next_seq + 1
  returning next_seq - 1 into v_seq;

  return 'ANRI-TASK-' || v_year || '-' || lpad(v_seq::text, 6, '0');
end;
$$;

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
        -- `status <> 'cancelled'` stops a cancel-then-complete-last-step path
        -- from ever flipping a cancelled task back to done. `coalesce` makes
        -- the number write-once: a later done->blocked->active->done cycle on
        -- the same task (via block_step_rpc/unblock_step_rpc, which don't gate
        -- on the step already being done) re-enters this branch but can't
        -- consume a second number, since the WHERE filtering a cancelled row
        -- out means its SET expressions are never evaluated at all for that
        -- case, and coalesce short-circuits for the already-has-one case.
        update tasks
          set status = 'done', updated_at = now(), reference_number = coalesce(reference_number, next_task_reference_number())
          where id = new.task_id and status <> 'cancelled';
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

revoke all on table task_reference_counters from anon, authenticated;
