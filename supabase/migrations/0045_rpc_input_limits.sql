-- Hardening (F3/F4): server-side input limits on user-facing RPCs.
--
-- These RPCs are reachable directly through PostgREST with any member's JWT,
-- so a Server Action's client-side length check is not a boundary — the RPC
-- must enforce it. Without caps, a member could store a multi-megabyte
-- comment / meeting / nickname / conversation name (the nickname is rendered
-- to every other user), and meeting_link had no scheme check (phishing /
-- would-be javascript: href; CSP blocks execution, but reject it anyway).
-- Limits mirror the app's existing ones (task title 300, body 10000).
-- Everything else about each RPC is unchanged.

create or replace function public.add_task_comment_rpc(p_task_id uuid, p_body text)
 returns uuid language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  if p_body is null or trim(p_body) = '' then
    raise exception 'Comment cannot be empty';
  end if;
  if length(p_body) > 10000 then
    raise exception 'Comment is too long';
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

  insert into task_comments (task_id, author_id, body) values (p_task_id, auth.uid(), p_body)
  returning id into v_id;

  return v_id;
end;
$function$;

create or replace function public.create_meeting_rpc(p_title text, p_description text, p_start_at timestamp with time zone, p_end_at timestamp with time zone, p_meeting_link text, p_company_wide boolean)
 returns uuid language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_profile profiles%rowtype;
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  select * into v_profile from profiles where id = auth.uid();
  if not found then
    raise exception 'No profile found for this account';
  end if;

  if v_profile.role = 'employee' then
    raise exception 'Employees cannot add meetings';
  end if;

  if p_company_wide and v_profile.role not in ('boss_boss', 'supervisor') then
    raise exception 'Only the President or Supervisors can post company-wide';
  end if;

  p_title := trim(coalesce(p_title, ''));
  if p_title = '' then
    raise exception 'Title is required';
  end if;
  if length(p_title) > 300 then
    raise exception 'Title is too long';
  end if;
  if p_description is not null and length(p_description) > 10000 then
    raise exception 'Description is too long';
  end if;
  if p_meeting_link is not null and p_meeting_link <> '' then
    if length(p_meeting_link) > 2000 then
      raise exception 'Meeting link is too long';
    end if;
    if p_meeting_link !~* '^https?://' then
      raise exception 'Meeting link must start with http:// or https://';
    end if;
  end if;

  insert into calendar_events (title, description, department_id, start_at, end_at, meeting_link, created_by)
  values (
    p_title,
    p_description,
    case when p_company_wide then null else v_profile.department_id end,
    p_start_at,
    p_end_at,
    nullif(p_meeting_link, ''),
    v_profile.id
  )
  returning id into v_id;

  return v_id;
end;
$function$;

create or replace function public.update_my_nickname_rpc(p_nickname text)
 returns void language plpgsql security definer set search_path to 'public'
as $function$
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;
  if p_nickname is not null and length(p_nickname) > 80 then
    raise exception 'Nickname is too long';
  end if;
  update profiles set nickname = nullif(trim(coalesce(p_nickname, '')), '') where id = auth.uid();
end;
$function$;

create or replace function public.create_conversation_rpc(p_participant_ids uuid[], p_is_group boolean, p_name text)
 returns uuid language plpgsql security definer set search_path to 'public'
as $function$
declare
  v_conversation_id uuid;
  v_participant uuid;
  v_all_participants uuid[];
begin
  if not is_active_member() then
    raise exception 'Not authenticated';
  end if;
  if array_length(p_participant_ids, 1) is null or array_length(p_participant_ids, 1) < 1 then
    raise exception 'At least one other participant is required';
  end if;
  if array_length(p_participant_ids, 1) > 50 then
    raise exception 'Too many participants';
  end if;
  if p_name is not null and length(p_name) > 200 then
    raise exception 'Conversation name is too long';
  end if;
  if exists (
    select 1 from unnest(p_participant_ids) as x
    left join profiles p on p.id = x
    where p.id is null or p.deactivated_at is not null
  ) then
    raise exception 'One or more participants are not active accounts';
  end if;

  v_all_participants := array(select distinct x from unnest(array_append(p_participant_ids, auth.uid())) as x);

  if not p_is_group and array_length(p_participant_ids, 1) = 1 then
    select cp1.conversation_id into v_conversation_id
    from conversation_participants cp1
    join conversation_participants cp2 on cp2.conversation_id = cp1.conversation_id
    join conversations c on c.id = cp1.conversation_id
    where c.is_group = false
      and cp1.profile_id = auth.uid()
      and cp2.profile_id = p_participant_ids[1]
      and (select count(*) from conversation_participants where conversation_id = cp1.conversation_id) = 2
    limit 1;

    if v_conversation_id is not null then
      return v_conversation_id;
    end if;
  end if;

  insert into conversations (is_group, name, created_by)
  values (p_is_group, nullif(trim(coalesce(p_name, '')), ''), auth.uid())
  returning id into v_conversation_id;

  foreach v_participant in array v_all_participants loop
    insert into conversation_participants (conversation_id, profile_id) values (v_conversation_id, v_participant)
    on conflict do nothing;
  end loop;

  return v_conversation_id;
end;
$function$;
