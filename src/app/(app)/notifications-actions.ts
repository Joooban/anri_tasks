"use server";

import { createClient } from "@/lib/supabase/server";

// Marking read is the only write a user can make to their notifications
// (mark_notifications_read / mark_all_notifications_read are SECURITY DEFINER
// RPCs scoped to recipient_id = auth.uid()). The client calls router.refresh()
// afterwards so the server-rendered badge/count updates.

export async function markNotificationsRead(ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const supabase = await createClient();
  await supabase.rpc("mark_notifications_read", { p_ids: ids });
}

export async function markAllNotificationsRead(): Promise<void> {
  const supabase = await createClient();
  await supabase.rpc("mark_all_notifications_read");
}
