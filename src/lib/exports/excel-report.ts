import ExcelJS from "exceljs";
import type { DecimalValue } from "@/lib/decimal";
import {
  formatDateIndonesian,
  formatPeriodIndonesian,
  formatPeriodSql,
  formatTimestampIndonesian,
  type PeriodDate,
} from "@/lib/formatters";
import type { PeriodReconciliation } from "@/lib/repositories/abc";
import type { CalculationRecord } from "@/lib/repositories/calculation";
import {
  CLASSIFICATION_BY_DB,
  PAYMENT_METHOD_LABEL,
  type ExpensePeriodSummary,
  type ExpenseRecord,
  type FullCostReconciliation,
} from "@/lib/repositories/expenses";
import { CAPACITY_MODE_LABEL } from "@/lib/repositories/workspace";
import { PRICING_METHOD_META } from "@/lib/pricing-math";

function toCellNumber(d: DecimalValue): number {
  return Number(d.toDecimalPlaces(2).toFixed(2));
}

function styleHeaderRow(row: ExcelJS.Row) {
  row.font = { bold: true, color: { argb: "FFFFFFFF" } };
  row.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF111111" },
  };
}

export async function buildPeriodReportExcelBlob(params: {
  workspaceName: string;
  period: PeriodDate;
  snapshots: CalculationRecord[];
  reconciliation?: PeriodReconciliation | null;
  expenseSummary?: ExpensePeriodSummary | null;
  expenses?: ExpenseRecord[];
  fullReconciliation?: FullCostReconciliation | null;
  dataStatusLabel?: string;
}): Promise<Blob> {
  const wb = new ExcelJS.Workbook();
  wb.creator = params.workspaceName;
  wb.created = new Date();
  const printedAt = new Date();

  // Sheet 1: Ringkasan
  const summary = wb.addWorksheet("Ringkasan");
  summary.columns = [
    { width: 38 },
    { width: 32 },
  ];
  summary.addRow(["Laporan", "Allamanda HPP — Laporan Periode"]);
  summary.addRow(["Workspace", params.workspaceName]);
  summary.addRow(["Periode", formatPeriodIndonesian(params.period)]);
  summary.addRow(["Waktu Cetak", formatTimestampIndonesian(printedAt)]);
  summary.addRow(["Status Data", params.dataStatusLabel ?? "Data Usaha"]);
  summary.addRow(["Jumlah Menu Tersimpan", params.snapshots.length]);

  if (params.reconciliation) {
    const r = params.reconciliation;
    summary.addRow(["Total Biaya Sumber Daya (Rp)", toCellNumber(r.resourceTotal)]);
    summary.addRow(["Biaya Dialokasikan (Rp)", toCellNumber(r.allocatedTotal)]);
    summary.addRow(["Biaya Belum Dialokasikan (Rp)", toCellNumber(r.unallocatedTotal)]);
    summary.addRow(["Biaya Terserap Menu (Rp)", toCellNumber(r.absorbedTotal)]);
    summary.addRow(["Kapasitas Menganggur (Rp)", toCellNumber(r.unusedTotal)]);
    summary.addRow(["Persentase Menganggur (%)", toCellNumber(r.unusedPercentOfPool)]);
  }

  if (params.expenseSummary) {
    const s = params.expenseSummary;
    summary.addRow(["Jumlah Transaksi Pengeluaran", s.transactionCount]);
    summary.addRow(["Total Pengeluaran Periode (Rp)", toCellNumber(s.totalAll)]);
    summary.addRow(["Pengeluaran Kas (Rp)", toCellNumber(s.totalCash)]);
    summary.addRow(["Pengeluaran Non-Kas (Rp)", toCellNumber(s.totalNonCash)]);
    summary.addRow(["Belanja Bahan Baku & Kemasan (Rp)", toCellNumber(s.directMaterialTotal)]);
    summary.addRow(["Gaji & Tenaga Kerja HPP (Rp)", toCellNumber(s.abcLaborTotal)]);
    summary.addRow(["Operasional Produksi HPP (Rp)", toCellNumber(s.abcOverheadTotal)]);
    summary.addRow(["Biaya Usaha Non-HPP (Rp)", toCellNumber(s.periodExpenseTotal)]);
    summary.addRow(["Biaya Tak Terduga (Rp)", toCellNumber(s.unexpectedExpenseTotal)]);
  }

  if (params.fullReconciliation) {
    const f = params.fullReconciliation;
    summary.addRow(["Selisih Sinkronisasi (Rp)", toCellNumber(f.syncGap)]);
    summary.addRow(["Konsumsi Teoritis Resep (Rp)", toCellNumber(f.theoreticalRecipeMaterial)]);
    summary.addRow(["Selisih Belanja vs Resep (Rp)", toCellNumber(f.materialPurchaseVariance)]);
  }

  // Sheet 2: Riwayat_HPP
  const historySheet = wb.addWorksheet("Riwayat_HPP");
  const histHeader = historySheet.addRow([
    "ID Snapshot",
    "Menu",
    "Periode",
    "Waktu Simpan",
    "Mode Kapasitas",
    "Hasil Batch",
    "Bahan Baku (Rp)",
    "Tenaga Kerja (Rp)",
    "Overhead (Rp)",
    "Total Batch (Rp)",
    "HPP per Unit (Rp)",
    "Metode Harga",
    "Persen (%)",
    "Kelipatan (Rp)",
    "Harga Jual (Rp)",
    "Laba per Unit (Rp)",
    "Versi Rumus",
  ]);
  styleHeaderRow(histHeader);
  for (const r of params.snapshots) {
    historySheet.addRow([
      r.id,
      r.productName,
      formatPeriodSql(r.period),
      formatTimestampIndonesian(r.calculatedAt),
      CAPACITY_MODE_LABEL[r.capacityMode],
      toCellNumber(r.yieldQty),
      toCellNumber(r.materialCost),
      toCellNumber(r.laborCost),
      toCellNumber(r.overheadCost),
      toCellNumber(r.totalCost),
      toCellNumber(r.unitCost),
      PRICING_METHOD_META[r.pricingMethod].label,
      toCellNumber(r.pricingPercent),
      r.roundingStep,
      toCellNumber(r.suggestedPrice),
      toCellNumber(r.profitPerUnit),
      r.formulaVersion,
    ]);
  }

  // Sheet 3: Rekonsiliasi
  const reconSheet = wb.addWorksheet("Rekonsiliasi");
  const reconHeader = reconSheet.addRow([
    "Aktivitas",
    "Kelas Biaya",
    "Cost Driver",
    "Pool Biaya (Rp)",
    "Kapasitas",
    "Terpakai",
    "Tarif (Rp)",
    "Terserap (Rp)",
    "Menganggur (Rp)",
  ]);
  styleHeaderRow(reconHeader);
  for (const a of params.reconciliation?.activities ?? []) {
    reconSheet.addRow([
      a.activityName,
      a.costClass,
      a.driverName,
      toCellNumber(a.pool),
      a.capacityQty ? toCellNumber(a.capacityQty) : 0,
      toCellNumber(a.consumedQty),
      a.rate ? toCellNumber(a.rate) : 0,
      toCellNumber(a.absorbed),
      toCellNumber(a.unused),
    ]);
  }

  // Sheet 4: Pengeluaran
  if (params.expenses && params.expenses.length > 0) {
    const expSheet = wb.addWorksheet("Pengeluaran");
    const expHeader = expSheet.addRow([
      "Tanggal",
      "Transaksi",
      "Kategori",
      "Jenis Biaya",
      "Metode Bayar",
      "Nominal (Rp)",
      "Status",
      "Sumber",
    ]);
    styleHeaderRow(expHeader);
    for (const e of params.expenses) {
      expSheet.addRow([
        formatDateIndonesian(e.transactionDate),
        e.name,
        e.categoryName ?? "-",
        CLASSIFICATION_BY_DB[e.classification].label,
        PAYMENT_METHOD_LABEL[e.paymentMethod],
        toCellNumber(e.amount),
        e.isEstimate ? "Estimasi" : "Aktual",
        e.sourceNote ?? "-",
      ]);
    }
  }

  const buffer = await wb.xlsx.writeBuffer();
  return new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}

