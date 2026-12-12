import { formatPeriodKey, type PeriodDate } from "@/lib/formatters";

function sanitizeSlug(raw: string): string {
  return (
    raw
      .trim()
      .replace(/[^A-Za-z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "") || "Allamanda"
  );
}

export function buildPeriodReportFilename(
  workspaceName: string,
  period: PeriodDate,
  ext: "pdf" | "xlsx",
): string {
  return `Laporan_HPP_${sanitizeSlug(workspaceName)}_${formatPeriodKey(period)}.${ext}`;
}

export function buildSnapshotFilename(
  productName: string,
  period: PeriodDate,
  ext: "pdf" | "xlsx",
): string {
  return `Snapshot_HPP_${sanitizeSlug(productName)}_${formatPeriodKey(period)}.${ext}`;
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1500);
}
