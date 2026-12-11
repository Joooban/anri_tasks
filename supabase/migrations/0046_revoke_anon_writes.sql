-- Defense-in-depth: the anon (pre-login) role held INSERT/UPDATE/DELETE on
-- every public table. RLS already denies anon every write (the restrictive
-- is_active_member() gate needs an auth.uid() anon never has), and no code
-- path writes while unauthenticated — authenticated requests run as the
-- `authenticated` role, not `anon`. So these grants are pure unused surface;
-- remove them. SELECT is left as-is (still RLS-gated) to avoid disturbing the
-- pre-auth login/callback flow.

revoke insert, update, delete on all tables in schema public from anon;
