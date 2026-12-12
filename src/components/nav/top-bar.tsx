import Link from "next/link";
import { ThemeToggle } from "@/components/theme-toggle";
import { SignOutButton } from "@/components/nav/sign-out-button";
import { NotificationBell } from "@/components/nav/notification-bell";
import type { NotificationItem } from "@/lib/notifications-queries";
import { ROLE_LABELS, type Role } from "@/lib/types";

export function TopBar({
  fullName,
  email,
  role,
  onMenuClick,
  notificationCount,
  notifications,
  notificationRecipientId,
}: {
  fullName: string | null;
  email: string;
  role: Role;
  onMenuClick?: () => void;
  notificationCount: number;
  notifications: NotificationItem[];
  notificationRecipientId: string;
}) {
  return (
    <header className="flex h-14 shrink-0 items-center justify-between border-b border-zinc-200 bg-white px-4 dark:border-zinc-800 dark:bg-zinc-950">
      <button
        type="button"
        onClick={onMenuClick}
        aria-label="Open menu"
        className="rounded-lg p-2 text-zinc-600 hover:bg-zinc-100 dark:text-zinc-300 dark:hover:bg-zinc-800 lg:hidden"
      >
        <svg viewBox="0 0 20 20" fill="none" className="h-5 w-5" aria-hidden="true">
          <path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </button>
      <div className="flex items-center gap-3">
        <NotificationBell count={notificationCount} items={notifications} recipientId={notificationRecipientId} />
        <ThemeToggle />
        <div className="flex items-center gap-2 border-l border-zinc-200 pl-3 dark:border-zinc-800">
          <Link href="/profile" className="max-w-[40vw] text-right hover:opacity-70 sm:max-w-none" title="My Profile">
            <p className="truncate text-sm font-medium leading-tight text-zinc-900 dark:text-zinc-50">
              {fullName || email}
            </p>
            <p className="text-xs leading-tight text-zinc-500 dark:text-zinc-400">
              {ROLE_LABELS[role]}
            </p>
          </Link>
          <SignOutButton className="rounded-lg px-2 py-1 text-xs font-medium text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-50" />
        </div>
      </div>
    </header>
  );
}
