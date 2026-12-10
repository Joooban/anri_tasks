"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { Card, CardTitle } from "@/components/ui/card";
import { deleteForm } from "@/app/(app)/forms/actions";
import type { DepartmentForms } from "@/lib/form-queries";

export function DepartmentFormsList({ data, canManage }: { data: DepartmentForms; canManage: boolean }) {
  const [deleting, startDelete] = useTransition();
  const router = useRouter();

  function handleDelete(id: string) {
    if (!window.confirm("Delete this template? This can't be undone.")) return;
    startDelete(async () => {
      const result = await deleteForm(id);
      if (result.error) {
        window.alert(result.error);
        return;
      }
      router.refresh();
    });
  }

  return (
    <Card>
      <CardTitle className="mb-1 text-base">{data.departmentName}</CardTitle>
      <p className="mb-4 text-sm text-zinc-500 dark:text-zinc-400">
        {data.total} {data.total === 1 ? "form" : "forms"}. Click a form to download it.
      </p>
      <div className="flex flex-col gap-6">
        {data.groups.map((group) => (
          <section key={group.processGroup ?? "__general"}>
            <h3 className="mb-2 border-b border-zinc-200 pb-1 text-sm font-semibold text-zinc-900 dark:border-zinc-700 dark:text-zinc-50">
              {group.processGroup ?? "General"}
            </h3>
            <ul className="flex flex-col">
              {group.forms.map((form) => (
                <li
                  key={form.id}
                  className="flex items-center justify-between gap-3 rounded-lg px-2 py-2 hover:bg-zinc-50 dark:hover:bg-zinc-800/50"
                >
                  <a
                    href={`/forms/${form.id}`}
                    className="min-w-0 flex-1 text-sm font-medium text-blue-700 underline decoration-blue-300 underline-offset-2 hover:decoration-blue-700 dark:text-blue-400 dark:decoration-blue-800"
                  >
                    {form.title}
                    {form.referenceCode && (
                      <span className="ml-2 text-xs font-normal text-zinc-500 no-underline dark:text-zinc-400">
                        {form.referenceCode}
                      </span>
                    )}
                  </a>
                  {canManage && (
                    <button
                      onClick={() => handleDelete(form.id)}
                      disabled={deleting}
                      className="shrink-0 text-xs font-medium text-red-500 hover:text-red-700 disabled:opacity-60 dark:text-red-400 dark:hover:text-red-300"
                    >
                      Delete
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Card>
  );
}
