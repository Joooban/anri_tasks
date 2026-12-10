# Department Forms Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Store ANRI's 380 ISO forms under their departments and surface them on tasks (Related Forms panel) and on a per-department Forms page, downloadable for printing.

**Architecture:** Extend the existing `document_templates` table (department, reference code, process group) and reuse its private `document-templates` bucket and admin actions. A re-runnable import script loads the `ANRI FORMS CY2026/` folder. Downloads go through one route that checks visibility with the user's RLS client and redirects to a short-lived signed URL.

**Tech Stack:** Next.js 16 App Router (Server Components, Route Handlers, Server Actions), Supabase Postgres + Storage, `npx tsx` for the import script.

**Spec:** `docs/superpowers/specs/2026-12-09-department-forms-design.md`

## Global Constraints

- No automated test runner. Verification = `npx tsc --noEmit`, `npx eslint . --ignore-pattern ".worktrees/**"`, `npm run build`, throwaway Node/tsx scripts (deleted after they pass), and live checks.
- The Supabase CLI is broken in this environment. **Implementers write migrations but never apply them**; the controller applies them through the Supabase Management API and verifies live. Implementers also never run anything that writes to production except where a task says so.
- Live UI checks use a throwaway auth user created with `auth.admin.createUser({ email: "<obviously-fake>@example.com", email_confirm: true })`, signed in via `auth.admin.generateLink({ type: "magiclink" })` + `verifyOtp` (email/password sign-in is disabled project-wide), an `allowed_emails` row for it, and Playwright/Edge against `npm run dev`. Never use a real person's account. Delete the user, its allowlist row, and any data it created afterwards.
- Bucket: `document-templates` (exists, private, 25 MB/file, allows .doc/.docx/.xls/.xlsx). Do not create a new bucket.
- `department_id is null` keeps meaning "company-wide template" (the Company Overview card). One such row exists in production and must keep showing there.
- Writes use the service-role client only after an app-level `has_permission('manage_document_templates')` check, like `src/app/(app)/departments/template-actions.ts`. Reads use the RLS client.
- Visibility between departments is a listing rule, not a security boundary (spec decision): any active member may download any form via `/forms/[id]`.
- New departments: `Mine Quality Control and Shipment Department` (`mine-quality-control-shipment`, sort 130) and `Systems Management Office` (`systems-management-office`, sort 140), both `has_account = true`, no parent.
- Signed download URLs live 60 seconds.

## Review Focus

- **A task with no creator department and only individual assignees who have no department**: Related Forms panel is not rendered at all; no crash, no empty card.
- **The same department appears more than once in a task's chain** (creator and a step, or two steps): its forms are listed once.
- **A filename with no recognizable code** (e.g. a future upload named `Memo.docx`): still imports/uploads, titled from the filename without extension, sorted after coded forms.
- **Re-running the import script**: imports zero new rows when nothing changed (dedupe on department + original filename).
- **A form row whose storage object is missing**: `/forms/[id]` returns a plain 404 response, not a redirect to a broken signed URL.

---

### Task 1: Schema — department forms columns and the two new departments

**Files:**
- Create: `supabase/migrations/0041_department_forms.sql`
- Modify: `src/lib/database.types.ts` (regenerate after the controller applies the migration — the controller will hand you the regenerated file or the command)

**Interfaces:**
- Produces: `document_templates.department_id uuid null`, `document_templates.reference_code text null`, `document_templates.process_group text null`, `document_templates.uploaded_by` nullable; departments `mine-quality-control-shipment`, `systems-management-office`.

- [ ] **Step 1: Write the migration**

```sql
-- supabase/migrations/0041_department_forms.sql
-- ANRI's ISO forms become department-owned document templates. Extends the
-- existing document_templates table instead of adding a parallel one:
-- department_id null keeps meaning "company-wide template" (Company
-- Overview card). uploaded_by becomes nullable because the 380 forms are
-- bulk-imported, not uploaded by a person.
alter table document_templates
  add column department_id uuid references departments(id) on delete set null,
  add column reference_code text,
  add column process_group text,
  alter column uploaded_by drop not null;

create index document_templates_department_id_idx on document_templates(department_id);

-- Present in ANRI's forms but missing from the system. Full departments
-- with accounts, per the user's decision (2026-12-09).
insert into departments (name, slug, has_account, sort_order) values
  ('Mine Quality Control and Shipment Department', 'mine-quality-control-shipment', true, 130),
  ('Systems Management Office', 'systems-management-office', true, 140)
on conflict (slug) do nothing;
```

- [ ] **Step 2: Stop and report** — do not apply. Report DONE with the file path; the controller applies it, verifies live (columns exist, `uploaded_by` nullable, 16 departments total, existing template row untouched), and regenerates `database.types.ts`.

