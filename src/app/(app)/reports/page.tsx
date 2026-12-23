import { redirect } from "next/navigation";
import { getCurrentProfile } from "@/lib/get-current-profile";
import {
  getOpenWorkload,
  getCompletionOverview,
  getDeptStepDurations,
} from "@/lib/reports-queries";
import { Card, CardTitle, EmptyState } from "@/components/ui/card";

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <p className="text-2xl font-semibold text-zinc-900 dark:text-zinc-50">{value}</p>
      <p className="text-xs text-zinc-500 dark:text-zinc-400">{label}</p>
    </div>
  );
}

export default async function ReportsPage() {
  const current = await getCurrentProfile();
  if (!current) redirect("/login");
  if (current.profile.role !== "boss_boss" && current.profile.role !== "supervisor") {
    redirect("/dashboard");
  }

  const [workload, overview, durations] = await Promise.all([
    getOpenWorkload(),
    getCompletionOverview(),
    getDeptStepDurations(),
  ]);

  return (
    <div className="flex flex-col gap-5">
      <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">Reports</h1>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Stat label="Tasks completed" value={String(overview.completed)} />
        <Stat label="Open tasks" value={String(overview.open)} />
        <Stat label="Overdue" value={String(overview.overdue)} />
        <Stat
          label="Avg. time to complete"
          value={overview.avgDays === null ? "—" : `${overview.avgDays} days`}
        />
      </div>

      <Card>
        <CardTitle className="mb-3">Open workload (active tasks per assignee)</CardTitle>
        {workload.length === 0 ? (
          <EmptyState>
            <p>No open tasks right now.</p>
          </EmptyState>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {workload.map((w) => (
              <li key={w.name} className="flex items-center justify-between gap-3 text-sm">
                <span className="truncate text-zinc-700 dark:text-zinc-300">{w.name}</span>
                <span className="shrink-0 rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-semibold text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
                  {w.count}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <CardTitle className="mb-1">Slowest departments (avg. time to finish a step)</CardTitle>
        <p className="mb-3 text-xs text-zinc-500 dark:text-zinc-400">
          Average time from when a step reaches a department until they complete it, across all
          finished steps. Higher = more of a bottleneck.
        </p>
        {durations.length === 0 ? (
          <EmptyState>
            <p>Not enough completed steps yet.</p>
          </EmptyState>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {durations.map((d) => (
              <li key={d.name} className="flex items-center justify-between gap-3 text-sm">
                <span className="truncate text-zinc-700 dark:text-zinc-300">{d.name}</span>
                <span className="shrink-0 text-xs text-zinc-500 dark:text-zinc-400">
                  {d.avgDays} days avg · {d.steps} step{d.steps === 1 ? "" : "s"}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
