// Parses ANRI ISO form filenames such as
// "ANRI-OP-HRO-HRM-10F01A, LEAVE FORM.doc" into a reference code and a
// display title. No "@/" imports: scripts/import-department-forms.ts
// imports this file by relative path.
const EXTENSION = /\.(?:pdf|docx?|xlsx?|pptx?)$/i;
const CODE = /^(ANRI-(?:OP|SP)(?:-[A-Z]+)+-\d+-?[FA]\d+[A-Z]?)/;

export function parseFormFilename(fileName: string): {
  referenceCode: string | null;
  title: string;
} {
  let base = fileName.trim();
  while (EXTENSION.test(base)) base = base.replace(EXTENSION, "").trimEnd();

  const match = CODE.exec(base);
  if (!match) return { referenceCode: null, title: base.trim() };

  const title = base
    .slice(match[1].length)
    .replace(/^[,\-\s]+/, "")
    .trim();
  return { referenceCode: match[1], title: title || base.trim() };
}
