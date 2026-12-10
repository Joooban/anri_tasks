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
