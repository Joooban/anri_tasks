// PDF renderer for a completed task's `ANRI-TASK-[year]-[sequence]`
// certificate. This module is pure rendering: it takes an already-assembled,
// already-decrypted `TaskPdfData` and turns it into a PDF `Buffer`. It does
// not fetch, decrypt, or know about the database — that's Task 3's job.
import fs from "node:fs";
import path from "node:path";
import {
  Document,
  Image,
  Page,
  StyleSheet,
  Text,
  View,
  renderToBuffer,
} from "@react-pdf/renderer";

import { formatDateTime } from "@/lib/format-datetime";

/** One step of a completed task's assignment chain, in display order. */
export interface TaskPdfChainEntry {
  stepOrder: number;
  label: string;
  completedBy: string | null;
  completedAt: string | null;
  status: string;
}

/** Already-decrypted, already-assembled data for a completed task's PDF. */
export interface TaskPdfData {
  title: string;
  description: string | null;
  referenceNumber: string;
  completedAt: string;
  chain: TaskPdfChainEntry[];
}

const EM_DASH = "—";

// Same brand gold as `src/app/globals.css` (`--brand` / `--brand-hover`).
// `@react-pdf/renderer` styles are plain JS objects, not CSS, so the app's
// custom properties can't be referenced here directly.
const BRAND = "#a8710a";
const BRAND_HOVER = "#8a5c08";

// `@react-pdf/renderer`'s <Image> can take a Buffer directly (Node only),
// so the logo is read once at module load instead of passed as a file path
// — this sidesteps any ambiguity about what a relative path resolves
// against at render time.
const logoSource = {
  data: fs.readFileSync(path.join(process.cwd(), "public", "anri-logo.jpg")),
  format: "jpg" as const,
};

const styles = StyleSheet.create({
  page: {
    paddingTop: 40,
    paddingBottom: 40,
    paddingHorizontal: 48,
    fontSize: 10,
    fontFamily: "Helvetica",
    color: "#171717",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    marginBottom: 12,
  },
  logo: {
    width: 36,
    height: 24,
    objectFit: "contain",
    marginRight: 10,
  },
  brandText: {
    fontSize: 12,
    fontFamily: "Helvetica-Bold",
    color: BRAND,
  },
  divider: {
    borderBottomWidth: 2,
    borderBottomColor: BRAND,
    marginBottom: 20,
  },
  title: {
    fontSize: 18,
    fontFamily: "Helvetica-Bold",
    marginBottom: 6,
  },
  metaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 20,
  },
  referenceBadge: {
    backgroundColor: BRAND,
    color: "#ffffff",
    fontSize: 10,
    fontFamily: "Helvetica-Bold",
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 3,
  },
  completedAtText: {
    fontSize: 9,
    color: "#525252",
  },
  sectionLabel: {
    fontSize: 10,
    fontFamily: "Helvetica-Bold",
    color: BRAND_HOVER,
    marginBottom: 4,
    textTransform: "uppercase",
  },
  descriptionText: {
    fontSize: 10,
    lineHeight: 1.5,
    marginBottom: 20,
  },
  table: {
    borderWidth: 1,
    borderColor: "#e5e5e5",
  },
  tableHeaderRow: {
    flexDirection: "row",
    backgroundColor: "#f5efe3",
  },
  tableRow: {
    flexDirection: "row",
    borderTopWidth: 1,
    borderTopColor: "#e5e5e5",
  },
  tableHeaderCell: {
    fontFamily: "Helvetica-Bold",
    fontSize: 9,
    color: BRAND_HOVER,
    padding: 6,
  },
  tableCell: {
    fontSize: 9,
    padding: 6,
  },
  stepColumn: { width: "10%" },
  labelColumn: { width: "30%" },
  assigneeColumn: { width: "25%" },
  completedColumn: { width: "20%" },
  statusColumn: { width: "15%" },
  emptyChainText: {
    fontSize: 9,
    color: "#737373",
    padding: 6,
  },
});

