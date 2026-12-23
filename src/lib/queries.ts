import { createClient } from "@/lib/supabase/server";
import { decrypt, decryptNullable } from "@/lib/encryption";
import { personDisplayName } from "@/components/ui/person-label";
import type { Department, Profile, Role, TaskStatus, TaskType } from "@/lib/types";
import type { TaskListItem } from "@/components/tasks/task-card";

const TASK_LIST_SELECT = `
  *,
  task_type:task_types(name,color),
  creator_department:departments(name),
  task_assignees(step_order,status,department:departments(name),profile:profiles!task_assignees_profile_id_fkey(full_name,email,nickname,department:departments(name)))
`;

export async function getTaskList(options?: {
  status?: string;
  departmentId?: string | null;
  q?: string;
  mine?: "created" | "awaiting";
}): Promise<TaskListItem[]> {
  const supabase = await createClient();

  // "My tasks" views need the caller's id (and department for "awaiting").
  let userId: string | null = null;
  let myDept: string | null = null;
  if (options?.mine) {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    userId = user?.id ?? null;
    if (userId) {
      const { data: p } = await supabase.from("profiles").select("department_id").eq("id", userId).maybeSingle();
      myDept = p?.department_id ?? null;
    }
  }

  let query = supabase
    .from("tasks")
    .select(TASK_LIST_SELECT)
    .order("created_at", { ascending: false });

  if (options?.status) query = query.eq("status", options.status);
  if (options?.departmentId) query = query.eq("creator_department_id", options.departmentId);

  if (options?.mine === "created" && userId) {
    query = query.eq("created_by", userId);
  } else if (options?.mine === "awaiting" && userId) {
    // Tasks whose current active step is assigned to me or my department.
    const orFilter = myDept
      ? `profile_id.eq.${userId},department_id.eq.${myDept}`
      : `profile_id.eq.${userId}`;
    const { data: steps } = await supabase
      .from("task_assignees")
      .select("task_id")
      .eq("status", "active")
      .or(orFilter);
    const ids = Array.from(
      new Set((steps ?? []).map((s) => s.task_id).filter((id): id is string => id !== null))
    );
    if (ids.length === 0) return [];
    query = query.in("id", ids);
  }

  const { data } = await query;
  if (!data) return [];

  const items = data.map((row) => {
    const assignees = (row.task_assignees ?? []) as Array<{
      step_order: number;
      status: string;
      department: { name: string } | null;
      profile: { full_name: string | null; email: string; nickname: string | null; department: { name: string } | null } | null;
    }>;
    const active = assignees
      .sort((a, b) => a.step_order - b.step_order)
      .find((a) => a.status === "active" || a.status === "pending_approval");

    const activeAssigneeName = active
      ? (active.department?.name ?? (active.profile ? personDisplayName(active.profile) : null))
      : null;
    // Only individual assignees get a department tag here — a department
    // assignee's name already IS the department.
    const activeAssigneeDept = active && !active.department ? active.profile?.department?.name : null;
    const active_assignee_label = activeAssigneeName
      ? activeAssigneeDept
        ? `${activeAssigneeName} · ${activeAssigneeDept}`
        : activeAssigneeName
      : null;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rest: Record<string, unknown> = { ...(row as any) };
    delete rest.task_assignees;
    rest.title = decrypt(rest.title as string);
    rest.description = decryptNullable(rest.description as string | null);
    return { ...rest, active_assignee_label } as unknown as TaskListItem;
  });

  // Text search runs after decryption (titles/descriptions are encrypted at
  // rest, so a SQL ILIKE can't see them). Matches title, reference number, or
  // description, case-insensitively.
  const needle = options?.q?.trim().toLowerCase();
  if (!needle) return items;
  return items.filter((t) => {
    const ref = (t as unknown as { reference_number?: string | null }).reference_number ?? "";
    return (
      (t.title ?? "").toLowerCase().includes(needle) ||
      ref.toLowerCase().includes(needle) ||
      (t.description ?? "").toLowerCase().includes(needle)
    );
  });
}

export async function getDepartments(): Promise<Department[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("departments").select("*").order("sort_order");
  return data ?? [];
}

export async function getFullAccountDepartments(): Promise<Department[]> {
  const departments = await getDepartments();
  return departments.filter((d) => d.has_account);
}

export async function getProfiles(): Promise<Profile[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("*").order("full_name");
  // role is a plain `text` column (CHECK-constrained, not a native enum),
  // so the generated type is just `string` — narrowed to the real Role
  // union every consumer expects.
  return (data ?? []).map((p) => ({ ...p, role: p.role as Role }));
}

export async function getTaskTypes(): Promise<TaskType[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("task_types").select("*").order("name");
  return data ?? [];
}

export interface NamedRef {
  full_name: string | null;
  email: string;
  nickname: string | null;
  department: { name: string } | null;
}

