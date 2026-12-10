// Imports the ANRI ISO forms (Word/Excel) into document_templates, one
// department per top-level folder. Re-runnable: files already imported
// (same department_id + file_name) are skipped.
//
//   npx tsx scripts/import-department-forms.ts [--dry-run] [--root "ANRI FORMS CY2026"]
//
// Env comes from .env.local (NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY).
import { randomUUID } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { extname, join, relative, resolve, sep } from "node:path";
import { createClient } from "@supabase/supabase-js";
import { parseFormFilename } from "../src/lib/form-codes";
import { safeStorageName } from "../src/lib/storage-path";

const BUCKET = "document-templates";

const FOLDER_TO_SLUG: Record<string, string> = {
  "MINE ACCOUNTING AND FINANCE DEPARTMENT": "mine-accounting-finance",
  "MINE ADMIN AND TECHNICAL SERVICES DEPT 12012026": "mine-admin-technical-service",
  "MINE COMMUNITY RELATIONS OFFICE": "community-relations",
  "MINE EVIRONMENTAL PROTECTION AND ENHANCEMENT DEPARTMENT": "mine-environmental-protection",
  "MINE HUMAN RESOURCES OFFICE": "human-resources",
  "MINE QUALITY ASSURANCE DEPARTMENT": "mine-quality-assurance",
  "MINE QUALITY CONTROL AND SHIPMENT DEPARTMENT": "mine-quality-control-shipment",
  "MINE SAFETY AND HEALTH DEPARTMENT": "mine-safety-health",
  "SYSTEMS MANAGEMENT OFFICE": "systems-management-office",
};

const ENGINEERING_FOLDER = "MINE ENGINEERING AND EQUIPMENT DEPARTMENT";
const ENGINEERING_SUBFOLDER_TO_SLUG: Record<string, string> = {
  "ANRI-OP-OED-EMM-01 EQUIPMENT MAINTENANCE MANAGEMENT": "mine-operations-equipment",
  "ANRI-OP-OED-ETM-01, COST AND BILLING FORMS": "mine-operations-equipment",
  "EQUIPMENT FORMS": "mine-operations-equipment",
  "ANRI-OP-OED-ETM-02,ORE RESERVE, MAP UPDATES AND PLANNING": "mine-engineering-tenement",
  "ANRI-OP-OED-ETM-03, MINE DEVELOPMENT AND PRODUCTION PLAN": "mine-engineering-tenement",
  "ANRI-OP-OED-ETM-04, MINE REHABILITATION PLAN": "mine-engineering-tenement",
};

const CONTENT_TYPES: Record<string, string> = {
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

type FormFile = {
  fullPath: string;
  fileName: string;
  slug: string;
  processGroup: string | null;
};

// Office lock files ("~$...") and dotfiles are skipped silently; files with
// any other extension are collected in `ignored` so the summary can list them.
function walk(dir: string, ignored: string[]): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith("~$") || entry.name.startsWith(".")) continue;
    const p = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...walk(p, ignored));
    else if (extname(entry.name).toLowerCase() in CONTENT_TYPES) out.push(p);
    else ignored.push(p);
  }
  return out;
}

function classify(root: string, fullPath: string): FormFile {
  const parts = relative(root, fullPath).split(sep);
  const fileName = parts[parts.length - 1];
  const top = parts[0];
  const parent = parts.length > 2 ? parts[parts.length - 2] : null;

  let slug: string | undefined;
  if (top === ENGINEERING_FOLDER) {
    slug = parent ? ENGINEERING_SUBFOLDER_TO_SLUG[parent] : undefined;
    if (!slug) throw new Error(`Unmapped engineering subfolder: "${parent ?? "(top level)"}" (file ${fileName})`);
  } else {
    slug = FOLDER_TO_SLUG[top];
    if (!slug) throw new Error(`Unmapped top-level folder: "${top}"`);
  }

  const processGroup =
    parent === null || parent.toLowerCase() === top.toLowerCase() ? null : parent;
  return { fullPath, fileName, slug, processGroup };
}

