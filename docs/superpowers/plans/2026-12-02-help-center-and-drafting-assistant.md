# Help Center and Drafting Assistant Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **Revised 2026-12-09:** migration renumbered to `0042` (0039–0041 are taken); the Anthropic API key is not available yet, so the feature must ship working end-to-end **except** the actual Claude call, which turns on the moment `ANTHROPIC_API_KEY` is set — no code change; help content now covers the task PDF and the Forms features. Runs after the department-forms plan.

**Goal:** A persistent help button on every page opens a panel with (a) a free, predefined navigation guide, and (b) a Claude-backed assistant that drafts emails (copy-out) and messages (sendable through the existing Messages feature after review), open to any signed-in user and capped per day.

**Architecture:** A floating help button mounted once in `AppShell`, opening a panel with two sections. The guide is static data. The drafting section calls a Server Action that sends only what the user typed to the Claude API, gated by a per-user daily counter. Sending a drafted message reuses the existing `sendMessage`/`createConversation` actions. When `ANTHROPIC_API_KEY` is unset, the drafting section shows a plain "not set up yet" notice and the action refuses before touching the quota.

**Tech Stack:** `@anthropic-ai/sdk` (new dependency), Claude Haiku 5.5 (`claude-haiku-5-5`, the model the client approved for cost), a small Postgres counter table.

**Spec:** `docs/superpowers/specs/2026-12-02-approval-pdf-visibility-assistant-design.md` — Approach 4.

## Global Constraints

- No automated test runner — verification is `npx tsc --noEmit`, `npx eslint . --ignore-pattern ".worktrees/**"`, `npm run build`, live database checks, and throwaway scripts deleted after they pass.
- The Supabase CLI is broken in this environment. **Implementers write migrations but never apply them**; the controller applies via the Management API and verifies live.
- Live checks use a throwaway auth user (`auth.admin.createUser` with an obviously fake `@example.com` email, signed in via `auth.admin.generateLink({ type: "magiclink" })` + `verifyOtp`, plus an `allowed_emails` row), Playwright/Edge against `npm run dev`. Never a real person's account. Clean up user, allowlist row, and data afterwards.
- The drafting Server Action receives and sends **only** the text typed into the drafting box. No code path in this feature reads any table other than the usage counter.
- **The only thing left to plug in is `ANTHROPIC_API_KEY`.** Set in `.env.local` and Vercel → drafting works, no code change. Unset → drafting section says it isn't set up yet; the action returns that error before calling the quota RPC; nothing crashes; the help guide works regardless. Add `ANTHROPIC_API_KEY=` (empty) to `.env.example`.
- Sending a drafted message goes through the existing message-sending authorization. A drafted message is never sent without the person reviewing the exact text and clicking Send.
- Claude call: official `@anthropic-ai/sdk` only; `new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY })`; `client.messages.create({ model: "claude-haiku-5-5", max_tokens: 4096, output_config: { effort: "low" }, system, messages: [{ role: "user", content: description }] })`; no tools; join every `type === "text"` block of `response.content`; treat `stop_reason === "refusal"` (or no text) as a user-facing "couldn't draft that" error — Haiku 5.5 has no server-side fallback. Catch typed errors, most specific first: `Anthropic.AuthenticationError` → "AI drafting isn't configured correctly. Ask your administrator to check the API key."; `Anthropic.RateLimitError` → "The drafting service is busy — try again in a minute."; `Anthropic.APIError` / anything else → "Couldn't generate a draft right now — try again." Log the real error server-side; never return it.
- Daily cap: 20 drafts per user per day.

## Review Focus

