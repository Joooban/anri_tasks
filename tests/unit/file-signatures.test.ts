import { describe, it, expect } from "vitest";
import { detectFileCategory, contentMatchesMime } from "@/lib/file-signatures";

const sig = (...bytes: number[]) => Buffer.from([...bytes, 0, 1, 2, 3]);

const PDF = Buffer.from("%PDF-1.7\n...");
const ZIP = sig(0x50, 0x4b, 0x03, 0x04);
const OLE = sig(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1);
const PNG = sig(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a);
const JPEG = sig(0xff, 0xd8, 0xff, 0xe0);
const GIF = Buffer.from("GIF89a....");
const WEBP = Buffer.concat([Buffer.from("RIFF"), Buffer.from([0, 0, 0, 0]), Buffer.from("WEBP")]);
const TEXT = Buffer.from("name,amount\nJose,100\n");
const BINARY = sig(0x00, 0x01, 0x02, 0x03);

describe("detectFileCategory", () => {
  it("recognises each supported signature", () => {
    expect(detectFileCategory(PDF)).toBe("pdf");
    expect(detectFileCategory(ZIP)).toBe("zip");
    expect(detectFileCategory(OLE)).toBe("ole");
    expect(detectFileCategory(PNG)).toBe("png");
    expect(detectFileCategory(JPEG)).toBe("jpeg");
    expect(detectFileCategory(GIF)).toBe("gif");
    expect(detectFileCategory(WEBP)).toBe("webp");
    expect(detectFileCategory(TEXT)).toBe("text");
  });

  it("treats NUL-containing bytes as unknown (not text)", () => {
    expect(detectFileCategory(BINARY)).toBeNull();
  });

  it("treats an empty buffer as text", () => {
    expect(detectFileCategory(Buffer.alloc(0))).toBe("text");
  });
});

describe("contentMatchesMime", () => {
  it("accepts real content under its declared type", () => {
    expect(contentMatchesMime(PDF, "application/pdf")).toBe(true);
    expect(contentMatchesMime(ZIP, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")).toBe(true);
    expect(contentMatchesMime(OLE, "application/msword")).toBe(true);
    expect(contentMatchesMime(PNG, "image/png")).toBe(true);
    expect(contentMatchesMime(TEXT, "text/csv")).toBe(true);
  });

  it("rejects a file whose bytes contradict its declared type (the bypass)", () => {
    // An executable/binary renamed and declared as a PDF.
    expect(contentMatchesMime(BINARY, "application/pdf")).toBe(false);
    // A PDF masquerading as a Word doc.
    expect(contentMatchesMime(PDF, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")).toBe(false);
    // A PNG claiming to be a PDF.
    expect(contentMatchesMime(PNG, "application/pdf")).toBe(false);
  });

  it("rejects an unrecognised declared MIME type outright", () => {
    expect(contentMatchesMime(PDF, "application/x-msdownload")).toBe(false);
    expect(contentMatchesMime(TEXT, "text/html")).toBe(false);
  });
});
