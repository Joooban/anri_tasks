# ANRI Task Management System — Project Context

## Feature upgrade batch (2026-12-23)

Built on top of the notifications suite. Migrations 0051–0053.

- **Task search** (Tasks + Activity Log): search box matching title / ANRI-TASK-
  reference / description, run in-app after decryption (titles are encrypted, so
  no SQL ILIKE). `getTaskList` gained `q`.
- **"My tasks" quick views**: All / Awaiting me / Created by me (`getTaskList`
  `mine` option), carried across chips, search, and CSV export.
- **CSV export** of the task list (`/tasks/export` route, `src/lib/csv.ts` with
  unit tests), scoped like the page.
- **@mentions** (migration 0051): type `@` in a comment → autocomplete of task
  participants; `comment_mention` notification. `get_task_mentionables` +
  `add_comment_mentions_rpc` restrict to participants (gated by `can_view_task`)
  so titles don't leak.
- **Task templates** (migration 0052): `task_templates` (title/description
  encrypted, name plaintext) + create/delete RPCs; New Task page can start from
  / save as / delete a template (chain + title + description + type + visibility
  + personal flag; deadline stays per-task).
- **Recurring tasks** (migration 0053): `recurring_task_schedules` +
  `create_task_from_template` (mirrors `create_task_rpc` from a template) +
  `run_due_recurring_tasks` (daily runner, advances to next future date, no
  backfill) + management RPCs. `/tasks/recurring` UI; daily GitHub Action
  (`recurring-tasks.yml`, 06:00 PH) runs it via the `SUPABASE_DB_URL` secret.
- **Management Reports** (`/reports`, President/Supervisor only, nav item
  `bossOnly`): completion overview (completed/open/overdue + avg days),
  open workload per assignee, slowest departments (avg step duration).
  `src/lib/reports-queries.ts`, service-role (no encrypted titles read).
- **Uptime monitoring**: public `/api/health` (liveness, no DB) + `uptime.yml`
  pinging it every 15 min; set repo **variable** `PRODUCTION_URL` to activate
  (skips/green until then).
- **Accessibility**: `aria-current` on the active nav link, sr-only context on
  count badges (icons were already `aria-hidden`, root `lang="en"`).
- **Deadline reminders** (migration 0050) + **real-time bell** (migration 0049)
  shipped just before this batch.
- Note: the DB is production-only (no staging), so full E2E tests aren't run in
  CI (they'd create prod data); test growth stays in safe unit/logic coverage.

## Improvements batch (2026-12-12): tests, CI, upload validation, perf, maintenance mode, Sentry, nightly backups

- **Automated tests**: Vitest 3.2.7 (`npm test`), unit tests in `tests/unit/` for
  pure logic (encryption, form-codes, storage-path, friendly-error,
  file-signatures). First test runner in the repo; dev-only, prod deps stay at 0
  vulns. (Vitest 5 — the current major — has a worker runtime that fails on this
  Windows/Node 22 setup; pinned to the stable v3 line.)
- **CI**: `.github/workflows/ci.yml` runs test + build + verify on every push/PR.
  No secrets needed — pages are dynamic so nothing calls Supabase at build time;
  placeholder public env values suffice.
- **Upload content validation**: `src/lib/file-signatures.ts` checks magic bytes
  (not just client-declared MIME) in the task-attachment and document-template
  upload paths.
- **Dashboard perf**: `getDepartmentTaskIds` wrapped in React `cache()` (dedupes
  ~8 identical lookups per render); `getDocumentTemplates` uses batched
  `createSignedUrls`.
- **Error monitoring (Sentry)**: `@sentry/nextjs` 11, org `anri-3r` / project
  `javascript-nextjs`. Client/server/edge init + `instrumentation.ts`
  (register + onRequestError) + `global-error.tsx` + `withSentryConfig` (imported
  from `@sentry/nextjs/config` in v11). DSN is public (in source). Error
  monitoring only — tracing/replay off for the free tier; reporting enabled in
  production only. The CSP `connect-src` allows `o4512587544133632.ingest.us.sentry.io`.
  Optional: set `SENTRY_AUTH_TOKEN` in Vercel for source-map upload (readable
  stack traces); the build works without it.
- **Nightly DB backups**: `.github/workflows/backup.yml` runs `pg_dump
  --schema=public` (custom format) nightly at 18:00 UTC / 02:00 PH and on
  `workflow_dispatch`, storing a private artifact (90-day retention). Uses the
  **Session pooler** connection string (IPv4, works from GitHub runners) in the
  `SUPABASE_DB_URL` secret; optional `BACKUP_PASSPHRASE` gpg-encrypts each dump.
  Scoped to `public` because a full-DB dump fails on Supabase-managed schemas
  the `postgres` role can't fully read. Restore: `pg_restore --clean --if-exists
  -d "<db-url>" anri-tasks-*.dump`. Verified live (run #3, 80 KB artifact). Note:
  Supavisor routes on the `postgres.<ref>` username then authenticates to the DB
  as `postgres`, so a wrong DB password surfaces as `password authentication
  failed for user "postgres"`.

## Security hardening audit (2026-12-12, migrations 0043–0045)

A full security audit (code + live DB) found the core strong (RLS everywhere,
all SECURITY DEFINER funcs pin search_path, privileged RPCs re-check
permissions, IDOR-safe downloads, 0 dependency vulns). Two Medium issues were
confirmed live and fixed, plus several Low ones. Full report:
`docs/security-audit-2026-12-12.md`.

- **0043** — audit-log forgery: dropped the permissive `audit_log_insert`
  policy and revoked write grants (the CHECK never pinned `actor_id`, so any
  member could forge history entries). All real audit writes are SECURITY
  DEFINER, so nothing legitimate relied on it.
- **0044** — relay state-machine guards: `block_step_rpc`/`unblock_step_rpc`
  had no status check (block only the active step; unblock only a blocked one),
  and every step RPC now rejects transitions on a cancelled task (unblock could
  previously revive one).
- **0045** — input limits in the directly-callable RPCs (comment/meeting/
  nickname/conversation) plus an http(s) scheme check on `meeting_link`. These
  RPCs are reachable via PostgREST, so the cap must live in the RPC, not just
  the Server Action.
- Code (take effect on deploy): `deleteDocumentTemplate` looks the storage path
  up from the row instead of trusting the client; download routes strip `"`/`\`
  from the Content-Disposition filename; `createTask` caps attachments at 10 and
  no longer 500s on malformed input; calendar action rejects non-http(s) links.

Follow-up low-priority hardening (migration 0046 + code):

- **0046** — revoked INSERT/UPDATE/DELETE from the `anon` role on all public
  tables (RLS already denied it; defense-in-depth). SELECT left alone.
- Personal-file actions (`profile/files-actions.ts`) now check
  `is_active_member()` explicitly — they write with the service-role client,
  which bypasses the RLS gate — and cap each user at 100 files.
- Preview cookies are now `httpOnly` + `secure` (production).
- The proxy's fail-open on an `is_active_member` RPC error is deliberate (a DB
  blip must not log out the whole company; RLS still holds) and was left as is.

**Break-glass (`scripts/break-glass.mjs`)** — owner-only emergency access. A
LOCAL script keyed on the service-role key in `.env.local` (no runtime
backdoor in the app). `status <email>`; `restore <email> --confirm`
(allowlist + un-deactivate + set boss_boss); `login-link <email> --confirm`
(mint a one-time sign-in URL). Use if you lock yourself out.

**Lockdown / kill switch (`scripts/lockdown.mjs`)** — owner-only emergency
"take the system offline" + "log everyone out". LOCAL script, driven through
the Management API token in `.env.local` (no runtime backdoor). It leans on the
app's own lever: the proxy re-checks `is_active_member()` every request, so
setting `profiles.deactivated_at` locks a user out at once and clearing it lets
them back in. Commands: `status` (read-only); `logout-all [--keep you@x]
--confirm` (revoke all auth sessions, optionally keep your own); `on --keep
you@x --confirm` (deactivate every active account except `--keep`, revoke their
sessions, snapshot the set to the git-ignored `.lockdown-snapshot.json`); `off
--confirm` (reactivate exactly that snapshot set — never anyone already
inactive). `on` requires at least one `--keep` and refuses if a lockdown is
already active.

**Maintenance mode** (`scripts/lockdown.mjs maintenance <on|off> --confirm`,
migration 0047) — the soft companion to the hard `on` switch. Flips
`system_settings.maintenance` (a single-row table, authenticated-read-only via
RLS, written only by service role). The proxy calls `maintenance_gate()` once
per request: when the flag is on, everyone except a President (`boss_boss`) is
redirected to the static public `/maintenance` page; Presidents keep full
access to verify. Fail-open on RPC error, like the `is_active_member` gate.
Toggles instantly, changes no accounts. Cost: one extra lightweight RPC per
request even when off — acceptable for this app's size.

## Help panel: free guide + scoped AI drafting assistant (this session)

The persistent bottom-right Help button opens a panel with two separate parts. (1) A free, static guide (`src/lib/help-content.ts`): expandable questions and the support email, no API or database involved. (2) A drafting assistant (`src/components/help/draft-assistant.tsx`, server action `draftText` in `src/app/(app)/help/draft-actions.ts`) that turns a typed description into an Email (Copy button) or a Message (editable, then sent through the existing messaging action).

**No-database-access guarantee**: the model call receives only the text typed into the box plus a fixed system prompt. It has no tools and reads no tasks, people, files or messages; the AI call touches no database content (only the typed text goes to the model, and the only table the drafting action reads or writes is the per-user quota counter). The recipient list for Send is a separate user-scoped read, identical to the Messages page's. The reason for the model call having no access: this is a general writing helper for staff, and any data access would need its own permission model and encryption handling. Keep it that way; do not add context or tools to the call without a design pass.

**Cap**: 20 drafts per user per day (`drafting_usage`, `check_and_use_draft_quota_rpc`). The count resets at 8:00 AM Philippine time (the UTC date rolls over). A failed AI call still uses one of the 20. Model: `claude-haiku-5-5`, because drafting short emails/messages is a light task and the cheapest/fastest tier keeps cost per use negligible.

**Sending**: the Message path reuses `NewConversationButton` (new optional props: `onCreated`, labels, `overlayClassName`; without them the Messages page behaves as before) and `sendMessage`. Choosing people and pressing Send creates (or reuses) the conversation, then sends the hand-editable draft. Nothing is ever auto-sent. The recipient list comes from `getMessageRecipients` (loaded on demand). The help panel's focus trap now includes form fields, and Escape inside the picker closes only the picker.

**To switch it on**: add `ANTHROPIC_API_KEY` to Vercel's environment variables (and `.env.local` for local dev) and redeploy. Nothing else. Until then the panel shows "AI drafting isn't set up yet." (the layout evaluates `isDraftingConfigured()` on the server and passes a boolean down).

**Verified**: no key (notice shown, guide works) and a fake key (form appears, "isn't configured correctly" error, no stuck state, Send path with a hand-typed draft delivered to a second test account). **Unverified until a real key is added**: the success path, refusal handling and the rate-limit message.

## Department forms: ANRI's ISO forms as department-owned `document_templates`, a Forms page, and admin upload (this session, migration 0041)

ANRI's 380 ISO forms (Word/Excel) are now in the app, grouped by owning department. A Forms page (`/forms`) lists each department's forms and each task shows a Related forms section for the departments involved.

**Why `document_templates`, not a new table**: a form is exactly what that table already models (a downloadable official file in the `document-templates` bucket with the same permission, upload and signed-download path). `0041_department_forms.sql` extends it with `department_id`, `reference_code` (e.g. `ANRI-OP-HRO-HRM-10F01A`, parsed from the filename by `parseFormFilename()` in `src/lib/form-codes.ts`) and `process_group`. A second table would have duplicated the upload, storage and permission code. Downloads go through a route that redirects to a signed URL. Company-wide templates (no department) still show on Company Overview only; there is 1 of them.

