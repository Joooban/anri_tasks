# Task Visibility Hierarchy Fix Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A task's chain-based visibility only starts once a step is no longer `'pending'`, so a later-step assignee can't see a task before the step before them is done.

**Architecture:** One SQL migration that replaces the body of the existing `can_view_task(p_task_id uuid)` function with the same logic plus one added condition. Every relevant SELECT policy (`tasks`, `task_assignees`, `task_visibility`, `task_attachments`, `audit_log`, `task_comments`) already calls this single function, confirmed by reading `supabase/migrations/0003_rls.sql` directly — so fixing it here is the entire fix, with no other file to touch.

**Tech Stack:** Postgres (Supabase), SQL only. No application code changes.

**Spec:** `docs/superpowers/specs/2026-12-02-approval-pdf-visibility-assistant-design.md` — Approach 3.

## Global Constraints

- This project has no automated test runner (confirmed via `package.json` — no Jest/Vitest/etc.). Verification here means: (1) querying the live database directly via the Supabase Management API to confirm the deployed function body actually changed, not just the local migration file, and (2) a real click-through in the running app with two distinct accounts — this project's established practice for RLS changes (see `PROJECT_CONTEXT.md`).
- Every migration gets applied via `supabase db push`, then independently verified against the live database before being considered done — never trust the CLI's success message or the migration file alone (standing project rule, caught a real ordering bug earlier this project for exactly this reason).
- `created_by`, `is_boss_or_supervisor()`, and `task_visibility` grants must remain unconditional — only the assignee-chain branch changes.
- `database.types.ts` gets regenerated and diffed after the change, even though this migration changes no table shape or RPC signature (confirms no drift).

## Review Focus

- **A task whose first step is already done when a later step's assignee checks** (i.e., the task is already in progress past them): must still be visible to them once their own step is no longer `pending` — the fix must key off *their own* step's status, not the task's overall status.
- **The task creator viewing their own task while their own step is still pending** (possible if the creator is also a later-chain assignee): must still see it via the `created_by` branch, unaffected by this change.
- **A step whose status is `'skipped'`**: the design doc lists `'skipped'` as one of the non-`'pending'` states that should already grant visibility — worth confirming the fix's `<>` comparison doesn't accidentally exclude it.
- **Boss/Supervisor previewing a department they're not personally assigned to** (the existing preview-mode feature): must be unaffected, since `is_boss_or_supervisor()` is a separate, unconditional branch.
- **A task with only one step** (no later steps at all): the single step starts `'active'` at creation per `create_task_rpc`, never `'pending'` — so this fix should have zero visible effect on single-step tasks, which is most of the data in the live database today. Worth confirming nothing regresses there.

---

### Task 1: Fix `can_view_task()` to gate chain visibility on step status

**Files:**
- Create: `supabase/migrations/0037_task_visibility_hierarchy.sql`
- Modify: `src/lib/database.types.ts` (regenerate; expect no diff beyond cosmetic line-wrap, since no table/RPC shape changes)

**Interfaces:**
- Produces: `can_view_task(p_task_id uuid) returns boolean` — same name, same signature, same callers (every SELECT policy listed above); only the function body changes.

- [ ] **Step 1: Write the migration**

```sql
-- supabase/migrations/0037_task_visibility_hierarchy.sql
--
-- A later step's assignee could previously see a task (and its full chain,
-- comments, attachments, and audit log) the moment it was created, before
-- the step before them had done anything — confirmed live, not assumed.
-- Every SELECT policy that should respect this already routes through
-- can_view_task(), so fixing it here fixes all of them. See
-- docs/superpowers/specs/2026-12-02-approval-pdf-visibility-assistant-design.md
-- Approach 3.
create or replace function can_view_task(p_task_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select is_active_member() and (
    is_boss_or_supervisor()
    or exists (select 1 from tasks t where t.id = p_task_id and t.created_by = auth.uid())
    or exists (
      select 1 from task_assignees a
      where a.task_id = p_task_id
        and a.status <> 'pending'
        and (a.profile_id = auth.uid() or (a.department_id is not null and a.department_id = my_department_id()))
    )
    or exists (
      select 1 from task_visibility v
      where v.task_id = p_task_id
        and (v.profile_id = auth.uid() or (v.department_id is not null and v.department_id = my_department_id()))
    )
  );
$$;
```

