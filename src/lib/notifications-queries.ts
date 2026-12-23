import { createClient } from "@/lib/supabase/server";
import { decrypt } from "@/lib/encryption";

// All three are RLS-scoped to the signed-in user (the notifications_select
// policy restricts rows to recipient_id = auth.uid()).

export async function getUnreadNotificationCount(): Promise<number> {
  const supabase = await createClient();
  const { count } = await supabase
    .from("notifications")
    .select("id", { count: "exact", head: true })
    .is("read_at", null);
  return count ?? 0;
}

export interface NotificationItem {
  id: string;
  type: string;
  taskId: string | null;
  announcementId: string | null;
  actorName: string | null;
  taskTitle: string | null;
  announcementTitle: string | null;
  createdAt: string;
  read: boolean;
}

export async function getRecentNotifications(limit = 20): Promise<NotificationItem[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("notifications")
    .select(
      "id,type,task_id,announcement_id,created_at,read_at," +
        "actor:profiles(full_name,nickname,email),task:tasks(title),announcement:announcements(title)"
    )
    .order("created_at", { ascending: false })
    .limit(limit);

  type Row = {
    id: string;
    type: string;
    task_id: string | null;
    announcement_id: string | null;
    created_at: string;
    read_at: string | null;
    actor: { full_name: string | null; nickname: string | null; email: string } | null;
    task: { title: string } | null;
    announcement: { title: string } | null;
  };

  return ((data ?? []) as unknown as Row[]).map((n) => ({
    id: n.id,
    type: n.type,
    taskId: n.task_id,
    announcementId: n.announcement_id,
    actorName: n.actor ? n.actor.nickname || n.actor.full_name || n.actor.email : null,
    // Titles are stored encrypted (see src/lib/encryption.ts).
    taskTitle: n.task ? decrypt(n.task.title) : null,
    announcementTitle: n.announcement ? decrypt(n.announcement.title) : null,
    createdAt: n.created_at,
    read: n.read_at != null,
  }));
}

// Tasks currently awaiting the user's action = tasks whose active step is
// assigned to them (individually) or to their department, excluding
// done/cancelled tasks. At most one step is 'active' per task, so counting the
// matching active steps counts the tasks.
export async function getTasksAwaitingActionCount(): Promise<number> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return 0;

  const { data: profile } = await supabase
    .from("profiles")
    .select("department_id")
    .eq("id", user.id)
    .maybeSingle();
  const deptId = profile?.department_id ?? null;

  const orFilter = deptId
    ? `profile_id.eq.${user.id},department_id.eq.${deptId}`
    : `profile_id.eq.${user.id}`;

  const { data } = await supabase
    .from("task_assignees")
    .select("id,task:tasks!inner(status)")
    .eq("status", "active")
    .or(orFilter);

  // Exclude active steps left on a cancelled/done task. Filtered in JS rather
  // than with an embedded PostgREST filter (whose alias semantics fail open).
  return (data ?? []).filter((r) => {
    const status = (r as unknown as { task: { status: string } | null }).task?.status;
    return status !== "done" && status !== "cancelled";
  }).length;
}
