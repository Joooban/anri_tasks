import Link from "next/link";

// Shown while system_settings.maintenance is on (toggled by
// scripts/lockdown.mjs). A static, public page — no auth or DB read needed —
// so it renders for everyone the proxy redirects here. Presidents are exempt
// and never see it. "Try again" sends them back to the app; once maintenance
// is turned off, the proxy stops redirecting.
export const metadata = { title: "Under maintenance" };

export default function MaintenancePage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-zinc-50 px-4 text-center dark:bg-zinc-950">
      <h1 className="text-xl font-semibold text-zinc-900 dark:text-zinc-50">
        We&rsquo;ll be right back
      </h1>
      <p className="max-w-sm text-sm text-zinc-500 dark:text-zinc-400">
        The system is temporarily down for maintenance. Please check again in a little while —
        your work is safe.
      </p>
      <Link
        href="/dashboard"
        className="rounded-lg bg-brand px-4 py-2 text-sm font-medium text-white hover:bg-brand-hover dark:bg-brand dark:text-white dark:hover:bg-brand-hover"
      >
        Try again
      </Link>
    </div>
  );
}
