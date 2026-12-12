-- In-app notifications (see docs/superpowers/specs/2026-12-12-notifications-design.md).
--
-- A notifications table + parallel trigger functions that fire on the same
-- events the audit triggers already pinpoint (step activated / completed /
-- blocked, comment added, task cancelled, announcement posted). We add NEW
-- triggers rather than editing the relay/audit logic, so that security-critical
-- code is untouched. Rows are written only by these SECURITY DEFINER triggers;
-- users can read their own and mark them read.

create table notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references profiles(id) on delete cascade,
  type text not null,
  task_id uuid references tasks(id) on delete cascade,
  announcement_id uuid references announcements(id) on delete cascade,
  actor_id uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);

create index notifications_recipient_idx on notifications (recipient_id, read_at, created_at desc);

alter table notifications enable row level security;

-- You can read only your own notifications. No insert/update/delete through
-- RLS — rows are created by the SECURITY DEFINER triggers below, and marked
-- read through the RPCs below (matches migrations 0043/0046).
create policy notifications_select on notifications
  for select to authenticated using (recipient_id = auth.uid());

revoke insert, update, delete on notifications from authenticated, anon;

-- ---------------------------------------------------------------------------
-- Internal helpers (not granted to authenticated — only the triggers, which
-- run as the function owner, call them).
-- ---------------------------------------------------------------------------

-- One notification for a single recipient, skipped if the recipient is the
-- actor (you are never notified of your own action) or null.
create or replace function notify_one(
  p_recipient uuid, p_type text, p_task uuid, p_announcement uuid, p_actor uuid
) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_recipient is not null and p_recipient is distinct from p_actor then
    insert into notifications (recipient_id, type, task_id, announcement_id, actor_id)
    values (p_recipient, p_type, p_task, p_announcement, p_actor);
  end if;
end;
$$;

-- Notify the assignee of a step: one individual, or every active member of the
-- assigned department. Excludes the actor.
create or replace function notify_assignee(
  p_task uuid, p_type text, p_assignee_type text, p_department uuid, p_profile uuid, p_actor uuid
) returns void language plpgsql security definer set search_path = public as $$
begin
  if p_assignee_type = 'individual' then
    perform notify_one(p_profile, p_type, p_task, null, p_actor);
  elsif p_assignee_type = 'department' and p_department is not null then
    insert into notifications (recipient_id, type, task_id, actor_id)
    select pr.id, p_type, p_task, p_actor
    from profiles pr
    where pr.department_id = p_department
      and pr.deactivated_at is null
      and pr.id is distinct from p_actor;
  end if;
end;
$$;

-- Notify everyone involved in a task: creator + each individual in the chain +
-- each active member of each department in the chain. Distinct, excludes actor.
create or replace function notify_participants(
  p_task uuid, p_type text, p_actor uuid
) returns void language plpgsql security definer set search_path = public as $$
begin
  insert into notifications (recipient_id, type, task_id, actor_id)
  select distinct pid, p_type, p_task, p_actor
  from (
    select created_by as pid from tasks where id = p_task
    union
    select profile_id from task_assignees
      where task_id = p_task and assignee_type = 'individual' and profile_id is not null
    union
    select pr.id from task_assignees ta
      join profiles pr on pr.department_id = ta.department_id
      where ta.task_id = p_task and ta.assignee_type = 'department' and pr.deactivated_at is null
  ) s
  where pid is not null and pid is distinct from p_actor;
end;
$$;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------

-- step reached its assignee (active), task completed (last step done), or a
-- step was blocked. Fires on insert (first step starts 'active') and on status
-- updates (relay advancement, block, unblock).
create or replace function notify_on_assignee_status() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := auth.uid();
  v_creator uuid;
  v_has_next boolean;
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
  return null;
end;
$$;

create trigger trg_notify_assignee_status
  after insert or update of status on task_assignees
  for each row execute function notify_on_assignee_status();

-- task cancelled: notify everyone involved.
create or replace function notify_on_task_cancelled() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    perform notify_participants(new.id, 'task_cancelled', auth.uid());
  end if;
  return null;
end;
$$;

create trigger trg_notify_task_cancelled
  after update of status on tasks
  for each row execute function notify_on_task_cancelled();

-- comment added: notify everyone involved except the author.
create or replace function notify_on_comment() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  perform notify_participants(new.task_id, 'comment_added', new.author_id);
  return null;
end;
$$;

create trigger trg_notify_comment
  after insert on task_comments
  for each row execute function notify_on_comment();

-- announcement posted: notify the audience (company-wide, or one department)
-- except the author. (Scheduled-for-later announcements still notify on insert;
-- scheduling is rare and this keeps v1 simple.)
create or replace function notify_on_announcement() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into notifications (recipient_id, type, announcement_id, actor_id)
  select pr.id, 'announcement_posted', new.id, new.author_id
  from profiles pr
  where pr.deactivated_at is null
    and pr.id is distinct from new.author_id
    and (new.department_id is null or pr.department_id = new.department_id);
  return null;
end;
$$;

create trigger trg_notify_announcement
  after insert on announcements
  for each row execute function notify_on_announcement();

-- ---------------------------------------------------------------------------
-- Mark-read RPCs (the only writes users can make).
-- ---------------------------------------------------------------------------

create or replace function mark_notifications_read(p_ids uuid[]) returns void
language sql security definer set search_path = public as $$
  update notifications set read_at = now()
  where recipient_id = auth.uid() and id = any(p_ids) and read_at is null;
$$;
grant execute on function mark_notifications_read(uuid[]) to authenticated;

create or replace function mark_all_notifications_read() returns void
language sql security definer set search_path = public as $$
  update notifications set read_at = now()
  where recipient_id = auth.uid() and read_at is null;
$$;
grant execute on function mark_all_notifications_read() to authenticated;
