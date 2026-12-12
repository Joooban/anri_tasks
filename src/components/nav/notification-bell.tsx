"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { markNotificationsRead, markAllNotificationsRead } from "@/app/(app)/notifications-actions";
import type { NotificationItem } from "@/lib/notifications-queries";

function timeAgo(iso: string): string {
  const s = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return "just now";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.floor(h / 24);
  return `${d}d ago`;
}

function sentence(n: NotificationItem): string {
  const t = n.taskTitle ? `“${n.taskTitle}”` : "A task";
  const who = n.actorName ?? "Someone";
  switch (n.type) {
    case "step_assigned":
      return `${t} is now with you`;
    case "task_completed":
      return `${who} completed ${t}`;
    case "step_blocked":
      return `${t} was blocked`;
    case "comment_added":
      return `${who} commented on ${t}`;
    case "comment_mention":
      return `${who} mentioned you in ${t}`;
    case "task_cancelled":
      return `${t} was cancelled`;
    case "deadline_soon":
      return `${t} is due soon`;
    case "deadline_overdue":
      return `${t} is overdue`;
    case "announcement_posted":
      return n.announcementTitle ? `New announcement: “${n.announcementTitle}”` : "New announcement";
    default:
      return "Notification";
  }
}

function hrefFor(n: NotificationItem): string | null {
  if (n.taskId) return `/tasks/${n.taskId}`;
  if (n.announcementId) return "/announcements";
  return null;
}

export function NotificationBell({
  count,
  items,
  recipientId,
}: {
  count: number;
  items: NotificationItem[];
  recipientId: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  // Live updates: when a notification is inserted for this user, re-fetch the
  // server-rendered count/list. RLS limits delivery to the user's own rows;
  // the filter is a belt-and-suspenders scope. Falls back to the on-navigation
  // refresh if the socket can't connect.
  useEffect(() => {
    const supabase = createClient();
    const channel = supabase
      .channel(`notifications:${recipientId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: `recipient_id=eq.${recipientId}` },
        () => router.refresh()
      )
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [recipientId, router]);

  async function openItem(n: NotificationItem) {
    setOpen(false);
    if (!n.read) await markNotificationsRead([n.id]);
    const href = hrefFor(n);
    if (href) router.push(href);
    router.refresh();
  }

  async function markAll() {
    setBusy(true);
    await markAllNotificationsRead();
    setBusy(false);
    router.refresh();
  }

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-label={count > 0 ? `Notifications (${count} unread)` : "Notifications"}
        className="relative rounded-lg p-2 text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800"
      >
        <svg viewBox="0 0 20 20" fill="none" className="h-5 w-5" aria-hidden="true">
          <path
            d="M10 2.5a4.5 4.5 0 0 0-4.5 4.5c0 2.6-.7 4-1.3 4.8-.3.4 0 1 .5 1h10.6c.5 0 .8-.6.5-1-.6-.8-1.3-2.2-1.3-4.8A4.5 4.5 0 0 0 10 2.5ZM8 15.5a2 2 0 0 0 4 0"
            stroke="currentColor"
            strokeWidth="1.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        {count > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white">
            {count > 9 ? "9+" : count}
          </span>
        )}
      </button>

      {open && (
        <>
          {/* click-away backdrop */}
          <button
            type="button"
            aria-label="Close notifications"
            onClick={() => setOpen(false)}
            className="fixed inset-0 z-40 cursor-default"
          />
          <div className="absolute right-0 z-50 mt-2 w-[min(20rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-lg dark:border-zinc-800 dark:bg-zinc-900">
            <div className="flex items-center justify-between border-b border-zinc-200 px-3 py-2 dark:border-zinc-800">
              <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-50">Notifications</span>
              {count > 0 && (
                <button
                  type="button"
                  onClick={markAll}
                  disabled={busy}
                  className="text-xs font-medium text-brand hover:underline disabled:opacity-50"
                >
                  Mark all read
                </button>
              )}
            </div>
            <ul className="max-h-96 overflow-y-auto">
              {items.length === 0 && (
                <li className="px-3 py-6 text-center text-sm text-zinc-500 dark:text-zinc-400">
                  You&apos;re all caught up.
                </li>
              )}
              {items.map((n) => (
                <li key={n.id}>
                  <button
                    type="button"
                    onClick={() => openItem(n)}
                    className="flex w-full items-start gap-2 px-3 py-2.5 text-left hover:bg-zinc-50 dark:hover:bg-zinc-800"
                  >
                    {!n.read && <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-brand" aria-hidden="true" />}
                    <span className={!n.read ? "pl-0" : "pl-4"}>
                      <span className="block text-sm text-zinc-900 dark:text-zinc-100">{sentence(n)}</span>
                      <span className="block text-xs text-zinc-400 dark:text-zinc-500">{timeAgo(n.createdAt)}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}
