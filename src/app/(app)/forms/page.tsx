import Link from "next/link";
import clsx from "clsx";
import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/get-current-profile";
import { getMyPermissions } from "@/lib/get-permissions";
import { getDepartments } from "@/lib/queries";
import { getFormsForDepartments } from "@/lib/form-queries";
import { DepartmentFormsList } from "@/components/forms/department-forms-list";
import { EmptyState } from "@/components/ui/card";

export default async function FormsPage({
  searchParams,
}: {
  searchParams: Promise<{ dept?: string }>;
}) {
  const { dept } = await searchParams;
  const current = await getCurrentProfile();
  if (!current) redirect("/login");
  const { profile } = current;
  const permissions = await getMyPermissions();
  const canManage = permissions.has("manage_document_templates");
  // Anyone who can manage forms (upload/delete on any department) must see every department.\n  const seesAllDepartments =\n    canManage || profile.role === "boss_boss" || profile.role === "supervisor";

  let body: React.ReactNode;
  let picker: React.ReactNode = null;

  if (seesAllDepartments) {
    const departments = await getDepartments();
    const all = await getFormsForDepartments(departments.map((d) => d.id));
    const slugById = new Map(departments.map((d) => [d.id, d.slug]));
    const selected =
      all.find((d) => slugById.get(d.departmentId) === dept) ??
      all.find((d) => d.departmentId === profile.department_id) ??
      all[0];

    if (!selected) {
      body = <EmptyState>No forms have been added yet.</EmptyState>;
    } else {
      picker = (
        <nav aria-label="Department" className="flex flex-wrap gap-2">
          {all.map((d) => (
            <Link
              key={d.departmentId}
              href={`/forms?dept=${slugById.get(d.departmentId)}`}
              className={clsx(
                "rounded-full border px-3 py-1.5 text-sm font-medium",
                d.departmentId === selected.departmentId
                  ? "border-brand bg-brand text-white"
                  : "border-zinc-300 text-zinc-700 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800",
              )}
            >
              {d.departmentName}
              <span className="ml-1.5 text-xs opacity-75">{d.total}</span>
            </Link>
          ))}
        </nav>
      );
      body = <DepartmentFormsList data={selected} canManage={canManage} />;
    }
  } else if (!profile.department_id) {
    body = <EmptyState>You&apos;re not assigned to a department yet.</EmptyState>;
  } else {
    const [mine] = await getFormsForDepartments([profile.department_id]);
    body = mine ? (
      <DepartmentFormsList data={mine} canManage={canManage} />
    ) : (
      <EmptyState>Your department has no forms yet.</EmptyState>
    );
  }

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-50">Forms</h1>
      {picker}
      {body}
    </div>
  );
}
