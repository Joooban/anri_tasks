import { createClient } from "@/lib/supabase/server";
import { parseFormFilename } from "@/lib/form-codes";

export type FormItem = {
  id: string;
  fileName: string;
  title: string;
  referenceCode: string | null;
  processGroup: string | null;
};

export type DepartmentForms = {
  departmentId: string;
  departmentName: string;
  groups: { processGroup: string | null; forms: FormItem[] }[];
  total: number;
};

type FormRow = {
  id: string;
  file_name: string;
  department_id: string;
  reference_code: string | null;
  process_group: string | null;
  department: { name: string; sort_order: number } | null;
};

function compareNullsLast(a: string | null, b: string | null): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  return a < b ? -1 : 1;
}

export async function getFormsForDepartments(departmentIds: string[]): Promise<DepartmentForms[]> {
  const ids = [...new Set(departmentIds)];
  if (ids.length === 0) return [];

  const supabase = await createClient();
  // PostgREST caps a response at 1000 rows, so page through the table.
  const rows: FormRow[] = [];
  for (let from = 0; ; from += 1000) {
    const { data } = await supabase
      .from("document_templates")
      .select("id,file_name,department_id,reference_code,process_group,department:departments(name,sort_order)")
      .in("department_id", ids)
      .order("id")
      .range(from, from + 999);
    const page = (data ?? []) as unknown as FormRow[];
    rows.push(...page);
    if (page.length < 1000) break;
  }
  const byDept = new Map<string, { name: string; sortOrder: number; rows: FormRow[] }>();
  for (const row of rows) {
    if (!row.department) continue;
    let entry = byDept.get(row.department_id);
    if (!entry) {
      entry = { name: row.department.name, sortOrder: row.department.sort_order, rows: [] };
      byDept.set(row.department_id, entry);
    }
    entry.rows.push(row);
  }

  return [...byDept.entries()]
    .sort(([, a], [, b]) => a.sortOrder - b.sortOrder)
    .map(([departmentId, entry]) => {
      const sorted = [...entry.rows].sort(
        (a, b) => compareNullsLast(a.reference_code, b.reference_code) || a.file_name.localeCompare(b.file_name),
      );
      const groups = new Map<string | null, FormItem[]>();
      for (const row of sorted) {
        const item: FormItem = {
          id: row.id,
          fileName: row.file_name,
          title: parseFormFilename(row.file_name).title,
          referenceCode: row.reference_code,
          processGroup: row.process_group,
        };
        const list = groups.get(row.process_group);
        if (list) list.push(item);
        else groups.set(row.process_group, [item]);
      }
      const orderedGroups = [...groups.entries()]
        .sort(([a], [b]) => (a === null ? -1 : b === null ? 1 : a.localeCompare(b)))
        .map(([processGroup, forms]) => ({ processGroup, forms }));
      return {
        departmentId,
        departmentName: entry.name,
        groups: orderedGroups,
        total: entry.rows.length,
      };
    });
}

// The departments a task touches: the creator's, each assignee's, and (for
// individual assignees) the department of the assigned person.
export async function getInvolvedDepartmentIds(
  creatorDepartmentId: string | null,
  assignees: { department_id: string | null; profile_id: string | null }[],
): Promise<string[]> {
  const ids = new Set<string>();
  if (creatorDepartmentId) ids.add(creatorDepartmentId);
  for (const a of assignees) if (a.department_id) ids.add(a.department_id);

  const profileIds = [...new Set(assignees.map((a) => a.profile_id).filter((id): id is string => !!id))];
  if (profileIds.length > 0) {
    const supabase = await createClient();
    const { data } = await supabase.from("profiles").select("department_id").in("id", profileIds);
    for (const p of data ?? []) if (p.department_id) ids.add(p.department_id);
  }
  return [...ids];
}
