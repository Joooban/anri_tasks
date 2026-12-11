// Break-glass: emergency admin access for ANRI, for the system owner only.
//
// WHAT IT IS: a LOCAL script that uses the Supabase service-role key already
// in .env.local. That key bypasses RLS and can do anything in the database,
// so this script grants no power you don't already hold — it just makes the
// "get me back in" actions one command instead of hand-written SQL. It is NOT
// a runtime backdoor: nothing here lives in the deployed app, there is no
// hidden login or URL, and a browser/attacker cannot reach it. Possession of
// the service-role key (which is never shipped to the browser) is the gate.
//
// Keep .env.local secret. Anyone with it already controls the database.
//
// Usage:
//   node scripts/break-glass.mjs status <email>
//   node scripts/break-glass.mjs restore <email> --confirm
//   node scripts/break-glass.mjs login-link <email> --confirm
//
//   status      read-only: shows role, whether active, allowlisted, has login.
//   restore     re-adds the email to the allowlist, clears deactivation, and
//               sets the role to President (boss_boss = full admin). Writes an
//               audit_log entry. Use when you've locked yourself out.
//   login-link  prints a one-time magic sign-in URL for that email — paste it
//               into a browser to sign in without waiting for the email. Use
//               when email delivery is the problem. The link expires quickly.
//
// --confirm is required for restore and login-link (they change state / mint a
// session). Without it, the script only tells you what it would do.

import { readFileSync } from "fs";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(
  readFileSync(new URL("../.env.local", import.meta.url), "utf8")
    .split(/\r?\n/).filter((l) => l && !l.startsWith("#") && l.includes("="))
    .map((l) => { const i = l.indexOf("="); return [l.slice(0, i).trim(), l.slice(i + 1).trim().replace(/^["']|["']$/g, "")]; })
);
const URL_ = env.NEXT_PUBLIC_SUPABASE_URL;
const SR = env.SUPABASE_SERVICE_ROLE_KEY;
const ANON = env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
if (!URL_ || !SR) { console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local"); process.exit(1); }
const admin = createClient(URL_, SR, { auth: { persistSession: false, autoRefreshToken: false } });

const [, , cmd, emailArg] = process.argv;
const confirm = process.argv.includes("--confirm");
const email = (emailArg || "").trim().toLowerCase();
const die = (m) => { console.error("✖ " + m); process.exit(1); };
if (!cmd || !email) die('Usage: node scripts/break-glass.mjs <status|restore|login-link> <email> [--confirm]');

async function findProfile() {
  const { data } = await admin.from("profiles").select("id, full_name, role, deactivated_at, email").ilike("email", email).maybeSingle();
  return data;
}
async function isAllowlisted() {
  const { data } = await admin.from("allowed_emails").select("email").eq("email", email).maybeSingle();
  return !!data;
}

async function status() {
  const p = await findProfile();
  const allow = await isAllowlisted();
  if (!p) { console.log(`• No profile for ${email}. Allowlisted: ${allow ? "yes" : "no"}.`); return; }
  console.log(`• ${email}`);
  console.log(`  name:        ${p.full_name ?? "(none)"}`);
  console.log(`  role:        ${p.role}`);
  console.log(`  active:      ${p.deactivated_at ? `NO (deactivated ${p.deactivated_at})` : "yes"}`);
  console.log(`  allowlisted: ${allow ? "yes" : "no"}`);
}

async function restore() {
  const p = await findProfile();
  if (!p) die(`No profile found for ${email}. They need an account first (sign up once while allowlisted), then run restore.`);
  if (!confirm) {
    console.log(`Would restore ${email}: add to allowlist, clear deactivation, set role = boss_boss (President).`);
    console.log("Re-run with --confirm to apply.");
    return;
  }
  await admin.from("allowed_emails").upsert({ email }, { onConflict: "email" });
  const { error } = await admin.from("profiles").update({ deactivated_at: null, role: "boss_boss" }).eq("id", p.id);
  if (error) die("Update failed: " + error.message);
  await admin.from("audit_log").insert({ actor_id: p.id, action: "break_glass_restore", details: { via: "scripts/break-glass.mjs" } });
  console.log(`✔ Restored ${email}: allowlisted, active, role = boss_boss (President).`);
  console.log(`  Next: sign in normally, or run:  node scripts/break-glass.mjs login-link ${email} --confirm`);
}

async function loginLink() {
  if (!ANON) die("Missing NEXT_PUBLIC_SUPABASE_ANON_KEY in .env.local (needed to confirm the link works).");
  if (!confirm) { console.log(`Would mint a one-time sign-in link for ${email}. Re-run with --confirm.`); return; }
  const { data, error } = await admin.auth.admin.generateLink({ type: "magiclink", email });
  if (error) die("Could not generate a link: " + error.message + " (is the account allowlisted and present? run restore first.)");
  console.log("✔ One-time sign-in link (expires soon, use once):\n");
  console.log("  " + (data.properties?.action_link || "(no link returned)"));
  console.log("\n  Open it in your browser to sign in. If it 404s or errors, run restore first.");
}

const run = { status, restore, "login-link": loginLink }[cmd];
if (!run) die(`Unknown command "${cmd}". Use status | restore | login-link.`);
run().catch((e) => die(e.message));
