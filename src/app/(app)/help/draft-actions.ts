"use server";

import Anthropic from "@anthropic-ai/sdk";
import { getCurrentProfile } from "@/lib/get-current-profile";
import { getProfiles } from "@/lib/queries";
import type { Profile } from "@/lib/types";
import { createClient } from "@/lib/supabase/server";
import {
  DRAFT_NOT_CONFIGURED_ERROR,
  MAX_DRAFT_DESCRIPTION_LENGTH,
  draftSystemPrompt,
  isDraftingConfigured,
} from "@/lib/drafting";

type DraftResult = { text: string; error: null } | { text: null; error: string };

const fail = (error: string): DraftResult => ({ text: null, error });

// Receives and sends only the text typed into the drafting box; reads no
// database content other than the per-user daily usage counter.
export async function draftText(kind: "email" | "message", description: string): Promise<DraftResult> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return fail("Not signed in.");

  if (kind !== "email" && kind !== "message") return fail("Couldn't generate a draft right now — try again.");
  const trimmed = typeof description === "string" ? description.trim() : "";
  if (!trimmed) return fail("Describe what you want to write first.");
  if (trimmed.length > MAX_DRAFT_DESCRIPTION_LENGTH) {
    return fail(`Please keep your description under ${MAX_DRAFT_DESCRIPTION_LENGTH} characters.`);
  }

  // Before the quota RPC, so an unconfigured install never burns a use.
  if (!isDraftingConfigured()) return fail(DRAFT_NOT_CONFIGURED_ERROR);

  const { data: allowed, error: quotaError } = await supabase.rpc("check_and_use_draft_quota_rpc");
  if (quotaError) {
    console.error("draftText: quota check failed", quotaError);
    return fail("Couldn't generate a draft right now — try again.");
  }
  if (!allowed) return fail("You've used today's 20 drafts. You can draft again after 8:00 AM.");

  try {
    const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY, timeout: 30_000, maxRetries: 1 });
    const response = await client.messages.create({
      model: "claude-haiku-5-5",
      max_tokens: 4096,
      output_config: { effort: "low" },
      system: draftSystemPrompt(kind),
      messages: [{ role: "user", content: trimmed }],
    });

    const text = response.content
      .filter((block) => block.type === "text")
      .map((block) => block.text)
      .join("")
      .trim();
    if (response.stop_reason === "refusal" || !text) {
      return fail("Couldn't draft that. Try rewording your description.");
    }
    return { text, error: null };
  } catch (err) {
    console.error("draftText: Claude call failed", err);
    if (err instanceof Anthropic.AuthenticationError) {
      return fail("AI drafting isn't configured correctly. Ask your administrator to check the API key.");
    }
    if (err instanceof Anthropic.RateLimitError) {
      return fail("The drafting service is busy — try again in a minute.");
    }
    return fail("Couldn't generate a draft right now — try again.");
  }
}

// Recipient list for the drafting panel's Send picker (same filter as the
// Messages page: everyone active except yourself). Loaded on demand so the
// layout doesn't fetch every profile on every page.
export async function getMessageRecipients(): Promise<Profile[]> {
  const current = await getCurrentProfile();
  if (!current) return [];
  const all = await getProfiles();
  return all.filter((p) => p.id !== current.profile.id && !p.deactivated_at);
}
