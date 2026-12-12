"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { friendlyError } from "@/lib/friendly-error";
import { safeStorageName } from "@/lib/storage-path";
import { parseFormFilename } from "@/lib/form-codes";
import { contentMatchesMime } from "@/lib/file-signatures";

const ALLOWED_TEMPLATE_MIME_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
]);
const MAX_TEMPLATE_BYTES = 25 * 1024 * 1024; // 25 MiB, matches the bucket limit (0026)

async function requireAdmin() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { userId: null, error: "Not signed in." } as const;

  const { data: allowed } = await supabase.rpc("has_permission", { p_permission: "manage_document_templates" });
  if (!allowed) {
    return { userId: null, error: "You don't have permission to manage document templates." } as const;
  }
  return { userId: user.id, error: null } as const;
}

export async function uploadDocumentTemplate(_prevState: { error: string | null }, formData: FormData) {
  const { userId, error: authError } = await requireAdmin();
  if (authError || !userId) return { error: authError ?? "Not signed in." };

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) return { error: "Choose a file to upload." };
  if (file.size > MAX_TEMPLATE_BYTES) return { error: "That file is too large (25MB max)." };
  if (!ALLOWED_TEMPLATE_MIME_TYPES.has(file.type)) {
    return { error: "That file type isn't supported. Use PDF, Word, Excel, or PowerPoint." };
  }

  // The id is client-supplied, so confirm it's a real department. An unknown
  // id is an error, never a silent company-wide upload.
  const rawDepartment = formData.get("department_id");
  const departmentIdInput = typeof rawDepartment === "string" ? rawDepartment.trim() : "";
  let department: { id: string; slug: string } | null = null;
  if (departmentIdInput) {
    const { data } = await (await createClient())
      .from("departments")
      .select("id, slug")
      .eq("id", departmentIdInput)
      .maybeSingle();
    if (!data) return { error: "That department doesn't exist. Pick one from the list." };
    department = data;
  }

  // Same reasoning as the task-attachment upload path (tasks/actions.ts):
  // service role rather than the user's own session, with authorization
  // already checked above instead of depending on a storage.objects policy.
  const serviceRole = createServiceRoleClient();
  const objectName = `${crypto.randomUUID()}-${safeStorageName(file.name)}`;
  const path = department ? `forms/${department.slug}/${objectName}` : objectName;
  const bytes = Buffer.from(await file.arrayBuffer());
  // file.type cleared the allow-list above, but it is client-controlled —
  // confirm the actual bytes match the declared type before storing.
  if (!contentMatchesMime(bytes, file.type)) {
    return { error: "That file's contents don't match its type. Re-save it as a real PDF, Word, Excel, or PowerPoint file." };
  }
  const { error: uploadError } = await serviceRole.storage
    .from("document-templates")
    .upload(path, bytes, { contentType: file.type });
  if (uploadError) return { error: friendlyError(uploadError, "We couldn't upload that file") };

  const { error: insertError } = await serviceRole
    .from("document_templates")
    .insert({
      file_name: file.name,
      storage_path: path,
      uploaded_by: userId,
      department_id: department?.id ?? null,
      reference_code: parseFormFilename(file.name).referenceCode,
    });
  if (insertError) {
    await serviceRole.storage.from("document-templates").remove([path]);
    return { error: friendlyError(insertError, "We couldn't save that template") };
  }

  revalidatePath("/departments");
  revalidatePath("/forms");
  return { error: null };
}

export async function deleteDocumentTemplate(id: string) {
  const { error: authError } = await requireAdmin();
  if (authError) return { error: authError };

  // Look the storage path up from the row itself. Never trust a
  // client-supplied path: an earlier version took the path as an argument,
  // which let a caller delete any object in the bucket, not the one tied to
  // this row id.
  const serviceRole = createServiceRoleClient();
  const { data: row } = await serviceRole
    .from("document_templates")
    .select("storage_path")
    .eq("id", id)
    .maybeSingle();

  const { error } = await serviceRole.from("document_templates").delete().eq("id", id);
  if (error) return { error: friendlyError(error, "We couldn't delete that template") };

  if (row?.storage_path) {
    await serviceRole.storage.from("document-templates").remove([row.storage_path]);
  }
  revalidatePath("/departments");
  revalidatePath("/forms");
  return { error: null };
}