/** Formats an ISO-ish timestamp for display, falling back to an em dash. */
function formatTimestamp(value: string | null): string {
  if (!value) return EM_DASH;
  const formatted = formatDateTime(value, { dateStyle: "medium", timeStyle: "short" });
  // `new Date()` on an unparseable string doesn't throw — it silently
  // produces "Invalid Date". Fall back rather than printing that to a PDF.
  return formatted === "Invalid Date" ? EM_DASH : formatted;
}

/** Title-cases a status string like "in_progress" into "In Progress". */
function formatStatus(status: string): string {
  if (!status) return EM_DASH;
  return status
    .split(/[_\s-]+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

function HeaderBrand() {
  return (
    <View>
      <View style={styles.headerRow}>
        {/* eslint-disable-next-line jsx-a11y/alt-text -- this is @react-pdf/renderer's
            <Image> (a PDF primitive with no `alt` prop), not an HTML <img>. */}
        <Image style={styles.logo} src={logoSource} />
        <Text style={styles.brandText}>ANRI Task Management System</Text>
      </View>
      <View style={styles.divider} />
    </View>
  );
}

function ChainTable({ chain }: { chain: TaskPdfChainEntry[] }) {
  return (
    <View style={styles.table}>
      <View style={styles.tableHeaderRow}>
        <Text style={[styles.tableHeaderCell, styles.stepColumn]}>Step</Text>
        <Text style={[styles.tableHeaderCell, styles.labelColumn]}>Assigned To</Text>
        <Text style={[styles.tableHeaderCell, styles.assigneeColumn]}>Completed By</Text>
        <Text style={[styles.tableHeaderCell, styles.completedColumn]}>Completed At</Text>
        <Text style={[styles.tableHeaderCell, styles.statusColumn]}>Status</Text>
      </View>
      {chain.length === 0 ? (
        <Text style={styles.emptyChainText}>No chain steps recorded.</Text>
      ) : (
        chain.map((entry, index) => (
          <View key={`${entry.stepOrder}-${index}`} style={styles.tableRow} wrap={false}>
            <Text style={[styles.tableCell, styles.stepColumn]}>{String(entry.stepOrder)}</Text>
            <Text style={[styles.tableCell, styles.labelColumn]}>{entry.label || EM_DASH}</Text>
            <Text style={[styles.tableCell, styles.assigneeColumn]}>{entry.completedBy ?? EM_DASH}</Text>
            <Text style={[styles.tableCell, styles.completedColumn]}>
              {formatTimestamp(entry.completedAt)}
            </Text>
            <Text style={[styles.tableCell, styles.statusColumn]}>{formatStatus(entry.status)}</Text>
          </View>
        ))
      )}
    </View>
  );
}

function TaskCompletionDocument({ data }: { data: TaskPdfData }) {
  const description = data.description && data.description.trim().length > 0 ? data.description : null;
  const chain = Array.isArray(data.chain) ? data.chain : [];

  return (
    <Document>
      <Page size="A4" style={styles.page}>
        <HeaderBrand />
        <Text style={styles.title}>{data.title || EM_DASH}</Text>
        <View style={styles.metaRow}>
          <Text style={styles.referenceBadge}>{data.referenceNumber || EM_DASH}</Text>
          <Text style={styles.completedAtText}>Completed {formatTimestamp(data.completedAt)}</Text>
        </View>
        <Text style={styles.sectionLabel}>Description</Text>
        <Text style={styles.descriptionText}>{description ?? EM_DASH}</Text>
        <Text style={styles.sectionLabel}>Assignment Chain</Text>
        <ChainTable chain={chain} />
      </Page>
    </Document>
  );
}

/**
 * Renders a completed task's certificate as a PDF buffer. `data` must
 * already be decrypted and assembled — this function does no data access
 * of its own, and renders every field defensively (null `description`,
 * `completedBy`, or chain-entry `completedAt` prints as an em dash rather
 * than throwing).
 */
export async function renderTaskCompletionPdf(data: TaskPdfData): Promise<Buffer> {
  return renderToBuffer(<TaskCompletionDocument data={data} />);
}
