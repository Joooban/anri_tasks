import { describe, it, expect } from "vitest";
import { safeStorageName } from "@/lib/storage-path";

describe("safeStorageName", () => {
  it("strips path separators so the name cannot change folders", () => {
    const out = safeStorageName("../../etc/passwd");
    expect(out).not.toContain("/");
    expect(out).not.toContain("\\");
    expect(out).not.toContain("..");
  });

  it("collapses runs of dots (no traversal segments)", () => {
    expect(safeStorageName("a..b...c")).not.toContain("..");
  });

  it("keeps safe characters", () => {
    expect(safeStorageName("Report_2026-01.pdf")).toBe("Report_2026-01.pdf");
  });

  it("replaces non-ASCII and spaces with underscores", () => {
    expect(safeStorageName("café report.pdf")).toBe("caf__report.pdf");
  });

  it("caps the length at 100 characters", () => {
    expect(safeStorageName("x".repeat(500)).length).toBe(100);
  });

  it("falls back to \"file\" only when nothing is left", () => {
    expect(safeStorageName("")).toBe("file");
    // Separators become underscores, so this is non-empty (not "file").
    expect(safeStorageName("///")).toBe("___");
  });
});