async function main() {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const rootIdx = args.indexOf("--root");
  const root = resolve(rootIdx >= 0 ? args[rootIdx + 1] : "ANRI FORMS CY2026");

  process.loadEnvFile(".env.local");
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  const supabase = createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Classify everything first so an unmapped folder aborts before any write.
  const ignored: string[] = [];
  const files = walk(root, ignored).sort().map((p) => classify(root, p));
  console.log(`${dryRun ? "[dry run] " : ""}Found ${files.length} files under ${root}`);

  const { data: depts, error: deptErr } = await supabase.from("departments").select("id, slug");
  if (deptErr) throw new Error(`Loading departments failed: ${deptErr.message}`);
  const deptId = new Map((depts ?? []).map((d) => [d.slug, d.id]));
  for (const slug of new Set(files.map((f) => f.slug))) {
    if (!deptId.has(slug)) throw new Error(`Department slug not found in database: ${slug}`);
  }

  // PostgREST caps a response at 1000 rows, so page through the table.
  const seen = new Set<string>();
  for (let from = 0; ; from += 1000) {
    const { data: page, error: exErr } = await supabase
      .from("document_templates")
      .select("department_id, file_name")
      .not("department_id", "is", null)
      .order("id")
      .range(from, from + 999);
    if (exErr) throw new Error(`Loading existing templates failed: ${exErr.message}`);
    for (const r of page ?? []) seen.add(`${r.department_id}\u0000${r.file_name}`);
    if ((page?.length ?? 0) < 1000) break;
  }

  const summary = new Map<string, { done: number; skipped: number; failed: number }>();
  const bump = (slug: string, k: "done" | "skipped" | "failed") => {
    const s = summary.get(slug) ?? { done: 0, skipped: 0, failed: 0 };
    s[k]++;
    summary.set(slug, s);
  };

  for (const f of files) {
    const departmentId = deptId.get(f.slug)!;
    const dedupeKey = `${departmentId}\u0000${f.fileName}`;
    if (seen.has(dedupeKey)) {
      bump(f.slug, "skipped");
      continue;
    }
    if (dryRun) {
      bump(f.slug, "done");
      seen.add(dedupeKey);
      continue;
    }

    const storagePath = `forms/${f.slug}/${randomUUID()}-${safeStorageName(f.fileName)}`;
    const { error: upErr } = await supabase.storage
      .from(BUCKET)
      .upload(storagePath, readFileSync(f.fullPath), {
        contentType: CONTENT_TYPES[extname(f.fileName).toLowerCase()],
      });
    if (upErr) {
      console.error(`Upload failed for ${f.fileName}: ${upErr.message}`);
      bump(f.slug, "failed");
      continue;
    }
    const { error: insErr } = await supabase.from("document_templates").insert({
      file_name: f.fileName,
      reference_code: parseFormFilename(f.fileName).referenceCode,
      process_group: f.processGroup,
      department_id: departmentId,
      storage_path: storagePath,
      uploaded_by: null,
    });
    if (insErr) {
      console.error(`Insert failed for ${f.fileName}: ${insErr.message}`);
      await supabase.storage.from(BUCKET).remove([storagePath]);
      bump(f.slug, "failed");
      continue;
    }
    seen.add(dedupeKey);
    bump(f.slug, "done");
  }

  const label = dryRun ? "would-import" : "imported";
  let total = 0;
  let totalSkipped = 0;
  let totalFailed = 0;
  console.log(`\nDepartment | ${label} | skipped | failed`);
  for (const [slug, s] of [...summary].sort(([a], [b]) => a.localeCompare(b))) {
    console.log(`${slug}: ${s.done} ${label}, ${s.skipped} skipped, ${s.failed} failed`);
    total += s.done;
    totalSkipped += s.skipped;
    totalFailed += s.failed;
  }
  console.log(`TOTAL: ${total} ${label}, ${totalSkipped} skipped, ${totalFailed} failed (${files.length} files)`);
  console.log(`IGNORED: ${ignored.length} files with an unsupported extension (only .doc/.docx/.xls/.xlsx are imported)`);
  for (const p of ignored.slice(0, 20)) console.log(`  ${relative(root, p)}`);
  if (ignored.length > 20) console.log(`  ... and ${ignored.length - 20} more`);
  if (totalFailed > 0) process.exitCode = 1;
}

main().catch((e) => {
  console.error(`ABORTED: ${e instanceof Error ? e.message : e}`);
  process.exit(1);
});
