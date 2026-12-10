// PreToolUse guard: refuse shell commands that would stage or commit a .env
// file. .env.local holds the Supabase service-role key and is copied into
// every worktree, so one careless `git add -f` would leak it. .env.example
// (no secrets, placeholders only) is allowed.
import { readFileSync } from "node:fs";

const input = JSON.parse(readFileSync(0, "utf-8") || "{}");
const command = String(input?.tool_input?.command ?? "");

const segments = command.split(/&&|\|\||;|\n|\|/);
const gitStaging = /\bgit\s+(?:-\S+\s+)*(add|commit|stage)\b/;
const envFile = /(^|[\s"'\/\\])\.env(?!\.example\b)[\w.-]*/;
const forceAdd = /\bgit\s+(?:-\S+\s+)*(add|stage)\b[^\n]*\s(-f|--force)\b/;

const hit = segments.find((s) => gitStaging.test(s) && (envFile.test(s) || forceAdd.test(s)));

if (hit) {
  console.log(
    JSON.stringify({
      hookSpecificOutput: {
        hookEventName: "PreToolUse",
        permissionDecision: "deny",
        permissionDecisionReason:
          "Blocked: this would stage or commit a .env file (or force-add past .gitignore). .env files hold secrets such as the Supabase service-role key. Stage specific files by name instead; .env.example is fine.",
      },
    }),
  );
}
