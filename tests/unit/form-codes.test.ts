import { describe, it, expect } from "vitest";
import { parseFormFilename } from "@/lib/form-codes";

describe("parseFormFilename", () => {
  it("splits an ANRI OP code from its title", () => {
    expect(parseFormFilename("ANRI-OP-HRO-HRM-10F01A, LEAVE FORM.doc")).toEqual({
      referenceCode: "ANRI-OP-HRO-HRM-10F01A",
      title: "LEAVE FORM",
    });
  });

  it("handles an SP code", () => {
    const r = parseFormFilename("ANRI-SP-FIN-ACC-02F03, PETTY CASH.xlsx");
    expect(r.referenceCode).toBe("ANRI-SP-FIN-ACC-02F03");
    expect(r.title).toBe("PETTY CASH");
  });

  it("strips the file extension (including doubled extensions)", () => {
    expect(parseFormFilename("Budget Request.pdf").title).toBe("Budget Request");
    expect(parseFormFilename("Budget Request.doc.docx").title).toBe("Budget Request");
  });

  it("returns a null code and the whole base name when there is no code", () => {
    expect(parseFormFilename("Just A Memo.pdf")).toEqual({
      referenceCode: null,
      title: "Just A Memo",
    });
  });

  it("falls back to the base name when the title after the code is empty", () => {
    const r = parseFormFilename("ANRI-OP-HRO-HRM-10F01A.pdf");
    expect(r.referenceCode).toBe("ANRI-OP-HRO-HRM-10F01A");
    expect(r.title).toBe("ANRI-OP-HRO-HRM-10F01A");
  });

  it("trims leading separators between the code and the title", () => {
    expect(parseFormFilename("ANRI-OP-HRO-HRM-10F01A  -  LEAVE.pdf").title).toBe("LEAVE");
  });
});
