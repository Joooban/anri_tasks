import { Card, CardTitle } from "@/components/ui/card";
import { RelatedFormsList } from "@/components/tasks/related-forms-list";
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
      <RelatedFormsList departments={departments} />
    </Card>
  );
}
