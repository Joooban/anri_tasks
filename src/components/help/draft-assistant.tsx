"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { draftText, getMessageRecipients } from "@/app/(app)/help/draft-actions";
import { sendMessage } from "@/app/(app)/messages/actions";
import { NewConversationButton } from "@/components/messages/new-conversation-button";
import { MAX_MESSAGE_LENGTH } from "@/lib/constants";
import type { Profile } from "@/lib/types";

// Mirrors MAX_DRAFT_DESCRIPTION_LENGTH in src/lib/drafting.ts (server-only, so
// not importable here); the server enforces the real limit.
const MAX_DESCRIPTION_LENGTH = 2000;

type Kind = "email" | "message";

const buttonBase =
  "rounded-lg px-4 py-2 text-base font-medium disabled:cursor-not-allowed disabled:opacity-60";
const primary = `${buttonBase} bg-brand text-white hover:bg-brand-hover`;
const secondary = `${buttonBase} bg-zinc-100 text-zinc-800 hover:bg-zinc-200 dark:bg-zinc-800 dark:text-zinc-100 dark:hover:bg-zinc-700`;
const field =
  "w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-base text-zinc-900 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-50";

export function DraftAssistant({ draftingConfigured }: { draftingConfigured: boolean }) {
  const [kind, setKind] = useState<Kind>("email");
  const [description, setDescription] = useState("");
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [people, setPeople] = useState<Profile[] | null>(null);
  const [sendError, setSendError] = useState<string | null>(null);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [drafting, startDrafting] = useTransition();

  if (!draftingConfigured) {
    return (
      <p className="rounded-lg bg-zinc-50 p-4 text-base text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400">
        AI drafting isn&apos;t set up yet.
      </p>
    );
  }

  function resetOutput() {
    setDraft(null);
    setError(null);
    setCopied(false);
    setSendError(null);
    setSentTo(null);
  }

  function generate() {
    resetOutput();
    startDrafting(async () => {
      try {
        const result = await draftText(kind, description);
        if (result.error !== null) {
          setError(result.error);
          return;
        }
        setDraft(result.text);
        if (kind === "message" && people === null) {
          setPeople(await getMessageRecipients());
        }
      } catch {
        setError("Couldn't generate a draft right now — try again.");
      }
    });
  }

  async function copy() {
    if (draft === null) return;
    try {
      await navigator.clipboard.writeText(draft);
      setCopied(true);
    } catch {
      setError("Couldn't copy automatically. Select the text and copy it yourself.");
    }
  }

  async function sendTo(conversationId: string) {
    setSendError(null);
    setSending(true);
    try {
      const result = await sendMessage(conversationId, draft ?? "");
      if (result.error) {
        setSendError(result.error);
        return;
      }
      setSentTo(conversationId);
    } catch {
      setSendError("We couldn't send that message");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="space-y-3">
      <p className="text-base text-zinc-600 dark:text-zinc-400">
        This assistant doesn&apos;t know anything about ANRI&apos;s tasks, people, or files. It only uses what you type
        here.
      </p>

      <div role="group" aria-label="What to write" className="flex gap-2">
        {(["email", "message"] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            disabled={drafting}
            onClick={() => {
              setKind(k);
              resetOutput();
            }}
            className={
              kind === k
                ? `${buttonBase} bg-brand text-white`
                : `${buttonBase} border border-zinc-300 text-zinc-800 hover:bg-zinc-100 dark:border-zinc-700 dark:text-zinc-100 dark:hover:bg-zinc-800`
            }
          >
            {k === "email" ? "Email" : "Message"}
          </button>
        ))}
      </div>

      <label className="block">
        <span className="mb-1 block text-base font-medium text-zinc-900 dark:text-zinc-50">
          What do you want to say?
        </span>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={MAX_DESCRIPTION_LENGTH}
          rows={4}
          disabled={drafting}
          className={field}
        />
      </label>

      <button
        type="button"
        onClick={generate}
        disabled={drafting || !description.trim()}
        className={primary}
      >
        {drafting ? "Drafting…" : "Draft it"}
      </button>

      <div aria-live="polite" className="space-y-3">
        {error && <p className="text-base text-red-600 dark:text-red-400">{error}</p>}

        {draft !== null && kind === "email" && (
          <>
            <pre className="whitespace-pre-wrap rounded-lg border border-zinc-200 bg-zinc-50 p-3 font-sans text-base text-zinc-900 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-50">
              {draft}
            </pre>
            <button type="button" onClick={copy} className={secondary}>
              {copied ? "Copied" : "Copy"}
            </button>
          </>
        )}

        {draft !== null && kind === "message" && (
          <>
            <label className="block">
              <span className="mb-1 block text-base font-medium text-zinc-900 dark:text-zinc-50">
                Your draft (you can edit it)
              </span>
              <textarea
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  setSentTo(null);
                }}
                rows={5}
                maxLength={MAX_MESSAGE_LENGTH}
                className={field}
              />
            </label>
            <NewConversationButton
              people={people ?? []}
              onCreated={sendTo}
              label={people === null ? "Loading people…" : "Send"}
              disabled={people === null || !draft.trim() || sending || sentTo !== null}
              title="Send to"
              confirmLabel="Send"
              pendingLabel="Sending…"
              overlayClassName="z-[70]"
              triggerClassName={primary}
            />
            {sendError && <p className="text-base text-red-600 dark:text-red-400">{sendError}</p>}
            {sentTo && (
              <p className="text-base text-green-700 dark:text-green-400">
                Sent.{" "}
                <Link href={`/messages/${sentTo}`} className="font-medium underline">
                  Open the conversation
                </Link>
              </p>
            )}
          </>
        )}
      </div>
    </div>
  );
}