- [ ] **Step 3: After the controller confirms, commit the migration and the regenerated types**

```bash
git add supabase/migrations/0041_department_forms.sql src/lib/database.types.ts
git commit -m "feat: let document templates belong to a department; add the two missing departments"
```

---

### Task 2: Filename parser and the import script

**Files:**
- Create: `src/lib/form-codes.ts` (no `@/` imports — the script imports it by relative path)
- Create: `scripts/import-department-forms.ts`

**Interfaces:**
- Produces: `parseFormFilename(fileName: string): { referenceCode: string | null; title: string }` — Task 6 reuses it for UI uploads.
- Consumes: Task 1's columns; `safeStorageName` from `src/lib/storage-path.ts` (relative import).

- [ ] **Step 1: Write a throwaway check of `parseFormFilename` against real filenames, run it, watch it fail (function doesn't exist yet)**

Assert exactly:

| Input | referenceCode | title |
|---|---|---|
| `ANRI-OP-HRO-HRM-10F01A, LEAVE FORMRV4 021126.doc` | `ANRI-OP-HRO-HRM-10F01A` | `LEAVE FORMRV4 021126` |
| `ANRI-OP-AFD-AFM-01F04, Debit Memo.docx.doc` | `ANRI-OP-AFD-AFM-01F04` | `Debit Memo` |
| `ANRI-OP-HRO-HRM-05F04,OVERTIME REQUEST FORMRV4 021126.docx` | `ANRI-OP-HRO-HRM-05F04` | `OVERTIME REQUEST FORMRV4 021126` |
| `ANRI-OP-OED-ETM-01F03-SURFACE-RENTAL BILLING.docx` | `ANRI-OP-OED-ETM-01F03` | `SURFACE-RENTAL BILLING` |
| `ANRI-OP-EPE-MEPEO-01F01 GENERAL HOUSEKEEPING INSPECTION CHECKLIST.docx` | `ANRI-OP-EPE-MEPEO-01F01` | `GENERAL HOUSEKEEPING INSPECTION CHECKLIST` |
| `ANRI-OP-SHD-SAF-03-F16, Emergency Drill Schedule_template.doc` | `ANRI-OP-SHD-SAF-03-F16` | `Emergency Drill Schedule_template` |
| `ANRI-OP-HRO-HRM-03A01, PRE-EMPLOYMENT REQUIREMENTS.docx` | `ANRI-OP-HRO-HRM-03A01` | `PRE-EMPLOYMENT REQUIREMENTS` |
| `ANRI-SP-EMS-02F03 ROA for Organizations Context.xlsx` | `ANRI-SP-EMS-02F03` | `ROA for Organizations Context` |
| `ANRI-OP-OED-ETM-01F04, ONBOARD RENTAL BILLING .docx` | `ANRI-OP-OED-ETM-01F04` | `ONBOARD RENTAL BILLING` |
| `Memo.docx` | `null` | `Memo` |

- [ ] **Step 2: Implement `parseFormFilename` until all ten pass.** Strip every trailing `.doc`/`.docx`/`.xls`/`.xlsx` (repeatedly), take a leading `ANRI-(OP|SP)-…` code ending in a form/attachment number (`F01`, `F01A`, `-F16`, `A01`), then strip leading `,`/`-`/spaces and trailing spaces from the rest. Delete the throwaway check.

- [ ] **Step 3: Write `scripts/import-department-forms.ts`**

Run as `npx tsx scripts/import-department-forms.ts [--dry-run] [--root "ANRI FORMS CY2026"]`, env from `.env.local` (`node --env-file` style or `process.loadEnvFile`), service-role client.

- Walk every file under the root (`.doc/.docx/.xls/.xlsx`).
- Department = top-level folder via this map; any file in an unmapped top-level folder **aborts the run before any write** and prints the folder name:

| Top-level folder | Department slug |
|---|---|
| `MINE ACCOUNTING AND FINANCE DEPARTMENT` | `mine-accounting-finance` |
| `MINE ADMIN AND TECHNICAL SERVICES DEPT 12012026` | `mine-admin-technical-service` |
| `MINE COMMUNITY RELATIONS OFFICE` | `community-relations` |
| `MINE ENGINEERING AND EQUIPMENT DEPARTMENT` | split below |
| `MINE EVIRONMENTAL PROTECTION AND ENHANCEMENT DEPARTMENT` | `mine-environmental-protection` |
| `MINE HUMAN RESOURCES OFFICE` | `human-resources` |
| `MINE QUALITY ASSURANCE DEPARTMENT` | `mine-quality-assurance` |
| `MINE QUALITY CONTROL AND SHIPMENT DEPARTMENT` | `mine-quality-control-shipment` |
| `MINE SAFETY AND HEALTH DEPARTMENT` | `mine-safety-health` |
| `SYSTEMS MANAGEMENT OFFICE` | `systems-management-office` |

  `MINE ENGINEERING AND EQUIPMENT DEPARTMENT` split by the file's immediate parent folder: `ANRI-OP-OED-EMM-01 EQUIPMENT MAINTENANCE MANAGEMENT`, `ANRI-OP-OED-ETM-01, COST AND BILLING FORMS`, `EQUIPMENT FORMS` → `mine-operations-equipment`; `ANRI-OP-OED-ETM-02,ORE RESERVE, MAP UPDATES AND PLANNING`, `ANRI-OP-OED-ETM-03, MINE DEVELOPMENT AND PRODUCTION PLAN`, `ANRI-OP-OED-ETM-04, MINE REHABILITATION PLAN` → `mine-engineering-tenement`. Any other parent under this folder aborts.
- `process_group` = the immediate parent folder name, or `null` when that name equals the top-level folder name (case-insensitive) or the file sits directly in the top-level folder.
- Row stores `file_name` (original filename), `reference_code` (from `parseFormFilename`), `process_group`, `department_id`, `storage_path`, `uploaded_by = null`. The display title is not stored; the UI derives it with `parseFormFilename`.
- Storage path `forms/<department-slug>/<randomUUID>-<safeStorageName(fileName)>`; content type from extension (`.doc` `application/msword`, `.docx` `application/vnd.openxmlformats-officedocument.wordprocessingml.document`, `.xls` `application/vnd.ms-excel`, `.xlsx` `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`).
- Skip a file when a row with the same `department_id` and `file_name` exists. If the row insert fails after an upload, remove the uploaded object.
- Print a per-department summary: would-import / imported / skipped.

- [ ] **Step 4: Run `--dry-run` (reads departments and existing rows; writes nothing). Expected per-department would-import counts:** `mine-accounting-finance` 18, `mine-admin-technical-service` 54, `community-relations` 3, `mine-operations-equipment` 43, `mine-engineering-tenement` 9, `mine-environmental-protection` 52, `human-resources` 63, `mine-quality-assurance` 21, `mine-quality-control-shipment` 19, `mine-safety-health` 53, `systems-management-office` 45 — **380 total**. Paste the output in your report.

- [ ] **Step 5: Do not run the real import.** The controller runs it against production, then re-runs it to confirm 0 new / 380 skipped.

- [ ] **Step 6: Standard checks, commit**

```bash
git add src/lib/form-codes.ts scripts/import-department-forms.ts
git commit -m "feat: add the ANRI form filename parser and a re-runnable department forms import script"
```

---

### Task 3: Form queries, the download route, and keeping Company Overview clean

**Files:**
- Create: `src/lib/form-queries.ts`
- Create: `src/app/(app)/forms/[id]/route.ts`
- Modify: `src/lib/dashboard-queries.ts` (`getDocumentTemplates`)

**Interfaces:**
- Consumes: `parseFormFilename` (Task 2).
- Produces:
  - `type FormItem = { id: string; fileName: string; title: string; referenceCode: string | null; processGroup: string | null }`
  - `type DepartmentForms = { departmentId: string; departmentName: string; groups: { processGroup: string | null; forms: FormItem[] }[]; total: number }`
  - `getFormsForDepartments(departmentIds: string[]): Promise<DepartmentForms[]>` — RLS client; departments ordered by `departments.sort_order`, groups by `processGroup` (null group first), forms by `referenceCode` (nulls last) then `fileName`; departments with no forms omitted; duplicate ids in the input ignored.
  - `getInvolvedDepartmentIds(creatorDepartmentId: string | null, assignees: { department_id: string | null; profile_id: string | null }[]): Promise<string[]>` — creator dept ∪ assignee `department_id`s ∪ `profiles.department_id` of `profile_id`s; nulls dropped, deduplicated.
  - `GET /forms/[id]` → read the row with the RLS client (no row → 404); service-role `createSignedUrl(storage_path, 60, { download: file_name })` (error → 404); 302 to the signed URL.

- [ ] **Step 1: Implement the three pieces.** `getDocumentTemplates` adds `.is("department_id", null)` so Company Overview lists only company-wide templates.

- [ ] **Step 2: Verify with a throwaway script** (service-role is fine for setup only): `getInvolvedDepartmentIds` dedupes and drops nulls for a chain with the same department twice and an individual assignee without a department. Then, in the running app as the throwaway user: `/forms/<id of a real imported form>` downloads the file with its original name; `/forms/<random uuid>` returns 404; Company Overview still shows exactly the one pre-existing company-wide template.

- [ ] **Step 3: Standard checks, commit**

```bash
git add src/lib/form-queries.ts "src/app/(app)/forms/[id]/route.ts" src/lib/dashboard-queries.ts
git commit -m "feat: add department form queries and a signed-redirect download route"
```

---

### Task 4: The Forms page

**Files:**
- Create: `src/app/(app)/forms/page.tsx`
- Create: `src/components/forms/department-forms-list.tsx`
- Modify: `src/components/nav/sidebar.tsx` (add `{ href: "/forms", label: "Forms", … }` for everyone, after Tasks; add an icon in `nav-icons.tsx` matching the existing ones)

**Interfaces:**
- Consumes: `getFormsForDepartments`, `FormItem`, `DepartmentForms` (Task 3); `deleteDocumentTemplate` (existing).
- Produces: `<DepartmentFormsList data={DepartmentForms} canManage={boolean} />` — Task 5 reuses it inside the task panel.

- [ ] **Step 1: Build the page.** Regular users: their own department's forms (`current.department_id`); no department → a plain "You're not assigned to a department yet" message. Boss/supervisor: a department picker (`?dept=<slug>`, default their own department or the first department with forms) over every department that has forms. `DepartmentFormsList` renders process groups as headings, each form as a link to `/forms/[id]` showing the title and the reference code in small muted text; users with `manage_document_templates` get a Delete button (existing `deleteDocumentTemplate`, same confirm as the existing card).

- [ ] **Step 2: Live check** with the throwaway user assigned to Human Resources Office: sidebar shows Forms; the page lists 63 forms under 12 process groups; a form link downloads. Then as a boss/supervisor throwaway user: the picker switches to Mine Engineering and Tenement and shows exactly 9 forms.

- [ ] **Step 3: Standard checks, commit**

```bash
git add "src/app/(app)/forms/page.tsx" src/components/forms/department-forms-list.tsx src/components/nav/sidebar.tsx src/components/nav/nav-icons.tsx
git commit -m "feat: add a Forms page listing each department's ISO forms"
```

---

### Task 5: Related Forms on the task page

**Files:**
- Create: `src/components/tasks/related-forms-panel.tsx`
- Modify: `src/app/(app)/tasks/[id]/page.tsx`

**Interfaces:**
- Consumes: `getInvolvedDepartmentIds`, `getFormsForDepartments` (Task 3); `DepartmentFormsList` (Task 4) with `canManage={false}`.

- [ ] **Step 1: Build the panel.** On the task page, compute involved departments from `task.creator_department_id` and the `assignees` already loaded by `getTaskDetail` (no second task query). Render a "Related forms" card: one `<details>` per department (summary: department name + form count), body = `DepartmentFormsList`. Render nothing when the result is empty. Place it below the existing task content, above comments/activity, matching the page's card styles.

- [ ] **Step 2: Live check** with throwaway data: a task created by Human Resources with a step for Mine Accounting and Finance shows two departments (63 and 18 forms); a task whose only involved department has no forms (e.g. General Contractor) shows no panel.

- [ ] **Step 3: Standard checks, commit**

```bash
git add src/components/tasks/related-forms-panel.tsx "src/app/(app)/tasks/[id]/page.tsx"
git commit -m "feat: show the involved departments' forms on each task"
```

---

### Task 6: Admin upload to a department, and project docs

**Files:**
- Modify: `src/app/(app)/departments/template-actions.ts` (`uploadDocumentTemplate`)
- Modify: `src/components/departments/document-templates-card.tsx`
- Modify: `src/app/(app)/departments/page.tsx` (pass departments to the card)
- Modify: `PROJECT_CONTEXT.md`

**Interfaces:**
- Consumes: `parseFormFilename` (Task 2).

- [ ] **Step 1: Department on upload.** The card's upload form gets an optional "Department" select (empty = company-wide). The action validates the id against `departments` when present, stores `department_id`, and sets `reference_code` from `parseFormFilename(file.name)`; storage path `forms/<slug>/<uuid>-<safe name>` when a department is chosen, unchanged otherwise. Revalidate `/forms` as well as `/departments`.

- [ ] **Step 2: Live check** as a throwaway user with `manage_document_templates`: upload a small `.docx` to Systems Management Office → appears on `/forms` for that department with its parsed code; upload with no department → appears on Company Overview only. Delete both afterwards.

- [ ] **Step 3: PROJECT_CONTEXT.md entry** (newest-first, same style as existing entries): forms are department-owned `document_templates`; the folder→department map and the MOED/METD split with Ma'am LJ's reasoning and that it may be merged later; separation is a listing rule, not a security boundary, and why; how to add ANRI's pending forms (re-run the import script, or upload with a department); the two new departments.

- [ ] **Step 4: Standard checks, commit**

```bash
git add "src/app/(app)/departments/template-actions.ts" src/components/departments/document-templates-card.tsx "src/app/(app)/departments/page.tsx" PROJECT_CONTEXT.md
git commit -m "feat: let admins upload a form to a department; document the forms feature"
```
