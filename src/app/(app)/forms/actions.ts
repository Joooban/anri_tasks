"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { deleteDocumentTemplate } from "@/app/(app)/departments/template-actions";

// The forms list only knows a form's id, so the storage path is looked up
// here on the server and the existing delete (which re-checks the
// manage_document_templates permission) does the work.
export async function deleteForm(id: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("document_templates").select("storage_path").eq("id", id).maybeSingle();
  if (!data) return { error: "That form no longer exists." };
  const result = await deleteDocumentTemplate(id, data.storage_path);
  if (!result.error) revalidatePath("/forms");
  return result;
}
