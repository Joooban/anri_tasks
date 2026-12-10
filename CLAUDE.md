@AGENTS.md

# Working in this repo

ANRI Task Management System: Next.js 16 + Supabase (Postgres, Auth, Storage). Built by Eizou for ANRI. `PROJECT_CONTEXT.md` holds the history and the reasons behind past decisions; read the relevant section before changing a feature.

## Verify

- `npm run verify` runs `tsc --noEmit` and `eslint . --max-warnings=0`. Run `npm run build` too before calling work done.
- There is no automated test runner. Prove behavior with live checks (below) or a throwaway script that you delete afterwards.

## The database is production

There is one Supabase project (`anri-tasks`) and it is production. There is no staging database.

- **Apply migrations with `node scripts/db.mjs apply supabase/migrations/NNNN_name.sql`** (add `--dry-run` first). It runs the file as one transaction and records it in `supabase_migrations.schema_migrations` the way `supabase db push` does. The Supabase CLI has been unreliable here; prefer this script.
- `node scripts/db.mjs status` compares local and live migrations. `node scripts/db.mjs query "<sql>"` runs SQL.
- Applying a migration or writing data changes production: get the user's OK first unless they already approved that specific change.
- Writes go through `SECURITY DEFINER` RPCs or the service-role client after an app-level permission check, never through RLS `WITH CHECK` policies (see "the SECURITY DEFINER RPC pattern" in `PROJECT_CONTEXT.md`).

## Live checks

- `node scripts/test-session.mjs create --dept <slug> --role <employee|department|supervisor|boss_boss>` makes a throwaway `claude-test-*@example.com` account and prints session cookies (`cookieHeader` for fetch, `cookies` for Playwright). `supervisor`/`boss_boss` have every admin permission.
- `node scripts/test-session.mjs cleanup --all` removes every test account (and the tasks it created). Always run it when done.
- Never mint a session for, or act as, a real person's account.

## Secrets

- `.env.local` holds the service-role key, the encryption key and a Supabase access token. A hook blocks staging or committing any `.env` file; `.env.example` is the template (no values).
- Git worktrees live in `.worktrees/`; copy `.env.local` into a new worktree, since it isn't tracked.
