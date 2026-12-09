# Department Forms (ANRI ISO forms) — Design

## Intent

ANRI runs on ~380 ISO-controlled Word/Excel forms, today kept in folders and passed around by hand. Staff (many of them older, used to Viber and paper) waste time hunting for the right form. The goal: each form lives under its department inside the system, and when someone opens a task, the forms belonging to the departments involved in that task are right there to download and print.

## Goals

- Every form in `ANRI FORMS CY2026/` (380 files, 10 department folders) is stored in the system and attached to exactly one department.
- A task's detail page shows a **Related Forms** panel: forms of the task's creator department plus every department in its approval chain (department-type steps and the departments of individual-type step assignees). *(Decided with the user, 2026-12-09.)*
- A **Forms** page lets each person browse their own department's forms without needing a task. Boss/supervisor see every department.
- Admins (existing `manage_document_templates` permission) can add a form to a department and delete forms through the UI, so the forms ANRI still owes (Ma'am LJ's pending batch) don't need a developer.
- The two departments that exist in the forms but not in the system are added as full departments with login accounts: **Mine Quality Control and Shipment Department** and **Systems Management Office**. *(Decided with the user, 2026-12-09.)*

## Non-goals

- Filling forms in the browser, auto-filling them from task data, or converting them to PDF. People download the original Word/Excel file and fill it themselves.
- Choosing forms per individual task (e.g. "this leave task needs the leave form only"). Matching is by department. *(User's call, 2026-12-02.)*
- Restructuring the department table to model MOED's two sections as sub-units. Ma'am LJ asked explicitly not to change the organizational structure yet.

## Anti-goals

- A second, parallel template system next to the existing `document_templates` one.
- Breaking or cluttering the existing Company Overview templates card, which today holds one company-wide template.
- Anything that makes a form disappear for someone who needs it on a task they can see.

## Constraints

- Client clarification (Ma'am LJ Aying, 2026-12-07, relayed 2026-12-09): MOED and METD keep **separate** form sets during initial rollout, classified by function, not duplicated. The split, by process folder of `MINE ENGINEERING AND EQUIPMENT DEPARTMENT`:
  - **Mine Operations and Equipment Department** (43): `EMM-01 Equipment Maintenance Management` (15), `ETM-01 Cost and Billing Forms` (11), `EQUIPMENT FORMS` (17).
  - **Mine Engineering and Tenement** (9): `ETM-02 Ore Reserve, Map Updates and Planning` (5), `ETM-03 Mine Development and Production Plan` (2), `ETM-04 Mine Rehabilitation Plan` (2).
  - The client may merge these later; nothing in this design should make a later merge expensive.
- Every other folder maps one-to-one onto an existing department (see the import mapping in the plan).
- Free-tier Supabase: 73 MB of files fits comfortably in the 1 GB storage limit. The existing `document-templates` bucket already allows `.doc/.docx/.xls/.xlsx` at 25 MB per file; the largest form is 0.7 MB.
- Project conventions: writes go through the service-role client after an app-level permission check (as `template-actions.ts` already does); reads respect RLS; `is_active_member()` restrictive policy already covers `document_templates`.
- The Supabase CLI is broken in this environment; migrations are applied by the controller through the Management API.

## Approaches considered

1. **Extend `document_templates`** with `department_id`, `reference_code`, `process_group` (chosen). One table, one bucket, existing upload/delete actions keep working; `department_id is null` keeps meaning "company-wide template."
2. **New `form_templates` table and bucket.** Clean slate, but duplicates the storage path, the upload action, the permission, the delete action, and the card. Rejected: two systems for one concept.
3. **Read forms straight from the folder at runtime / ship them in `public/`.** No database work, but no permissions, no admin upload, and every new form needs a deploy. Rejected.

## Decisions (how it gets built)

- **Schema** (migration 0041): add `department_id uuid null references departments(id) on delete set null`, `reference_code text null`, `process_group text null` to `document_templates`, index on `department_id`; make `uploaded_by` nullable so imported forms don't need a fake uploader. Insert the two new departments (`mine-quality-control-shipment`, `systems-management-office`, `has_account = true`, sort orders 130/140).
- **Read access**: stays "any active member" (current policy). Separation between departments is applied in **what each page lists**, not as a security boundary: these are blank templates, not task data, and Ma'am LJ's concern is organization and accountability, not secrecy. Merging MOED/METD later is then a one-line change to the listing filter. *(Builder's call; flag in the hand-off summary so the user can tighten it if ANRI wants hard separation.)*
- **Downloads**: a route `GET /forms/[id]` that reads the row through the user's RLS client (404 if not visible), then 302-redirects to a 60-second signed URL from the service-role client. Lists never pre-sign hundreds of URLs.
- **Filename parsing**: one shared function turns `ANRI-OP-HRO-HRM-10F01A, LEAVE FORMRV4 021126.doc` into `{ referenceCode: "ANRI-OP-HRO-HRM-10F01A", title: "LEAVE FORMRV4 021126" }`, tolerant of the real variants in the folder (comma, dash, or space separators; `.docx.doc` double extensions; `-F16` hyphenated form numbers; `A01` attachment codes; the `ANRI-SP-EMS-` prefix). Files with no recognizable code still import, with the filename as the title and no code.
- **Import**: a committed, re-runnable Node script (`scripts/import-department-forms.mjs`) with the folder→department map (including the MOED/METD split by process folder). It skips files already imported (same department + original filename), so the pending batch can be added by re-running it. Run once by the controller against production.
- **Company Overview card**: lists only `department_id is null` templates, so the one existing company-wide template stays and the 380 forms don't flood it.
- **Admin upload**: the existing upload form gets an optional department dropdown; the reference code and process group are filled by the same parser (process group left empty for UI uploads).
- **Forms page** (`/forms`, in the sidebar for everyone): your own department's forms grouped by process group; boss/supervisor get a department picker over all departments. Admins see a delete button per form.
- **Related Forms panel** on the task detail page: departments = creator department ∪ department-type step departments ∪ individual-type step assignees' departments. Collapsed per department (`<details>`), grouped by process group, each form linking to `/forms/[id]`. Hidden entirely when no involved department has forms.

## Left to the builder

- Visual layout of the panel and page within existing card/list styles.
- Exact sort order of process groups and forms (alphabetical by reference code is fine).
- How duplicate-looking files (e.g. two `F07 Sampling Sheet` versions) are shown: import both, list both; cleaning them up is ANRI's call.
