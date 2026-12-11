# Security audit — ANRI Task Management System (2026-12-12)

Scope: whole application + live production database (RLS, grants, every RPC),
app-layer Server Actions, route handlers, auth/session, file upload/download,
the new forms and AI-drafting features. Method: code review + live
boundary-testing with throwaway accounts (all test data removed afterwards).

## Overall posture: strong

The core is genuinely well-built, which is why there were no Critical/High
findings:

- RLS is enabled on every table, with a restrictive `is_active_member()` gate.
- All 51 `SECURITY DEFINER` functions pin `search_path` (no privilege-escalation hole).
- Every privileged RPC re-checks `has_permission(...)` internally and blocks
  self-approval / self-removal; writes never rely on RLS `WITH CHECK`.
- File-download routes are IDOR-safe (scoped to `can_view_task` or `owner_id`);
  attachments and personal files are encrypted at rest (AES-256-GCM).
- No open redirect, PDF route authorizes the viewer, role-preview is cosmetic,
  secrets stay server-side, CSP is strict nonce-based, 0 dependency vulnerabilities.

## Findings — all fixed and verified

### F1 — Audit-log forgery (Medium) — FIXED (migration 0043), live-verified
The permissive `audit_log_insert` RLS policy checked task visibility but not
`actor_id = auth.uid()`, and `authenticated` held INSERT. Any active member
could forge history entries attributing actions to **any real user** on any
task they could view. Proven live (a test user wrote "Approved secret payment"
attributed to the President's account). Fix: dropped the permissive policy and
revoked write grants; legitimate audit writes all go through `SECURITY DEFINER`
code and are unaffected. Re-test: forged insert now `permission denied`.

### F2 — Relay workflow state-machine bypass (Medium) — FIXED (migration 0044), live-verified
`block_step_rpc`/`unblock_step_rpc` never checked step or task status, and
unblock forced the task back to `in_progress`. A later step's assignee could
block-then-unblock their own not-yet-active step to jump the relay order, and
could **revive a cancelled task**. Proven live. Fix: block only the active
step; unblock only a blocked step; reject every step transition on a cancelled
task (also added the cancelled-task guard to complete/confirm/finish). Re-test:
out-of-turn and revival attempts now rejected; normal block/unblock still works.

### F3 — No server-side input caps (Medium/Low) — FIXED (migration 0045 + actions)
Comments, meeting fields, nickname (shown to everyone) and conversation
name/size had no server-side length limit — a member could store multi-MB
values straight through the RPCs (which are callable directly, bypassing the
form). Added caps in the RPCs (the real boundary): comment 10k, meeting title
300 / description 10k, nickname 80, conversation name 200, ≤50 participants.
Re-test: over-long values rejected; normal values accepted.

### F4 — `meeting_link` had no scheme check (Low) — FIXED (0045 + action)
Rendered as an `href`, so a crafted link was a phishing vector (CSP blocks
`javascript:` execution). Now required to start with `http(s)://`, server-side.

### F5 — `deleteDocumentTemplate` trusted a client path (Low) — FIXED (code)
Took `storagePath` from the client, so an admin could delete any object in the
templates bucket. Now looks the path up from the row by id.

### F6 — Content-Disposition quote injection (Low) — FIXED (code)
The download filename kept `"`/`\`, which could break out of the quoted
`filename="…"` header parameter. Now stripped in both download routes.

### F7 — No attachment count cap (Low) — FIXED (code)
A task could carry unbounded files. Capped at 10 per task, checked before the
task is created.

### F8 — `createTask` crashed on malformed input (Low) — FIXED (code)
Bad `chain`/`visibility` JSON or an invalid deadline threw an uncaught 500.
Now returns a friendly error.

## Not changed — lower-priority recommendations

- The proxy "fails open" if the `is_active_member` RPC errors, and the
  service-role code paths have no active-member backstop of their own. Low risk
  (the proxy runs on every request), but a direct `is_active_member()` check in
  the service-role actions would be belt-and-suspenders.
- No per-user quota on personal-file / attachment storage (free-tier fill risk).
- `anon` holds broad table grants (RLS still denies it); could be revoked for
  defense-in-depth.
- Preview cookies lack `httpOnly`/`secure` (no security impact — UI only).

## Status

- Migrations 0043–0045 are **applied to production** and verified live.
- The code fixes (F4–F8) are committed on branch `security-audit` and take
  effect **once deployed**.
