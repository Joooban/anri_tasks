"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createConversation } from "@/app/(app)/messages/actions";
import { personDisplayName } from "@/components/ui/person-label";
import type { Profile } from "@/lib/types";

/**
 * With no optional props this is the Messages page's "+ New message" button
 * (creates the conversation, then navigates to it). The optional props let the
 * Help panel's drafting assistant reuse the same picker: `onCreated` replaces
 * the navigation, and the others adjust labels / stacking.
 */
export function NewConversationButton({
  people,
  onCreated,
  label = "+ New message",
  confirmLabel = "Start",
  pendingLabel = "Starting…",
  title = "New message",
  overlayClassName = "z-50",
  triggerClassName = "rounded-lg bg-brand px-3 py-1.5 text-sm font-medium text-white hover:bg-brand-hover dark:bg-brand dark:text-white dark:hover:bg-brand-hover",
  disabled = false,
}: {
  people: Profile[];
  onCreated?: (conversationId: string) => void | Promise<void>;
  label?: string;
  confirmLabel?: string;
  pendingLabel?: string;
  title?: string;
  overlayClassName?: string;
  triggerClassName?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [groupName, setGroupName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  // Embedded use (inside the Help dialog): Escape closes just this picker. The
  // dialog's own Escape handler skips while [data-nested-dialog] is mounted.
  useEffect(() => {
    if (!open || !onCreated) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onCreated]);

  function toggle(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  function start() {
    if (selected.size === 0) {
      setError("Pick at least one person.");
      return;
    }
    setError(null);
    const isGroup = selected.size > 1;
    startTransition(async () => {
      const result = await createConversation(Array.from(selected), isGroup, isGroup ? groupName : null);
      if (result.error || !result.conversationId) {
        setError(result.error ?? "We couldn't start that conversation");
        return;
      }
      setOpen(false);
      setSelected(new Set());
      setGroupName("");
      if (onCreated) {
        await onCreated(result.conversationId);
        return;
      }
      router.push(`/messages/${result.conversationId}`);
    });
  }

  if (!open) {
    return (
      <button type="button" disabled={disabled} onClick={() => setOpen(true)} className={triggerClassName}>
        {label}
      </button>
    );
  }

  return (
    <div
      data-nested-dialog={onCreated ? "" : undefined}
      className={`fixed inset-0 ${overlayClassName} flex items-center justify-center bg-black/40 p-4`}
    >
      <div className="flex max-h-[80vh] w-full max-w-sm flex-col gap-3 rounded-xl bg-white p-4 dark:bg-zinc-900">
        <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">{title}</p>

        <div className="min-h-0 flex-1 overflow-y-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
          {people.map((p) => (
            <label
              key={p.id}
              className="flex items-center gap-2 border-b border-zinc-100 px-3 py-2 text-sm last:border-0 dark:border-zinc-800"
            >
              <input type="checkbox" checked={selected.has(p.id)} onChange={() => toggle(p.id)} />
              <span className="text-zinc-800 dark:text-zinc-200">{personDisplayName(p)}</span>
            </label>
          ))}
        </div>

        {selected.size > 1 && (
          <input
            value={groupName}
            onChange={(e) => setGroupName(e.target.value)}
            placeholder="Group name (optional)"
            className="rounded-md border border-zinc-300 bg-white px-2 py-1.5 text-sm dark:border-zinc-700 dark:bg-zinc-900"
          />
        )}

        {error && <p className="text-xs text-red-500">{error}</p>}

        <div className="flex gap-2">
          <button
            disabled={pending}
            onClick={start}
            className="rounded-lg bg-brand px-3 py-1.5 text-xs font-medium text-white hover:bg-brand-hover disabled:opacity-60 dark:bg-brand dark:text-white"
          >
            {pending ? pendingLabel : confirmLabel}
          </button>
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              setSelected(new Set());
              setError(null);
            }}
            className="rounded-lg px-3 py-1.5 text-xs font-medium text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
