import { NextRequest, NextResponse } from "next/server";
import { getTaskList } from "@/lib/queries";
import { getCurrentProfile } from "@/lib/get-current-profile";
import { getPreview } from "@/lib/get-preview";
import { TASK_STATUS_LABELS, type TaskStatus } from "@/lib/types";

// CSV export of the task list, scoped exactly like the Tasks page (same
// status/department/search params, same preview fallback, same RLS). Titles
// are already decrypted by getTaskList. Returned as a download.

function csvCell(v: unknown): string {
  const s = v == null ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export async function GET(request: NextRequest) {
  const current = await getCurrentProfile();
  if (!current) return new NextResponse("Unauthorized", { status: 401 });

  const sp = request.nextUrl.searchParams;
  const status = sp.get("status") || undefined;
  const department = sp.get("department") || undefined;
  const q = sp.get("q") || undefined;
  const mineParam = sp.get("mine");
  const mine = mineParam === "created" || mineParam === "awaiting" ? mineParam : undefined;

  const preview =
    current.profile.role === "boss_boss" || current.profile.role === "supervisor"
      ? await getPreview()
      : null;

  const tasks = await getTaskList({
    status: status && status !== "all" ? status : undefined,
    departmentId: department || preview?.departmentId,
    q,
    mine,
  });

  const header = ["Reference", "Title", "Status", "Creator Department", "Current Assignee", "Deadline", "Created"];
  const lines = tasks.map((t) => {
    const ref = (t as unknown as { reference_number?: string | null }).reference_number ?? "";
    return [
      ref,
      t.title ?? "",
      TASK_STATUS_LABELS[t.status as TaskStatus] ?? t.status,
      t.creator_department?.name ?? "",
      t.active_assignee_label ?? "",
      t.deadline ? t.deadline.slice(0, 10) : "",
      t.created_at ? t.created_at.slice(0, 10) : "",
    ]
      .map(csvCell)
      .join(",");
  });

  // Leading BOM so Excel reads UTF-8 (accented names/titles) correctly.
  const csv = "﻿" + [header.map(csvCell).join(","), ...lines].join("\r\n");
  const date = new Date().toISOString().slice(0, 10);

  return new NextResponse(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="anri-tasks-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
