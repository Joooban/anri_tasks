"use client";

import { useEffect, useRef } from "react";
import { DraftAssistant } from "@/components/help/draft-assistant";
import { HELP_TOPICS, SUPPORT_EMAIL } from "@/lib/help-content";

export function HelpPanel({
  onClose,
  draftingConfigured,
}: {
  onClose: () => void;
  draftingConfigured: boolean;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    closeRef.current?.focus();
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        // A nested picker handles its own Escape; don't close the whole panel.
        if (dialogRef.current?.querySelector("[data-nested-dialog]")) return;
        onClose();
        return;
      }
      // Focus trap: Tab and Shift+Tab wrap within the dialog.
      if (e.key !== "Tab" || !dialogRef.current) return;
      const items = Array.from(
        dialogRef.current.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), summary, input:not([disabled]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
        )
      );
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (!dialogRef.current.contains(active)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-end p-0 sm:p-6">
      <button
        type="button"
        aria-label="Close help"
        tabIndex={-1}
        onClick={onClose}
        className="absolute inset-0 bg-black/40"
      />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="help-title"
        className="relative flex max-h-full w-full flex-col overflow-hidden rounded-t-xl border border-zinc-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-zinc-900 sm:max-h-[85vh] sm:max-w-lg sm:rounded-xl"
      >
        <div className="flex items-center justify-between border-b border-zinc-200 px-5 py-4 dark:border-zinc-800">
          <h2 id="help-title" className="text-xl font-semibold text-zinc-900 dark:text-zinc-50">
            How can we help?
          </h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="rounded-lg bg-zinc-100 px-4 py-2 text-base font-medium text-zinc-800 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700"
          >
            Close
          </button>
        </div>

        <div className="space-y-6 overflow-y-auto px-5 py-4">
          <section>
            <p className="mb-3 text-base text-zinc-600 dark:text-zinc-400">
              Click a question to see the answer.
            </p>
            <ul className="space-y-2">
              {HELP_TOPICS.map((t) => (
                <li key={t.question}>
                  <details className="group rounded-lg border border-zinc-200 dark:border-zinc-700">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-base font-medium text-zinc-900 dark:text-zinc-50 [&::-webkit-details-marker]:hidden">
                      {t.question}
                      <span aria-hidden="true" className="shrink-0 text-xl text-zinc-400 group-open:rotate-45">
                        +
                      </span>
                    </summary>
                    <p className="px-4 pb-4 text-base leading-relaxed text-zinc-700 dark:text-zinc-300">
                      {t.answer}
                    </p>
                  </details>
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h3 className="mb-2 text-lg font-semibold text-zinc-900 dark:text-zinc-50">
              Help writing a message
            </h3>
            <DraftAssistant draftingConfigured={draftingConfigured} />
          </section>

          <section className="rounded-lg bg-zinc-50 p-4 text-base text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
            Still stuck, or need something changed? Email{" "}
            <a href={`mailto:${SUPPORT_EMAIL}`} className="font-medium underline">
              {SUPPORT_EMAIL}
            </a>
            .
          </section>
        </div>
      </div>
    </div>
  );
}
