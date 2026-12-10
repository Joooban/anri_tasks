#!/usr/bin/env node
// Talks to the live Supabase database through the Management API, because
// the Supabase CLI has been unreliable in this environment. Needs
// SUPABASE_ACCESS_TOKEN (a personal access token) and NEXT_PUBLIC_SUPABASE_URL
// in .env.local.
//
//   node scripts/db.mjs query "select count(*) from tasks"
//   node scripts/db.mjs status
//   node scripts/db.mjs statements supabase/migrations/0041_x.sql
//   node scripts/db.mjs apply supabase/migrations/0041_x.sql [--dry-run]
//
// `apply` runs the whole file as one transaction, then records it in
// supabase_migrations.schema_migrations exactly the way `supabase db push`
// does (one entry per statement, preceding comments attached, trailing `;`
// stripped), so the CLI's own `migration list` stays accurate.
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";

try {
  process.loadEnvFile(".env.local");
} catch {
  // Fall back to whatever is already in the environment.
}

const token = process.env.SUPABASE_ACCESS_TOKEN?.trim();
const projectRef = process.env.NEXT_PUBLIC_SUPABASE_URL?.match(/^https:\/\/([a-z0-9]+)\.supabase\.co/)?.[1];

function fail(message) {
  console.error(message);
  process.exit(1);
}

export async function runSql(sql) {
  if (!token) fail("SUPABASE_ACCESS_TOKEN is missing from .env.local (create one at supabase.com/dashboard/account/tokens).");
  if (!projectRef) fail("NEXT_PUBLIC_SUPABASE_URL is missing or not a *.supabase.co URL.");
  const res = await fetch(`https://api.supabase.com/v1/projects/${projectRef}/database/query`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ query: sql }),
  });
  const body = await res.text();
  if (!res.ok) fail(`Database error (${res.status}): ${body}`);
  return body ? JSON.parse(body) : [];
}

// Splits a migration into top-level statements the way the Supabase CLI
// does: semicolons inside quotes, dollar-quoted bodies and comments don't
// count; text before a statement (comments, blank lines) stays attached to it.
export function splitStatements(sql) {
  const out = [];
  let start = 0;
  let i = 0;
  while (i < sql.length) {
    const c = sql[i];
    const next = sql[i + 1];
    if (c === "-" && next === "-") {
      const end = sql.indexOf("\n", i);
      i = end === -1 ? sql.length : end + 1;
    } else if (c === "/" && next === "*") {
      const end = sql.indexOf("*/", i + 2);
      i = end === -1 ? sql.length : end + 2;
    } else if (c === "'" || c === '"') {
      let j = i + 1;
      while (j < sql.length) {
        if (sql[j] === c && sql[j + 1] === c) j += 2;
        else if (sql[j] === c) break;
        else j++;
      }
      i = j + 1;
    } else if (c === "$") {
      const tag = sql.slice(i).match(/^\$[A-Za-z_]*\$/)?.[0];
      if (tag) {
        const end = sql.indexOf(tag, i + tag.length);
        i = end === -1 ? sql.length : end + tag.length;
      } else {
        i++;
      }
    } else if (c === ";") {
      out.push(sql.slice(start, i));
      start = i + 1;
      i++;
    } else {
      i++;
    }
  }
  out.push(sql.slice(start));
  return out.map((s) => s.trim()).filter((s) => s.replace(/--[^\n]*/g, "").trim().length > 0);
}

function parseMigrationPath(file) {
  const match = path.basename(file).match(/^(\d+)_(.+)\.sql$/);
  if (!match) fail(`Not a migration filename: ${file} (expected NNNN_name.sql)`);
  return { version: match[1], name: match[2] };
}

function dollarQuote(text) {
  let tag;
  do tag = `$m${randomBytes(4).toString("hex")}$`;
  while (text.includes(tag));
  return `${tag}${text}${tag}`;
}

async function apply(file, dryRun) {
  const { version, name } = parseMigrationPath(file);
  const sql = fs.readFileSync(file, "utf-8");
  const statements = splitStatements(sql);

  const existing = await runSql(
    `select version from supabase_migrations.schema_migrations where version = ${dollarQuote(version)};`,
  );
  if (existing.length > 0) fail(`Migration ${version} is already recorded as applied. Nothing done.`);

  console.log(`Migration ${version} (${name}): ${statements.length} statement(s).`);
  if (dryRun) {
    console.log("Dry run: nothing applied.");
    return;
  }

  await runSql(sql);
  await runSql(
    `insert into supabase_migrations.schema_migrations (version, name, statements) values (` +
      `${dollarQuote(version)}, ${dollarQuote(name)}, array[${statements.map(dollarQuote).join(", ")}]::text[]);`,
  );
  const recorded = await runSql(
    `select version from supabase_migrations.schema_migrations where version = ${dollarQuote(version)};`,
  );
  if (recorded.length !== 1) fail(`Applied ${version}, but recording it in schema_migrations failed. Check by hand.`);
  console.log(`Applied and recorded ${version}.`);
}

async function status() {
  const local = fs
    .readdirSync("supabase/migrations")
    .map((f) => f.match(/^(\d+)_/)?.[1])
    .filter(Boolean)
    .sort();
  const remote = (await runSql("select version from supabase_migrations.schema_migrations order by version;")).map(
    (r) => r.version,
  );
  const notApplied = local.filter((v) => !remote.includes(v));
  const remoteOnly = remote.filter((v) => !local.includes(v));
  console.log(`Local: ${local.length}  Live: ${remote.length}  Latest live: ${remote.at(-1) ?? "none"}`);
  console.log(notApplied.length ? `Not yet applied: ${notApplied.join(", ")}` : "Every local migration is applied.");
  if (remoteOnly.length) console.log(`Applied live but missing locally: ${remoteOnly.join(", ")}`);
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1"));
if (isMain) {
  const [command, arg, flag] = process.argv.slice(2);
  if (command === "query" && arg) console.log(JSON.stringify(await runSql(arg), null, 2));
  else if (command === "status") await status();
  else if (command === "statements" && arg) {
    const parts = splitStatements(fs.readFileSync(arg, "utf-8"));
    parts.forEach((s, n) => console.log(`--- statement ${n + 1} ---\n${s}`));
  } else if (command === "apply" && arg) await apply(arg, flag === "--dry-run");
  else
    fail(
      'Usage: node scripts/db.mjs query "<sql>" | status | statements <file> | apply <file> [--dry-run]',
    );
}
