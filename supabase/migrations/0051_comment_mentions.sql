-- @mentions in comments.
--
-- Two RPCs: one lists the people you can @mention on a task (its participants,
-- with display names), gated by can_view_task; the other creates comment_mention
-- notifications for the mentioned participants. Restricting both to participants
-- keeps a task's existence/title from leaking to people who can't see it.

-- The set of profile ids that participate in a task: creator + individual chain
-- members + active members of chain departments + explicit visibility viewers.
create or replace function task_participant_ids(p_task_id uuid)
returns table (id uuid) language sql stable security definer set search_path = public as $$
  select created_by from tasks where id = p_task_id
  union
  select profile_id from task_assignees
    where task_id = p_task_id and assignee_type = 'individual' and profile_id is not null
  union
  select pr.id from task_assignees ta join profiles pr on pr.department_id = ta.department_id
    where ta.task_id = p_task_id and ta.assignee_type = 'department' and pr.deactivated_at is null
  union
  select profile_id from task_visibility
    where task_id = p_task_id and profile_id is not null
  union
  select pr.id from task_visibility tv join profiles pr on pr.department_id = tv.department_id
    where tv.task_id = p_task_id and tv.department_id is not null and pr.deactivated_at is null
$$;

-- Mentionable people for the comment box: participants, with display names.
create or replace function get_task_mentionables(p_task_id uuid)
returns table (id uuid, name text) language plpgsql stable security definer set search_path = public as $$
begin
  if not can_view_task(p_task_id) then
    raise exception 'Not authorized to view this task';
  end if;
  return query
    select pr.id, coalesce(nullif(pr.nickname, ''), nullif(pr.full_name, ''), pr.email) as name
    from profiles pr
    where pr.id in (select tp.id from task_participant_ids(p_task_id) tp)
      and pr.deactivated_at is null
      and pr.id <> auth.uid()
    order by name;
end;
$$;
grant execute on function get_task_mentionables(uuid) to authenticated;

-- Create comment_mention notifications for the given mentioned users, limited
-- to task participants (and never the author). Authorization mirrors
-- add_task_comment_rpc: only someone allowed to comment can mention.
create or replace function add_comment_mentions_rpc(p_task_id uuid, p_mentioned_ids uuid[])
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;
  if not (
    is_boss_or_supervisor()
    or exists (select 1 from tasks where id = p_task_id and created_by = auth.uid())
    or exists (
      select 1 from task_assignees a
      where a.task_id = p_task_id
        and (a.profile_id = auth.uid() or (a.department_id is not null and a.department_id = my_department_id()))
    )
  ) then
    raise exception 'Not authorized to comment on this task';
  end if;

  insert into notifications (recipient_id, type, task_id, actor_id)
  select distinct m.id, 'comment_mention', p_task_id, auth.uid()
  from unnest(p_mentioned_ids) as m(id)
  where m.id is distinct from auth.uid()
    and m.id in (select tp.id from task_participant_ids(p_task_id) tp);
end;
$$;
grant execute on function add_comment_mentions_rpc(uuid, uuid[]) to authenticated;