export interface TaskDetailAssignee {
  id: string;
  step_order: number;
  assignee_type: "department" | "individual";
  department_id: string | null;
  profile_id: string | null;
  status: string;
  requires_confirmation: boolean;
  started_at: string | null;
  completed_at: string | null;
  notes: string | null;
  department: { name: string } | null;
  profile: NamedRef | null;
  completed_by_profile: NamedRef | null;
}

export async function getTaskDetail(id: string) {
  const supabase = await createClient();

  const [{ data: task }, { data: assignees }, { data: visibility }, { data: attachments }, { data: comments }, { data: auditLog }] =
    await Promise.all([
      supabase
        .from("tasks")
        .select(
          "*, task_type:task_types(name,color), creator_department:departments(name), creator:profiles(full_name,email,nickname,department:departments(name))"
        )
        .eq("id", id)
        .maybeSingle(),
      supabase
        .from("task_assignees")
        .select(
          "*, department:departments(name), profile:profiles!task_assignees_profile_id_fkey(full_name,email,nickname,department:departments(name)), completed_by_profile:profiles!task_assignees_completed_by_fkey(full_name,email,nickname,department:departments(name))"
        )
        .eq("task_id", id)
        .order("step_order"),
      supabase
        .from("task_visibility")
        .select("*, department:departments(name), profile:profiles(full_name,email,nickname,department:departments(name))")
        .eq("task_id", id),
      supabase
        .from("task_attachments")
        .select("*, uploader:profiles(full_name,email,nickname,department:departments(name))")
        .eq("task_id", id)
        .order("created_at"),
      supabase
        .from("task_comments")
        .select("*, author:profiles(full_name,email,nickname,department:departments(name))")
        .eq("task_id", id)
        .order("created_at"),
      supabase
        .from("audit_log")
        .select("*, actor:profiles(full_name,email,nickname,department:departments(name))")
        .eq("task_id", id)
        .order("created_at"),
    ]);

  if (!task) return null;

  return {
    // status is a plain `text` column at the DB level (CHECK-constrained,
    // not a native Postgres enum), so the generated type is just `string`
    // — narrowed here since every consumer expects the real TaskStatus union.
    task: {
      ...task,
      title: decrypt(task.title),
      description: decryptNullable(task.description),
      status: task.status as TaskStatus,
    },
    assignees: (assignees ?? []) as unknown as TaskDetailAssignee[],
    visibility: visibility ?? [],
    attachments: attachments ?? [],
    comments: (comments ?? []).map((c) => ({ ...c, body: decrypt(c.body) })),
    auditLog: auditLog ?? [],
  };
}

export async function getTaskMentionables(taskId: string): Promise<{ id: string; name: string }[]> {
  const supabase = await createClient();
  const { data } = await supabase.rpc("get_task_mentionables", { p_task_id: taskId });
  return (data ?? []) as { id: string; name: string }[];
}

export interface TaskTemplate {
  id: string;
  name: string;
  title: string;
  description: string;
  task_type_id: string | null;
  chain: { assignee_type: "department" | "individual"; department_id: string | null; profile_id: string | null; requires_confirmation: boolean }[];
  visibility: { department_id: string | null; profile_id: string | null }[];
  is_personal: boolean;
  created_by: string;
}

export async function getTaskTemplates(): Promise<TaskTemplate[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("task_templates")
    .select("id,name,title,description,task_type_id,chain,visibility,is_personal,created_by")
    .order("name");
  return (data ?? []).map((t) => ({
    id: t.id,
    name: t.name,
    title: t.title ? decrypt(t.title) : "",
    description: t.description ? decrypt(t.description) : "",
    task_type_id: t.task_type_id,
    chain: (t.chain as TaskTemplate["chain"]) ?? [],
    visibility: (t.visibility as TaskTemplate["visibility"]) ?? [],
    is_personal: t.is_personal,
    created_by: t.created_by,
  }));
}

export interface RecurringScheduleItem {
  id: string;
  templateId: string;
  templateName: string;
  frequency: string;
  intervalCount: number;
  nextRunOn: string;
  active: boolean;
  lastCreatedAt: string | null;
  createdBy: string;
}

export async function getRecurringSchedules(): Promise<RecurringScheduleItem[]> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("recurring_task_schedules")
    .select("id,template_id,frequency,interval_count,next_run_on,active,last_created_at,created_by,template:task_templates(name)")
    .order("next_run_on");
  return (data ?? []).map((r) => ({
    id: r.id,
    templateId: r.template_id,
    templateName: (r.template as unknown as { name: string } | null)?.name ?? "(deleted template)",
    frequency: r.frequency,
    intervalCount: r.interval_count,
    nextRunOn: r.next_run_on,
    active: r.active,
    lastCreatedAt: r.last_created_at,
    createdBy: r.created_by,
  }));
}
