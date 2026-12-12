import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import {
  formatDateIndonesian,
  formatDecimal,
  formatPeriodIndonesian,
  formatRupiah,
  formatTimestampIndonesian,
  type PeriodDate,
} from "@/lib/formatters";
import type { PeriodReconciliation } from "@/lib/repositories/abc";
import type { CalculationRecord } from "@/lib/repositories/calculation";
import {
  CLASSIFICATION_BY_DB,
  type ExpensePeriodSummary,
  type ExpenseRecord,
} from "@/lib/repositories/expenses";
import { CAPACITY_MODE_LABEL } from "@/lib/repositories/workspace";
import { PRICING_METHOD_META } from "@/lib/pricing-math";

let cachedFonts: { regular: string; semiBold: string } | null = null;

function arrayBufferToBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function loadOutfitFonts(doc: jsPDF): Promise<string> {
  try {
    if (!cachedFonts && typeof window !== "undefined") {
      const [regRes, sbRes] = await Promise.all([
        fetch("/fonts/Outfit-Regular.ttf"),
        fetch("/fonts/Outfit-SemiBold.ttf"),
      ]);
      if (regRes.ok && sbRes.ok) {
        const [regBuf, sbBuf] = await Promise.all([
          regRes.arrayBuffer(),
          sbRes.arrayBuffer(),
        ]);
        cachedFonts = {
          regular: arrayBufferToBase64(regBuf),
          semiBold: arrayBufferToBase64(sbBuf),
        };
      }
    }
    if (cachedFonts) {
      doc.addFileToVFS("Outfit-Regular.ttf", cachedFonts.regular);
      doc.addFont("Outfit-Regular.ttf", "Outfit", "normal");
      doc.addFileToVFS("Outfit-SemiBold.ttf", cachedFonts.semiBold);
      doc.addFont("Outfit-SemiBold.ttf", "Outfit", "bold");
      doc.setFont("Outfit", "normal");
      return "Outfit";
    }
  } catch {
    // Fallback gracefully to Helvetica
  }
  doc.setFont("helvetica", "normal");
  return "helvetica";
}

