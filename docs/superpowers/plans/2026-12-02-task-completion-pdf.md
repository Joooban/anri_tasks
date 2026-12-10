# Task Completion PDF Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A completed task can be exported as a printable PDF showing its full approval chain (who, what step, when) and a unique `ANRI-TASK-[year]-[sequence]` reference number.

**Architecture:** A per-year sequence counter table assigns a reference number exactly once, inside the existing trigger that fires when a task's last step completes — so a cancelled task never consumes one. A Route Handler (matching the existing personal-files download route's pattern) renders the PDF on demand from current data and streams it back; nothing is pre-rendered or stored. A download button appears on the task detail page only once the task is `done`.

**Tech Stack:** Next.js Route Handler, `@react-pdf/renderer` (new dependency — pure-JS PDF generation, no headless browser, composes as React components, fits this project's existing React-heavy codebase better than a lower-level layout library or a Puppeteer-based approach).

**Spec:** `docs/superpowers/specs/2026-12-02-approval-pdf-visibility-assistant-design.md` — Approaches 1 and 2.

## Global Constraints

- No automated test runner in this project — verification here is `tsc`/`eslint`/`build`, direct live-database checks for the migration, and a throwaway Node script (this project's established one-off-script pattern, e.g. the earlier document-template upload script) for anything with real logic worth proving outside the browser, such as the PDF renderer and the reference-number assignment.
- No new storage bucket, no new encryption-at-rest surface — the PDF is generated fresh from already-encrypted-at-rest source data on every request, never written to disk or Storage (per the design doc's Approach 1 decision).
- Task titles/descriptions/comments are encrypted at the application level (`src/lib/encryption.ts`) — the PDF renderer must decrypt them the same way every other read path in this codebase already does, never read the raw encrypted column.
- A task's reference number is a printed identifier only — no lookup-by-reference-number page or verification endpoint (explicit non-goal in the spec).
- Access to the PDF route reuses `can_view_task()` (via the standard RLS-respecting server client) — no new authorization logic to write or reason about.

## Review Focus

- **A task with no deadline, no description, or an empty chain history** (shouldn't exist in practice, but the renderer must not crash if a field is null — e.g. a task created before some optional field existed): the PDF should render the fields it has rather than throwing.
- **Two tasks completing in the same instant, in the same year** (a real concurrency case given multiple departments can complete steps simultaneously): the sequence counter must not hand out the same number twice.
- **A task that is cancelled, not completed**: must never receive a reference number — the download button and the trigger logic both need to agree on this.
- **A task completed in December, viewed/exported in the following January**: the reference number is assigned once at completion time and never recalculated, so it must reflect the year it was *completed* in, not the year it's later viewed in.
- **Requesting the PDF for a task that exists but isn't `done` yet** (e.g. someone guesses the URL pattern): the route must refuse rather than generating a PDF with an incomplete/empty chain.

---

### Task 1: Reference-number migration

**Files:**
- Create: `supabase/migrations/0038_task_reference_numbers.sql`
- Modify: `src/lib/database.types.ts` (regenerate — expect a new `reference_number` column on `tasks` and a new `task_reference_counters` table)

**Interfaces:**
- Produces: `tasks.reference_number text unique null` (null until completion); `task_reference_counters(year int primary key, next_seq int not null default 1)`, not exposed to the API directly (internal to the trigger only).
- Consumes: the existing `handle_task_assignee_status_change()` trigger function (`0002_functions_triggers.sql`), specifically its `when 'done'` branch's terminal case (`else` — no next step found, task fully complete).

- [ ] **Step 1: Write the migration**

```sql
-- supabase/migrations/0038_task_reference_numbers.sql
alter table tasks add column reference_number text unique;

create table task_reference_counters (
  year int primary key,
  next_seq int not null default 1
);

-- Assigns the next reference number for the given year atomically,
-- creating that year's counter row on first use. UPDATE ... RETURNING
-- on a single row is atomic under Postgres's MVCC — safe under concurrent
-- calls, which real same-instant task completions across departments make
-- a genuine case here, not a theoretical one.
create or replace function next_task_reference_number() returns text
language plpgsql security definer set search_path = public as $$
declare
  v_year int := extract(year from now())::int;
  v_seq int;
begin
  insert into task_reference_counters (year, next_seq) values (v_year, 2)
  on conflict (year) do update set next_seq = task_reference_counters.next_seq + 1
  returning next_seq - 1 into v_seq;

  return 'ANRI-TASK-' || v_year || '-' || lpad(v_seq::text, 6, '0');
end;
$$;

-- Only the terminal "task fully complete" branch changes — a cancelled
-- task, or a step that's merely done with more steps remaining, never
-- calls this.
create or replace function handle_task_assignee_status_change() returns trigger
language plpgsql security definer set search_path = public as $$
declare
  v_actor uuid := coalesce(new.completed_by, old.completed_by);
  v_next task_assignees%rowtype;
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  case new.status
    when 'active' then
      perform log_audit(new.task_id, v_actor, 'step_activated', jsonb_build_object('step_order', new.step_order));
      update tasks set status = 'in_progress', updated_at = now()
        where id = new.task_id and status = 'to_do';

    when 'pending_approval' then
      perform log_audit(new.task_id, v_actor, 'step_pending_approval', jsonb_build_object('step_order', new.step_order));
      update tasks set status = 'pending_approval', updated_at = now() where id = new.task_id;

    when 'done' then
      perform log_audit(new.task_id, v_actor, 'step_completed', jsonb_build_object('step_order', new.step_order));

      select * into v_next from task_assignees
        where task_id = new.task_id and step_order = new.step_order + 1;

      if found then
        update task_assignees
          set status = 'active', started_at = now()
          where id = v_next.id;
        update tasks set status = 'in_progress', updated_at = now() where id = new.task_id;
      else
        update tasks
          set status = 'done', updated_at = now(), reference_number = next_task_reference_number()
          where id = new.task_id;
        perform log_audit(new.task_id, v_actor, 'task_completed', null);
      end if;

    when 'blocked' then
      perform log_audit(new.task_id, v_actor, 'step_blocked', jsonb_build_object('step_order', new.step_order, 'notes', new.notes));
      update tasks set status = 'blocked', updated_at = now() where id = new.task_id;

    when 'skipped' then
      perform log_audit(new.task_id, v_actor, 'step_skipped', jsonb_build_object('step_order', new.step_order));

    else
      null;
  end case;

  return new;
end;
$$;
```

- [ ] **Step 2: Apply the migration**

Run: `supabase db push`
Expected: `0038_task_reference_numbers` applied with no errors.

- [ ] **Step 3: Verify live**

Query the live database: confirm `tasks.reference_number` exists (`information_schema.columns`), confirm `task_reference_counters` exists, confirm `pg_proc.prosrc` for `handle_task_assignee_status_change` contains `next_task_reference_number()`.

- [ ] **Step 4: Prove atomicity and correctness with a throwaway script**

Write a one-off Node script (service-role client) that completes two already-seeded single-step tasks' last steps concurrently (`Promise.all`) and asserts their resulting `reference_number` values are both non-null and different. Delete the script after it passes.

- [ ] **Step 5: Confirm a cancelled task never gets a number**

Using the same throwaway script or a direct query: cancel an in-progress seeded task, confirm `reference_number` stays null.

- [ ] **Step 6: Regenerate and diff `database.types.ts`**

Run: `supabase gen types typescript --project-id <project-id>`. Expect the new column and table to appear.

- [ ] **Step 7: Confirm the reference number's year reflects completion time, not later viewing time**

No separate test needed beyond reading the trigger: `next_task_reference_number()` is called exactly once, inside the same statement that sets `status = 'done'`, and uses `extract(year from now())` at that moment — the number is never recalculated afterward, so a task completed in December and viewed the following January keeps its December-dated number by construction. Note this reasoning in the commit/PROJECT_CONTEXT entry rather than writing a time-mocking test for it.

- [ ] **Step 8: Commit**

```bash
git add supabase/migrations/0038_task_reference_numbers.sql src/lib/database.types.ts
git commit -m "feat: assign an ANRI-TASK reference number when a task fully completes"
```

---

### Task 2: PDF document renderer

**Files:**
- Create: `src/lib/task-pdf.tsx`

**Interfaces:**
- Consumes: a plain data shape this task defines itself — `TaskPdfData { title: string; description: string | null; referenceNumber: string; completedAt: string; chain: Array<{ stepOrder: number; label: string; completedBy: string | null; completedAt: string | null; status: string }> }`. Decryption and data assembly happen in Task 3; this function takes already-decrypted, already-assembled data.
- Produces: `renderTaskCompletionPdf(data: TaskPdfData): Promise<Buffer>` — the only export Task 3 needs.

- [ ] **Step 1: Add the dependency**

Run: `npm install @react-pdf/renderer`

- [ ] **Step 2: Write `renderTaskCompletionPdf(data: TaskPdfData): Promise<Buffer>` in `src/lib/task-pdf.tsx`**

A `@react-pdf/renderer` `Document`/`Page` composition: a header with the ANRI logo/brand gold (reuse `public/anri-logo.jpg` and the `--brand` color already established in this app), the title and reference number, the description if present, and a table of the chain (step order, who, completed-when, status) in the order given. Render every field defensively — a null `description` or `completedBy` prints as an em-space or "—", never throws. Use `renderToBuffer` from the package to produce the return value.

- [ ] **Step 3: Verify with a throwaway script**

Write a one-off Node script that calls `renderTaskCompletionPdf` with (a) a fully-populated fake `TaskPdfData` and (b) one with `description: null` and a chain entry with `completedBy: null`, writes each result to a temp `.pdf` file, and asserts both buffers are non-empty and start with the PDF magic bytes (`%PDF`). Delete the script after it passes; keep the two sample PDFs only if you want to eyeball them, otherwise delete those too.

- [ ] **Step 4: Run the project's standard checks**

Run: `npx tsc --noEmit`, `npx eslint .`

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json src/lib/task-pdf.tsx
git commit -m "feat: add the task-completion PDF renderer"
```

---

### Task 3: PDF download route

**Files:**
- Create: `src/app/(app)/tasks/[id]/pdf/route.ts`

**Interfaces:**
- Consumes: `renderTaskCompletionPdf` from `src/lib/task-pdf.tsx` (Task 2); `getTaskDetail` or equivalent existing query from `src/lib/queries.ts` for chain/audit data — reuse, do not duplicate, the decryption and chain-assembly already built for the task detail page.
- Produces: `GET` handler at `/tasks/[id]/pdf`, following the same response-construction pattern as the existing `src/app/(app)/profile/files/[fileId]/route.ts` (binary response, `Content-Type`, `Content-Disposition: attachment`).

- [ ] **Step 1: Write the route**

Read the task via the regular RLS-respecting server client (so `can_view_task()` naturally applies — no new authorization code). If the task doesn't exist or isn't visible, return 404. If `task.status !== 'done'`, return 400 — this task is not complete yet, there is nothing to export. Otherwise assemble `TaskPdfData` from the task, its decrypted title/description, and its `task_assignees` ordered by `step_order` (decrypting/resolving names via the existing `personDisplayName` pattern), call `renderTaskCompletionPdf`, and return the buffer with `Content-Type: application/pdf` and `Content-Disposition: attachment; filename="<reference_number>.pdf"`.

- [ ] **Step 2: Manual verification**

In the running app, navigate to `/tasks/<id>/pdf` for (a) a real `done` task and confirm a valid PDF downloads with the right filename, (b) an `in_progress` task and confirm a 400, (c) a task you shouldn't be able to see (per Plan 1's fix) and confirm a 404.

- [ ] **Step 3: Run the project's standard checks**

Run: `npx tsc --noEmit`, `npx eslint .`, `npm run build`

- [ ] **Step 4: Commit**

```bash
git add "src/app/(app)/tasks/[id]/pdf/route.ts"
git commit -m "feat: add the task-completion PDF download route"
```

---

### Task 4: Download button on the task detail page

**Files:**
- Modify: `src/app/(app)/tasks/[id]/page.tsx`

**Interfaces:**
- Consumes: the route from Task 3 (`/tasks/[id]/pdf`) as a plain link — no new Server Action needed.

- [ ] **Step 1: Add the button**

Next to the existing "Copy for Viber" / "Cancel task" buttons, add an anchor to `/tasks/${task.id}/pdf`, shown only when `task.status === 'done'`, styled consistently with this project's existing button classes (brand gold, matching the other action buttons on this page).

- [ ] **Step 2: Manual verification**

Open a `done` task in the browser, confirm the button appears and downloads a real PDF; open an `in_progress` task, confirm the button does not appear.

- [ ] **Step 3: Run the project's standard checks**

Run: `npx tsc --noEmit`, `npx eslint .`, `npm run build`

- [ ] **Step 4: Update `PROJECT_CONTEXT.md`**

Document the feature: the reference-number scheme and why it's distinct from ANRI's own form-type codes, the on-demand-generation decision and why, and verification done.

- [ ] **Step 5: Commit**

```bash
git add "src/app/(app)/tasks/[id]/page.tsx" PROJECT_CONTEXT.md
git commit -m "feat: add a PDF download button to completed tasks"
```
