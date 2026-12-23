"use client";

import { useRef, useState, useTransition } from "react";
import { addComment } from "@/app/(app)/tasks/[id]/actions";
import { PersonLabel } from "@/components/ui/person-label";
import { formatDateTime } from "@/lib/format-datetime";

export interface CommentItem {
  id: string;
  body: string;
  created_at: string;
  author: { full_name: string | null; email: string; department: { name: string } | null } | null;
}

interface Mentionable {
  id: string;
  name: string;
}

export function CommentsSection({
  taskId,
  comments,
  mentionables = [],
}: {
  taskId: string;
  comments: CommentItem[];
  mentionables?: Mentionable[];
}) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const taRef = useRef<HTMLTextAreaElement>(null);

  // @mention autocomplete state. mentionStart is the index of the "@".
  const [query, setQuery] = useState<string | null>(null);
  const [mentionStart, setMentionStart] = useState(0);
  const [highlight, setHighlight] = useState(0);
  // Display name -> id for every mention the user inserted; on submit we keep
  // only those whose "@Name" text is still present.
  const nameToId = useRef<Map<string, string>>(new Map());

  const suggestions =
    query === null
      ? []
      : mentionables
          .filter((m) => m.name.toLowerCase().includes(query.toLowerCase()))
          .slice(0, 6);

  function onChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const text = e.target.value;
    setValue(text);
    const caret = e.target.selectionStart ?? text.length;
    // A single-token "@word" immediately before the caret (at the start or after
    // whitespace). Excluding spaces keeps the picker from re-opening mid-sentence
    // when a later word happens to match a name; the inserted "@Full Name" is
    // matched for submit by a plain includes(), which doesn't need the regex.
    const match = /(?:^|\s)@([\p{L}\p{N}_]{0,40})$/u.exec(text.slice(0, caret));
    if (match && mentionables.length > 0) {
      const q = match[1];
      setQuery(q);
      setMentionStart(caret - q.length - 1);
      setHighlight(0);
    } else {
      setQuery(null);
    }
  }

  function pick(m: Mentionable) {
    const before = value.slice(0, mentionStart);
    const after = value.slice((taRef.current?.selectionStart ?? value.length));
    const insert = `@${m.name} `;
    const next = before + insert + after;
    nameToId.current.set(m.name, m.id);
    setValue(next);
    setQuery(null);
    // Restore focus and place the caret right after the inserted mention.
    requestAnimationFrame(() => {
      const el = taRef.current;
      if (el) {
        const pos = before.length + insert.length;
        el.focus();
        el.setSelectionRange(pos, pos);
      }
    });
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (query === null || suggestions.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlight((h) => (h + 1) % suggestions.length);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((h) => (h - 1 + suggestions.length) % suggestions.length);
    } else if (e.key === "Enter" || e.key === "Tab") {
      e.preventDefault();
      pick(suggestions[highlight]);
    } else if (e.key === "Escape") {
      setQuery(null);
    }
  }

  function submit() {
    const mentionedIds: string[] = [];
    for (const [name, id] of nameToId.current) {
      if (value.includes(`@${name}`)) mentionedIds.push(id);
    }
    startTransition(async () => {
      const res = await addComment(taskId, value, mentionedIds);
      if (res.error) {
        setError(res.error);
      } else {
        setValue("");
        setError(null);
        nameToId.current.clear();
      }
    });
  }

  return (
    <div className="flex flex-col gap-3">
      {comments.length === 0 ? (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">No comments yet.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {comments.map((c) => (
            <li key={c.id} className="rounded-lg bg-zinc-50 p-3 text-sm dark:bg-zinc-900/50">
              <div className="mb-1 flex items-center justify-between gap-2">
                <span className="font-medium text-zinc-900 dark:text-zinc-50">
                  <PersonLabel person={c.author} />
                </span>
                <span className="text-xs text-zinc-400">
                  {formatDateTime(c.created_at, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}
                </span>
              </div>
              <p className="whitespace-pre-wrap text-zinc-700 dark:text-zinc-300">{c.body}</p>
            </li>
          ))}
        </ul>
      )}

      <div className="flex gap-2">
        <div className="relative flex-1">
          <textarea
            ref={taRef}
            value={value}
            onChange={onChange}
            onKeyDown={onKeyDown}
            rows={2}
            placeholder={mentionables.length > 0 ? "Add a comment… (@ to mention)" : "Add a comment…"}
            className="w-full rounded-lg border border-zinc-300 bg-white px-3 py-2 text-sm dark:border-zinc-700 dark:bg-zinc-900"
          />
          {query !== null && suggestions.length > 0 && (
            <ul className="absolute left-0 top-full z-20 mt-1 max-h-48 w-56 overflow-y-auto rounded-lg border border-zinc-200 bg-white py-1 shadow-lg dark:border-zinc-700 dark:bg-zinc-900">
              {suggestions.map((m, i) => (
                <li key={m.id}>
                  <button
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      pick(m);
                    }}
                    className={
                      "block w-full px-3 py-1.5 text-left text-sm " +
                      (i === highlight
                        ? "bg-brand text-white"
                        : "text-zinc-700 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800")
                    }
                  >
                    {m.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        <button
          disabled={pending || !value.trim()}
          onClick={submit}
          className="self-end rounded-lg bg-brand px-3 py-2 text-xs font-medium text-white hover:bg-brand-hover disabled:opacity-60 dark:bg-brand dark:text-white"
        >
          Post
        </button>
      </div>
      {error && <p className="text-xs text-red-500">{error}</p>}
    </div>
  );
}
