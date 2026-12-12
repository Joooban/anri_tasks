// Content sniffing for uploads. The browser-supplied MIME type (File.type)
// is client-controlled, so an allow-list checked against it alone is
// bypassable by lying about the type. This verifies the file's actual
// leading "magic" bytes are consistent with the declared type before we
// accept it. Downloads already force Content-Disposition: attachment, so
// this is defense-in-depth, not the only guard.
//
// No "@/" imports and no server-only deps, so it is unit-testable.

export type FileCategory =
  | "pdf"
  | "zip" // OOXML: .docx/.xlsx/.pptx are ZIP containers
  | "ole" // legacy Office: .doc/.xls/.ppt
  | "png"
  | "jpeg"
  | "gif"
  | "webp"
  | "text"; // text/plain, text/csv — no signature, detected by absence of NUL

function startsWith(bytes: Buffer, sig: number[], offset = 0): boolean {
  if (bytes.length < offset + sig.length) return false;
  for (let i = 0; i < sig.length; i++) if (bytes[offset + i] !== sig[i]) return false;
  return true;
}

function looksLikeText(bytes: Buffer): boolean {
  const n = Math.min(bytes.length, 8192);
  if (n === 0) return true; // an empty file is harmless
  for (let i = 0; i < n; i++) if (bytes[i] === 0) return false; // NUL ⇒ binary
  return true;
}

export function detectFileCategory(bytes: Buffer): FileCategory | null {
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "pdf"; // "%PDF-"
  if (
    startsWith(bytes, [0x50, 0x4b, 0x03, 0x04]) || // local file header
    startsWith(bytes, [0x50, 0x4b, 0x05, 0x06]) || // empty archive
    startsWith(bytes, [0x50, 0x4b, 0x07, 0x08]) // spanned archive
  )
    return "zip";
  if (startsWith(bytes, [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])) return "ole";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "jpeg";
  if (startsWith(bytes, [0x47, 0x49, 0x46, 0x38])) return "gif"; // "GIF8"
  if (startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) && startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8))
    return "webp"; // "RIFF"…."WEBP"
  if (looksLikeText(bytes)) return "text";
  return null;
}

// The categories each accepted MIME type may legitimately have on disk.
// OOXML types all share the ZIP signature and legacy Office types all share
// the OLE signature — spoofing one allowed Office type as another allowed
// one is not a security boundary, so that overlap is intentional.
const MIME_CATEGORIES: Record<string, FileCategory[]> = {
  "application/pdf": ["pdf"],
  "application/msword": ["ole"],
  "application/vnd.ms-excel": ["ole"],
  "application/vnd.ms-powerpoint": ["ole"],
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": ["zip"],
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": ["zip"],
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": ["zip"],
  "text/plain": ["text"],
  "text/csv": ["text"],
  "image/png": ["png"],
  "image/jpeg": ["jpeg"],
  "image/webp": ["webp"],
  "image/gif": ["gif"],
};

// True when the file's real leading bytes are consistent with the declared
// MIME type. An unrecognised declared type returns false (callers also keep
// their own allow-list check). Pass the first few KiB or the whole file.
export function contentMatchesMime(bytes: Buffer, declaredMime: string): boolean {
  const expected = MIME_CATEGORIES[declaredMime];
  if (!expected) return false;
  const detected = detectFileCategory(bytes);
  if (detected === null) return false;
  return expected.includes(detected);
}
