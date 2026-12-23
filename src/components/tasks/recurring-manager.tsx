"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  createRecurringSchedule,
  setRecurringActive,
  deleteRecurringSchedule,
} from "@/app/(app)/tasks/actions";
import type { RecurringScheduleItem } from "@/lib/queries";

interface TemplateOption {
  id: string;
  name: string;
}

function everyLabel(freq: string, n: number): string {
  const unit = freq === "daily" ? "day" : freq === "weekly" ? "week" : "month";
  return n === 1 ? `Every ${unit}` : `Every ${n} ${unit}s`;
}

export function RecurringManager({
  schedules,
  templates,
}: {
  schedules: RecurringScheduleItem[];
  templates: TemplateOption[];
}) {
  const router = useRouter();
  const [templateId, setTemplateId] = useState("");
  const [frequency, setFrequency] = useState("weekly");
  const [intervalCount, setIntervalCount] = useState(1);
  const [startOn, setStartOn] = useState(() => new Date().toISOString().slice(0, 10));
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function create() {
    setError(null);
    startTransition(async () => {
      const res = await createRecurringSchedule({ templateId, frequency, intervalCount, startOn });
      if (res.error) setError(res.error);
      else {
        setTemplateId("");
        router.refresh();
      }
    });
  }

  function toggle(id: string, active: boolean) {
    startTransition(async () => {
      await setRecurringActive(id, active);
      router.refresh();
    });
  }

  function remove(id: string) {
    if (!window.confirm("Delete this recurring schedule?")) return;
    startTransition(async () => {
      await deleteRecurringSchedule(id);
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 rounded-xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">New recurring schedule</h2>
        {templates.length === 0 ? (
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            You need a template with a title first. Create one on the New Task page (Save current as
            template), then come back.
          </p>
        ) : (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex min-w-[12rem] flex-col gap-1">
                <label className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Template</label>
                <select
                  value={templateId}
                  onChange={(e) => setTemplateId(e.target.value)}
                  className="h-8 rounded-md border border-zinc-300 bg-white px-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                >
                  <option value="">— Pick a template —</option>
                  {templates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Repeat</label>
                <select
                  value={frequency}
                  onChange={(e) => setFrequency(e.target.value)}
                  className="h-8 rounded-md border border-zinc-300 bg-white px-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                >
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                  <option value="monthly">Monthly</option>
                </select>
              </div>
              <div className="flex w-24 flex-col gap-1">
                <label className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Every</label>
                <input
                  type="number"
                  min={1}
                  value={intervalCount}
                  onChange={(e) => setIntervalCount(Math.max(1, Number(e.target.value) || 1))}
                  className="h-8 rounded-md border border-zinc-300 bg-white px-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className="text-xs font-medium text-zinc-500 dark:text-zinc-400">Starting</label>
                <input
                  type="date"
                  value={startOn}
                  onChange={(e) => setStartOn(e.target.value)}
                  className="h-8 rounded-md border border-zinc-300 bg-white px-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
                />
              </div>
              <button
                type="button"
                onClick={create}
                disabled={pending || !templateId}
                className="h-8 rounded-md bg-brand px-3 text-xs font-medium text-white hover:bg-brand-hover disabled:opacity-60 dark:bg-brand dark:text-white"
              >
                Add schedule
              </button>
            </div>
            {error && <p className="text-xs text-red-600 dark:text-red-400">{error}</p>}
          </>
        )}
      </div>

      {schedules.length === 0 ? (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">No recurring schedules yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {schedules.map((s) => (
            <li
              key={s.id}
              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-zinc-200 bg-white p-3 text-sm dark:border-zinc-800 dark:bg-zinc-900"
            >
              <div className="min-w-0">
                <p className="truncate font-medium text-zinc-900 dark:text-zinc-50">{s.templateName}</p>
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  {everyLabel(s.frequency, s.intervalCount)} · next: {s.nextRunOn}
                  {!s.active && " · paused"}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggle(s.id, !s.active)}
                  disabled={pending}
                  className="rounded-md border border-zinc-300 px-2 py-1 text-xs font-medium text-zinc-600 hover:bg-zinc-100 disabled:opacity-60 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
                >
                  {s.active ? "Pause" : "Resume"}
                </button>
                <button
                  type="button"
                  onClick={() => remove(s.id)}
                  disabled={pending}
                  className="rounded-md px-2 py-1 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-60 dark:text-red-400 dark:hover:bg-red-950/40"
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