- **No API key configured** (today's real state): the panel shows the not-set-up notice instead of an always-failing form; calling the action anyway returns the not-set-up error and leaves `drafting_usage` untouched.
- **The daily cap is reached mid-session**: the UI says so plainly and when it resets.
- **People typing sensitive info expecting the tool to "know" things**: fixed help text above the box says it knows nothing about ANRI's tasks, people, or data.
- **Two tabs drafting at once for a user at the limit**: the counter's guarded upsert lets at most the remaining number through.
- **Picking a recipient the user can't message, or a failed send**: the existing `sendMessage` error surfaces; it never looks sent.
- **The Claude call fails or times out**: a clear, retryable error, never a stuck "drafting…" state. Accepted tradeoff: the quota is used before the call, so a failed attempt still costs one of the day's 20 uses (a refund path would add a second RPC and its own race for no real benefit).

---

### Task 1: Help content and the help button/panel shell

**Files:**
- Create: `src/lib/help-content.ts`
- Create: `src/components/help/help-button.tsx`
- Create: `src/components/help/help-panel.tsx`
- Modify: `src/components/nav/app-shell.tsx`

**Interfaces:**
- Produces: `HELP_TOPICS: { question: string; answer: string }[]` from `help-content.ts`; `<HelpButton />` (owns its open/closed state); `<HelpPanel />` with a clearly marked slot Task 4 fills with the drafting section.

- [ ] **Step 1: Write `HELP_TOPICS`.** Plain language for non-technical, older users, one short paragraph each: creating a task and setting up its approval chain; finding tasks assigned to you; approving/completing your step; what the dashboard shows; using the calendar; sending a message; posting an announcement; **downloading a completed task's PDF certificate** (button appears on done tasks, carries an `ANRI-TASK-` reference number); **finding forms** (the Forms page shows your department's forms; a task's Related Forms section shows the forms of every department on that task; click to download, fill in Word/Excel, print); who to contact for problems.
- [ ] **Step 2: `HelpPanel`.** Expandable question list (click to reveal), support contact `eizoufilms@gmail.com` for maintenance requests, existing `Card`/modal styling, the drafting slot.
- [ ] **Step 3: `HelpButton`.** Fixed bottom-right on every page, large enough to tap easily, labelled "Help"; toggles the panel; Escape and a close button close it.
- [ ] **Step 4: Mount once in `AppShell`.**
- [ ] **Step 5: Live check** on several pages (button same place, panel opens, topics expand, nothing covers the existing mobile menu or page content).
- [ ] **Step 6: Standard checks, commit**

```bash
git add src/lib/help-content.ts src/components/help/help-button.tsx src/components/help/help-panel.tsx src/components/nav/app-shell.tsx
git commit -m "feat: add a persistent help button with a predefined navigation guide"
```

---

### Task 2: Daily draft-usage cap

**Files:**
- Create: `supabase/migrations/0042_drafting_usage_limits.sql`
- Modify: `src/lib/database.types.ts` (the controller regenerates it after applying)

**Interfaces:**
- Produces: `check_and_use_draft_quota_rpc() returns boolean` — `true` and records a use if under today's cap, `false` if not; never throws on exhaustion.

- [ ] **Step 1: Write the migration**

```sql
-- supabase/migrations/0042_drafting_usage_limits.sql
-- Per-user daily cap on the Claude drafting assistant, so cost stays
-- bounded. Written only through the RPC below (RPC-only writes, this
-- project's convention); users may read their own row.
create table drafting_usage (
  profile_id uuid not null references profiles(id) on delete cascade,
  usage_date date not null default current_date,
  use_count int not null default 0,
  primary key (profile_id, usage_date)
);

alter table drafting_usage enable row level security;

create policy drafting_usage_select on drafting_usage for select
  to authenticated using (profile_id = auth.uid());

create policy drafting_usage_active_member_only on drafting_usage
  as restrictive for all to authenticated
  using (is_active_member()) with check (is_active_member());

create or replace function check_and_use_draft_quota_rpc() returns boolean
language plpgsql security definer set search_path = public as $$
declare
  v_limit constant int := 20; -- per user, per day
  v_count int;
begin
  if auth.uid() is null or not is_active_member() then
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

revoke execute on function check_and_use_draft_quota_rpc() from public, anon;
grant execute on function check_and_use_draft_quota_rpc() to authenticated;
```

- [ ] **Step 2: Stop and report — do not apply.** The controller applies it, verifies (table + RLS + restrictive policy, RPC executable by `authenticated` only), and regenerates types.
- [ ] **Step 3: After the controller confirms, prove the cap with a throwaway script** using a throwaway user's real session (RLS client): 21 sequential calls → first 20 `true`, 21st `false`. Then a second throwaway user pre-set to 18 uses (service role may seed the row): 5 concurrent calls → exactly 2 `true`. Delete the script, the users, their allowlist rows, and their `drafting_usage` rows.
- [ ] **Step 4: Commit**

```bash
git add supabase/migrations/0042_drafting_usage_limits.sql src/lib/database.types.ts
git commit -m "feat: add a per-user daily cap on drafting-assistant usage"
```

---

### Task 3: Claude-backed drafting Server Action

**Files:**
- Create: `src/app/(app)/help/draft-actions.ts`
- Create: `src/lib/drafting.ts` (server-only helpers)
- Modify: `.env.example`

**Interfaces:**
- Consumes: `check_and_use_draft_quota_rpc` (Task 2).
- Produces:
  - `isDraftingConfigured(): boolean` in `src/lib/drafting.ts` — `Boolean(process.env.ANTHROPIC_API_KEY?.trim())`; server-only.
  - `draftText(kind: "email" | "message", description: string): Promise<{ text: string; error: null } | { text: null; error: string }>` — the only function Task 4's UI calls.
  - `DRAFT_NOT_CONFIGURED_ERROR = "AI drafting isn't set up yet. Ask your administrator to add the Anthropic API key."` exported for the UI.

- [ ] **Step 1: `npm install @anthropic-ai/sdk`**
- [ ] **Step 2: Write `draftText`**, in this order: signed-in check (existing pattern) → trim description, reject empty or over 2,000 characters with a plain message → `isDraftingConfigured()` false → return `DRAFT_NOT_CONFIGURED_ERROR` **without calling the quota RPC** → quota RPC false → `"You've used today's 20 drafts. It resets at midnight."` → Claude call exactly as in Global Constraints. System prompt: write a short, polite, professional {email|message} in the same language the person wrote in (they may write in Tagalog, English, or Taglish), based only on their description; for emails include a subject line; never invent names, dates, numbers, or facts not given — leave a clearly marked blank like `[date]` instead; output only the draft. Never put database content in the prompt.
- [ ] **Step 3: Add `ANTHROPIC_API_KEY=` to `.env.example`** with a one-line comment that drafting stays off until it's set.
- [ ] **Step 4: Verify with a throwaway script** (`npx tsx`, against `draftText`'s logic or a thin wrapper) with `ANTHROPIC_API_KEY` unset: returns `DRAFT_NOT_CONFIGURED_ERROR`, and the throwaway user's `drafting_usage` row is unchanged (none created). With `ANTHROPIC_API_KEY=sk-ant-invalid`: returns the "isn't configured correctly" message (proves the `AuthenticationError` branch against the real API without spending tokens), and a use is consumed (expected). Delete the script and test data. **The successful-draft path cannot be verified until a real key exists** — say so in the report.
- [ ] **Step 5: Standard checks, commit**

```bash
git add package.json package-lock.json "src/app/(app)/help/draft-actions.ts" src/lib/drafting.ts .env.example
git commit -m "feat: add the Claude-backed drafting action, off until an API key is set"
```

---

### Task 4: Drafting UI in the help panel

**Files:**
- Create: `src/components/help/draft-assistant.tsx`
- Modify: `src/components/help/help-panel.tsx`, `src/components/help/help-button.tsx` and/or `src/components/nav/app-shell.tsx` (pass `draftingConfigured` down from the server)

**Interfaces:**
- Consumes: `draftText`, `DRAFT_NOT_CONFIGURED_ERROR` (Task 3); `isDraftingConfigured()` evaluated on the server and passed as a prop; existing `sendMessage`/`createConversation` and the `NewConversationButton` people picker, reused as-is.

- [ ] **Step 1: `DraftAssistant`.** When `draftingConfigured` is false: show "AI drafting isn't set up yet." and nothing else interactive. Otherwise: Email/Message toggle; fixed help line ("This assistant doesn't know anything about ANRI's tasks, people, or files. It only uses what you type here."); textarea; "Draft it" button with a visible drafting state; output area showing the draft or the error plainly.
  - **Email:** "Copy" button only.
  - **Message:** editable draft, the existing people/conversation picker, explicit "Send". Never auto-send. Show the existing action's error if sending fails.
- [ ] **Step 2: Wire into `HelpPanel`.**
- [ ] **Step 3: Live check (no key — today's state):** panel shows the not-set-up notice; help guide works. Then set a fake key in `.env.local` temporarily (`sk-ant-invalid`), restart dev: the form appears, drafting shows the "isn't configured correctly" error, no stuck state; the Message path's picker and Send button render (sending a hand-typed draft to the throwaway user's own new conversation works through the existing action). Restore `.env.local` exactly as it was afterwards.
- [ ] **Step 4: Standard checks.**
- [ ] **Step 5: PROJECT_CONTEXT.md** entry: the two-part split (free guide vs. scoped drafting), the no-database-access guarantee and why, the 20/day cap, `claude-haiku-5-5` and why, and **how to switch it on: add `ANTHROPIC_API_KEY` to Vercel's environment variables (and `.env.local` for local dev), redeploy — nothing else**.
- [ ] **Step 6: Commit**

```bash
git add src/components/help/ src/components/nav/app-shell.tsx PROJECT_CONTEXT.md
git commit -m "feat: add the drafting assistant UI to the help panel"
```
