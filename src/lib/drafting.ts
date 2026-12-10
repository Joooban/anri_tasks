import "server-only";

export const DRAFT_NOT_CONFIGURED_ERROR =
  "AI drafting isn't set up yet. Ask your administrator to add the Anthropic API key.";

export const MAX_DRAFT_DESCRIPTION_LENGTH = 2000;

// Drafting stays off until ANTHROPIC_API_KEY is set (.env.local / Vercel).
export function isDraftingConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY?.trim());
}

export function draftSystemPrompt(kind: "email" | "message"): string {
  return [
    `Write a short, polite, professional ${kind} in the same language the person wrote in (they may write in Tagalog, English, or Taglish), based only on their description.`,
    kind === "email" ? "Include a subject line." : "",
    "Never invent names, dates, numbers, or facts that were not given; leave a clearly marked blank like [date] instead.",
    "Output only the draft, with no commentary.",
  ]
    .filter(Boolean)
    .join(" ");
}
