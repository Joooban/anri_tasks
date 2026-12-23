import Link from "next/link";
import { getTaskList, getFullAccountDepartments } from "@/lib/queries";
import { getCurrentProfile } from "@/lib/get-current-profile";
import { getPreview } from "@/lib/get-preview";
import { TaskCard } from "@/components/tasks/task-card";
import { EmptyState } from "@/components/ui/card";
import { TASK_STATUS_LABELS, type TaskStatus } from "@/lib/types";
import clsx from "clsx";

const STATUS_FILTERS: (TaskStatus | "all")[] = [
  "all",
  "to_do",
  "in_progress",
  "pending_approval",
  "blocked",
  "done",
  "cancelled",
];

export default async function TasksPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string; department?: string; q?: string; mine?: string }>;
}) {
  const { status, department, q, mine } = await searchParams;
  const mineView = mine === "created" || mine === "awaiting" ? mine : undefined;
  const current = await getCurrentProfile();
  const preview =
    current?.profile.role === "boss_boss" || current?.profile.role === "supervisor"
      ? await getPreview()
      : null;

  const departments = await getFullAccountDepartments();

  const tasks = await getTaskList({
    status: status && status !== "all" ? status : undefined,
    // The department filter picked from the dropdown below takes priority
    // over the preview department — while previewing, RLS doesn't narrow
    // anything on its own (see comment below), so without an explicit
    // choice it falls back to the department being previewed.
    departmentId: department || preview?.departmentId,
    q,
    mine: mineView,
  });
  const canCreate = current?.profile.role !== "employee" && !preview;

  // Export link carries the current filters so the CSV matches what's shown.
  const exportParams = new URLSearchParams();
  if (status) exportParams.set("status", status);
  if (department) exportParams.set("department", department);
  if (q) exportParams.set("q", q);
  if (mineView) exportParams.set("mine", mineView);
  const exportHref = `/tasks/export${exportParams.toString() ? `?${exportParams}` : ""}`;

  const QUICK_VIEWS: { key: string | undefined; label: string }[] = [
    { key: undefined, label: "All tasks" },
    { key: "awaiting", label: "Awaiting me" },
    { key: "created", label: "Created by me" },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-semibold text-zinc-900 dark:text-zinc-50">Tasks</h1>
        {canCreate && (
          <div className="flex items-center gap-2">
            <Link
              href="/tasks/recurring"
              className="rounded-lg border border-zinc-300 px-3 py-1.5 text-sm font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
            >
              Recurring
            </Link>
            <Link
              href="/tasks/new"
              className="rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-hover dark:bg-brand dark:text-white dark:hover:bg-brand-hover"
            >
              + New Task
            </Link>
          </div>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {QUICK_VIEWS.map((v) => (
          <Link
            key={v.label}
            href={{
              pathname: "/tasks",
              query: {
                ...(v.key ? { mine: v.key } : {}),
                ...(status ? { status } : {}),
                ...(department ? { department } : {}),
                ...(q ? { q } : {}),
              },
            }}
            className={clsx(
              "rounded-full px-3 py-1 text-xs font-semibold",
              (mineView ?? "") === (v.key ?? "")
                ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-900"
                : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
            )}
          >
            {v.label}
          </Link>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-1.5">
          {STATUS_FILTERS.map((s) => (
            <Link
              key={s}
              href={{
                pathname: "/tasks",
                query: {
                  ...(s !== "all" ? { status: s } : {}),
                  ...(department ? { department } : {}),
                  ...(q ? { q } : {}),
                  ...(mineView ? { mine: mineView } : {}),
                },
              }}
              className={clsx(
                "rounded-full px-3 py-1 text-xs font-medium",
                (status ?? "all") === s
                  ? "bg-brand text-white dark:bg-brand dark:text-white"
                  : "bg-zinc-100 text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
              )}
            >
              {s === "all" ? "All" : TASK_STATUS_LABELS[s]}
            </Link>
          ))}
        </div>

        <form className="flex flex-wrap items-center gap-1.5">
          {status && <input type="hidden" name="status" value={status} />}
          {mineView && <input type="hidden" name="mine" value={mineView} />}
          <input
            type="search"
            name="q"
            defaultValue={q ?? ""}
            placeholder="Search title or ANRI-TASK-…"
            aria-label="Search tasks"
            className="h-7 w-48 rounded-md border border-zinc-300 bg-white px-2 text-xs dark:border-zinc-700 dark:bg-zinc-900"
          />
          <select
            name="department"
            defaultValue={department ?? ""}
            className="h-7 rounded-md border border-zinc-300 bg-white px-2 text-xs dark:border-zinc-700 dark:bg-zinc-900"
          >
            <option value="">All departments</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
          <button
            type="submit"
            className="h-7 rounded-md bg-zinc-100 px-2.5 text-xs font-medium text-zinc-600 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700"
          >
            Filter
          </button>
        </form>

        {/* Plain <a> (not <Link>) so the browser performs a full navigation
            to the route handler and downloads the file. */}
        <a
          href={exportHref}
          className="ml-auto flex h-7 items-center gap-1 rounded-md border border-zinc-300 px-2.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
          title="Download the tasks shown as a CSV spreadsheet"
        >
          <svg viewBox="0 0 16 16" fill="none" className="h-3.5 w-3.5" aria-hidden="true">
            <path d="M8 2v8m0 0 3-3m-3 3L5 7M3 13h10" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          Export CSV
        </a>
      </div>

      {q && (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          {tasks.length} result{tasks.length === 1 ? "" : "s"} for &ldquo;{q}&rdquo; ·{" "}
          <Link
            href={{ pathname: "/tasks", query: { ...(status ? { status } : {}), ...(department ? { department } : {}), ...(mineView ? { mine: mineView } : {}) } }}
            className="underline hover:text-zinc-700 dark:hover:text-zinc-200"
          >
            Clear search
          </Link>
        </p>
      )}

      {tasks.length === 0 ? (
        <EmptyState>
          <p>{q ? "No tasks match your search." : "No tasks here yet."}</p>
          {canCreate && (
            <Link href="/tasks/new" className="text-zinc-900 underline dark:text-zinc-50">
              Create the first one
            </Link>
          )}
        </EmptyState>
      ) : (
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {tasks.map((task) => (
            <TaskCard key={task.id} task={task} />
          ))}
        </div>
      )}
    </div>
  );
}
