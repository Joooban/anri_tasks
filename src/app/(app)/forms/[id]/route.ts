import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";

// Department forms are plain (unencrypted) files in the private
// document-templates bucket. RLS decides whether the caller may see the row;
// the service role client then mints a short-lived signed URL, so no storage
// policy is relied on. A request with no session reads no row and gets 404.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const supabase = await createClient();
  const { data: form } = await supabase
    .from("document_templates")
    .select("storage_path, file_name")
    .eq("id", id)
    .maybeSingle();
  if (!form) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const serviceRole = createServiceRoleClient();
  const { data: signed, error } = await serviceRole.storage
    .from("document-templates")
    .createSignedUrl(form.storage_path, 60);
  if (error || !signed) return NextResponse.json({ error: "Not found" }, { status: 404 });

  // Set the download name ourselves: supabase-js's { download: name } option
  // encodes the name twice, so "A, B.doc" would save as "A%2C B.doc".
  const url = new URL(signed.signedUrl);
  url.searchParams.set("download", form.file_name);
  return NextResponse.redirect(url, 302);
}
