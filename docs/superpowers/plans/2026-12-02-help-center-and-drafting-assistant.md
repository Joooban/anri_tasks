# Help Center and Drafting Assistant Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A persistent help button on every page opens a panel with (a) a free, predefined navigation guide, and (b) a Claude-backed assistant that drafts emails (copy-out) and messages (sendable directly through the app's existing Messages feature after review), open to any signed-in user and capped per day to keep cost bounded.

**Architecture:** A floating help button mounted once in `AppShell`, opening a panel with two sections. The guide section is static data, no API call. The drafting section is a Server Action that calls the Claude API with only what the user typed — never anything from the database — gated by a simple per-user daily counter. Sending a drafted message reuses the existing `sendMessage`/`createConversation` Server Actions already built for the Messages feature; nothing new is built for the actual send step.

**Tech Stack:** `@anthropic-ai/sdk` (new dependency), Claude Haiku (`claude-haiku-5-5`), a small Postgres counter table for the daily cap.

**Spec:** `docs/superpowers/specs/2026-12-02-approval-pdf-visibility-assistant-design.md` — Approach 4.

## Global Constraints

- No automated test runner — verification is `tsc`/`eslint`/`build`, a direct live-database check for the migration, and a throwaway Node script to exercise the Claude API call and the rate limiter outside the browser.
- The drafting Server Action receives and sends **only** the text the user typed into the drafting box that request. No task, profile, department, or message data from the database is ever read for this feature or included in the prompt — this is a structural guarantee, not a reminder, so no code path in this feature should query any table other than the rate-limit counter.
- Requires `ANTHROPIC_API_KEY` set in the environment (Vercel + local `.env.local`, same pattern as `SUPABASE_SERVICE_ROLE_KEY`/`ENCRYPTION_KEY`) — this is a prerequisite the client needs to provide before Task 2 can be verified end-to-end; note it plainly rather than silently blocking.
- Sending a drafted message must go through the existing message-sending authorization (the sender must actually be a participant in that conversation) — no new authorization surface for sending itself.
- A drafted message is never sent without the person explicitly reviewing the exact text and choosing to send it — no auto-send path.

## Review Focus

- **The daily cap is reached mid-session**: the UI must say so plainly (not fail silently, not show a generic error) and state when it resets.
- **A user asks the drafting assistant to write something containing another real person's private information** (it has no way to fetch any, since it's never given database access, but the *person* might type sensitive info into the box expecting it to be safe) — the help text near the drafting box should set the expectation that this tool doesn't know anything about the company, so people don't assume it already knows context it doesn't have.
- **Two tabs/devices draft at the same time for the same user**: the daily counter must not let both slip through if the user is at their limit (same atomicity concern as the PDF reference-number counter in the other plan).
- **Drafting a message, then picking a recipient the user isn't actually able to message** (shouldn't be offered by the picker, but the send step must not silently fail if it happens) — reusing the existing `sendMessage` action's own error handling covers this; confirm it surfaces an error rather than looking like it sent.
- **The Claude API call fails or times out** (network issue, invalid key, rate limit on Anthropic's side): the UI must show a clear retry-able error, not a blank or stuck "drafting..." state. Accepted tradeoff, not a gap: the quota check-and-increment happens before the Claude call (so two concurrent requests can't both slip under the cap), which means a failed attempt still costs one of the day's uses. Building a refund path for this would add a second RPC and a new race condition of its own for a generous 20/day limit whose entire purpose is cost control, not precise fairness — not worth it. Documented here so it reads as a decision, not an oversight.

---

### Task 1: Help content and the help button/panel shell

**Files:**
- Create: `src/lib/help-content.ts`
- Create: `src/components/help/help-button.tsx`
- Create: `src/components/help/help-panel.tsx`
- Modify: `src/components/nav/app-shell.tsx`

**Interfaces:**
- Produces: `<HelpButton />` — a self-contained component (manages its own open/closed state) that Task 4 will extend with a second tab/section, not replace. Exports a `HELP_TOPICS: { question: string; answer: string }[]` constant from `help-content.ts` that the panel renders.

- [ ] **Step 1: Write `HELP_TOPICS` in `src/lib/help-content.ts`**

A first pass covering the app's main screens (creating a task, finding a task assigned to you, checking the dashboard, using the calendar, sending a message, posting an announcement) — plain data, no logic. This can grow later without another design pass, per the spec.

- [ ] **Step 2: Write `HelpPanel` in `src/components/help/help-panel.tsx`**