export async function buildPeriodReportPdfBlob(params: {
  workspaceName: string;
  period: PeriodDate;
  snapshots: CalculationRecord[];
  reconciliation?: PeriodReconciliation | null;
  expenseSummary?: ExpensePeriodSummary | null;
  expenses?: ExpenseRecord[];
  dataStatusLabel?: string;
}): Promise<Blob> {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const fontName = await loadOutfitFonts(doc);
  const now = new Date();

  // Accent header strip
  doc.setFillColor(242, 106, 27);
  doc.rect(14, 14, 182, 1.5, "F");

  doc.setTextColor(17, 17, 17);
  doc.setFont(fontName, "bold");
  doc.setFontSize(18);
  doc.text(`Laporan Periode ${formatPeriodIndonesian(params.period)}`, 14, 24);

  doc.setFont(fontName, "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(110, 110, 110);
  doc.text(
    `${params.workspaceName}  |  Dicetak: ${formatTimestampIndonesian(now)}  |  ${params.dataStatusLabel ?? "Data Usaha"}`,
    14,
    30,
  );

  let y = 37;

  if (params.expenseSummary) {
    const s = params.expenseSummary;
    doc.setTextColor(17, 17, 17);
    doc.setFont(fontName, "bold");
    doc.setFontSize(11);
    doc.text("Ringkasan Pengeluaran Operasional", 14, y);
    y += 3;

    autoTable(doc, {
      startY: y,
      styles: { font: fontName, fontSize: 9, cellPadding: 2.5 },
      headStyles: { fillColor: [17, 17, 17], textColor: [255, 255, 255] },
      head: [["Komponen", "Nominal"]],
      body: [
        ["Total Pengeluaran Bulan Ini", formatRupiah(s.totalAll)],
        ["Gaji & Tenaga Kerja (Masuk HPP)", formatRupiah(s.abcLaborTotal)],
        ["Operasional Produksi (Masuk HPP)", formatRupiah(s.abcOverheadTotal)],
        ["Belanja Bahan Baku (Buku Pengeluaran)", formatRupiah(s.directMaterialTotal)],
        [
          "Biaya Usaha Lainnya & Tak Terduga",
          formatRupiah(s.periodExpenseTotal.plus(s.unexpectedExpenseTotal)),
        ],
        ["Jumlah Transaksi", `${s.transactionCount} transaksi`],
      ],
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 8;
  }

  if (params.snapshots.length > 0) {
    doc.setTextColor(17, 17, 17);
    doc.setFont(fontName, "bold");
    doc.setFontSize(11);
    doc.text(`HPP & Rekomendasi Harga Menu (${params.snapshots.length})`, 14, y);
    y += 3;

    autoTable(doc, {
      startY: y,
      styles: { font: fontName, fontSize: 8.5, cellPadding: 2 },
      headStyles: { fillColor: [242, 106, 27], textColor: [255, 255, 255] },
      head: [
        [
          "Menu",
          "Bahan",
          "Tenaga Kerja",
          "Overhead",
          "HPP / Unit",
          "Harga Jual",
          "Margin",
        ],
      ],
      body: params.snapshots.map((r) => [
        r.productName,
        formatRupiah(r.materialCost),
        formatRupiah(r.laborCost),
        formatRupiah(r.overheadCost),
        formatRupiah(r.unitCost),
        formatRupiah(r.suggestedPrice),
        `${formatDecimal(r.actualMarginPct, 1)}%`,
      ]),
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 8;
  }

  if (params.expenses && params.expenses.length > 0) {
    if (y > 235) {
      doc.addPage();
      y = 20;
    }
    doc.setTextColor(17, 17, 17);
    doc.setFont(fontName, "bold");
    doc.setFontSize(11);
    doc.text(`Daftar Transaksi Pengeluaran (${params.expenses.length})`, 14, y);
    y += 3;

    autoTable(doc, {
      startY: y,
      styles: { font: fontName, fontSize: 8.5, cellPadding: 2 },
      headStyles: { fillColor: [17, 17, 17], textColor: [255, 255, 255] },
      head: [["Tanggal", "Transaksi", "Kategori", "Jenis", "Nominal"]],
      body: params.expenses.map((e) => [
        formatDateIndonesian(e.transactionDate),
        e.name,
        e.categoryName ?? "-",
        CLASSIFICATION_BY_DB[e.classification].shortLabel,
        formatRupiah(e.amount),
      ]),
    });
    y = ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? y) + 8;
  }

  if (params.reconciliation && params.reconciliation.activities.length > 0) {
    if (y > 235) {
      doc.addPage();
      y = 20;
    }
    doc.setTextColor(17, 17, 17);
    doc.setFont(fontName, "bold");
    doc.setFontSize(11);
    doc.text("Rekonsiliasi Penyerapan Biaya Operasional", 14, y);
    y += 3;

    autoTable(doc, {
      startY: y,
      styles: { font: fontName, fontSize: 8.5, cellPadding: 2 },
      headStyles: { fillColor: [17, 17, 17], textColor: [255, 255, 255] },
      head: [["Aktivitas", "Pool Biaya", "Terserap Menu", "Belum Terpakai"]],
      body: params.reconciliation.activities.map((a) => [
        a.activityName,
        formatRupiah(a.pool),
        formatRupiah(a.absorbed),
        formatRupiah(a.unused),
      ]),
    });
  }

  return doc.output("blob");
}

export async function buildSnapshotPdfBlob(params: {
  workspaceName: string;
  record: CalculationRecord;
}): Promise<Blob> {
  const { record } = params;
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const fontName = await loadOutfitFonts(doc);

  doc.setFillColor(242, 106, 27);
  doc.rect(14, 14, 182, 1.5, "F");

  doc.setFont(fontName, "bold");
  doc.setFontSize(17);
  doc.setTextColor(17, 17, 17);
  doc.text(`Snapshot HPP — ${record.productName}`, 14, 24);

  doc.setFont(fontName, "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(110, 110, 110);
  doc.text(
    `${params.workspaceName}  |  Periode ${formatPeriodIndonesian(record.period)}  |  Disimpan ${formatTimestampIndonesian(record.calculatedAt)}`,
    14,
    30,
  );

  autoTable(doc, {
    startY: 36,
    styles: { font: fontName, fontSize: 9, cellPadding: 2.5 },
    headStyles: { fillColor: [17, 17, 17], textColor: [255, 255, 255] },
    head: [["Ringkasan", "Nilai"]],
    body: [
      ["HPP per Unit", formatRupiah(record.unitCost)],
      ["Rekomendasi Harga Jual", formatRupiah(record.suggestedPrice)],
      ["Laba per Unit", formatRupiah(record.profitPerUnit)],
      ["Margin Aktual", `${formatDecimal(record.actualMarginPct, 1)}%`],
      [
        "Metode Harga",
        `${PRICING_METHOD_META[record.pricingMethod].label} ${formatDecimal(record.pricingPercent, 1)}%`,
      ],
      ["Mode Kapasitas", CAPACITY_MODE_LABEL[record.capacityMode]],
      ["Versi Rumus", `v${record.formulaVersion}`],
    ],
  });

  let y =
    ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
      ?.finalY ?? 90) + 8;

  if (record.ingredients.length > 0) {
    doc.setFont(fontName, "bold");
    doc.setFontSize(11);
    doc.setTextColor(17, 17, 17);
    doc.text("Rincian Bahan Baku", 14, y);
    y += 3;
    autoTable(doc, {
      startY: y,
      styles: { font: fontName, fontSize: 8.5, cellPadding: 2 },
      headStyles: { fillColor: [242, 106, 27], textColor: [255, 255, 255] },
      head: [["Bahan", "Takaran", "Harga Satuan", "Biaya"]],
      body: record.ingredients.map((i) => [
        i.ingredient,
        `${formatDecimal(i.qtyBase, 2)} ${i.unit}`,
        `${formatRupiah(i.unitCost, 2)}/${i.unit}`,
        formatRupiah(i.cost),
      ]),
    });
    y =
      ((doc as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable
        ?.finalY ?? y) + 8;
  }

  if (record.activities.length > 0) {
    doc.setFont(fontName, "bold");
    doc.setFontSize(11);
    doc.setTextColor(17, 17, 17);
    doc.text("Rincian Tenaga Kerja & Operasional", 14, y);
    y += 3;
    autoTable(doc, {
      startY: y,
      styles: { font: fontName, fontSize: 8.5, cellPadding: 2 },
      headStyles: { fillColor: [17, 17, 17], textColor: [255, 255, 255] },
      head: [["Aktivitas", "Tarif", "Pemakaian", "Biaya"]],
      body: record.activities.map((a) => [
        a.activity,
        `${formatRupiah(a.rate, 2)}/${a.driver}`,
        `${formatDecimal(a.usagePerBatch, 2)} ${a.driver}`,
        formatRupiah(a.cost),
      ]),
    });
  }

  return doc.output("blob");
}
