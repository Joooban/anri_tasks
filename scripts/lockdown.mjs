// Lockdown / kill switch: emergency "disable the system" + "log everyone out"
// for the ANRI system owner only.
//
// WHAT IT IS: a LOCAL script that drives the live database through the same
// Supabase Management API token already in .env.local (SUPABASE_ACCESS_TOKEN).
// It grants no power you don't already hold — it just turns "take the whole
// system offline right now" into one command. It is NOT a runtime backdoor:
// nothing here ships in the deployed app, there is no hidden URL or login, and
// a browser/attacker cannot reach it. Possession of .env.local is the gate.
//
// It works with the app's OWN safety mechanism: the proxy re-checks
// is_active_member() on every request, so setting profiles.deactivated_at
// locks a user out immediately — even one with a live session — and clearing
// it lets them straight back in. "on" records exactly whom it deactivated to
// .lockdown-snapshot.json so "off" restores that set and nobody else (people
// who were already deactivated stay deactivated).
//
// Keep .env.local secret. Anyone with it already controls the database.
//
// Usage:
//   node scripts/lockdown.mjs status
//   node scripts/lockdown.mjs logout-all [--keep you@email.com] --confirm
//   node scripts/lockdown.mjs on --keep you@email.com [--keep other@x] --confirm
//   node scripts/lockdown.mjs off --confirm
//   node scripts/lockdown.mjs maintenance <on|off> --confirm
//
//   maintenance on/off  flips system_settings.maintenance. When on, the proxy
//               shows everyone except a President the /maintenance page — a
//               soft "we're down for maintenance" banner, instantly toggled,
//               no account changes. You (President) keep full access to
//               verify. This is gentler than `on`, which hard-deactivates
//               accounts; use `on` when you need everyone fully locked out.
//
//   status      read-only: active vs deactivated counts, live sessions, and
//               whether a lockdown is currently in effect (snapshot present).
//   logout-all  revokes every auth session so all users must sign in again.
//               --keep <email> preserves that account's session (use your own
//               so you stay signed in). Access tokens already issued expire on
//               their own within the hour; no new ones are granted.
//   on          deactivates every currently-active account EXCEPT --keep ones,
//               revokes their sessions, and snapshots who was deactivated.
//               Requires at least one --keep (so you don't lock yourself out).
//               Refuses if a lockdown is already active (run off first).
//   off         reactivates exactly the accounts "on" deactivated, then clears
//               the snapshot. Does not touch anyone who was already inactive.
//
// --confirm is required for logout-all/on/off. Without it the script only
// prints what it would do.

import { readFileSync, writeFileSync, existsSync, unlinkSync } from "fs";
import { runSql } from "./db.mjs";

const SNAPSHOT = new URL("../.lockdown-snapshot.json", import.meta.url);

const args = process.argv.slice(2);
const cmd = args[0];
const confirm = args.includes("--confirm");
const keep = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === "--keep" && args[i + 1]) keep.push(args[i + 1].trim().toLowerCase());
}
const die = (m) => { console.error("\u2716 " + m); process.exit(1); };
const okEmail = (e) => /^[^@\s'"\\]+@[^@\s'"\\]+\.[^@\s'"\\]+$/.test(e);
for (const e of keep) if (!okEmail(e)) die(`--keep value is not a valid email: ${e}`);

