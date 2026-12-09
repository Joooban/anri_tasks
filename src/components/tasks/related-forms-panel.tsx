import { Card, CardTitle } from "@/components/ui/card";
import { DepartmentFormsList } from "@/components/forms/department-forms-list";
import { getFormsForDepartments, getInvolvedDepartmentIds } from "@/lib/form-queries";

export async function RelatedFormsPanel({
  creatorDepartmentId,
  assignees,
}: {
  creatorDepartmentId: string | null;
  assignees: { department_id: string | null; profile_id: string | null }[];
}) {
  const departmentIds = await getInvolvedDepartmentIds(creatorDepartmentId, assignees);
  const departments = await getFormsForDepartments(departmentIds);
  if (departments.length === 0) return null;

  return (
    <Card>
      <CardTitle className="mb-1">Related forms</CardTitle>
      <p className="mb-3 text-sm text-zinc-500 dark:text-zinc-400">
        Forms from the departments involved in this task.
      </p>
      <div className="flex flex-col gap-2">
        {departments.map((dept) => (
          <details
            key={dept.departmentId}
            className="rounded-lg border border-zinc-200 dark:border-zinc-700"
          >
            <summary className="cursor-pointer select-none px-3 py-2 text-sm font-medium text-zinc-900 dark:text-zinc-50">
              {dept.departmentName}{" "}
              <span className="font-normal text-zinc-500 dark:text-zinc-400">
                ({dept.total} {dept.total === 1 ? "form" : "forms"})
              </span>
            </summary>
            <div className="px-3 pb-3">
              <DepartmentFormsList data={dept} canManage={false} />
            </div>
          </details>
        ))}
      </div>
    </Card>
  );
}
