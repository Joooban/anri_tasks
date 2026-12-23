-- Hardening: if the daily cron and a manual "Run workflow" overlap, two
-- run_due_recurring_tasks() calls could each create a task from the same due
-- schedule (duplicate tasks). Lock the rows being processed with FOR UPDATE
-- SKIP LOCKED so a concurrent run skips anything already in flight. Logic is
-- otherwise identical to 0053.
create or replace function run_due_recurring_tasks()
returns integer language plpgsql security definer set search_path = public as $$
declare
  r recurring_task_schedules%rowtype;
  v_today date := (now() at time zone 'Asia/Manila')::date;
  v_next date;
  v_count int := 0;
begin
  for r in
    select * from recurring_task_schedules
    where active and next_run_on <= v_today
    for update skip locked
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
