-- A later step's assignee could previously see a task (and its full chain,
-- comments, attachments, and audit log) the moment it was created, before
-- the step before them had done anything — confirmed live, not assumed.
-- Every SELECT policy that should respect this already routes through
-- can_view_task(), so fixing it here fixes all of them. See
-- docs/superpowers/specs/2026-12-02-approval-pdf-visibility-assistant-design.md
-- Approach 3.
create or replace function can_view_task(p_task_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_active_member() and (
    is_boss_or_supervisor()
    or exists (select 1 from tasks t where t.id = p_task_id and t.created_by = auth.uid())
    or exists (
      select 1 from task_assignees a
      where a.task_id = p_task_id
        and a.status <> 'pending'
        and (a.profile_id = auth.uid() or (a.department_id is not null and a.department_id = my_department_id()))
    )
    or exists (
      select 1 from task_visibility v
      where v.task_id = p_task_id
        and (v.profile_id = auth.uid() or (v.department_id is not null and v.department_id = my_department_id()))
    )
  );
$$;