- [ ] **Step 2: Apply the migration**

Run: `supabase db push`
Expected: migration `0037_task_visibility_hierarchy` applied with no errors.

- [ ] **Step 3: Verify the live function body, not just the local file**

Query the live database directly (Management API `database/query`, or `psql`):

```sql
select prosrc from pg_proc where proname = 'can_view_task';
```

Expected: the returned source contains `a.status <> 'pending'`. If it doesn't, the migration didn't actually apply as written — do not proceed until it does.

- [ ] **Step 4: Manual click-through verification with two accounts**

Using two real accounts in the running app (or two existing seeded profiles in different departments):
1. Create a two-step task: step 1 assigned to account A's department, step 2 assigned to account B's department, no `requires_confirmation`.
2. Sign in as account B. Confirm the task does **not** appear in B's Tasks list, dashboard, or calendar, and that navigating to it directly (by URL) is refused.
3. Sign in as account A and complete step 1.
4. Sign in as account B again. Confirm the task **now** appears and is fully visible, including step 1's history.

Expected: step 3 and 4 confirm the trickle-down behavior; step 2 confirms it was actually enforced beforehand, not already working.

- [ ] **Step 5: Verify the remaining Review Focus scenarios**

Using the same two accounts and existing seeded data:
1. **Single-step task regression check**: open any existing single-step task as its assignee. Confirm it's still fully visible — a single step starts `'active'` at creation (never `'pending'`), so this fix must have zero effect here. This is most of the live data today; a regression here would be the most common real-world failure mode.
2. **Creator-is-later-assignee**: as account A, create a task where A is the creator but step 1 is assigned to account B (not A). Confirm A can still see the task immediately via the `created_by` branch, even though A has no active or past step in it.
3. **Boss/Supervisor preview unaffected**: using a `boss_boss` or `supervisor` account, confirm the same step-2-pending task from Step 4 is fully visible to them before account A completes step 1 — the `is_boss_or_supervisor()` branch must stay unconditional.
4. **`'skipped'` status**: check whether any existing RPC in this codebase actually sets `task_assignees.status = 'skipped'` (grep `complete_step_rpc`, `block_step_rpc`, `confirm_step_rpc`, `unblock_step_rpc`). If none do, this status isn't currently reachable through the app — note that in the commit/PROJECT_CONTEXT entry rather than attempting a live test for an unreachable state; the `<>  'pending'` comparison already structurally includes it correctly regardless.

Expected: 1-3 pass with no visibility change from today's behavior; 4 is a structural confirmation, not necessarily a live test.

- [ ] **Step 6: Regenerate and diff `database.types.ts`**

Run: `supabase gen types typescript --project-id <project-id>` and diff against the current file.
Expected: no diff, or a cosmetic line-wrap-only diff — this migration changes no table or RPC shape.

- [ ] **Step 7: Run the project's standard checks**

Run: `npx tsc --noEmit`, `npx eslint .`, `npm run build`
Expected: all three clean. No application code changed in this task, so this mainly guards against an unrelated regression already present going unnoticed.

- [ ] **Step 8: Update `PROJECT_CONTEXT.md`**

Add an entry describing the fix, its root cause (confirmed via direct `pg_proc` read before writing any code, not assumed), and the verification done — matching this project's established documentation practice for every migration.

- [ ] **Step 9: Commit**

```bash
git add supabase/migrations/0037_task_visibility_hierarchy.sql src/lib/database.types.ts PROJECT_CONTEXT.md
git commit -m "fix: hide a task from a chain step's assignee until the step before them is done"
```
