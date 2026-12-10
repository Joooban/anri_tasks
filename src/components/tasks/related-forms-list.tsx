import { DepartmentFormsList } from "@/components/forms/department-forms-list";
import type { DepartmentForms } from "@/lib/form-queries";

// One collapsed group per department. Shared by the task page (server) and the
// New Task form (client), so it holds no hooks and no server-only imports.
export function RelatedFormsList({ departments }: { departments: DepartmentForms[] }) {
  return (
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
  );
}
