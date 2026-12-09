#!/usr/bin/env node
// Throwaway test accounts for live checks against the real (production)
// Supabase project — never a real person's account. Email/password sign-in
// is disabled project-wide, so a session is minted with a magic link.
//
//   node scripts/test-session.mjs create [--dept <slug>] [--role employee|department|supervisor|boss_boss] [--name "Test User"]
//   node scripts/test-session.mjs cookie <email>        fresh session cookies (they expire after an hour)
//   node scripts/test-session.mjs list
//   node scripts/test-session.mjs cleanup <email>|--all
//
// `create` and `cookie` print JSON with `cookieHeader`, ready for
// fetch(url, { headers: { cookie } }) or Playwright's context.addCookies(cookies).
// supervisor/boss_boss carry every admin permission (has_permission), so no
// admin-role setup is needed to test admin screens.
//
// Safety: only emails matching claude-test-*@example.com are ever created
// or deleted, and every account is tracked in .test-sessions.json.
import fs from "node:fs";
import { randomBytes } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { createServerClient } from "@supabase/ssr";

process.loadEnvFile(".env.local");
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const STATE_FILE = ".test-sessions.json";
const TEST_EMAIL = /^claude-test-[a-z0-9]+@example\.com$/;

const admin = createClient(url, serviceKey, { auth: { autoRefreshToken: false, persistSession: false } });

function fail(message) {
  console.error(message);
  process.exit(1);
}

function readState() {
  try {
    return JSON.parse(fs.readFileSync(STATE_FILE, "utf-8"));
  } catch {
    return [];
  }
}

function writeState(state) {
  fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2));
}

function flag(name) {
  const i = process.argv.indexOf(`--${name}`);
  return i === -1 ? undefined : process.argv[i + 1];
}

async function sessionCookies(email) {
  const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (linkError) fail(`generateLink failed: ${linkError.message}`);

  const anon = createClient(url, anonKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const { data: verified, error: verifyError } = await anon.auth.verifyOtp({
    type: "magiclink",
    token_hash: link.properties.hashed_token,
  });
  if (verifyError || !verified.session) fail(`verifyOtp failed: ${verifyError?.message ?? "no session"}`);

  // Let @supabase/ssr itself write the cookies, so they're exactly what the
  // app's middleware and server client expect (name, encoding, chunking).
  let jar = [];
  const ssr = createServerClient(url, anonKey, {
    cookies: {
      getAll: () => jar,
      setAll: (cookies) => {
        for (const c of cookies) jar = [...jar.filter((x) => x.name !== c.name), { name: c.name, value: c.value }];
      },
    },
  });
  await ssr.auth.setSession({
    access_token: verified.session.access_token,
    refresh_token: verified.session.refresh_token,
  });
  const { data: check } = await ssr.auth.getUser();
  if (check.user?.email !== email) fail("Minted cookies did not authenticate as the test user.");

  return { cookies: jar, cookieHeader: jar.map((c) => `${c.name}=${c.value}`).join("; ") };
}

async function create() {
  const role = flag("role") ?? "employee";
  if (!["employee", "department", "supervisor", "boss_boss"].includes(role)) fail(`Unknown role: ${role}`);
  const deptSlug = flag("dept");
  const name = flag("name") ?? "Claude Test User";

  let departmentId = null;
  if (deptSlug) {
    const { data: dept } = await admin.from("departments").select("id").eq("slug", deptSlug).maybeSingle();
    if (!dept) fail(`No department with slug "${deptSlug}".`);
    departmentId = dept.id;
  }

  const email = `claude-test-${randomBytes(5).toString("hex")}@example.com`;
  // Allowlist first: since migration 0036, signup is refused for any email
  // not on the allowlist.
  const { error: allowError } = await admin.from("allowed_emails").insert({ email });
  if (allowError) fail(`Allowlisting failed: ${allowError.message}`);

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    email_confirm: true,
    user_metadata: { full_name: name },
  });
  if (createError) {
    await admin.from("allowed_emails").delete().eq("email", email);
    fail(`createUser failed: ${createError.message}`);
  }
  const userId = created.user.id;
  writeState([...readState(), { email, userId, role, dept: deptSlug ?? null, createdAt: new Date().toISOString() }]);

  const { error: profileError } = await admin
    .from("profiles")
    .update({ role, department_id: departmentId, full_name: name })
    .eq("id", userId);
  if (profileError) fail(`Profile update failed: ${profileError.message} (account ${email} exists; run cleanup)`);

  const session = await sessionCookies(email);
  console.log(JSON.stringify({ email, userId, role, dept: deptSlug ?? null, departmentId, ...session }, null, 2));
}

async function cleanupOne(email) {
  if (!TEST_EMAIL.test(email)) fail(`Refusing to delete ${email}: not a claude-test-*@example.com account.`);
  const { data: profile } = await admin.from("profiles").select("id").eq("email", email).maybeSingle();
  if (profile) {
    // Test data the account created; task children cascade.
    await admin.from("tasks").delete().eq("created_by", profile.id);
    await admin.from("task_assignees").delete().eq("profile_id", profile.id);
    const { error } = await admin.auth.admin.deleteUser(profile.id);
    if (error) {
      console.error(
        `Could not delete ${email}: ${error.message}. Something else still references this profile; ` +
          `remove it, then run cleanup again.`,
      );
      return false;
    }
  }
  await admin.from("allowed_emails").delete().eq("email", email);
  writeState(readState().filter((s) => s.email !== email));
  console.log(`Removed ${email}${profile ? "" : " (no profile found; allowlist entry cleared)"}`);
  return true;
}

const [command, arg] = process.argv.slice(2);
if (command === "create") await create();
else if (command === "cookie" && arg) {
  if (!TEST_EMAIL.test(arg)) fail("Only claude-test-*@example.com accounts.");
  console.log(JSON.stringify(await sessionCookies(arg), null, 2));
} else if (command === "list") console.log(JSON.stringify(readState(), null, 2));
else if (command === "cleanup" && arg === "--all") {
  const state = readState();
  let failed = 0;
  for (const s of state) if (!(await cleanupOne(s.email))) failed++;
  if (!state.length) console.log("No tracked test accounts.");
  if (failed) process.exit(1);
} else if (command === "cleanup" && arg) {
  if (!(await cleanupOne(arg))) process.exit(1);
} else {
  fail("Usage: node scripts/test-session.mjs create [--dept slug] [--role r] [--name n] | cookie <email> | list | cleanup <email>|--all");
}
