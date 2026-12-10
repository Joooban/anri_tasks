-- supabase/migrations/0039_lock_down_task_reference_counters.sql
-- Default Supabase grants left task_reference_counters readable and writable
-- by anon/authenticated (RLS was off), and next_task_reference_number()
-- executable by any role. A signed-in user could corrupt the sequence or force
-- duplicate reference numbers. RLS with no policies blocks all API access; the
-- security-definer trigger still reaches the table as its owner.
alter table task_reference_counters enable row level security;
revoke execute on function next_task_reference_number() from public, anon, authenticated;
