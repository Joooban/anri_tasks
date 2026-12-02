# Design: Task Approval PDFs, Approval-Hierarchy Visibility Fix, In-App Help, and a Help/Drafting Assistant

Status: Draft, awaiting approval. Nothing in this doc has been built yet.

## Intent & Why

Four requests came in from the client (ANRI) in one batch, relayed by Eizou (the
vendor, this project's maintainer). They don't share one root cause, but they
share a theme: making the system more self-sufficient and more credible as an
official record-keeping tool for a mining operation, now that it's in daily use.

1. **ANRI wants printable proof that a task went through its approval chain** —
   who touched it, in what order, and when — with a reference number, the way
   their existing paper forms already work.
2. **A real security gap**: anyone later in a task's relay chain can currently
   see the task (and the names of everyone else in its chain) the moment it's
   created, not once it's actually their turn. Confirmed directly against the
   live RLS policies, not assumed.
3. **The system's primary daily user — ANRI's President, who is not
   technical and is actively trying to do less through Viber — wants fewer
   clicks and a way to figure things out without asking anyone.** A visible
   help button and a short in-app guide address that directly.
4. **An AI assistant** was requested as "a wrapper for ChatGPT or Claude."
   Budget for a fuller, live-data version is coming later alongside a planned
   Supabase Pro upgrade, but isn't approved yet. What's approved now is a much
   smaller, contained version: canned how-to help (free) plus a real but
   narrowly-scoped Claude API call for drafting messages and emails (small,
   bounded cost, no access to company data).

A large related request — digitizing ANRI's existing library of 316 ISO-style
operational forms (found at `ANRI FORMS CY2026/` in the repo root, covering 8
departments) — is explicitly **out of scope for this doc**. It's real and
worth doing, but it's a project of its own and shouldn't be sized or decided
as a rider on this batch. The one piece of it that *is* in scope: the task
completion PDF's reference-number format is deliberately modeled on that
library's own numbering convention (`ANRI-OP-[DEPT]-[PROCESS]-NNFNN`) so it
reads as part of the same document-control system rather than a competing one.

## Goals

- A completed task can be exported as a PDF showing its full approval chain
  (who, what step, when) and a unique reference number.
- A task's content, chain, comments, attachments, and history are invisible
  to a chain member until the step before them has actually been completed.
  The task creator, President, and Supervisor are unaffected.
- Every page has a persistent, obvious way to get help without asking a
  person: a help button opening a short navigation guide.
- Any signed-in user can ask the same help surface to draft a message or
  email, and get back real, freshly-written text — not a canned answer.
  Drafted emails are copied out by the person themselves; drafted messages
  can be sent directly, but only after the person reviews the exact text
  and sends it themselves.
- The drafting feature works without any new access to the live database;
  it only ever sees what the requesting person types into it.

## Non-Goals (not in this piece of work)

- Digitizing or integrating any of the 316 ISO forms. Separate project,
  scoped later, likely starting with one department as a pilot.
- An assistant that can answer questions using live task/department data
  (e.g. "what's overdue in Mine Safety"). Deferred until the larger budget
  and Supabase Pro upgrade are both approved. This doc's AI work is built so
  that capability can be added later without a rewrite, not so it ships now.
- Any change to the existing admin-roles two-admin approval workflow
  (`admin_approval_requests` and related RPCs from migration 0027). That
  system is unrelated to the task-relay approval chain this doc touches —
  different tables, different purpose, not in scope here.
- Editing a task's title/description after creation. Out of scope, and also
  the reason the completion PDF is safe to generate on demand (see Approach
  A under PDF generation).

## Anti-Goals (would mean this failed even if it "works")

- An AI feature that leaks one department's or one employee's private data
  to another through a drafted message or an answer.
- A visibility fix that accidentally also hides a task from the President,
  Supervisor, or the task's own creator, or from someone who has already
  completed their step and should still be able to see what happened after.
- A reference-numbering scheme that could be confused with, or collide
  with, ANRI's real ISO form-type codes.
- A help button that duplicates content already on screen instead of
  answering "how do I actually do this."

## Constraints

- Stack stays Next.js + Supabase, following this project's established
  conventions: SECURITY DEFINER RPCs for all writes, RLS as the single
  source of truth for read access, AES-256-GCM app-level encryption for
  sensitive content (`src/lib/encryption.ts`).
- No live-database access for the AI assistant in this phase — confirmed
  explicitly with the client. The drafting call sends only what the user
  types, nothing from the database.
- Every migration gets verified against the live database directly after
  applying (this project's standing practice — see `PROJECT_CONTEXT.md`),
  not just trusted from the migration file or CLI success message.
- `database.types.ts` gets regenerated and diffed against a real
  `supabase gen types` run after any schema change, per established
  practice.

## Approaches Considered

### 1. Task completion PDF — generate on demand vs. render once and store

- **On demand (recommended)**: render the PDF from current data every time
  it's requested. Nothing new stored, no new encryption-at-rest surface.
  Safe because nothing about a finished task's recorded data changes after
  the fact — there's no edit-task feature, and the chain's history
  (`task_assignees`, `audit_log`) is already effectively append-only once a
  step is done.
- **Render once at completion, store immutably**: more ISO-audit-flavored
  (a document that can't retroactively change), but adds a new Storage
  bucket, a new encrypted-file-at-rest code path, and a migration — for no
  real gain, since the on-demand version already produces an identical PDF
  every time given nothing underlying can drift.
- **Picked: on demand.** Simpler, same real-world guarantee, smaller
  surface area.

### 2. Reference number format

ANRI's own forms identify a *form type* (`ANRI-OP-AFD-AFM-01F01` = "the Fund
Requisition Form," a template). A completed task needs a per-occurrence
identifier instead — a specific instance, not a type.

- **Picked (confirmed with the client): `ANRI-TASK-[year]-[sequence]`**, e.g.
  `ANRI-TASK-2026-000142`. Reads as part of the same document-control family
  (the `ANRI-` prefix, the structured suffix) without being mistakable for
  one of their real form-type codes.
- Sequence numbering: per-year, zero-padded, monotonically increasing.
  Needs its own counter (see What's Left to the Builder) rather than reusing
  any existing ID, since task UUIDs aren't sequential or human-readable.
- **My call, not asked**: the reference number is a printed identifier only
  — no lookup-by-reference-number page, no verification feature, no QR
  code. Nothing in any conversation about this asked for a way to verify a
  printed PDF later, and ANRI's own paper forms don't have an equivalent
  lookup system either. If that turns out to be wanted, it's a separate,
  fairly contained addition later (a simple lookup page keyed on the
  reference number), not a reason to redesign this now.

### 3. Approval-hierarchy visibility fix

Only one real approach once the root cause was confirmed: every relevant
SELECT policy (`tasks_select`, `task_assignees_select`,
`task_visibility_select`, `task_attachments_select`, `audit_log_select`,
`task_comments_select` — confirmed by reading `0003_rls.sql` directly) already
routes through the single `can_view_task(p_task_id)` function
(`0036_security_hardening.sql`). Fixing that one function cascades correctly
to all six tables with no duplicated logic to track down separately.

Current logic grants chain-based visibility via:

```sql
exists (
  select 1 from task_assignees a
  where a.task_id = p_task_id
    and (a.profile_id = auth.uid() or (a.department_id is not null and a.department_id = my_department_id()))
)
```

with no condition on that step's own status — so a step that's still
`'pending'` (not yet reached) already grants visibility today. The fix adds
one condition: `a.status <> 'pending'`. This means visibility through the
chain only starts once a step is no longer `'pending'` (i.e. `'active'`,
`'pending_approval'`, `'done'`, `'blocked'`, or `'skipped'`) — exactly the
"trickles down once the person above approves" behavior requested, and it
persists afterward (someone who already had their turn keeps visibility,
they don't lose it once done).

Unaffected on purpose:
- `created_by`, `is_boss_or_supervisor()` branches — creator and leadership
  always see everything, no change.
- `task_visibility` grants (the separate "make visible beyond the chain to
  this specific person/department" mechanism) — these are a deliberate
  override, not part of the ordered handoff, and stay immediate.
- Any write-path authorization (`can_act_on_step`, the various
  `*_update`/`*_insert`/`*_delete` policies) — these were already
  effectively protected (a pending step's assignee can't act on a step
  that isn't `'active'`), so this is a read-visibility fix only.

### 4. The AI assistant — two features, two different builds

**4a. "How do I use this app" help.** Predefined Q&A — a fixed set of
questions and answers covering real navigation tasks (creating a task,
checking status, finding a department, etc.), shown through the same help
surface as the button. No API call, no cost, nothing to budget.

- Alternative considered: a real LLM call grounded only in static help
  content (no live data). Rejected for now — the predefined version does
  the same practical job (answering "how do I do X") at zero ongoing cost,
  and the client explicitly chose to hold off on API spend for this part.

**4b. Drafting messages and emails.** This cannot be predefined — the output
has to be freshly written based on whatever the person describes wanting to
say. Needs a real Claude API call. Open to any signed-in user, not
role-gated — confirmed with the client.

- Scoped narrowly on purpose: the drafting call receives only what the
  user types in that moment. No task data, no employee data, no company
  data of any kind goes into the prompt or gets fetched for it. This keeps
  the anti-goal (an AI leaking company data) structurally impossible rather
  than policy-enforced.
- **Email drafting**: produces text only. The person copies it out
  themselves into their own email client — no email-sending integration,
  no new credential, no "whose account does it send from" question. This
  was confirmed explicitly after an earlier round of this doc proposed an
  actual send integration; the client corrected that to copy-out.
- **Message drafting**: can be sent directly, but only after the person
  reviews the exact drafted text and chooses to send it themselves — never
  fully automatic. Once confirmed, sending reuses the app's existing
  message-sending path and its existing authorization (the sender still has
  to actually be a participant in that conversation, same as typing a
  message by hand) — no new authorization surface, just a new way to
  produce the text that goes into the box.
- Model: Claude Haiku (`claude-haiku-5-5`), confirmed with the client as
  the appropriate tier for this — a drafting assistant doesn't need a more
  expensive model's extra capability, and Haiku's current pricing ($0.10 /
  $0.50 per million tokens) keeps this a trivial, bounded monthly cost.
- Built so the live-data-querying version (the deferred 4a-successor) can
  be added later by extending the same backend route with real tools/data
  access, not by rebuilding it — the route structure anticipates that
  without implementing it now.
- **My call, not asked**: a simple per-user daily cap on drafting requests
  (e.g. a fixed number per day, resetting at midnight). Now that access is
  confirmed open to everyone signed in rather than just one person, this
  stops being optional insurance and becomes the thing that actually keeps
  "trivial monthly cost" true — without it, usage cost scales with however
  many of ANRI's employees try the feature, which was never measured or
  budgeted for.

## What's Left to the Builder

- Exact PDF layout/branding (the existing ANRI gold brand color and logo
  already used elsewhere in the app should carry over; otherwise this is a
  print-focused layout, not a web one — the builder's call).
- The per-year sequence counter's exact implementation (a dedicated small
  table, or derived from existing task data) — either is fine as long as
  it's atomic under concurrent task completions and survives a task later
  being cancelled (a cancelled task should probably not have "used up" a
  reference number meant for a completed one — builder's call on exact
  semantics, but note it).
- Exact wording and scope of the predefined help Q&A content — a first
  pass covering the app's main screens is enough to start; this can grow
  over time without needing another design pass.
- Where the Claude API key is stored and how billing is set up on the
  client's Anthropic account — an operational step, not a code design
  question, but flag it clearly as a prerequisite before 4b can go live.
- Exact UI placement/styling of the help button (bottom-right is the
  client's stated preference; exact visual treatment is the builder's call,
  consistent with the app's existing design system).
