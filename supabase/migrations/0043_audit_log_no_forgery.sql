-- Security fix (F1): audit-log forgery.
--
-- The permissive audit_log_insert policy let ANY active member insert an
-- audit row for any task they can view, with an arbitrary actor_id, action
-- and details — it checked can_view_task(task_id) but never that
-- actor_id = auth.uid(). A member could forge history entries attributing
-- actions to other people (verified live against a real account).
--
-- Every legitimate audit write goes through SECURITY DEFINER code (the step
-- RPCs, the admin RPCs, and the handle_task_* triggers), which runs as the
-- function owner and bypasses RLS and table grants. No application code path
-- inserts audit_log through the user's (RLS-scoped) client — only SELECTs.
-- So the permissive INSERT policy and the authenticated/anon write grants are
-- pure attack surface: remove them. Reads stay governed by audit_log_select.

drop policy if exists audit_log_insert on audit_log;

revoke insert, update, delete on audit_log from authenticated, anon;
