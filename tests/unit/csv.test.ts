import { describe, it, expect } from "vitest";
import { csvCell, toCsv } from "@/lib/csv";

describe("csvCell", () => {
  it("leaves plain values untouched", () => {
    expect(csvCell("hello")).toBe("hello");
    expect(csvCell("ANRI-TASK-2026-000001")).toBe("ANRI-TASK-2026-000001");
  });

  it("renders null/undefined as empty", () => {
    expect(csvCell(null)).toBe("");
    expect(csvCell(undefined)).toBe("");
  });

  it("quotes and escapes commas, quotes, and newlines", () => {
    expect(csvCell("a,b")).toBe('"a,b"');
    expect(csvCell('she said "hi"')).toBe('"she said ""hi"""');
    expect(csvCell("line1\nline2")).toBe('"line1\nline2"');
    expect(csvCell("has\rcr")).toBe('"has\rcr"');
  });

  it("stringifies non-strings", () => {
    expect(csvCell(42)).toBe("42");
    expect(csvCell(0)).toBe("0");
    expect(csvCell(false)).toBe("false");
  });
});

describe("toCsv", () => {
  it("builds a BOM-prefixed, CRLF-joined document", () => {
    const out = toCsv(["A", "B"], [["1", "2"], ["3", "4"]]);
    expect(out).toBe("﻿A,B\r\n1,2\r\n3,4");
  });

  it("escapes cells that would break the column layout", () => {
    const out = toCsv(["Title"], [['Review: a, b "c"']]);
    expect(out).toBe('﻿Title\r\n"Review: a, b ""c"""');
  });

  it("handles an empty row set (header only)", () => {
    expect(toCsv(["X"], [])).toBe("﻿X");
  });
});