**Folder to department map** (`scripts/import-department-forms.ts`, `FOLDER_TO_SLUG`): each top-level folder of ANRI's `ANRI FORMS CY2026` tree maps to one department. The one exception is the Mine Engineering and Equipment folder, split by subfolder: the equipment-maintenance, cost-and-billing and equipment-forms subfolders (43 forms, MOED) go to Mine Operations and Equipment, and the ore-reserve/map-planning, mine-development/production-plan and mine-rehabilitation-plan subfolders (9 forms, METD) go to Mine Engineering and Tenement. This follows Ma'am LJ Aying's clarification (Dec 7, 2026). It is for the initial rollout and the two may be merged later. Merging would only mean changing the listing filter on the Forms page, not the data: every form keeps its `department_id` and nothing needs re-importing.

**Separation is a listing rule, not a security boundary**: the Forms page and Related forms section show a user their own department's forms by default and let them browse others, but there is no RLS rule hiding one department's forms from another. The forms are blank templates, not records, and the client's concern is organization (people finding the right form), not secrecy. Don't build access control on `department_id` here; if that ever changes it needs real policies.

**Re-running the import**: a revised form with the same filename is skipped on re-import. To replace it, delete the old one on the Forms page first, then re-run. A revision with a new code (e.g. 10F01A to 10F01B) is listed alongside the old one until the old one is deleted. The import skips Office lock files (`~$...`) and dotfiles, and its summary reports any ignored non-Word/Excel files (e.g. PDFs) instead of dropping them silently.

**The two new departments**: `0041` adds Mine Quality Control and Shipment Department (`mine-quality-control-shipment`) and Systems Management Office (`systems-management-office`), both with accounts, because ANRI has forms for them. The migration is idempotent (`on conflict (slug) do nothing`).

**Adding ANRI's pending forms**: either drop the files in the right folder and re-run `npx tsx scripts/import-department-forms.ts --root "<path>"`. It skips files already imported (same department and file name) and aborts on any folder it has no mapping for, so a new department's folder needs a line in `FOLDER_TO_SLUG` first. Or upload one at a time: Company Overview's "Official document templates" card now has a Department select (empty = company-wide). The action (`uploadDocumentTemplate` in `src/app/(app)/departments/template-actions.ts`) validates the id against `departments` server-side (an unknown id is an error, never a silent company-wide upload), stores `reference_code` from the filename, leaves `process_group` null, and uses the path `forms/<department-slug>/<uuid>-<safe name>`, the same as the import script. It revalidates `/forms` and `/departments`.

**Ruling: `document_templates.department_id` is `on delete set null`**, matching the schema's other department FKs. No app path deletes departments. If one is ever deleted directly in SQL, its forms would reappear as company-wide templates on Company Overview. Delete or reassign them.

**Verified live** (throwaway supervisor, real Company Overview form in Edge via Playwright): a `.docx` named `ANRI-SP-EMS-99F01, Claude Test Form.docx` uploaded to Systems Management Office appeared on `/forms?dept=systems-management-office` with code `ANRI-SP-EMS-99F01` and not on Company Overview; one uploaded with no department appeared on Company Overview only; a tampered department id was rejected with an error. Both test uploads (rows and storage objects) were deleted afterward, leaving 380 department rows, 1 company-wide template, and 380 objects under `forms/`.

## Task-completion PDF: `ANRI-TASK-` reference numbers and a Download PDF button (this session, migrations 0038–0040)

A task that reaches `done` now gets a permanent reference number and can be downloaded as a one-page PDF certificate from its detail page.

**Reference-number scheme**: `ANRI-TASK-<year>-<sequence>` (e.g. `ANRI-TASK-2026-000004`), with the sequence zero-padded to six digits. It's assigned by `next_task_reference_number()` (`0038_task_reference_numbers.sql`) from `handle_task_assignee_status_change()`, only on the terminal "task fully complete" branch, so a single step that finishes with more steps still to go never consumes a number. A cancelled task reaching that same branch (via a cancel-then-complete-last-step path) and a done task cycling back through it (via `block_step_rpc`/`unblock_step_rpc`) were both found, in the final whole-branch review, to be able to consume a number they shouldn't — closed in `0040_task_reference_number_hardening.sql` by filtering out `status = 'cancelled'` and making the assignment `coalesce`-based (write-once), same spirit as 0039's security correction. `0040` also moved the counter's year boundary from UTC to Asia/Manila (this project's established convention for user-facing dates — see `src/components/ui/local-datetime-field.tsx`'s comment) and closed a remaining table-level `GRANT ALL` gap on `task_reference_counters` left over from 0039. The counter lives in `task_reference_counters` (one row per year, created on first use) and is bumped with a single `INSERT ... ON CONFLICT DO UPDATE ... RETURNING`, which is atomic under concurrent completions across departments. `0039` locked that table and the function down after finding, via live checks, that Supabase's default grants had left them reachable by `anon`/`authenticated`. The number is stored on `tasks.reference_number` (unique, nullable until the task is done). Tasks completed before `0038` was applied have `reference_number = null` and always will (the column is only ever set going forward) — their detail page shows no Download PDF button, per the button-gating note below.

**Why it's distinct from ANRI's own form-type codes**: the `ANRI-TASK-` prefix identifies a single completed task's record. It is generated by the database for each task and is not a code for a type of form or document. Don't reuse the prefix, or a sequence scheme that could be confused with form-type codes, for anything else.

**On-demand generation, nothing stored**: the PDF is never written to Storage or the database. `GET /tasks/[id]/pdf` (`src/app/(app)/tasks/[id]/pdf/route.ts`) reuses `getTaskDetail()`, which goes through the same RLS (`can_view_task()`) as the detail page, decrypts title and description with the normal read-site decryption, and renders via `renderTaskCompletionPdf()` (`src/lib/task-pdf.tsx`) on each request. Reasons: the source data is already encrypted at rest and the route is the only place that can decrypt it, so a stored copy would be a second encrypted-at-rest artifact to keep in sync and to protect (and a plaintext one would defeat the encryption); a regenerated PDF always reflects current data and current authorization; and a per-request render avoids a new storage bucket and cleanup path. The 200 PDF response carries `Cache-Control: private, no-store`. An unauthenticated request returns 401. A task that isn't visible to the viewer returns 404 whether it doesn't exist or is hidden, same as the detail page. A task that isn't `done` returns 400, and so does a `done` task with a null `reference_number` (legacy pre-0038 tasks — see above). A render failure returns a generic 500 with no internal detail, logged server-side only via `console.error`. The no-leaked-detail discipline matches the sibling attachment and profile-file routes, but their decrypt failures return 410, not 500.

**Button**: a plain `<a href="/tasks/[id]/pdf">Download PDF</a>` in the detail page's action-button row (`src/app/(app)/tasks/[id]/page.tsx`), shown only when `task.status === "done" && task.reference_number` — the `reference_number` check excludes legacy tasks completed before `0038`, which would otherwise 400 when clicked. It is a navigation, not a Server Action, since it's a GET download.

**Verified**: `npx tsc --noEmit`, `npx eslint .` and `npm run build` all pass. In a real browser (Edge, via Playwright against `npm run dev`) with a throwaway single-step task completed through the real trigger, the done task showed the "Download PDF" link and clicking it downloaded `ANRI-TASK-2026-000004.pdf` (about 90 KB, starts `%PDF-`), and an in-progress task showed no link. The throwaway test user, its two tasks, and its allowlist entry were deleted afterward, and follow-up selects confirmed zero rows remain. The sequence counter did advance for the verification task, so that number is used up.

## Migration 0037: `can_view_task()` gated chain visibility on step status (this session)

**Root cause (confirmed via a direct `pg_proc` read before writing any code, not assumed)**: the live `can_view_task()` function (from `0036_security_hardening.sql`) granted chain-based visibility to *any* assignee in the task's relay chain — `exists (select 1 from task_assignees a where a.task_id = p_task_id and (a.profile_id = auth.uid() or ...))` — with no check on that row's own `status`. A later step's assignee could see the task (and its full chain, comments, attachments, audit log — every SELECT policy that matters routes through this one function) the moment the task was created, before the step ahead of them had done anything. Confirmed by reading the live function body via the Management API before touching the migration file.

**Fix** (`0037_task_visibility_hierarchy.sql`): added `and a.status <> 'pending'` to that `exists` clause. `created_by`, `is_boss_or_supervisor()`, and the `task_visibility` branch are untouched and remain unconditional, per the design doc's Approach 3 (`docs/superpowers/specs/2026-12-02-approval-pdf-visibility-assistant-design.md`).

**Verification — live, on production (`dhbjfbdvsybwbbaxmnad`), not just the local file**:
- `supabase db push --remote --yes` applied `0037`; `supabase migration list --remote` and a direct `select prosrc from pg_proc where proname = 'can_view_task'` via the Management API both confirmed the live function body contains `a.status <> 'pending'`.
- No test accounts with password auth exist in this project (every real profile signs in via Google OAuth only — confirmed `encrypted_password is null` for all). Per this task's instructions, the "two real accounts" scenarios were verified against two actual existing profiles in different departments (General Contractor, Human Resources) by setting `request.jwt.claims`/`role authenticated` for each profile's UUID in direct SQL against production and reading through the *real* RLS-governed `tasks`/`task_assignees` SELECT policies (not just calling the function directly) — this exercises the exact same code path PostgREST/the browser session would, just scripted instead of clicked. Temporary two-step tasks were created via `create_task_rpc` for this, then deleted (cascade) immediately after:
  - Before step 1 completed: the step-2 department's account got 0 rows back from both `tasks` and `task_assignees` for the task (and `can_view_task()` returned `false`) — confirms the gap was real and is now closed.
  - After step 1 was completed via `complete_step_rpc`: the same account could see the task and both assignee rows, including step 1's `done` history — confirms the trickle-down behavior.
  - A `boss_boss` account could see the same pending-step task throughout, including before step 1 completed — confirms the Boss/Supervisor branch stayed unconditional.
  - A task created with the creator assigned to no step at all (`created_by` only) remained visible to its creator — confirms that branch stayed unconditional.
- Regression check against **existing real production data**: several pre-existing single-step tasks (which, per `0023`, always start `'active'`, never `'pending'`) remained fully visible to their real assignees — zero behavior change for the common case.
- `'skipped'` status: grepped `complete_step_rpc`, `confirm_step_rpc`, `block_step_rpc`, `unblock_step_rpc` across all migrations — none of them ever set `task_assignees.status = 'skipped'`, so this state isn't currently reachable through the app. The `<> 'pending'` comparison already handles it correctly regardless; not live-tested since there's no way to produce it.
- `database.types.ts` regenerated from the live schema. The diff is larger than a pure line-wrap (a newer `supabase gen types` CLI version was used than last generated this file — adds `ComputedFields: never` per table, wraps some RPC `Args`/`Returns` onto multiple lines, bumps the embedded `PostgrestVersion` string, tweaks generic-constraint parenthesization), but contains **zero** actual table/column/RPC signature changes — verified by diffing with those known cosmetic patterns filtered out.
- `npx tsc --noEmit`, `npx eslint .`, `npm run build` all clean.

## Correction: migration 0036 was committed but never actually deployed until now

The entry below originally claimed migration 0036 was "applied to live DB and
verified" — that was wrong. While setting up to apply an unrelated later
migration, `supabase migration list --remote` showed 0036 present locally
but absent from production (every migration through 0035 matched; 0036 did
not). The fix it describes had been sitting in the repo, unapplied, since it
was written. **Actually applied and verified live** as of this session: via
`supabase db push --remote --yes`, confirmed both by `migration list --remote`
showing 0036 matched and a direct Management API query confirming
`is_active_member()` exists in `pg_proc`. Root cause of the original wrong
claim isn't known — worth treating any "applied and verified" note on an
older entry with the same skepticism this file otherwise reserves for
fresh ones, and re-confirming live rather than trusting the written record,
exactly the standing lesson this file already argues for elsewhere.

