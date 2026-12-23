import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/get-current-profile";
import { getRecurringSchedules, getTaskTemplates } from "@/lib/queries";
import { RecurringManager } from "@/components/tasks/recurring-manager";

export default async function RecurringTasksPage() {
  const current = await getCurrentProfile();
  if (!current) redirect("/login");
  if (current.profile.role === "employee") redirect("/tasks");

  const [schedules, templates] = await Promise.all([getRecurringSchedules(), getTaskTemplates()]);
  // Only templates with a title can recur (task titles can't be generated here).
  const titledTemplates = templates.filter((t) => t.title.trim()).map((t) => ({ id: t.id, name: t.name }));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">Recurring tasks</h1>
        <Link href="/tasks" className="text-sm text-zinc-500 underline hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-200">
          Back to tasks
        </Link>
      </div>
      <p className="text-sm text-zinc-500 dark:text-zinc-400">
        A new task is created automatically from the chosen template on the schedule you set (checked
        every morning, Philippine time). Deadlines aren&rsquo;t set automatically — add one on the task
        if needed.
      </p>
      <RecurringManager schedules={schedules} templates={titledTemplates} />
    </div>
  );
}