Renders `HELP_TOPICS` as a simple expandable list (question, click to reveal answer), plus your support contact email (`eizoufilms@gmail.com`) for maintenance requests, styled consistently with this project's existing `Card`/modal patterns. Leave a clearly-marked slot/section for the drafting assistant that Task 4 fills in.

- [ ] **Step 3: Write `HelpButton` in `src/components/help/help-button.tsx`**

A floating button, bottom-right, fixed position, visible on every page; toggles `HelpPanel` open/closed.

- [ ] **Step 4: Mount it in `AppShell`**

Add `<HelpButton />` once, inside the shell so it appears on every authenticated page.

- [ ] **Step 5: Manual verification**

Click through several different pages in the running app, confirm the button is present and in the same place on each, confirm the panel opens and shows the guide content.

- [ ] **Step 6: Run the project's standard checks**

Run: `npx tsc --noEmit`, `npx eslint .`, `npm run build`

- [ ] **Step 7: Commit**

```bash
git add src/lib/help-content.ts src/components/help/help-button.tsx src/components/help/help-panel.tsx src/components/nav/app-shell.tsx
git commit -m "feat: add a persistent help button with a predefined navigation guide"
```

---

### Task 2: Daily draft-usage cap

**Files:**
- Create: `supabase/migrations/0039_drafting_usage_limits.sql`
- Modify: `src/lib/database.types.ts` (regenerate)

**Interfaces:**
- Produces: `check_and_use_draft_quota_rpc() returns boolean` — callable by any authenticated user, returns `true` and records a use if the caller is under today's cap, `false` if not (does not throw on exhaustion — callers branch on the boolean). Task 3 calls this before every Claude API request.

- [ ] **Step 1: Write the migration**

```sql
-- supabase/migrations/0039_drafting_usage_limits.sql
create table drafting_usage (
  profile_id uuid not null references profiles(id),
  usage_date date not null default current_date,
  use_count int not null default 0,
  primary key (profile_id, usage_date)
);

alter table drafting_usage enable row level security;

create policy drafting_usage_select on drafting_usage for select
  to authenticated using (profile_id = auth.uid());

-- No direct insert/update policy — written only through the RPC below,
-- matching this project's established RPC-only-writes convention.

create or replace function check_and_use_draft_quota_rpc() returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_limit constant int := 20; -- per-user, per-day
  v_count int;
begin
  if auth.uid() is null then
    raise exception 'Not authenticated';
  end if;

  insert into drafting_usage (profile_id, usage_date, use_count)
    values (auth.uid(), current_date, 1)
  on conflict (profile_id, usage_date)
    do update set use_count = drafting_usage.use_count + 1
      where drafting_usage.use_count < v_limit
  returning use_count into v_count;

  return v_count is not null;
end;
$$;

grant execute on function check_and_use_draft_quota_rpc() to authenticated;
```

- [ ] **Step 2: Apply the migration**

Run: `supabase db push`
Expected: `0039_drafting_usage_limits` applied with no errors.

- [ ] **Step 3: Verify live**

Query the live database: confirm `drafting_usage` exists with RLS enabled, confirm `check_and_use_draft_quota_rpc` exists and is granted to `authenticated` (`information_schema.role_routine_grants`).

- [ ] **Step 4: Prove the cap and its atomicity with a throwaway script**

Write a one-off Node script that calls `check_and_use_draft_quota_rpc()` 21 times in a row for one test user (via an RLS-respecting client authenticated as that user) and asserts the first 20 return `true` and the 21st returns `false`. Then fire 5 concurrent calls for a fresh user already at 18 uses and assert exactly 2 return `true` (proving the `where ... < v_limit` guard, not just the happy path, holds under concurrency). Delete the script after it passes.

- [ ] **Step 5: Regenerate and diff `database.types.ts`**

Run: `supabase gen types typescript --project-id <project-id>`.

- [ ] **Step 6: Commit**

```bash
git add supabase/migrations/0039_drafting_usage_limits.sql src/lib/database.types.ts
git commit -m "feat: add a per-user daily cap on drafting-assistant usage"
```

---

### Task 3: Claude-backed drafting Server Action

**Files:**
- Create: `src/app/(app)/help/draft-actions.ts`

