"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  createTask,
  saveTaskTemplate,
  deleteTaskTemplate,
  type CreateTaskState,
} from "@/app/(app)/tasks/actions";
import { AssigneeChainEditor, newStep, type ChainStep } from "@/components/tasks/assignee-chain-editor";
import { VisibilityPicker, type VisibilityEntry } from "@/components/tasks/visibility-picker";
import { LocalDateTimeField } from "@/components/ui/local-datetime-field";
import { RelatedFormsList } from "@/components/tasks/related-forms-list";
import { personDisplayName } from "@/components/ui/person-label";
import type { DepartmentForms } from "@/lib/form-queries";
import type { TaskTemplate } from "@/lib/queries";
import type { Department, Profile, TaskType } from "@/lib/types";

const initialState: CreateTaskState = { error: null };

export function TaskForm({
  departments,
  profiles,
  taskTypes,
  forms,
  creatorDepartmentId,
  templates,
  canManageAllTemplates,
  currentUserId,
}: {
  departments: Department[];
  profiles: Profile[];
  taskTypes: TaskType[];
  forms: DepartmentForms[];
  creatorDepartmentId: string | null;
  templates: TaskTemplate[];
  canManageAllTemplates: boolean;
  currentUserId: string;
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(createTask, initialState);
  const [chain, setChain] = useState<ChainStep[]>([newStep()]);
  const [visibility, setVisibility] = useState<VisibilityEntry[]>([]);

  // Controlled so a template can populate them.
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [taskTypeId, setTaskTypeId] = useState("");
  const [isPersonal, setIsPersonal] = useState(false);

  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [templateMsg, setTemplateMsg] = useState<string | null>(null);
  const [savingTemplate, startTemplate] = useTransition();
  const selectedTemplate = templates.find((t) => t.id === selectedTemplateId);

  function applyTemplate(id: string) {
    setSelectedTemplateId(id);
    setTemplateMsg(null);
    const t = templates.find((x) => x.id === id);
    if (!t) return;
    setTitle(t.title);
    setDescription(t.description);
    setTaskTypeId(t.task_type_id ?? "");
    setIsPersonal(t.is_personal);
    setChain(
      t.chain.length
        ? t.chain.map((s) => ({
            key: crypto.randomUUID(),
            assignee_type: s.assignee_type,
            department_id: s.department_id,
            profile_id: s.profile_id,
            requires_confirmation: s.requires_confirmation,
          }))
        : [newStep()]
    );
    setVisibility(
      t.visibility.map((v) => {
        const label = v.department_id
          ? departments.find((d) => d.id === v.department_id)?.name ?? "Department"
          : (() => {
              const p = profiles.find((pr) => pr.id === v.profile_id);
              return p ? personDisplayName(p) : "Person";
            })();
        return { key: crypto.randomUUID(), department_id: v.department_id, profile_id: v.profile_id, label };
      })
    );
  }

  function handleSaveTemplate() {
    const name = window.prompt("Save this task setup as a reusable template. Name it:");
    if (name === null) return;
    startTemplate(async () => {
      const res = await saveTaskTemplate({
        name,
        title,
        description,
        taskTypeId: taskTypeId || null,
        chain: chain.map(({ assignee_type, department_id, profile_id, requires_confirmation }) => ({
          assignee_type,
          department_id,
          profile_id,
          requires_confirmation,
        })),
        visibility: visibility.map(({ department_id, profile_id }) => ({ department_id, profile_id })),
        isPersonal,
      });
      setTemplateMsg(res.error ?? "Template saved.");
      if (!res.error) router.refresh();
    });
  }

  function handleDeleteTemplate() {
    if (!selectedTemplateId) return;
    if (!window.confirm("Delete this template? This can't be undone.")) return;
    startTemplate(async () => {
      const res = await deleteTaskTemplate(selectedTemplateId);
      if (res.error) {
        setTemplateMsg(res.error);
        return;
      }
      setSelectedTemplateId("");
      setTemplateMsg("Template deleted.");
      router.refresh();
    });
  }

  const canDeleteSelected =
    selectedTemplate && (canManageAllTemplates || selectedTemplate.created_by === currentUserId);

  // Same rule as the task page: the creator's department plus every department
  // in the chain (an individual counts as their own department).
  const relatedForms = useMemo(() => {
    const ids = new Set<string>();
    if (creatorDepartmentId) ids.add(creatorDepartmentId);
    for (const step of chain) {
      if (step.department_id) ids.add(step.department_id);
      if (step.profile_id) {
        const deptId = profiles.find((p) => p.id === step.profile_id)?.department_id;
        if (deptId) ids.add(deptId);
      }
    }
    return forms.filter((d) => ids.has(d.departmentId));
  }, [chain, creatorDepartmentId, forms, profiles]);

  return (
    <form action={formAction} className="flex max-w-2xl flex-col gap-5">
      <div className="flex flex-wrap items-end gap-2 rounded-lg border border-zinc-200 bg-zinc-50 p-3 dark:border-zinc-800 dark:bg-zinc-900/50">
        <div className="flex min-w-[12rem] flex-col gap-1">
          <label htmlFor="template" className="text-xs font-medium text-zinc-500 dark:text-zinc-400">
            Start from a template
          </label>
          <select
            id="template"
            value={selectedTemplateId}
            onChange={(e) => applyTemplate(e.target.value)}
            className="h-8 rounded-md border border-zinc-300 bg-white px-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
          >
            <option value="">— None —</option>
            {templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>
        <button
          type="button"
          onClick={handleSaveTemplate}
          disabled={savingTemplate}
          className="h-8 rounded-md border border-zinc-300 px-2.5 text-xs font-medium text-zinc-600 hover:bg-zinc-100 disabled:opacity-60 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          Save current as template
        </button>
        {canDeleteSelected && (
          <button
            type="button"
            onClick={handleDeleteTemplate}
            disabled={savingTemplate}
            className="h-8 rounded-md px-2.5 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-60 dark:text-red-400 dark:hover:bg-red-950/40"
          >
            Delete template
          </button>
        )}
        {templateMsg && <span className="text-xs text-zinc-500 dark:text-zinc-400">{templateMsg}</span>}
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="title" className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
          Title
        </label>
        <input
          id="title"
          name="title"
          required
          maxLength={300}
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="description" className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
          Description
        </label>
        <textarea
          id="description"
          name="description"
          rows={4}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="task_type_id" className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
            Task type
          </label>
          <select
            id="task_type_id"
            name="task_type_id"
            value={taskTypeId}
            onChange={(e) => setTaskTypeId(e.target.value)}
            className="rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
          >
            <option value="">None</option>
            {taskTypes.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </div>

        <LocalDateTimeField id="deadline" name="deadline" label="Deadline" />
      </div>

      <label className="flex items-center gap-2 text-sm text-zinc-700 dark:text-zinc-300">
        <input
          type="checkbox"
          name="is_personal"
          checked={isPersonal}
          onChange={(e) => setIsPersonal(e.target.checked)}
        />
        Personal task (visible only to me and the assignee chain)
      </label>

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
          Assignee chain (relay order)
        </span>
        <AssigneeChainEditor
          departments={departments}
          profiles={profiles}
          value={chain}
          onChange={setChain}
        />
        <input type="hidden" name="chain" value={JSON.stringify(
          chain.map(({ assignee_type, department_id, profile_id, requires_confirmation }) => ({
            assignee_type,
            department_id,
            profile_id,
            requires_confirmation,
          }))
        )} />
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
          Also visible to (optional, beyond the chain)
        </span>
        <VisibilityPicker
          departments={departments}
          profiles={profiles}
          value={visibility}
          onChange={setVisibility}
        />
        <input
          type="hidden"
          name="visibility"
          value={JSON.stringify(
            visibility.map(({ department_id, profile_id }) => ({ department_id, profile_id }))
          )}
        />
      </div>

      {relatedForms.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300">Related forms</span>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Forms from your department and the departments in the chain. Download one, fill it out, then add it under Attachments.
          </p>
          <RelatedFormsList departments={relatedForms} />
        </div>
      )}

      <div className="flex flex-col gap-1.5">
        <label htmlFor="attachments" className="text-sm font-medium text-zinc-700 dark:text-zinc-300">
          Attachments
        </label>
        <input
          id="attachments"
          name="attachments"
          type="file"
          multiple
          className="text-sm text-zinc-600 file:mr-3 file:rounded-lg file:border-0 file:bg-zinc-100 file:px-3 file:py-1.5 file:text-sm file:font-medium hover:file:bg-zinc-200 dark:text-zinc-400 dark:file:bg-zinc-800 dark:hover:file:bg-zinc-700"
        />
      </div>

      {state.error && <p className="text-sm text-red-600 dark:text-red-400">{state.error}</p>}

      <button
        type="submit"
        disabled={pending}
        className="self-start rounded-lg bg-brand px-5 py-2 text-sm font-medium text-white hover:bg-brand-hover disabled:opacity-60 dark:bg-brand dark:text-white dark:hover:bg-brand-hover"
      >
        {pending ? "Creating…" : "Create Task"}
      </button>
    </form>
  );
}
