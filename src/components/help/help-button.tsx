"use client";

import { useCallback, useRef, useState, type ReactNode } from "react";
import { HelpPanel } from "@/components/help/help-panel";

/**
 * Persistent bottom-right Help button that owns the panel's open state.
 * `draftingConfigured` is a server-evaluated value (read where env vars are
 * available) threaded down from the layout through AppShell; `drafting` is the
 * drafting section node. Neither is used yet beyond gating the slot.
 */
export function HelpButton({
  draftingConfigured = false,
  drafting,
}: {
  draftingConfigured?: boolean;
  drafting?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  // Hand focus back to the Help button whenever the panel closes.
  const close = useCallback(() => {
    setOpen(false);
    buttonRef.current?.focus();
  }, []);

  return (
    <>
      {/* z-30 sits under the mobile menu overlay (z-40) and drawer (z-50), so
          it never covers the "Close menu" button. */}
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="dialog"
        aria-expanded={open}
        className="fixed bottom-4 right-4 z-30 flex items-center gap-2 rounded-full bg-brand px-5 py-3 text-lg font-semibold text-white shadow-lg hover:bg-brand-hover focus:outline-none focus-visible:ring-4 focus-visible:ring-brand/40 sm:bottom-6 sm:right-6"
      >
        <span
          aria-hidden="true"
          className="flex h-7 w-7 items-center justify-center rounded-full bg-white/25 text-base font-bold"
        >
          ?
        </span>
        Help
      </button>
      {open && <HelpPanel onClose={close} drafting={draftingConfigured ? drafting : undefined} />}
    </>
  );
}