## Third security review (this session, migration 0036 — now genuinely applied to live DB and verified)

- **High — removed/non-allowlisted accounts kept access.** Allowlist + deactivation were only checked once, in `/auth/callback`. A removed user's existing session kept working, and anyone could get a session by finishing the PKCE exchange themselves without hitting the callback. Fix: new `is_active_member()` (profile not deactivated AND email allowlisted); `handle_new_auth_user` now refuses non-allowlisted sign-ups; a RESTRICTIVE `<table>_active_member_only` policy on every table; `my_role`/`my_department_id`/`is_boss_or_supervisor`/`has_permission`/`is_any_admin`/`can_view_task`/`can_act_on_step`/`is_conversation_participant` all return false/null for inactive accounts; `remove_user_rpc` deletes the user's `auth.sessions`; the middleware calls `is_active_member` and signs inactive users out (it fails open on RPC error, so it's safe to deploy before the migration). **Consequence: an email removed from the allowlist now loses access immediately, not just at next sign-in.**
- **High — `update_account_rpc` let a `manage_accounts` Admin demote the President/Supervisor** (it only guarded the role being granted). Now also guards on the target's current role.
- **Medium — `update_admin_role_rpc` let a `manage_roles` Admin widen a role that's already assigned** (incl. their own), skipping two-admin approval. Non-President editors can now only rename/remove permissions on assigned roles.
- **Medium — open redirect** in `/auth/callback` via `?next=@evil.com`. `next` must now be a plain same-site path.
- **Low — upload filenames were used verbatim in Storage keys.** Now sanitized via `safeStorageName()` (`src/lib/storage-path.ts`); the original name stays in `file_name`.
- **Allowlist removal guard**: since removing an email now revokes access immediately, `remove_allowed_email_rpc` refuses to let a non-President remove a President/Supervisor email, and refuses anyone removing their own.
- **Low — no message size cap**: 5000 chars (`MAX_MESSAGE_LENGTH`) in the textarea + action; `send_message_rpc` caps the ciphertext at 30000.
- **Dependabot** (`.github/dependabot.yml`): weekly npm update PRs.
- **Dependencies**: Next.js 16.3.0 → 16.4.3 (multiple critical RCE advisories), plus `npm audit fix` (sharp, zod, source-map-js). `npm audit` now clean.
- **Next.js 16.4.3 → 16.4.6** (security advisory flagged by Next.js's own build tooling). Same-major patch bump, no codemod needed. `next` is pinned exactly (`"16.4.6"`, no caret) and `eslint-config-next` moved to 16.4.6 to match.
- **Supabase Auth config (applied via Management API)**: email/password provider disabled (all 6 accounts are Google; app only uses `signInWithOAuth`). Session inactivity timeout/timebox NOT set — requires Pro plan.
- **Shelved for budget — no database backups.** Free plan: 0 backups, PITR off. Pro (~$25/mo) would add daily backups and unlock session timeouts. Revisit before handover/production; until then a manual `npx supabase db dump` is the only safety net.

## Three client-requested features from a live meeting: seen receipts, group member list, personal file repository (this session, migration 0035)

Relayed from a client meeting: "add seen on the messages," "show names for those who are present on the groupchat," "repository for each person to store their files."

**Seen receipts**: no schema change needed — reused `conversation_participants.last_read_at`, the same column `mark_conversation_read_rpc` already maintains for the unread badge. A message counts as seen by someone once their `last_read_at` reaches or passes that message's `created_at`. `getConversationMessages()` (`messaging-queries.ts`) now also returns each other participant's read state; `MessageThread` shows "Seen" (1:1) or "Seen by all" / "Seen by X, Y" (group) under the last message in the thread, but only when that last message is the viewer's own — matches how most chat apps show read receipts, not one per message. Known limitation, documented in code: there's no broadcast for "read," only for new messages, so the indicator only updates on the next poll cycle (≤20s) unless a new message arrives first.

**Group member list**: `messages/[id]/page.tsx` already computed every participant except the viewer (for the group title fallback) — just added a "Members: You, A, B, C" line under the conversation title for group conversations, always showing everyone regardless of whether the group has a custom name.

**Personal file repository** (migration `0035_personal_files.sql`): the one requiring a real scope decision, put to the user directly — fully private (no admin bypass, not even the President), matching messaging's existing precedent, over "admin-visible" or "department-visible" alternatives. New `personal_files` table + `personal-files` storage bucket, same encrypted-at-rest pattern as `task_attachments` (not `document_templates`, which is intentionally unencrypted) since this is private personal content, not a company reference form. Files are encrypted client-upload-side with `encryptBuffer` before reaching Storage, decrypted only by a dedicated download route (`profile/files/[fileId]/route.ts`) that checks ownership via the RLS-scoped `personal_files_select` policy — a plain signed URL would just hand back ciphertext, same reasoning as the existing task-attachment download route. No insert/update/delete RLS policies on the table; writes go through `profile/files-actions.ts` using the service-role client with ownership checked in application code before every call (same shape as `document_templates`/`task_attachments`, avoiding the documented WITH-CHECK-with-a-lookup rejection class). Storage path convention `<owner_id>/<uuid>-<filename>` gives the storage policies a defense-in-depth ownership check too. Surfaced as a new "My files" card on the existing `/profile` page rather than a new sidebar nav item — matches the "low-footprint" precedent already set by nicknames for personal (not company-wide) settings.

**Verification**: `tsc`/`eslint`/`npm run build` all clean. Migration applied via `supabase db push`, then independently confirmed live via the Management API — all 4 RLS policies (1 table + 3 storage), the table's 7 columns, and the bucket's config (private, 25MB limit, `application/octet-stream` only) all checked directly against `pg_policies`/`information_schema`/`storage.buckets`, not just the CLI's success message. `database.types.ts` re-verified against a real `supabase gen types` run — byte-identical, as with every migration this session.

## Mobile overflow, round 2: the real root cause was a bare `grid` with no base column count (this session, no schema changes)

The previous fix (`min-w-0` on truncated flex text + `overflow-x-hidden` on `<main>`) stopped the page from scrolling horizontally, but the user's follow-up screenshot showed the same content now silently clipped instead of actually fitting — worse in a way, since it disappeared rather than being reachable by scroll. That was the real signal: `overflow-x-hidden` was correctly containing an overflow, but something was still overflowing.

Found it: every multi-column grid in the app (`grid gap-4 lg:grid-cols-2`, `grid gap-3 sm:grid-cols-2 xl:grid-cols-3`, etc.) relied on a responsive-prefixed `grid-cols-N` class but never set an explicit base one. Tailwind's `grid-cols-N` utilities generate `grid-template-columns: repeat(N, minmax(0, 1fr))` — the `minmax(0, ...)` is what stops a column from growing to fit its widest child's content. Without an explicit base class, the single mobile column had no `grid-template-columns` at all below the breakpoint, so the browser's default `auto`-sized implicit track applied instead, which has no such protection — it happily grows to fit content, dragging the whole page wider. `min-w-0` on individual flex children (the round-1 fix) can't compensate for an ancestor grid track that was never constrained in the first place.

Fixed by adding an explicit `grid-cols-1` before every responsive prefix, across all 7 occurrences of this pattern app-wide (`dashboard/page.tsx`, `departments/page.tsx` ×2, `department-dashboard.tsx`, `tasks/page.tsx`, `department-tiles.tsx`, `create-meeting-form.tsx`) — not just the one the screenshot happened to show, since they all shared the exact same gap. `overflow-x-hidden` on `<main>` stays as the defense-in-depth backstop from round 1.

**Lesson for next time this pattern shows up**: a Tailwind grid meant to be responsive should always declare its base-breakpoint column count explicitly, never rely on the implicit single-column fallback — that fallback is what's missing `minmax(0, ...)`.

**Verification**: `tsc`/`eslint`/`npm run build` clean.

## Mobile horizontal-scroll bug on Dashboard/Needs attention, round 1 (this session, no schema changes)

User reported a horizontal scrollbar on the Dashboard's mobile view via an iPhone-width screenshot. Root cause: `TaskMiniList`'s truncating title `<span>` (the "Needs attention" widget) was a flex child with no `min-w-0` — Tailwind's `truncate` utility (`overflow:hidden; text-overflow:ellipsis; white-space:nowrap`) does nothing on its own inside a flex row, since flex items default to `min-width: auto` (their content's intrinsic width), so the item never actually shrinks below its full unbroken text width. A long task title just forced the row, and the whole page, wider than the viewport instead of ellipsizing — visible as content cut off at a fixed pixel offset rather than wrapping to the screen width.

Fixed the actual bug (`min-w-0 flex-1` added to the truncating span in `task-mini-list.tsx`) and proactively fixed the identical pattern already sitting in `messages/page.tsx`'s conversation list (written earlier this same session with the same missing `min-w-0`, not yet reported but certain to surface the same way on a long conversation name). `document-templates-card.tsx` already had this right and was the reference for the fix.

Also added `overflow-x-hidden` to `AppShell`'s `<main>` as a defense-in-depth safety net, not a fix for this specific bug — so a future component that forgets `min-w-0` on truncated flex text clips locally instead of dragging the entire page into horizontal scroll again.

**Verification**: `tsc`/`eslint`/`npm run build` clean. Can't visually verify on an actual mobile viewport in this environment; the fix follows a well-understood, standard CSS mechanism (documented Tailwind/flexbox behavior), not a guess.

## Four more UI fixes from a screenshot round of Tasks/Calendar/Messages/Accounts (this session, no schema changes)

Same live-screenshot-and-brainstorm pattern as the dashboard pass, this time across five tabs. User confirmed the two-admin approval flow works, then picked all four raised items.

- **Task type color was genuinely dead data.** `task_types.color` (one of 7 options picked at creation) was fetched everywhere task types show up but never actually rendered — `TaskCard`, the task detail page, and `TaskTypesManager`'s own chip list all showed every type in flat gray regardless of what was picked. New `taskTypeColor()` helper (`constants.ts`, maps all 7 `COLOR_OPTIONS` to dot/badge classes) wired into all three places.
- **Overdue tasks didn't stand out on the Tasks grid.** `TaskCard` now shows the due date as a red "Overdue · <date>" badge (reusing `NEEDS_ATTENTION_BADGE.overdue`, the same one built for the dashboard) instead of plain gray text, when the deadline has passed and the task isn't done/cancelled.
- **Calendar's month/week/list toggle had no visible active state** — confirmed by reading `@fullcalendar/core`'s actual bundled CSS rather than guessing: the active-button selector only exposes `--fc-button-active-bg-color`/`--fc-button-active-border-color` as theme variables, no active-text-color counterpart. Set those two (to the brand color) plus the rest of the button theme variables in `globals.css`, with one explicit `color: #fff` override on the active/pressed selector since that part genuinely can't be expressed as a variable.
- **Messages conversation list showed no message preview and no visual weight difference for unread** (only a small blue dot). `getConversations()` (`messaging-queries.ts`) now also fetches each conversation's latest message — no per-row "latest" query in Postgres without a view, so it fetches every message for the visible conversations, sorted, and keeps the first (most recent) per conversation in JS, same pattern used for the calendar's "current holder" resolution. Decrypted server-side like every other message body. List rows now show that preview, and unread rows render bold/full-contrast while read ones are visually quieter.

**Verification**: `tsc`/`eslint`/`npm run build` clean. The new messages query relies on the existing `messages_select` RLS policy (`is_conversation_participant(conversation_id)`) for scoping — confirmed that policy exists before writing the query, no new access-control surface.

## Pending-approval badge on the Accounts nav item (this session, no schema changes)

User asked for a notification on Accounts when there's an admin-role grant awaiting their approval — same idea as the existing Messages unread badge, which already existed as a pattern to copy.

`AppLayout` now calls `getMyPermissions()` directly (replacing a separate `is_any_admin()` RPC call — `canAccessAdmin` is just `hasAnyPermission(permissions)`, so this is also a small simplification, one fewer round trip) and, only when the caller actually holds `approve_admin_requests`, fetches a new count-only query (`getPendingApprovalCount()`, `admin-queries.ts`) and threads it through `AppShell` → `Sidebar` as `pendingApprovalCount`. Deliberately gated on the specific permission rather than `is_any_admin()` — an Admin who can only manage task types, say, has no way to act on an approval request, so showing them a count would just be confusing.

Rendered as an amber badge (`Sidebar`), not the Messages badge's blue — amber reads as "needs your action," consistent with the amber "Pending approval"/"Needs focus" language already used elsewhere in Accounts and the dashboard, distinct from "you have unread info."

**Verification**: `tsc`/`eslint`/`npm run build` clean. Existing `admin_approval_requests_select` RLS (`is_any_admin()`) already scopes the count query correctly — no new access-control surface.

## Calendar coloring: by current holder, not creator; President gets its own legend color (this session, no schema changes)

User reported real confusion from a live screenshot: a task he'd created and assigned to a department showed as the calendar's gray "Unassigned" color, even though its assignee chain clearly had an active department step. Root cause: `taskCalendarColor()` was always colored by `tasks.creator_department_id` — the department of whoever *created* the task — not who it's currently assigned to. Since the President (`boss_boss`) isn't tied to any department, every task he personally creates had `creator_department_id = null` regardless of which department the chain was actually running through.

**Fix**: `calendar/page.tsx` now queries `task_assignees` for each task's one non-terminal step (`status in (active, pending_approval, blocked)`) and colors/labels by *that* — resolving through the assignee's own department if it's a department-type step, or the assignee's profile's department if it's an individual-type step. Falls back to `creator_department_id` only for tasks with no live step (i.e. already done, where the dot color is overridden to neutral gray anyway regardless).

**Follow-up ask, same conversation**: give President-held tasks their own distinct legend color rather than folding them into "Unassigned" (an individual assignee step with no department, which is what a President-assigned task looks like) — "to show hierarchy." Added `PRESIDENT_TASK_COLOR` (`constants.ts`, reuses the exact brand gold hex rather than inventing a new hue) and an `isPresidentTask` check in `taskCalendarColor()` that takes priority over department color (but still loses to the done/blocked/overdue overrides, unchanged). The calendar's dynamic legend row is now sorted President-first, then departments alphabetically, "Unassigned" last, instead of arbitrary query order — a small extra nod to "show hierarchy" beyond just the color.

**Verification**: `tsc`/`eslint`/`npm run build` clean. `task_assignees_select`'s existing RLS policy (`can_view_task(task_id)`) already scopes this new query to the same visibility as the tasks list itself, so no new access-control surface was added.

## Dashboard polish pass (this session, no schema changes)

User shared a live screenshot of Company Overview and asked for a UI brainstorm; picked "continue with everything raised" but explicitly keep the visible test data (`test`, `asd`, etc.) in place rather than clean it up.

- **"Needs attention" now color-codes by reason.** `TaskMiniList`'s `meta` string was plain gray text regardless of whether a task was overdue, blocked, or just due soon — the app already had a `Badge` component and used colored badges for task step statuses, just not here. Added an optional `metaBadgeClassName` to `MiniItem`, and a new `NEEDS_ATTENTION_BADGE` map in `constants.ts` (red for overdue/blocked, amber for due soon) wired in on both the company-wide dashboard and the per-department dashboard's "Needs attention" widget.
- **Department cards now carry health as a border + tint, not just a corner dot.** A single-color dot on a 14-card grid is easy to miss scanning quickly. New `HEALTH_CARD_STYLES` map in `constants.ts` adds a colored left border + faint background tint for yellow/red departments (green stays the plain default border) — applied to both `DepartmentTiles` (dashboard widget) and the Company Overview page's own department grid. The dot stays too; this is additional redundant encoding, not a replacement.
- **Completion-rate stats gained a thin progress bar** under each percentage (today/week/month/all-time), colored red/amber/emerald by rate — the card previously left visible empty space under the text-only stats.
- **Brand gold now shows up on secondary interactions, not just primary buttons.** Department card hover borders switched from generic zinc to `hover:border-brand`, and a global `:focus-visible` outline in `globals.css` uses the brand color — a small, universal touch (every focusable element, not just ones edited individually) that also reinforces keyboard-accessibility styling.
- **Announcements empty state got a small icon** instead of being bare gray text, matching the sidebar's icon language.

**Verification**: `tsc`/`eslint`/`npm run build` clean. **Not yet done**: visual check — same caveat as the prior UI pass, no screenshot tooling in this environment, so contrast/legibility of the new tints and progress-bar colors need a live look.

## UI overhaul: brand color, sidebar icons, spacing pass (this session, no schema changes)

Client feedback said "improve the UI" with no concrete direction, so this was brainstormed fresh rather than derived from a specific complaint, then the user picked all three ideas ("do 1-3"). Pure frontend/Tailwind — no migration, no `database.types.ts` change.

**1. Brand color**: the "primary action" button/active-state class combination (`bg-zinc-900 ... text-white ... hover:bg-zinc-800 ... dark:bg-zinc-100 dark:text-zinc-900[...]`) turned out to be genuinely consistent across the whole app — confirmed via grep across ~23 files before touching anything, so a systematic swap was safe rather than guesswork. Added `--brand`/`--brand-hover` tokens to `globals.css`'s `@theme inline` block (gives `bg-brand`/`hover:bg-brand-hover`/etc. utilities the same way `--color-background` already does), sampled from the real logo gradient (`public/icons/icon.svg`) and darkened for WCAG-safe contrast with white text. Deliberately kept **identical in light and dark mode** rather than following the old zinc scheme's light/dark inversion — that inversion existed only as a generic "high-contrast chip" adaptation, not a deliberate brand choice, and a brand color should read the same in both themes. Swept into every one of those ~23 files (primary buttons, active nav/tab states, the message-bubble "mine" state, the announcement carousel dot).

**2. Sidebar icons**: no icon library in the project (`package.json` has none), and eight glyphs didn't justify adding one — hand-wrote a small stroke-based SVG set in `src/components/nav/nav-icons.tsx` (Dashboard/Company/Tasks/Calendar/ActivityLog/Messages/Announcements/Accounts) instead. `Sidebar`'s `NAV_ITEMS` now carries an `icon: ComponentType` per entry.

**3. Spacing/density pass**: audited page-container and card padding conventions across the app first (`Card` is `p-4` everywhere via the shared component; page containers are `flex flex-col gap-4` everywhere except the task detail page's deliberate `gap-6` for its more complex section stack) — found the codebase already internally consistent, not actually inconsistent, so a blind sweep would have just been churn. Also weighed against a real, conflicting earlier signal: the client called the dashboard "so empty," which argues against blanket-adding whitespace. Made one proportionate, additive, low-risk change instead: `AppShell`'s main content padding gained an `lg:p-8` step (was capped at `sm:p-6`) for more breathing room on wide desktop monitors, where this internal tool is mostly used.

**Verification**: `tsc`/`eslint`/`npm run build` all clean. **Not yet done**: any visual check — this session has no screenshot/browser tooling, so the color/icon/spacing result needs a sanity-check pass once deployed, especially the new gold's contrast and the hand-drawn icons at actual sidebar size.

## Branding: real ANRI logo + letter template (this session, no schema changes beyond a storage upload)

User dropped `logo.jpg` (the Arc Nickel Resources Inc. logo) and `ANRI LETTER TEMPLATE 2026.docx` into the project root and asked to have them "arranged" into the actual app rather than left as loose files.

- `public/anri-logo.jpg` — used in the Sidebar header (replacing the app name as plain text), the login page (above the sign-in heading), and `/auth/auth-error`.
- `public/icons/icon.svg` — the generic dark-square "A" placeholder favicon replaced with a simplified three-peak mountain mark using a gradient approximating the logo's real gold tones, legible at small favicon sizes without being a literal reproduction.
- The letter template was uploaded straight into the existing `document_templates` feature (Company Overview → official document templates) via a one-off script using the service-role client — the same storage bucket + table the real `uploadDocumentTemplate` Server Action writes to, so it shows up exactly like a template an admin uploaded through the UI. The script and the loose root-level copies of both files were deleted after the upload succeeded; nothing extra left in the repo root.

## Self-service nicknames (this session, migration 0034)

User's ask: some employees sign in with a personal Google account whose display name isn't their real/preferred name — let them set their own nickname. First self-service profile field since `profiles_update_self` was dropped in `0019` (it let anyone grant themselves `boss_boss`) — `update_my_nickname_rpc` only ever touches the caller's own `nickname` column, so it can't reopen that hole.

**First self-service settings surface at all**: a minimal `/profile` page, reached by clicking your own name in the TopBar (no new sidebar nav item — kept it low-footprint). Room to grow later (avatar upload, etc.) without needing a new entry point each time — the page itself already has a natural "more settings" home.

**One shared helper, swept everywhere**: `personDisplayName()`/`PersonLabel` (`src/components/ui/person-label.tsx`) was already the single place every name display in the app went through — `nickname || full_name || email` is now the priority there, and every `profiles(...)` select across the codebase (tasks, comments, audit trails, announcements, messaging, admin activity trail, the Accounts table) got `nickname` added to its column list so the change actually shows up everywhere, not just in new code. `nickname` is optional on the `PersonLike` interface specifically so any select that's missed just degrades gracefully instead of breaking.

**Verified**: `tsc`/`eslint`/`npm run build` clean; column and RPC confirmed present live via direct query; `database.types.ts` re-verified against a real `supabase gen types` run post-apply (cosmetic line-wrap diff only, as with every prior migration this session).

## Messaging upgraded to instant push (this session, migration 0033)

Follow-up to the lightweight messaging feature above, same night — the user asked what it'd take to make delivery instant instead of polled, chose to build it. Verified the exact Supabase Realtime Authorization/Broadcast-from-Database API against current docs via WebSearch/WebFetch before writing any SQL, rather than relying on training-data recall for an unfamiliar, security-relevant system-schema surface (`realtime.messages`).

**How it works**: an `AFTER INSERT` trigger on `messages` (`broadcast_new_message()`, calling `realtime.send(...)`) broadcasts only `{conversation_id, message_id}` — never message content — over a private channel named `conversation:<id>`. A new RLS policy on `realtime.messages` reuses `is_conversation_participant()`, so only actual participants can even receive the ping (same privacy model as the rest of messaging — no admin bypass). The client subscribes to that channel and, on receiving a ping, calls the existing `fetchMessages` Server Action — the same decrypt-server-side path used everywhere else, just triggered by a push instead of a timer. This was the whole point of designing it this way: message content (encrypted or not) never touches Realtime, so there's nothing new to keep in sync with `src/lib/encryption.ts`.

The old 4s poll is now a 20s fallback safety net (dropped socket, missed event), not the primary delivery path.

**Verification**: `tsc`/`eslint`/`npm run build` clean; trigger and RLS policy both confirmed present live via direct query (not just the CLI's success message); did an actual end-to-end smoke test — inserted a real test message via the Management API inside a transaction that also cleaned up after itself, confirmed the trigger fired with no error. While verifying, found the user had already independently tried the feature live (a real 3-person group conversation with one message) — left it alone, it's genuine usage, not test residue to clean up.

## Lightweight internal messaging (this session, migration 0032)

Client's ask: "its own messaging system inside of it." Scoped down with the user to *lightweight* — DMs and small group chats, an unread badge, tied to the existing people already in the app. Built and shipped same-night per explicit "run it," without a formal plan-mode round-trip (the user was heading to sleep and unavailable to review a plan) — design decisions made directly, same rigor as the rest of this session (verified typecheck/lint/build, confirmed live against the database with `pg_query`/`gen types` before considering it done).

**New tables**: `conversations`, `conversation_participants` (join table, `last_read_at` drives the unread badge), `messages`. RPC-only writes (`create_conversation_rpc`, `send_message_rpc`, `mark_conversation_read_rpc`), matching the established convention — no direct insert/update policies on any of the three tables.

**Deliberately private, a new stance distinct from tasks**: `is_conversation_participant()` has no `is_boss_or_supervisor()` bypass at all — unlike task visibility, Boss/Supervisor get zero special access to conversations they're not part of. Messaging carries the ordinary privacy expectation of a DM/group chat, not something meant to be broadly visible the way task content is.

**No Supabase Realtime — polling instead, and this was a real architectural call, not an oversight**: message bodies are encrypted the same way task titles/comments/announcements already are (`src/lib/encryption.ts`), and the encryption key never reaches the browser. Raw Postgres `postgres_changes` realtime would stream ciphertext directly to a subscribed client with no way to decrypt it. Rather than build server-side broadcast (decrypt server-side, push over a Realtime channel — a real feature in its own right), the thread view polls a Server Action (`fetchMessages`) every 4 seconds while open — same decrypt-on-the-server pattern every other page here already uses, just refreshed periodically instead of pushed instantly. Worth reconsidering if the client wants closer-to-instant delivery later; the polling interval is the whole tradeoff, isolated to one constant in `src/components/messages/message-thread.tsx`.

**Sending marks your own copy as read** (`send_message_rpc` updates the sender's own `last_read_at`, not just the recipients') — without this, your own conversation would show as unread immediately after you post in it.

**Verification status**: `tsc`/`eslint`/`npm run build` clean; migration `0032` confirmed applied and its three tables confirmed present via a direct query, not just the CLI's own success message; `database.types.ts` verified against a real `supabase gen types` post-apply (cosmetic line-wrap diff only). **Not yet done**: any actual manual click-through testing — this shipped without the user available to test it live, same-night. First thing worth doing next session is just opening `/messages` and sending a real message between two accounts.

## Second security review (this session, migrations 0030-0031)

Prompted by how much authorization surface the admin-roles work added — a full inventory of every RLS policy, RPC, storage policy, server action, and page guard, done fresh rather than assumed from memory. Findings, most severe first:

- **Critical, confirmed exploitable**: `tasks_insert`, `announcements_insert`, and `calendar_events_insert` had **no role check at all** live in production — just `created_by`/`author_id = auth.uid()`. Verified directly against `pg_policies`, not migration-file history (their role checks were progressively simplified away during the 0007-0012 "mysterious RLS rejection" saga and never restored once creation moved to RPCs). Same class of bug as the original critical finding in the first security review (`0019`), just on the INSERT side, which never got the same audit. Any Employee could have created tasks, posted company-wide announcements, or scheduled company-wide meetings by calling the Supabase client directly instead of going through the app UI. Fixed in `0030` — dropped all six vestigial insert policies (`task_assignees_insert`/`task_visibility_insert`/`task_attachments_insert` had the same shape of gap at lower severity); confirmed via `pg_policies` post-apply that all six are gone.
- **Low**: three debug functions from the `0009` RLS-debugging saga were still live and callable by any authenticated user, including `debug_try_insert_task` which performs a real INSERT+DELETE against the live `tasks` table. Plus `can_create_task()`, orphaned since `0012`. All four dropped in `0030`, confirmed via `pg_proc` post-apply.
- **Functional regression, not access-control**: `0023` (this session, fixing the to_do/in_progress status bug) rebuilt `create_task_rpc` from a base that predated `0016`'s terminal-step fix, silently reverting the guarantee that a chain's last step can never require confirmation (which would otherwise strand it in `pending_approval` forever — nothing has a "next step" to confirm it). The app's UI (`assignee-chain-editor.tsx`) independently normalizes this before submitting, so it hasn't caused a real stuck task — but the DB is supposed to be the actual guarantee, per this project's own "frontend checks are UX only" principle. Restored in `0031`, confirmed via `pg_proc` post-apply.
- **Clean**: `npm audit` reports 0 vulnerabilities. CSP/security headers unchanged and intact. `.env.local` secrets correctly un-prefixed and gitignored. Every table's write path is now either RPC-only or has an explicit, audited RLS policy — no table has a write policy that's merely vestigial anymore (task-relay + admin-roles + everything else).

**Lesson worth keeping**: the original `0019` cleanup specifically targeted UPDATE/DELETE policies left behind when their writes moved to an RPC. The exact same failure mode existed on the INSERT side the whole time and was never caught, because nobody went back and re-applied that same audit lens to `create_*_rpc` once those existed. Any future RPC migration should explicitly check whether the table's original INSERT policy (not just UPDATE/DELETE) is now vestigial.

Living handoff document for future work on this project (including drafting an SOP). Not user-facing documentation — this is internal context: what's built, why key decisions were made, and what's still open. Written for a Claude session picking this up cold.

## What this is

A task relay/handoff management system built for a real company (ANRI / RCMC BNLMP Management), intended to eventually be sold/delivered to the client. Core model: tasks move through a chain of assignees ("relay") rather than being assigned to one person; role-based dashboards; full audit trail.

**Stack**: Next.js 16.3.0 (App Router, Turbopack, Server Components/Actions), Supabase (Postgres + Auth + Storage), Tailwind CSS v4, FullCalendar v6.1.21.

**Important**: This Next.js version has breaking changes vs. training-data knowledge (`proxy.ts` replaces `middleware.ts`, `next/script` required for inline scripts, etc.). Docs live in `node_modules/next/dist/docs/` — check there before assuming standard Next.js behavior. See `AGENTS.md` at repo root.

## Deployment

**Live** at `https://anri-tasks.vercel.app`. Source is on GitHub at `github.com/Joooban/anri_tasks` (`main` branch) — Vercel auto-deploys on every push to `main`. Smoke-tested post-deploy (sign-in, task creation, announcements, attachment upload/download round-trip through encryption) and confirmed working.

Three places had to be told about the production URL, and any *future* domain change (e.g. a custom domain) needs the same three updated again:
1. **Vercel env var** `NEXT_PUBLIC_SITE_URL` — set to the production URL.
2. **Supabase → Authentication → URL Configuration** — "Site URL" changed from `http://localhost:3000` to the production URL, and the production URL added to the "Redirect URLs" allowlist (kept the localhost entry too, so local dev still works).
3. Google Cloud Console did **not** need updating — sign-in goes through Supabase's managed Google OAuth, so the redirect URI registered there points at Supabase's own fixed callback (`https://<project-ref>.supabase.co/auth/v1/callback`), not this app's domain.

All secrets (`SUPABASE_SERVICE_ROLE_KEY`, `ENCRYPTION_KEY`, the Supabase URL/anon key) are set as Vercel environment variables — server-only ones (service role, encryption key) are not exposed to the client since they're never `NEXT_PUBLIC_`-prefixed. All 22 migrations (`0001`–`0022`) have been applied to the Supabase project this deployment points at.

**Onboarding a real person now requires two steps in order**: add their email to the allowlist (`/accounts` → "Allowed emails", boss_boss/supervisor only) *before* they attempt to sign in — signing in first will fail with "not approved yet" and they'll need to retry after being added. This is a reversal of the pre-allowlist flow ("sign in, then get set up") worth calling out explicitly in the SOP.

## CSP, task type admin UI, generated types (this session)

**Content-Security-Policy**: implemented as a strict, nonce-based policy rather than the `'unsafe-inline'` shortcut, since every page here already reads cookies (`createClient()` → `cookies()`), which forces dynamic rendering anyway — normally nonce-CSP's main cost, but already paid for here regardless. `src/lib/supabase/middleware.ts` generates a fresh nonce per request, sets it as both the `x-nonce` request header and part of the `Content-Security-Policy` response header; the root layout (`src/app/layout.tsx`, now `async`) reads `x-nonce` via `headers()` and passes it to the theme-init `<Script>`. `script-src` is strict (nonce + `'strict-dynamic'`, no `'unsafe-inline'`). `style-src` still needs `'unsafe-inline'` — confirmed by reading FullCalendar's bundled source that it injects a `<style>` tag at runtime with no nonce awareness (`@fullcalendar/core`'s `injectStyles()`); a strict `style-src` would silently break the calendar's base layout. If you ever add a third-party script/library, check whether it also does runtime DOM injection like this before assuming a stricter policy is safe.

**Task type admin UI**: added as a third card on `/accounts` (`TaskTypesManager` component) alongside Allowed Emails and the accounts table — add/delete task types without SQL. Uses the existing `task_types_write` RLS policy directly (not a new RPC): unlike the policies removed in `0019`, this one was already correctly scoped (`is_boss_or_supervisor()` on both `USING` and `WITH CHECK`, no column-tampering risk), so it didn't need hardening.

**Generated TypeScript types**: `src/lib/database.types.ts` is now generated from the live schema (`supabase gen types typescript --project-id dhbjfbdvsybwbbaxmnad`, needs a Supabase **personal access token** — different from the project API keys already in `.env.local`, generate one at supabase.com/dashboard/account/tokens, ideally revoke it after use since it's account-wide) and wired into all three Supabase client factories (`src/lib/supabase/client.ts`, `server.ts`, `service-role.ts`) via the generic type param. **Regenerate this file whenever the schema changes** (new migration adds/changes a table or RPC) — it will drift silently otherwise, defeating the point.

Wiring it in immediately surfaced real mismatches between the hand-maintained `src/lib/types.ts` and the actual schema, all now fixed — useful to know the shape of these if it happens again after a future regeneration:
- **`text` columns constrained only by a CHECK constraint** (`role`, task `status`) generate as plain `string`, not the narrower `Role`/`TaskStatus` union the app uses everywhere. Fixed by narrowing once at the query source (`getCurrentProfile`, `getProfiles`, `getTaskDetail`) rather than at every call site.
- **RPC scalar parameters can't be expressed as nullable** by the generator — Postgres has no "not null" concept for plain function parameters the way it does for columns, so `create_announcement_rpc`'s `p_expires_at` (genuinely nullable — an announcement can have no expiry) still generates as required `string`. Fixed with a small helper, `nullableRpcArg()` in `src/lib/rpc-utils.ts`, used at every RPC call site that legitimately passes `null`.
- **View columns generate as nullable** regardless of the underlying source data's actual nullability (`task_departments.task_id`) — handled with a type-guard filter rather than a blind assertion, so it stays correct if that view's guarantees ever actually change.

## Client feedback batch: task-status fix, History→Activity Log, dashboard consolidation, Company Overview features (this session)

The client sent a structured feedback document (General/Dashboard/History/Calendar/Tasks/Company Overview/Accounts) plus a diagram sketching a "share task via link" flow. Per explicit instruction ("run it by me first"), the two architecturally large items were deferred rather than built — see "Deferred, not yet started" below. Everything else was scoped, approved piecemeal by the user, and implemented:

- **Task status bug fix** (`0023_fix_initial_task_status.sql`): `create_task_rpc` inserted a task's first chain step directly as `'active'` (an INSERT), but the trigger that advances `tasks.status` only fires `after update of status` — never on INSERT. A single-step chain's task jumped straight `to_do` → `done`, skipping `in_progress` entirely; a multi-step chain showed `to_do` for the whole time the first assignee worked on it. Fixed by setting `status = 'in_progress'` explicitly in the `tasks` INSERT itself, plus a one-time data-correction UPDATE for already-affected rows.
- **History renamed to "Activity Log"** in the nav and page heading only — the route is still `/history`, not renamed, to avoid a needless redirect/bookmark break for a label-only change.
- **Department Health widget retired** — it and Department Tiles showed near-duplicate info (client called this out directly). `department-health-grid.tsx` deleted; `getDepartmentHealthGrid()` itself stays, since Department Tiles and the `/departments` Company Overview page both still consume its data for their own display.
- **Overdue & Blocked + Upcoming Deadlines merged into one "Needs Attention" widget** — `getNeedsAttentionTasks()` in `dashboard-queries.ts` replaces both old queries, one merged/ranked (overdue > blocked > due-soon) list instead of two competing widgets. Applied to both the Boss/Supervisor dashboard and the department-head dashboard for consistency.
- **Completion Rate**: un-widened back to half-width (it had been forced full-width earlier this session to avoid an awkward pairing — the client's ask to resize Announcements to match it prompted resizing Completion Rate itself instead, per the user's explicit call), and a "Today" stat added alongside week/month (`getCompletionRate(1, ...)`).
- **Announcements**: now a one-at-a-time carousel (prev/next + dot indicators, small CSS slide-in on navigation — `@keyframes announcement-slide-in` in `globals.css`) instead of a scrolling list. Default expiry changed to 24h after publish unless a custom expiry is set (both create and update — previously blank meant "never expires").
- **Calendar**: task deadlines vs. meetings/events are now visually distinguished by **marker shape** (circle vs. 45°-rotated diamond) rather than color alone, since icons/emoji are off the table app-wide. Explained in the updated legend.
- **Tasks list**: added a department filter dropdown (mirrors History's), submits via a plain GET form — no client component needed.
- **Company Overview nav position**: moved above Tasks, directly below Dashboard.
- **Company Overview page** (`/departments`) gained three new sections:
  - **Completion rate trend chart** — `getCompletionRateTrend(bucket)` buckets tasks by day(30)/week(12)/month(12)/year(5) using `date-fns` (already a dependency), rendered with a hand-rolled SVG bar chart (`completion-trend-chart.tsx` — no charting library exists in this project, and one chart didn't justify adding one). Bucket choice is a URL param (`?trend=`), same Link-based filter pattern as History/Tasks.
  - **Upcoming birthdays** — new `profiles.birthday_month`/`birthday_day` columns (`0025_profile_birthday.sql`, **month/day only, no year** — deliberately can't compute age). Admin-entered only, via two new inputs in the Accounts table (no self-service profile page exists yet). `getUpcomingBirthdays()` computes days-until in JS, wrapping year-end.
  - **Downloadable document templates** — new `document_templates` table + private `document-templates` Storage bucket (`0026_document_templates.sql`). Deliberately **no write RLS policies** on either the table or the bucket — all writes go through `departments/template-actions.ts` using the service-role client after an app-level role check, the same pattern proven necessary for task attachments (see the RPC-pattern section above) rather than trusting a `WITH CHECK` policy. Downloads use service-role-generated signed URLs (5 min TTL) rather than a streaming route, since templates aren't encrypted (not sensitive per-task data, unlike attachments).

**Generated types**: `document_templates` and `profiles.birthday_month`/`birthday_day` were initially added to `src/lib/database.types.ts` by hand (matching what `supabase gen types` would produce), then verified against the live schema once a token was available — a fresh `supabase gen types typescript` came back byte-for-byte identical to the hand-written version, confirming it was correct.

**Migrations `0023`–`0026` confirmed applied** to production via `supabase db push` (CLI, using a temporary personal access token). Note for next time: since every prior migration (`0001`–`0022`) was applied by pasting SQL into the Dashboard's SQL Editor rather than the CLI, the CLI's own migration-history table had **zero** recorded migrations despite the schema being fully up to date — `supabase migration list` showed all of them as `remote: ""`. Had to `supabase migration repair --status applied 0001 ... 0022` first (backfills the tracking table without re-running anything) before `db push` would correctly see only `0023`–`0026` as pending, rather than trying to re-run the entire history from scratch. **Worth using `supabase db push` for all future migrations** instead of the SQL Editor now that the CLI is linked and the history is in sync — avoids this repair step recurring.

## Admin roles & permissions (this session — the biggest single feature so far)

Client's ask: let the President remove users, and add an "Admin Access Level" with self-defined roles/permissions, an audit trail, role assignment history, and two-admin approval for sensitive changes. Full plan (approved via plan mode) saved at the time in `C:\Users\jvanm\.claude\plans\modular-soaring-eclipse.md`.

**Core design decision — additive, not a rewrite**: the app's fixed 4-role model (`employee`/`department`/`supervisor`/`boss_boss`) is untouched. A new, independent layer sits alongside it: `admin_roles` (name + description + a fixed set of permission keys + a `requires_approval` flag — this *is* "self-defined roles" and "permission templates," treated as the same object) can be assigned to any profile via a new nullable `profiles.admin_role_id`. The new `has_permission(key)` function is always `is_boss_or_supervisor() OR (custom role grants key)` — so every existing account keeps working exactly as before; the new system only adds capability for people who aren't already boss_boss/supervisor. Scoped deliberately to **admin/account management only** (accounts, departments, task types, the allowlist, document templates, announcement moderation, managing the permission system itself) — task-relay authorization (`can_view_task`, complete/confirm/block/cancel step RPCs) is completely untouched, since that wasn't asked for and has its own hard-won, already-corrected-once design (see the Boss/Supervisor visibility-only principle above).

**Permission catalog is fixed** (`src/lib/permissions.ts`, mirrored in a DB check constraint), not admin-inventable: `manage_accounts`, `manage_departments`, `manage_task_types`, `manage_allowlist`, `manage_document_templates`, `moderate_announcements`, `manage_roles`, `approve_admin_requests`. Each key maps to real enforcement code — an invented key would just do nothing.

**Two-admin approval**: confirmed with the user — the President is exempt from needing a second approver on their own grants (they can still approve *others'* requests). A role's `requires_approval` flag is settable per-role, **except** it's now forcibly `true` (server-side, can't be turned off) whenever a role includes `manage_roles` or `approve_admin_requests` — those two control the permission system itself, added as a safety default after catching that a role author could otherwise forget to flag a maximally powerful role as sensitive.

**Two privilege-escalation bugs caught and fixed during final review, before anything was applied** (worth internalizing as a pattern for any future permission work):
1. `update_account_rpc` initially let anyone with just `manage_accounts` set a profile's plain `role` column to `boss_boss`/`supervisor` — which bypasses `has_permission()` entirely and grants blanket access to *everything*, far beyond what `manage_accounts` was supposed to mean. Fixed: only an existing `boss_boss`/`supervisor` can grant that tier.
2. `remove_user_rpc` had the same shape of gap — a `manage_accounts`-only Admin could remove a President/Supervisor's account. Fixed with the same guard.
3. **Function-before-policy ordering** — `admin_approval_requests_select` referenced `is_any_admin()`, but that function was defined later in the same migration file. Postgres resolves a policy's function reference at creation time, not lazily, so this compiled fine as plain SQL text and wasn't caught by `tsc`/`eslint`/`npm run build` — only surfaced when `supabase db push` actually ran it against production and failed with "function is_any_admin() does not exist." Confirmed the failure rolled back cleanly and transactionally (checked via the Management API that no `admin_*` tables existed post-failure) before retrying — this is exactly why the pre-migration backup (git tag `pre-admin-rbac-2026-08-17` + a full data snapshot, see below) was taken first. Fixed by moving the three permission helper functions before any policy that calls them; the corrected migration applied cleanly on retry.

Items 1 and 2 were caught by re-reading the SQL logic directly. Item 3 wasn't catchable without actually running it. Reminder for future permission/RLS work in this project: a clean build only proves the TypeScript side — the SQL side needs either a real apply against a throwaway project or very careful manual tracing, since there's no automated migration testing here.

**Removing a user is soft-delete only** (`0028_user_deactivation.sql`, `profiles.deactivated_at`) — reuses the existing email allowlist as the actual sign-in gate (removes their email from `allowed_emails`) rather than a hard `DELETE`, since `tasks.created_by`/`audit_log.actor_id`/etc. all reference `profiles(id)` with no cascade. A removed account's historical work stays fully intact; they just can't sign back in and stop appearing in assignee pickers for new tasks (`tasks/new/page.tsx` filters `deactivated_at`).

**Admin activity trail / Role Assignment History** reuses the existing `audit_log` table (`task_id` already nullable) rather than a new one — every new RPC above logs to it with `task_id = null`. Caught and fixed a real exposure while wiring up the read side: the original `audit_log_select`/`audit_log_insert` RLS (`0003_rls.sql`) treated `task_id is null` as "visible/insertable by anyone authenticated," which was harmless when nothing used that branch but would have made all admin activity readable (and forgeable) by any signed-in user once this feature started using it. Tightened in `0027` to require `is_any_admin()` for the null-`task_id` case, and to deny direct (non-RPC) null-`task_id` inserts entirely.

**Verification status**: `tsc`/`eslint`/`npm run build` all clean. **Migrations `0027`/`0028` are applied to production** (confirmed via `supabase migration list` showing both with a real `remote` value) and the code is committed and pushed. `database.types.ts` verified against a real `supabase gen types` run post-apply (one cosmetic line-wrap difference only, adopted the real generated file). **Not yet done**: manual functional testing (assign a role, confirm scoped access, confirm the approval flow, confirm self-approval is blocked, confirm removal revokes sign-in) — needs a second real/test account, same constraint noted in the approved plan's verification section.

## Task-sharing via link (this session, post-deploy follow-up)

The client's diagram suggested a full public-preview-and-signup flow for logged-out link recipients. **Scope decision, made explicitly with the user**: share links stay internal-only — no public preview, no new signup path, nothing that touches the email allowlist. Reasoning: opening any part of task content to logged-out visitors, or letting a link holder self-serve a new account, works directly against the allowlist that was just built for a real PII exposure reason (see the email-allowlist section below) — not worth the risk for a feature the client hadn't concretely asked for beyond a generic flow diagram.

Turned out most of "share a task via link" already existed (`CopyForViberButton` on the task detail page already builds a `/tasks/[id]` link + text summary and copies it / opens the native share sheet) — investigating what was actually missing found two real, narrowly-scoped bugs rather than a new feature to build:
- **The login page never read `?next=`.** `updateSession()` in `middleware.ts` has always set `?next=<original path>` when redirecting an unauthenticated visitor to `/login` — but `login/page.tsx`'s `signIn()` never read it, so it silently dropped on the floor and every login landed on `/dashboard` regardless of where the user was trying to go. A shared link opened while logged out (or after a session expired) never actually returned the person to the task. Fixed: `login/page.tsx` now reads `next` via `useSearchParams()` (wrapped in `<Suspense>`, required for that hook) and forwards it as `?next=` on the `redirectTo` sent to Supabase OAuth; `/auth/callback/route.ts` already read and used a `next` param correctly, it just never received a real one before.
- **Unauthorized task access was a bare 404.** `getTaskDetail()` returns `null` both when a task genuinely doesn't exist and when RLS (`can_view_task`) blocks it for the current viewer — `tasks/[id]/page.tsx` couldn't distinguish the two and always called `notFound()`. A shared link landing on a colleague without access to that specific task looked like a dead/broken link. Fixed with a service-role existence check only in the `!detail` branch: if the task genuinely doesn't exist, still a real 404; if it exists but access is denied, a clear "You don't have access to this task" message instead. Deliberately reveals task *existence* (not content) to an authenticated-but-unauthorized viewer — an accepted, explicit tradeoff for this small internal system, not something to reuse blindly for a public-facing feature later.

## Roles & standing design principles

Roles: `employee` < `department_head` < `boss_boss` / `supervisor` (president-level).

**Boss/Supervisor are visibility-only, never a "final call" override on other people's task work.** This was explicitly corrected by the client/user after an early implementation gave them override power on relay confirmations — reverted in favor of a self-resolve pattern (see `0017_self_resolve_unconfirmable_step.sql`). They *can* block/unblock tasks and moderate announcements (delete, not edit), but cannot confirm/complete someone else's step or edit someone else's content. **Respect this distinction in all future features** — it's a decision the client pushed back hard on once already.

Employees are read-only on task creation / announcements — they can't create tasks, post announcements, or schedule meetings.

## Architecture: the SECURITY DEFINER RPC pattern (important — read this before adding any write path)

Every write in this app (create task, post announcement, relay actions, deletes, etc.) goes through a Postgres `SECURITY DEFINER` PL/pgSQL RPC function, **not** plain RLS `INSERT`/`UPDATE` policies with `WITH CHECK`.

Why: early in the build, RLS `WITH CHECK` policies referencing role/department (e.g. `tasks_insert`, `task_assignees_update`) mysteriously rejected valid writes for every non-`boss_boss` account, despite every individual condition being independently verified true via debug functions. The root cause was never found after extensive isolation testing. The fix was architectural: move authorization logic out of RLS and into RPC functions that do their own `auth.uid()`-based validation in PL/pgSQL, then write as the function owner (bypassing RLS by design).

**If you add a new write path, follow this pattern** — don't reach for a plain RLS-gated insert/update, it has a known history of silently failing for non-president accounts. See migrations `0013`–`0015`, `0018` for the established shape (validate role/ownership in `plpgsql`, `raise exception` on failure, `grant execute ... to authenticated`).

**Exception — Supabase Storage**: file uploads can't go through a Postgres RPC, since the bytes go through Supabase's Storage API rather than PostgREST. Same risk (`storage.objects` and `task_attachments` both had `WITH CHECK (... and can_view_task(...))`, structurally identical to the policies that broke elsewhere, and were never tested against a non-`boss_boss` account). The equivalent fix, applied to the attachment-upload path in `tasks/actions.ts`: a **service-role Supabase client** (`src/lib/supabase/service-role.ts`, using `SUPABASE_SERVICE_ROLE_KEY`) that bypasses RLS entirely, called only after the Server Action has already verified the user is authorized (mirrors the RPC pattern's spirit — authorize in trusted server code, then write with elevated privileges). **This key must never get a `NEXT_PUBLIC_` prefix and must never be sent to the client** — it bypasses all RLS for the whole project. It's in `.env.local` (gitignored, confirmed) but has no production home yet — needs to be added to whatever hosting platform's env vars when this deploys.

## Timezone handling pattern

Any `datetime-local` input must convert to a full ISO timestamp **client-side** before submission — see `src/components/ui/local-datetime-field.tsx`. Parsing a bare `datetime-local` string server-side applies the *server's* timezone, not the user's, which silently breaks the moment client and server run in different zones (e.g. once deployed to Vercel while users are in the Philippines). This component now also supports `defaultValueIso` for pre-filling edit forms (added when building announcement editing).

The History page's date-only filters (`<input type="date">`) intentionally do **not** use this pattern — a few hours of fuzziness at the day boundary was judged an acceptable tradeoff for a history filter, unlike a task deadline. Documented in a comment in `history/page.tsx`.

## A critical operational gotcha: migrations are not auto-applied

**Migration files in `supabase/migrations/` are written locally but must be manually pasted into the Supabase Dashboard → SQL Editor and run by the user.** There is no CI/CD or `supabase db push` wired up (no `SUPABASE_ACCESS_TOKEN` available in this environment). This has caused real bugs twice already:

1. `0005_announcement_publish_at.sql` / `0006_announcement_expires_at.sql` were written but never run — announcements were completely broken (`column "publish_at" does not exist`) until caught and the user manually ran the SQL.
2. Same risk exists for `0018_announcement_and_task_delete_rpcs.sql` (announcement edit/delete, cancelled-task hard-delete) — confirmed applied and working as of this writing, but this class of bug **will recur** for any future migration unless a process is put in place.

**This is a strong candidate for the SOP being planned**: a checklist step of "did you run the migration in Supabase?" every time a migration file is added, or ideally some tooling to make this less manual.

## Feature inventory (what's built)

- **Auth**: Google OAuth via Supabase. **Not Workspace-domain-restricted** — this company has no shared Workspace domain, employees sign in with their own personal email addresses, so `NEXT_PUBLIC_GOOGLE_WORKSPACE_DOMAIN` will likely stay blank permanently (not a "not yet set" gap, a correction from an earlier wrong assumption). Access is instead gated by an **email allowlist** (`0022_email_allowlist.sql`) — see the dedicated section below.
- **Task relay workflow**: create task with an ordered assignee chain, complete/confirm/block/unblock steps, auto-advance trigger, cancel task, comments, attachments (Supabase Storage), audit log. Terminal-step confirmation deadlock fixed (`0016`, `0017`).
- **Task deletion**: cancelled tasks can now be permanently, irreversibly deleted (creator or Boss/Supervisor only) — task detail page and History page both have a "Delete permanently" button. New as of this session (`0018`).
- **Announcements**: create (with optional scheduled `publish_at` and `expires_at`), and as of this session, **edit** (author only) and **delete** (author or Boss/Supervisor as moderation) — inline edit form in `announcements-feed.tsx`.
- **Dashboards**: role-based (Boss/Supervisor company-wide dashboard with configurable/reorderable widgets; department-head dashboard). Boss/Supervisor can "View as" a department (read-only preview, `getPreview()`).
- **Calendar**: FullCalendar month/week/list views, task deadlines + meetings. Several rendering bugs fixed this session (see below).
- **History page**: filterable log of done/cancelled tasks. Filters by department, date range, and a "Filter by" toggle — **Completion date** (`updated_at`, default) or **Deadline** — added this session after the completion-vs-deadline distinction caused real user confusion (see "Recently fixed"). Each row shows both "Updated" and "Due" dates when a deadline exists, so it's clear which one drove the match.
- **Accounts admin page**: role/department management, restricted appropriately by role.
- **PWA**: service worker (`public/sw.js`) for offline viewing of already-visited pages — GET-only caching, network-first with cache fallback. Offline *editing* is explicitly out of scope (phase-2, per code comment).
- **Theme**: dark/light toggle via `.dark` class on `<html>` (not `prefers-color-scheme` alone), flash-of-wrong-theme prevented via `next/script` with `strategy="beforeInteractive"` (see "Recently fixed").

## Recently fixed (this session — useful history, avoid re-breaking these)

- **Calendar wide-bar rendering**: FullCalendar has a known inconsistency (`fullcalendar/fullcalendar#5634`) where some day-grid events render as full-width filled bars (`fc-h-event`, block mode) instead of compact dots, even with `eventDisplay="list-item"` set. Root cause fully diagnosed: block-mode events get `display: block`, and `width: auto` on a block element *fills its container* rather than shrink-wrapping — an earlier fix attempt only set `width: auto` and didn't actually fix the visual bug. Real fix: force `display: inline-flex; width: fit-content` in `globals.css` on `.fc-daygrid-event`.
- **Calendar tasks visually spanning into the next day**: task deadline events were `allDay: false` with no explicit `end`, so FullCalendar applied its default 1-hour duration — a deadline late in the day (e.g. 11:30 PM) ended past midnight and rendered as spanning two day cells. Fixed by switching task events to `allDay: true` (FullCalendar's all-day default duration is exactly 1 day, never spans). Note: this meant the client-side "is this overdue" icon logic (which read `arg.event.start.getTime()`, now time-stripped for all-day events) had to be removed rather than patched — turned out to be redundant anyway since the event's dot *color* (computed server-side via `taskCalendarColor`) already encodes overdue/blocked/done state independent of FullCalendar's date handling.
- **Calendar day-of-week header row unreadable in dark mode**: FullCalendar's sticky column-header row has an explicit `background: var(--fc-page-bg-color)` (defaults to white, never themed), so it stayed a solid white bar in dark mode with our page's light dark-mode text rendered on top of it — low contrast. Fixed by re-pointing FullCalendar's own CSS custom properties (`--fc-page-bg-color`, `--fc-border-color`, etc.) under `.dark .fc` in `globals.css`, rather than patching individual selectors.
- **History date filter "doesn't work"**: not actually a bug — user was filtering `updated_at` (completion time) ranges that genuinely had no matching tasks (all test data was completed the evening before the range being tested), and separately expected the filter to match task *deadline* rather than completion time. Confirmed via temporary on-page debug output (added and then removed) showing the raw query bounds against actual data. Resolved by adding a "Filter by: Completion date / Deadline" toggle (see feature inventory above) — the client explicitly chose to add deadline filtering rather than leave it undecided.
- **Announcement posting completely broken**: `column "publish_at" of relation "announcements" does not exist` — see "migrations are not auto-applied" above.
- **Attachment upload never actually hardened against the RLS write-rejection bug**: audited and fixed this session — see the "Exception — Supabase Storage" note under the RPC pattern above. Also found and fixed a real, separate bug along the way: a failed upload was silently swallowed (no error shown, attachment just vanished). Now surfaces as a banner on the task page (`?attachmentError=` query param) instead.
- **`<script>` tag console warning + hydration mismatch**: investigated twice. First pass switched the theme-init script from a raw `<script dangerouslySetInnerHTML>` to `next/script`'s `<Script strategy="beforeInteractive">`, since Next 16 warns about raw script tags even from a Server Component. The warning persisted anyway — traced to Next.js's **own** internal implementation (`node_modules/next/dist/client/script.js`, the `beforeInteractive` + App Router branch), which itself renders `jsx("script", { dangerouslySetInnerHTML })` directly. So this is Next.js's own documented mechanism triggering React's dev-mode warning about its own internals, not a mistake in application code — there is no way to avoid it while using the officially-recommended `beforeInteractive` pattern. The script still executes correctly (Next runs it via a separate `self.__next_s` runtime mechanism, not by relying on React/DOM script-tag semantics). Client decision: leave as-is rather than rework to a cookie-based SSR theme (which would trade away instant OS-dark-mode matching on a visitor's very first, pre-toggle page load). This warning is expected to not appear in production builds, since this class of React dev warning is typically stripped outside development mode. The hydration mismatch in the same report was an unrelated one-time artifact of editing a file live while the user had the page open mid-navigation.
- **Emoji removed app-wide**: replaced with color-coding, text badges (e.g. "Pinned"), or removed where redundant with existing color-coding (calendar event icons were redundant with dot color). Plain `×` (not the dingbat ✕) used for close/remove buttons. User wants no emoji anywhere, including in anything added in future.
- **Base font size increased**: root `font-size: 18px` in `globals.css` (up from browser default 16px) — scales every Tailwind `text-*` utility proportionally since Tailwind v4's type scale is rem-based. One-line, app-wide change rather than touching every component.

## Security review findings (this session) — read before touching auth/RLS

A full manual security review (no GitHub remote exists, so the diff-based `security-review` skill couldn't run against a PR — this was a whole-app manual audit instead) turned up one critical and several other issues, all fixed:

- **Critical — complete privilege escalation**: `profiles_update_self` RLS policy let any authenticated user update their own `profiles` row with no column restriction, including `role`. Since `is_boss_or_supervisor()` and every RPC's authorization check reads `profiles.role` for `auth.uid()`, any employee could grant themselves `boss_boss` with one direct API call, bypassing the Accounts admin page entirely. The policy was never used by any app code (self profile editing was never built) — dropped entirely rather than tightened, in migration `0019`.
- **High — RPC hardening had a gap**: after each write path moved to a `SECURITY DEFINER` RPC (the pattern documented above), the *original* RLS policies those RPCs replaced were never dropped. They remained fully callable directly via the Supabase client SDK with no `WITH CHECK` restricting which columns/values could be written — e.g. `tasks_update` let anyone holding the active step change *any* column on a task directly, not just the status transition the RPC intends; `tasks_delete` let a President delete a task directly without the "must be cancelled first" rule the delete feature is supposed to enforce. Confirmed via grep that no app code depends on any of them (RPCs bypass RLS as the function owner, so dropping the table policy doesn't affect RPC functionality) — all dropped in `0019`: `tasks_update`, `tasks_delete`, `task_assignees_update`, `task_assignees_delete`, `task_visibility_delete`, `task_attachments_delete`, `announcements_delete`, `calendar_events_update`, `calendar_events_delete`.
- **Medium**: no HTTP security headers at all (`next.config.ts` was empty) — added `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`. Deliberately did **not** add a Content-Security-Policy — that needs real testing against Google OAuth, Supabase, FullCalendar, and the service worker before shipping, and guessing at one blind risked breaking the app in a way that wouldn't surface until deployed.
- **Medium**: the `task-attachments` Storage bucket had no `file_size_limit` or `allowed_mime_types` (unbounded upload size/type) — added a 25MB cap and a document/image allowlist in migration `0020`.
- **Clean**: no hardcoded secrets, no XSS vectors (React escapes all interpolated text by default; the one `dangerouslySetInnerHTML` is a static string), `npm audit` reports zero vulnerabilities, `friendlyError()` already prevents raw DB errors from reaching the browser, and the `next` param in the OAuth callback isn't an exploitable open redirect (string-concatenated onto `origin`, never URL-parsed).

**Migrations `0019` and `0020` need to be run in Supabase** like every other migration (see the gotcha below) — as of this writing, not yet confirmed run.

## Application-level encryption (this session)

At the client's request, sensitive content is now encrypted **in application code** before it ever reaches Supabase — not via Postgres/`pgcrypto`. This distinction matters: the explicit threat model is "defense in depth if RLS fails again, or if the service role key leaks" — encrypting inside Postgres would mean the key has to be reachable from SQL, which defeats protecting against exactly that second scenario. The key lives only in `ENCRYPTION_KEY` (`.env.local`, 32-byte AES-256 key, base64), server-side only, never sent to the client.

**What's covered**: task titles, task descriptions, task comments, announcement title/body, and attachment file bytes. **What's explicitly not covered** (out of the scope the client chose): calendar event/meeting titles, profile names/emails, task metadata (status, dates, file names/sizes/MIME types — these stay plain since the app needs to query/sort/filter/display them without decrypting, and the client didn't flag them as sensitive).

**Core utility**: `src/lib/encryption.ts` — AES-256-GCM (authenticated; tampering is detected, not silently accepted).
- `encrypt`/`decrypt` (+ `Nullable` variants) for text columns: stored as `"<iv>.<authTag>.<ciphertext>"`, all base64, in the existing `text` column — no schema change needed.
- `encryptBuffer`/`decryptBuffer` for attachment file bytes: raw `[iv][authTag][ciphertext]` layout, since these go straight into Storage rather than a Postgres column.

**Backward compatibility with existing (pre-encryption) data**: `decrypt()` for text fields gracefully falls back to returning the raw value when it isn't in the expected 3-part shape or fails to decrypt — so task/comment/announcement text written before this change keeps displaying correctly, while everything written from now on is encrypted. **Attachments have no such fallback** — there's no reliable way to distinguish "old plaintext file bytes" from "not our format" the way there is for text, so files uploaded before this change will 410 on download with an explanatory message. Given this project currently only has test data, that tradeoff was accepted rather than building a migration path.

**Where encrypt/decrypt happens**: encryption happens once, right before each RPC call in the Server Action (`createTask`, `postAnnouncement`/`updateAnnouncement`, `addComment`, the attachment upload loop in `tasks/actions.ts`). Decryption happens at every read site — `src/lib/queries.ts` (`getTaskList`, `getTaskDetail`), `src/lib/dashboard-queries.ts` (`getRecentlyCompleted`, `getOverdueAndBlockedTasks`, `getUpcomingDeadlines`, `getAnnouncements`), `calendar/page.tsx`, `history/page.tsx`. **If you add a new query that selects `title`/`description`/`body` from `tasks`, `task_comments`, or `announcements`, you must decrypt it there** — nothing enforces this at the type level, it's a manual convention. Everything downstream of these functions (components, other pages) receives already-decrypted plaintext and needs no changes.

**Attachments — architecture change**: file bytes are encrypted before upload (still via the service-role client, same as before). This broke the previous download flow (`createSignedUrl` + direct `<a href>` to Supabase Storage), since that would just hand the browser ciphertext. Replaced with a Route Handler, `src/app/(app)/tasks/[id]/attachments/[attachmentId]/route.ts`, which checks authorization against the `task_attachments` table (respects RLS via `can_view_task`), fetches the encrypted bytes with the service-role client, decrypts, and streams the real file back with the original filename/MIME type (kept as plaintext metadata). The old `getAttachmentUrl` action and signed-URL logic were removed as dead code.

**Gotcha that already bit once — Storage MIME allowlist vs. encryption**: migration `0020` (security review) added a document/image MIME allowlist to the bucket; encryption (added later the same session) made every upload go through as `application/octet-stream` regardless of the real file type, since Storage only ever sees ciphertext now. Every upload failed (`mime type application/octet-stream is not supported`) until `0021` relaxed the bucket to accept `octet-stream`, with the *real* type/size validation moved into application code (`ALLOWED_ATTACHMENT_MIME_TYPES`/`MAX_ATTACHMENT_BYTES` in `tasks/actions.ts`, checked before encryption while the real `file.type` is still visible). **Lesson for future work**: any bucket-level Storage restriction (MIME type, etc.) is checked against what's actually uploaded — once content is encrypted before upload, that's always ciphertext, so this class of restriction has to live in application code instead, checked before encrypting.

## Email allowlist replaces the Workspace domain check (this session)

The client clarified this company has no Google Workspace — employees sign in with personal Gmail-type addresses. The domain check (`auth/callback/route.ts`) is a no-op when `NEXT_PUBLIC_GOOGLE_WORKSPACE_DOMAIN` is blank, which meant **anyone with any Google account could sign in**, and since `profiles_select` RLS is `to authenticated using (true)`, they'd immediately be able to read the full staff directory (every name/email/role/department) — a real PII exposure, not just an unassigned-employee annoyance, discovered while scoping out what "get everyone into the system" actually required.

Fix: `allowed_emails` table (`0022_email_allowlist.sql`), gated entirely behind `SECURITY DEFINER` RPCs (no plain RLS policy on the table at all — matches the established convention). `is_email_allowed(email)` is checked in the OAuth callback alongside the (now effectively unused, but harmless to leave) domain check; anyone not on the list gets signed back out immediately, same as a wrong-domain account. The migration grandfathers in every email that already has a `profiles` row, so existing test accounts (including the President's) aren't locked out. Managed from a new "Allowed emails" card at the top of the Accounts page (`AllowedEmails` component) — boss_boss/supervisor only, add/remove backed by `add_allowed_email_rpc`/`remove_allowed_email_rpc`.

**Operational implication**: before pointing a new person at the sign-in page, their email needs to be added here first — otherwise they'll hit a "not approved yet" error on their first sign-in attempt. Worth being explicit about this in the SOP, since it changes the onboarding order from "let them sign in, then set them up" to "add their email first, then let them sign in."

## Mobile responsiveness + dashboard UI balance (this session)

- **Sidebar**: was a permanently-docked 240px column with no responsive handling — unusable on a phone. Restructured into `src/components/nav/app-shell.tsx` (client component holding open/close state) rendered from the layout; below the `lg` breakpoint the sidebar becomes an off-canvas drawer opened via a hamburger button in `TopBar`, with a backdrop and auto-close on navigation.
- **Calendar**: a full 7-column month grid has no usable width on a phone (event titles truncated to 1-2 characters). `calendar-view.tsx` now imperatively switches to `listWeek` on mount if the viewport is under 640px (FullCalendar's `initialView` prop only applies once, so this can't be done declaratively) — deliberately only on mount, not on every resize, so it doesn't fight a view someone picks manually mid-session. The header toolbar also gets `flex-wrap` under 640px in `globals.css` since three button groups don't fit one row at phone width.
- **Accounts table**: 4 columns don't fit mobile width without truncating role/department to a couple of characters. Now renders two parallel layouts — the table (`hidden md:block`) and a stacked card per person (`md:hidden`) sharing the same state/handlers.
- **History filter form**: fields now take full width on mobile (`w-full sm:w-auto`) instead of an unpredictable content-based width. Note: the native `<select>` dropdown list itself (what you see when tapping "Department") is OS/browser-rendered, not something this app's CSS can restyle — flagged to the client as expected behavior, not a bug, with the option to build a custom dropdown component if it's worth the effort later.
- **Dashboard card balance**: cards in the same grid row weren't equal height (`Card` component didn't stretch to fill its grid cell), which read as inconsistent. First fix (`h-full` on every `Card`) was reverted after the client flagged it looking worse for badly-mismatched pairs (a 2-stat completion-rate card force-stretched to match an 11-department list left huge dead space). The actual fix: don't force mismatched content to match heights at all — `department_health` and `completion_rate` were made full-width rows (`lg:col-span-2` in `dashboard/page.tsx`) instead of being paired 50/50 with something a different natural size. `department-health-grid.tsx` also had truncated department names (`truncate` class cutting off names like "Mine Environmental Protection and Enhancement Department") — switched to a wrapping list instead of a pill grid.

## Commit/deploy status

Everything through this session (delete-task-button, announcement edit/delete, calendar fixes, emoji removal, font-size bump, mobile responsiveness, dashboard balance fixes, the security review fixes, the encryption work, the History deadline filter, the chain-step validation fix, the email allowlist, this doc) is committed as a single commit on `main` and pushed to `github.com/Joooban/anri_tasks` — see the Deployment section above. `.env.local` was confirmed never tracked/staged (gitignored) before committing. Working tree was clean as of the last push.

## Known gaps / not yet done

This list drifted badly out of date at one point — several items below (CSP, task-type admin UI, generated DB types, admin roles) were left marked "not done" long after they'd actually shipped, each with its own dedicated section above. Whoever edits this file next: when a gap gets resolved, delete the bullet here immediately rather than leaving it for a later pass — it does not get reliably caught later.

- **`ENCRYPTION_KEY` has no durable backup outside Vercel/`.env.local`** — if lost, every encrypted row (task titles, comments, announcements, messages) becomes permanently unreadable with no recovery path. Explicitly left as-is for now per the client ("stays as we are still developing it") — revisit once the app is closer to a stable, less-actively-changing state, not before.
- **The Supabase personal access token generated for the admin-roles-work backup and database inspection this session was never confirmed revoked.** It's account-wide, not project-scoped — worth checking supabase.com/dashboard/account/tokens.
- **Team onboarding**: real employees' emails still need adding to the allowlist before they can sign in. In progress / deferred by the client while testing continues — not a code gap.
- **Org chart sub-units unseeded** — blocked on client input, not a code issue.
- **The two-admin approval flow (sensitive admin-role grants) has been built but not yet click-tested end-to-end** with two real distinct logged-in accounts — needs someone to actually play both the requester and the approver. Test steps are in this session's conversation history if picking this up fresh.
- **CSP is enforcing, not report-only** — `Content-Security-Policy` (not `-Report-Only`) has been live since it shipped, has run under every feature built since with no reported breakage, but was never deliberately soak-tested in report-only mode first. Worth keeping in mind if something ever renders oddly with no visible error — check the browser console for CSP violations before assuming it's something else.

## For the SOP itself

Given the above, likely candidates for what the SOP should cover:
- The migration-must-be-manually-run gotcha (highest-value one to formalize — has caused real outages more than once).
- The RPC-over-RLS convention for any new write path, and why — including the Storage exception (service-role client) for the one write path that can't go through a Postgres RPC, and the lesson from this session's security review that the *original* policy behind an RPC must be dropped, not just left inert.
- Handling of secrets specifically (`SUPABASE_SERVICE_ROLE_KEY`, `ENCRYPTION_KEY`): never client-side, never `NEXT_PUBLIC_`, both need a real production home and `ENCRYPTION_KEY` needs a backup plan before ship.
- The Boss/Supervisor visibility-only principle, as a design rule for any future feature review.
- The encryption convention: any new query touching `title`/`description`/`body` on `tasks`/`task_comments`/`announcements` must decrypt at the read site — not enforced by the type system, easy to miss.
