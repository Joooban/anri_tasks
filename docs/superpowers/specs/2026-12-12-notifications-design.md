# In-app notifications — design

## Intent / why

ANRI's task app is built on relay chains: a task moves step-by-step between
people and departments. Today nothing tells you when a task reaches you, when
one you created finishes, when a step is blocked, etc. — staff work around this
manually through Viber (there's a literal "Copy for Viber" button on tasks).
This adds **in-app notifications** so people know when something needs their
attention without leaving the app or relying on Viber.

## Goals

- A **bell icon** in the top bar (next to the profile) with an **unread count**;
  clicking opens a dropdown listing recent notifications, each linking to the
  relevant task (or announcement). Mark-as-read per item and "mark all read."
- A **count badge on the Tasks nav item** = number of tasks currently awaiting
  the user's action (distinct from the bell's unread count).
- Notifications are created **inside the existing SECURITY DEFINER RPCs**, in the
  same transaction as the action, so they never desync and need no polling.
- **In-app only**, free tier, no external service.

## Non-goals (this version)

- Email / push / Viber delivery (possible later; email would use a free Resend tier).
- Real-time live updates. Counts and the list are computed at layout render
  (server), like the existing unread-message count — they refresh on navigation.
  Realtime (Supabase Realtime) is a later enhancement.
- Deadline-approaching reminders (needs a scheduled job — later).
- A dedicated full-page notifications history. The dropdown shows the most recent
  ~20; a "see all" page can come later.

## Approaches considered

- **A — notify inside the RPCs (chosen).** Each state-changing RPC inserts the
  notification rows for the right recipients in its own transaction. Transactional
  (a notification exists iff the action committed), explicit, and matches this
  project's "writes go through SECURITY DEFINER RPCs" rule.
- **B — database triggers** on `tasks` / `task_steps`. Centralized, but triggers
  must *infer* who to notify from row diffs, are harder to debug, and the app
  already funnels every write through RPCs — so A is both cleaner and more precise.
- **C — insert from the Next server actions** after the RPC returns. No migration
  to the RPCs, but it's not transactional (an action failing after the RPC would
  drop or duplicate notifications) and some state changes live only in RPCs.

Chosen: **A**.

## Events (notification types)

Recipients always **exclude the actor** (you're never notified of your own action).
When a step is assigned to a **department**, every active member of that department
is notified individually.

| type | fires from | recipients |
|------|-----------|------------|
| `step_assigned` | create_task_rpc (first step); complete_step_rpc, confirm_step_rpc, finish_unconfirmable_step_rpc (next step activates); unblock_step_rpc (step active again) | the newly-active step's assignee (individual), or all active members of its department |
| `task_completed` | confirm_step_rpc / finish_unconfirmable_step_rpc when the task becomes `done` | the task creator |
| `step_blocked` | block_step_rpc | the task creator |
| `comment_added` | add_task_comment_rpc | task participants (creator + everyone in the chain), minus the author |
| `task_cancelled` | the cancel-task RPC/path | task participants, minus the canceller |
| `announcement_posted` | the create-announcement RPC/path | all active members (company-wide), or the target department's active members |

"Task participants" = the creator plus every individual in the chain plus every
active member of every department in the chain. This resolution lives in a small
`internal` helper the RPCs call.

## Data model

```sql
create table notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references profiles(id) on delete cascade,
  type text not null,
  task_id uuid references tasks(id) on delete cascade,
  announcement_id uuid references announcements(id) on delete cascade,
  actor_id uuid references profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  read_at timestamptz
);
create index on notifications (recipient_id, read_at, created_at desc);
```

- **No denormalized text.** The task title is encrypted in `tasks.title`; the app
  already decrypts titles, so the notification list joins `tasks` (title,
  decrypted in the app) and `profiles` (actor name) and renders the sentence from
  a per-`type` template. This avoids duplicating or re-encrypting text.
- **RLS:** enable; `select` policy `recipient_id = auth.uid()`. No insert/update/
  delete via RLS — rows are written only by the SECURITY DEFINER RPCs, and
  `insert/update/delete` are revoked from `authenticated` and `anon` (matches
  migrations 0043/0046).

## RPCs

- `mark_notifications_read(p_ids uuid[])` — set `read_at = now()` where
  `recipient_id = auth.uid()` and `id = any(p_ids)` and `read_at is null`.
- `mark_all_notifications_read()` — same, all of the caller's unread rows.
- Both `SECURITY DEFINER`, pin `search_path = public`, granted to `authenticated`.
- A private helper (SQL function) that, given a `task_id` and an actor, inserts one
  notification per resolved recipient for a given `type` — called by the event RPCs.

## Counts & queries

- **Unread notifications:** `count(*) where recipient_id = auth.uid() and read_at is null`.
- **Tasks awaiting action:** count of non-done/non-cancelled tasks whose currently
  active step is assigned to the user (individual) or to a department the user
  belongs to. Reuses the existing assignment/active-step logic.
- **Recent list:** the caller's latest 20 notifications, newest first, joined to
  task title (decrypted app-side) + actor name.

## UI

- **Top bar:** a `NotificationBell` client component — bell icon + unread-count
  badge; click opens a dropdown of the recent list. Each row shows the rendered
  sentence + relative time and links to `/tasks/[id]` (or `/announcements`).
  Opening the dropdown does **not** auto-mark-read (less surprising); clicking a
  row marks that one read and navigates; a **"Mark all read"** action clears all.
  (Read actions call the RPCs via a server action, then revalidate.)
- **Sidebar:** the **Tasks** item gets a count badge, mirroring the existing
  Messages/Accounts badge pattern, fed by a new `tasksAwaitingCount` prop.
- **Layout:** `src/app/(app)/layout.tsx` fetches the unread count, the recent
  list, and `tasksAwaitingCount`, and passes them to `AppShell` → top bar + sidebar
  (same shape as `unreadMessageCount` today).

## Behavior notes (settled calls)

- Department handoff: each member gets their own notification; one member acting on
  the task does **not** auto-clear the others' notifications in this version (they
  see it was handled when they open the task).
- Deleting a task/announcement cascades its notifications away (FK `on delete cascade`).
- A failed action creates no notification (transactional with the RPC).

## What's left to the builder

- Exact recipient-resolution SQL for "task participants" (reuse `task_departments`
  + the chain + `is_active_member` filtering).
- The per-`type` sentence templates and icons in the bell UI.
- Precise placement/styling of the bell in the existing top bar.