export async function buildSnapshotExcelBlob(params: {
  workspaceName: string;
  record: CalculationRecord;
}): Promise<Blob> {
  const { record } = params;
  const wb = new ExcelJS.Workbook();
  wb.creator = params.workspaceName;

  const s1 = wb.addWorksheet("Ringkasan_Menu");
  s1.addRow(["Menu", record.productName]);
  s1.addRow(["Periode", formatPeriodIndonesian(record.period)]);
  s1.addRow(["Waktu Simpan", formatTimestampIndonesian(record.calculatedAt)]);
  s1.addRow(["HPP per Unit (Rp)", toCellNumber(record.unitCost)]);
  s1.addRow(["Harga Jual (Rp)", toCellNumber(record.suggestedPrice)]);
  s1.addRow(["Laba per Unit (Rp)", toCellNumber(record.profitPerUnit)]);
  s1.addRow(["Margin Aktual (%)", toCellNumber(record.actualMarginPct)]);

  const s2 = wb.addWorksheet("Bahan_Baku");
  styleHeaderRow(
    s2.addRow(["Bahan", "Takaran", "Satuan", "Harga Satuan (Rp)", "Biaya (Rp)"]),
  );
  for (const i of record.ingredients) {
    s2.addRow([
      i.ingredient,
      toCellNumber(i.qtyBase),
      i.unit,
      toCellNumber(i.unitCost),
      toCellNumber(i.cost),
    ]);
  }

  const s3 = wb.addWorksheet("Aktivitas");
  styleHeaderRow(
    s3.addRow(["Aktivitas", "Driver", "Tarif (Rp)", "Pemakaian", "Biaya (Rp)"]),
  );
  for (const a of record.activities) {
    s3.addRow([
      a.activity,
      a.driver,
      toCellNumber(a.rate),
      toCellNumber(a.usagePerBatch),
      toCellNumber(a.cost),
    ]);
  }

  const buffer = await wb.xlsx.writeBuffer();
  return new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}
