import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getTaskDetail } from "@/lib/queries";
import { renderTaskCompletionPdf, type TaskPdfChainEntry, type TaskPdfData } from "@/lib/task-pdf";
import { personDisplayName } from "@/components/ui/person-label";

// Streams a completed task's `ANRI-TASK-[year]-[sequence]` certificate as a
// PDF. Reuses `getTaskDetail` (the same query the task detail page uses) so
// the RLS-respecting `can_view_task()` check, decryption, and chain
// ordering are not duplicated here — a task this user can't see comes back
// as `null` from that query exactly like a task that doesn't exist, and
// both cases collapse into the same 404 below by design (see Task 3 brief).
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const detail = await getTaskDetail(id);
  if (!detail) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const { task, assignees } = detail;

  if (task.status !== "done") {
    return NextResponse.json({ error: "This task is not complete yet." }, { status: 400 });
  }

  // Shouldn't happen on a `done` task — the trigger in
  // 0038_task_reference_numbers.sql sets both in the same statement — but a
  // null reference number has nothing safe to put in the badge or the
  // filename, so treat it the same as "not ready to export" rather than
  // calling the renderer with one.
  if (!task.reference_number) {
    return NextResponse.json({ error: "This task is missing a reference number." }, { status: 400 });
  }

  const chain: TaskPdfChainEntry[] = assignees.map((a) => ({
    stepOrder: a.step_order,
    label: a.assignee_type === "department" ? a.department?.name ?? "" : personDisplayName(a.profile),
    completedBy: a.completed_by_profile ? personDisplayName(a.completed_by_profile) : null,
    completedAt: a.completed_at,
    status: a.status,
  }));

  const data: TaskPdfData = {
    title: task.title,
    description: task.description,
    referenceNumber: task.reference_number,
    // Tasks have no separate `completed_at` column — the same trigger that
    // sets status = 'done' also sets updated_at = now() in that statement.
    completedAt: task.updated_at,
    chain,
  };

  let buffer: Buffer;
  try {
    buffer = await renderTaskCompletionPdf(data);
  } catch (error) {
    // Same discipline as profile/files/[fileId]/route.ts's decryptBuffer
    // catch: a clean, generic 500 rather than letting Next's default
    // route-handler error handling take over and risk leaking a stack
    // trace or raw error message to the client. The error itself is still
    // worth having — logged server-side only (Vercel logs), never sent to
    // the client.
    console.error(`Failed to render task-completion PDF for task ${id}:`, error);
    return NextResponse.json({ error: "This task's PDF could not be generated." }, { status: 500 });
  }

  const fileName = `${task.reference_number}.pdf`;
  const asciiName = fileName.replace(/[^\x20-\x7E]/g, "_");
  return new NextResponse(new Uint8Array(buffer), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
      "Cache-Control": "private, no-store",
    },
  });
}
