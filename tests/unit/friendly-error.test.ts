import { describe, it, expect, vi, afterEach } from "vitest";
import { friendlyError } from "@/lib/friendly-error";

afterEach(() => vi.restoreAllMocks());

describe("friendlyError", () => {
  it("returns a short human sentence built from the message", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(friendlyError(new Error("boom"), "Could not create the task")).toBe(
      "Could not create the task. Please try again — if it keeps happening, let support know."
    );
  });

  it("logs the raw error server-side (never returned to the UI)", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const raw = { code: "42501", message: 'new row violates row-level security policy for table "tasks"' };
    const out = friendlyError(raw, "Could not save");
    expect(spy).toHaveBeenCalledWith("[Could not save]", raw);
    // The raw Postgres detail must not leak into the user-facing string.
    expect(out).not.toContain("row-level security");
    expect(out).not.toContain("42501");
  });
});