const q = (s) => "'" + String(s).replace(/'/g, "''") + "'";
const inList = (vals) => vals.length ? vals.map(q).join(", ") : "null";
// The Management API returns rows for the LAST statement in a batch.
const rows = async (sql) => (await runSql(sql)) || [];

async function ownerId() {
  if (!keep.length) return null;
  const r = await rows(`select id from profiles where lower(email) = ${q(keep[0])} limit 1`);
  return r[0]?.id ?? null;
}
async function audit(action, details, actor) {
  const a = actor ?? (await ownerId());
  const actorSql = a ? q(a) : "null";
  await runSql(
    `insert into audit_log (actor_id, action, details) values (${actorSql}, ${q(action)}, ${q(JSON.stringify(details))}::jsonb)`
  );
}

async function status() {
  const p = await rows(
    `select count(*) filter (where deactivated_at is null) as active,
            count(*) filter (where deactivated_at is not null) as inactive
     from profiles`
  );
  const s = await rows(`select count(*)::int as sessions from auth.sessions`);
  const m = await rows(`select maintenance from system_settings limit 1`);
  console.log(`\u2022 profiles: ${p[0]?.active ?? "?"} active, ${p[0]?.inactive ?? "?"} deactivated`);
  console.log(`\u2022 live auth sessions: ${s[0]?.sessions ?? "?"}`);
  console.log(`\u2022 maintenance mode: ${m[0]?.maintenance ? "ON (non-Presidents see the maintenance page)" : "off"}`);
  if (existsSync(SNAPSHOT)) {
    const snap = JSON.parse(readFileSync(SNAPSHOT, "utf8"));
    console.log(`\u2022 LOCKDOWN ACTIVE: ${snap.ids.length} account(s) deactivated at ${snap.at}`);
    console.log(`  kept online: ${snap.keep.join(", ") || "(none)"}`);
    console.log(`  run:  node scripts/lockdown.mjs off --confirm   to lift it`);
  } else {
    console.log(`\u2022 no lockdown snapshot present (system not locked down by this script)`);
  }
}

async function logoutAll() {
  const keepIds = keep.length
    ? (await rows(`select id from profiles where lower(email) in (${inList(keep)})`)).map((r) => r.id)
    : [];
  const where = keepIds.length ? ` where user_id not in (${inList(keepIds)})` : "";
  if (!confirm) {
    console.log(`Would revoke all auth sessions${keepIds.length ? ` except for: ${keep.join(", ")}` : " (everyone, including you)"}.`);
    console.log("Re-run with --confirm to apply.");
    return;
  }
  const before = await rows(`select count(*)::int as n from auth.sessions`);
  await runSql(`delete from auth.sessions${where}`);
  const after = await rows(`select count(*)::int as n from auth.sessions`);
  await audit("lockdown_logout_all", { kept: keep, revoked: (before[0]?.n ?? 0) - (after[0]?.n ?? 0) });
  console.log(`\u2714 Revoked ${(before[0]?.n ?? 0) - (after[0]?.n ?? 0)} session(s). Users must sign in again.`);
}

async function on() {
  if (existsSync(SNAPSHOT)) die("A lockdown is already active (.lockdown-snapshot.json exists). Run `off --confirm` first.");
  if (!keep.length) die("Refusing to lock down with no --keep. Pass --keep <your email> so you stay in.");
  const targets = await rows(
    `select id, email, role from profiles
     where deactivated_at is null and lower(email) not in (${inList(keep)})
     order by email`
  );
  if (!confirm) {
    console.log(`Would deactivate ${targets.length} account(s) and revoke their sessions. Kept online: ${keep.join(", ")}.`);
    if (targets.length) console.log("  e.g. " + targets.slice(0, 5).map((t) => t.email).join(", ") + (targets.length > 5 ? ", \u2026" : ""));
    console.log("Re-run with --confirm to apply.");
    return;
  }
  if (!targets.length) { console.log("Nothing to do: no active accounts outside --keep."); return; }
  const ids = targets.map((t) => t.id);
  writeFileSync(SNAPSHOT, JSON.stringify({ at: new Date().toISOString(), keep, ids, emails: targets.map((t) => t.email) }, null, 2));
  await runSql(`update profiles set deactivated_at = now() where id in (${inList(ids)})`);
  await runSql(`delete from auth.sessions where user_id in (${inList(ids)})`);
  await audit("lockdown_on", { count: ids.length, kept: keep });
  console.log(`\u2714 Locked down: ${ids.length} account(s) deactivated and signed out. Kept online: ${keep.join(", ")}.`);
  console.log(`  Snapshot written. Lift with:  node scripts/lockdown.mjs off --confirm`);
}

async function off() {
  if (!existsSync(SNAPSHOT)) die("No lockdown snapshot found — nothing to restore. (If you deactivated users another way, reactivate them manually.)");
  const snap = JSON.parse(readFileSync(SNAPSHOT, "utf8"));
  if (!confirm) {
    console.log(`Would reactivate ${snap.ids.length} account(s) deactivated at ${snap.at}.`);
    console.log("Re-run with --confirm to apply.");
    return;
  }
  if (snap.ids.length) await runSql(`update profiles set deactivated_at = null where id in (${inList(snap.ids)})`);
  await audit("lockdown_off", { count: snap.ids.length });
  unlinkSync(SNAPSHOT);
  console.log(`\u2714 Lifted lockdown: ${snap.ids.length} account(s) reactivated. They can sign in again.`);
}

async function maintenance() {
  const sub = args[1];
  if (sub !== "on" && sub !== "off") die("Usage: node scripts/lockdown.mjs maintenance <on|off> --confirm");
  const want = sub === "on";
  if (!confirm) {
    console.log(`Would turn maintenance mode ${sub.toUpperCase()}${want ? " (everyone but a President sees the maintenance page)" : ""}.`);
    console.log("Re-run with --confirm to apply.");
    return;
  }
  await runSql(`update system_settings set maintenance = ${want}, updated_at = now() where id`);
  await audit("lockdown_maintenance", { maintenance: want });
  console.log(`✔ Maintenance mode is now ${want ? "ON — non-Presidents see the maintenance page" : "OFF — normal access restored"}.`);
}

const run = { status, "logout-all": logoutAll, on, off, maintenance }[cmd];
if (!run) die(`Usage: node scripts/lockdown.mjs <status|logout-all|on|off|maintenance> [--keep email] [--confirm]`);
run().catch((e) => die(e.message));