**Interfaces:**
- Consumes: `check_and_use_draft_quota_rpc` (Task 2) via `supabase.rpc(...)`.
- Produces: `draftText(kind: "email" | "message", description: string): Promise<{ text: string; error: null } | { text: null; error: string }>` — the only function Task 4's UI calls. `error` is a user-displayable string (quota exhausted, API failure), never a raw exception.

- [ ] **Step 1: Add the dependency**

Run: `npm install @anthropic-ai/sdk`

- [ ] **Step 2: Write `draftText` in `src/app/(app)/help/draft-actions.ts`**

A Server Action: confirm the caller is authenticated (same pattern as every other action in this codebase); call `check_and_use_draft_quota_rpc()` first — if it returns `false`, return `{ text: null, error: "Daily limit reached. Try again tomorrow." }` without calling Claude at all (so a failed-quota check never costs an API call). Otherwise, call the Claude API (`claude-haiku-5-5`) with a system prompt instructing it to draft a short, professional {email|message} based on the user's description, and nothing else — no tools, no document/data access. On any API error, catch it and return a generic `{ text: null, error: "Couldn't generate a draft right now — try again." }` rather than leaking the raw error. On success, return `{ text: <drafted text>, error: null }`.

- [ ] **Step 3: Verify with a throwaway script**

Write a one-off Node script (using a real test account's session, or calling the underlying logic directly with a stubbed quota check) that calls `draftText("email", "tell the contractor the delivery is delayed by two days")` and asserts a non-empty `text` comes back with `error: null`. Also simulate quota exhaustion (call it 21 times for one user) and assert the 21st returns the expected `error` string with no Claude call made (check via a console log or a call counter in the script, not by inspecting billing). Delete the script after it passes.

- [ ] **Step 4: Run the project's standard checks**

Run: `npx tsc --noEmit`, `npx eslint .`

- [ ] **Step 5: Commit**

```bash
git add package.json package-lock.json "src/app/(app)/help/draft-actions.ts"
git commit -m "feat: add the Claude-backed message/email drafting action"
```

---

### Task 4: Drafting UI, wired into the help panel

**Files:**
- Create: `src/components/help/draft-assistant.tsx`
- Modify: `src/components/help/help-panel.tsx` (fill in the slot left in Task 1)

**Interfaces:**
- Consumes: `draftText` (Task 3); the existing `sendMessage`/`createConversation` Server Actions already built for Messages (`src/app/(app)/messages/actions.ts`) — reused as-is for the "send directly" path, not modified.

- [ ] **Step 1: Write `DraftAssistant` in `src/components/help/draft-assistant.tsx`**

A small form: a toggle between "Email" and "Message," a short fixed line of help text above the textarea stating plainly that this tool doesn't know anything about ANRI's tasks, people, or data — it only works with what's typed into the box — so nobody assumes it already has context it doesn't, a textarea for what to draft, a "Draft it" button calling `draftText`, and a read-only output area once a draft comes back (or the error message from `draftText`, shown plainly with no distinction from a "normal" UI error).

- For **Email**: a "Copy" button that copies the drafted text to the clipboard. Nothing else — no send integration, matching the spec exactly.
- For **Message**: after a draft comes back, show the existing people/conversation picker (reuse the picker already built for `NewConversationButton` rather than building a second one), let the user edit the drafted text inline if they want changes, and only on an explicit "Send" click call the existing `sendMessage`/`createConversation` actions with that text. The draft is never sent without this explicit step.

- [ ] **Step 2: Wire it into `HelpPanel`**

Render `<DraftAssistant />` in the slot left open in Task 1.

- [ ] **Step 3: Manual verification**

In the running app: draft an email, confirm the copy button puts the right text on the clipboard. Draft a message, pick an existing conversation, edit the text, send it, and confirm it actually appears in that conversation exactly as edited. Exhaust the daily cap (or temporarily lower it for this test) and confirm the UI shows the limit message instead of attempting a draft.

- [ ] **Step 4: Run the project's standard checks**

Run: `npx tsc --noEmit`, `npx eslint .`, `npm run build`

- [ ] **Step 5: Update `PROJECT_CONTEXT.md`**

Document the feature: the two-part split (free predefined help vs. the scoped Claude drafting feature), the explicit no-database-access guarantee and why, the daily cap and its value, and that `ANTHROPIC_API_KEY` must be set before this works in production.

- [ ] **Step 6: Commit**

```bash
git add src/components/help/draft-assistant.tsx src/components/help/help-panel.tsx PROJECT_CONTEXT.md
git commit -m "feat: add the drafting assistant UI to the help panel"
```
