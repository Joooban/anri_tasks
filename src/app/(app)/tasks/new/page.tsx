import { redirect } from "next/navigation";
import { getDepartments, getProfiles, getTaskTypes, getTaskTemplates } from "@/lib/queries";
import { getCurrentProfile } from "@/lib/get-current-profile";
import { getPreview } from "@/lib/get-preview";
import { TaskForm } from "@/components/tasks/task-form";
import { getFormsForDepartments } from "@/lib/form-queries";

export default async function NewTaskPage() {
  const current = await getCurrentProfile();
  if (!current) redirect("/login");
  if (current.profile.role === "employee") redirect("/tasks");

  const isPreviewing =
    (current.profile.role === "boss_boss" || current.profile.role === "supervisor") &&
    (await getPreview()) !== null;
  if (isPreviewing) redirect("/tasks");

  const [departments, allProfiles, taskTypes, templates] = await Promise.all([
    getDepartments(),
    getProfiles(),
    getTaskTypes(),
    getTaskTemplates(),
  ]);
  // Removed accounts (see 0028_user_deactivation.sql) shouldn't be pickable
  // for new work going forward — they stay in the app's history untouched.
  const profiles = allProfiles.filter((p) => !p.deactivated_at);
  // Every department's forms are loaded up front (a few hundred rows) so the
  // Related forms box can follow the assignee chain as it is edited.
  const forms = await getFormsForDepartments(departments.map((d) => d.id));

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">New Task</h1>
      <TaskForm
        departments={departments}
        profiles={profiles}
        taskTypes={taskTypes}
        forms={forms}
        creatorDepartmentId={current.profile.department_id}
        templates={templates}
        canManageAllTemplates={current.profile.role === "boss_boss" || current.profile.role === "supervisor"}
        currentUserId={current.profile.id}
      />
    </div>
  );
}
