"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { deleteDocumentTemplate } from "@/app/(app)/departments/template-actions";

// deleteDocumentTemplate re-checks the manage_document_templates permission
// and looks the storage path up from the row itself, so the id is all it
// needs. Confirm the form exists first for a friendlier message.
export async function deleteForm(id: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("document_templates").select("id").eq("id", id).maybeSingle();
  if (!data) return { error: "That form no longer exists." };
  const result = await deleteDocumentTemplate(id);
  if (!result.error) revalidatePath("/forms");
  return result;
}
