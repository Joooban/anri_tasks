// CSV building with correct escaping. A cell containing a comma, quote, or
// newline is wrapped in double quotes with internal quotes doubled (RFC 4180),
// so a task title like `Review: a, b "c"` can't break the column layout.
export function csvCell(v: unknown): string {
  const s = v == null ? "" : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

// Builds a full CSV string from a header and rows. Prefixes a UTF-8 BOM so
// Excel reads accented characters correctly, and joins with CRLF per RFC 4180.
export function toCsv(header: string[], rows: unknown[][]): string {
  const lines = [header, ...rows].map((row) => row.map(csvCell).join(","));
  return "﻿" + lines.join("\r\n");
}
