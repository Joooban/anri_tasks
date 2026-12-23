import { createServiceRoleClient } from "@/lib/supabase/service-role";

// Company-wide analytics for management. Uses the service-role client (like the
// Activity Log) for a full-company view; the /reports page gates access to
// supervisors/President. No task titles are read — only counts and timestamps —
// so nothing encrypted is involved.

export interface WorkloadRow {
  name: string;
  count: number;
}

// Who currently has the most open work: count of active steps per assignee
// (department, or the individual) on tasks that aren't done/cancelled.
export async function getOpenWorkload(): Promise<WorkloadRow[]> {
  const sr = createServiceRoleClient();
  const { data } = await sr
    .from("task_assignees")
    .select(
      "assignee_type,department:departments(name),profile:profiles!task_assignees_profile_id_fkey(full_name,nickname,email),task:tasks!inner(status)"
    )
    .eq("status", "active");

  const map = new Map<string, number>();
  for (const r of (data ?? []) as unknown as Array<{
    assignee_type: string;
    department: { name: string } | null;
    profile: { full_name: string | null; nickname: string | null; email: string } | null;
    task: { status: string } | null;
  }>) {
    // Exclude active steps that linger on a cancelled/done task. Filtered in JS
    // (not via an embedded PostgREST filter, whose alias semantics are easy to
    // get subtly wrong and fail open).
    if (!r.task || r.task.status === "done" || r.task.status === "cancelled") continue;
    const name =
      r.assignee_type === "department"
        ? r.department?.name ?? "—"
        : r.profile
          ? r.profile.nickname || r.profile.full_name || r.profile.email
          : "—";
    map.set(name, (map.get(name) ?? 0) + 1);
  }
  return [...map.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
}

export interface CompletionOverview {
  completed: number;
  open: number;
  overdue: number;
  avgDays: number | null;
}

export async function getCompletionOverview(): Promise<CompletionOverview> {
  const sr = createServiceRoleClient();
  const nowIso = new Date().toISOString();
  const [{ data: done }, { count: open }, { count: overdue }] = await Promise.all([
    sr.from("tasks").select("created_at,updated_at").eq("status", "done"),
    sr.from("tasks").select("id", { count: "exact", head: true }).not("status", "in", "(done,cancelled)"),
    sr
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .not("status", "in", "(done,cancelled)")
      .lt("deadline", nowIso),
  ]);

  let avgDays: number | null = null;
  if (done && done.length > 0) {
    const totalMs = done.reduce(
      (s, t) => s + (new Date(t.updated_at).getTime() - new Date(t.created_at).getTime()),
      0
    );
    avgDays = Math.round((totalMs / done.length / 86_400_000) * 10) / 10;
  }
  return { completed: done?.length ?? 0, open: open ?? 0, overdue: overdue ?? 0, avgDays };
}

export interface DeptDuration {
  name: string;
  avgDays: number;
  steps: number;
}

// Which departments take longest to complete their steps (started → completed),
// across all completed steps. Individual steps count under the person's
// department. Surfaces bottleneck departments.
export async function getDeptStepDurations(): Promise<DeptDuration[]> {
  const sr = createServiceRoleClient();
  const { data } = await sr
    .from("task_assignees")
    .select(
      "started_at,completed_at,assignee_type,department:departments(name),profile:profiles!task_assignees_profile_id_fkey(department:departments(name))"
    )
    .not("completed_at", "is", null)
    .not("started_at", "is", null);

  const map = new Map<string, { total: number; n: number }>();
  for (const r of (data ?? []) as unknown as Array<{
    started_at: string;
    completed_at: string;
    assignee_type: string;
    department: { name: string } | null;
    profile: { department: { name: string } | null } | null;
  }>) {
    const dept = r.assignee_type === "department" ? r.department?.name : r.profile?.department?.name;
    if (!dept) continue;
    const ms = new Date(r.completed_at).getTime() - new Date(r.started_at).getTime();
    if (ms < 0) continue;
    const e = map.get(dept) ?? { total: 0, n: 0 };
    e.total += ms;
    e.n += 1;
    map.set(dept, e);
  }
  return [...map.entries()]
    .map(([name, { total, n }]) => ({ name, avgDays: Math.round((total / n / 86_400_000) * 10) / 10, steps: n }))
    .sort((a, b) => b.avgDays - a.avgDays);
}
