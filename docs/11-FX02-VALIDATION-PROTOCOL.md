# 11 — Protokol Validasi FX-02 (Selaras D-18 & D-21)

Dokumen ini adalah panduan operasional menjalankan **US-504 (Validasi FX-02)** ketika data nyata **Allamanda Kopi Bintaro** sudah dikumpulkan. Karena karyawan kedai tidak mengisi Excel (`D-18`), seluruh pengumpulan data dilakukan langsung lewat aplikasi atau wawancara singkat, sedangkan pembandingan independen dijalankan di sisi pengembang.

> **Status saat ini (GATE 5)**: Perangkat (`tools/verify_fx02.py`) dan protokol sudah siap dan teruji melalui self-test pada data contoh FX-01. **Validasi lapangan FX-02 masih menunggu data nyata Allamanda Kopi Bintaro.** Jangan pernah membuat atau menganggap data contoh sebagai data nyata.

## 1. Data nyata yang perlu dikumpulkan (3–5 menu prioritas)
1. **Bahan baku & harga beli terbaru**: nama, satuan dasar (`g`/`ml`/`pcs`), harga & jumlah beli, susut (`%`), status `Aktual`/`Estimasi`, dan `source_note` (nota/wawancara).
2. **3–5 menu prioritas** (disarankan mencakup: Es Kopi Gula Aren, 1 kopi susu/latte, 1 kopi hitam/americano, dan 1 menu non-kopi agar driver `0` pada mesin kopi ikut teruji) beserta `yield_qty` dan resep lengkap.
3. **Aktivitas & biaya sumber daya 1 bulan**: gaji, listrik, sewa, penyusutan, dan persentase alokasi (total tepat 100%).
4. **Kapasitas bulanan & pemakaian driver per batch** (ukur ±10 gelas memakai stopwatch bila memungkinkan; jika masih perkiraan tandai `is_estimate = true`, `source_note = 'Wawancara karyawan'`).
5. **Volume produksi bulanan** per menu pada periode uji.

## 2. Pemisahan tegas 3 tingkat toleransi (`D-21`)
| Tingkat | Yang dibandingkan | Kriteria | Catatan wajib |
|---|---|---|---|
| **Tingkat 1 — Mesin** | Oracle Python (`tools/abc_reference.py`) ↔ PostgreSQL (`hpp_calculate`, `period_reconciliation`), input identik | HPP & tarif **`≤ Rp0,000001`**; identitas **`resource_total = allocated_total + unallocated_total`** dan **`allocated_total = absorbed_total + unused_total`** selisih `0` | Satu-satunya bukti kebenaran rumus mesin. |
| **Tingkat 2 — Excel Template** | Workbook template pengembang (`docs/templates/Allamanda_HPP_Template_Pengumpulan_Data.xlsx`) ↔ oracle, input identik | HPP per unit **`≤ Rp1`**; sheet `Rekonsiliasi` = `SEIMBANG` | Audit independen terhadap `docs/02`, dijalankan pengembang (bukan klien). |
| **Tingkat 3 — Bisnis / Lapangan** | Hasil aplikasi ↔ hitung tangan disepakati / backtest kas, dan angka perkiraan lisan karyawan | Hitung tangan/backtest: usulan **`≤ 5%`** (ideal `≤ 1–2%`, status **`ASUMSI`** menunggu `Q-21`). Angka lisan: **hanya tabel penjelasan selisih**, bukan uji mesin | Mengukur kualitas/kelengkapan data lapangan. Rumus tidak boleh diubah demi angka lisan. |

## 3. Langkah eksekusi saat data nyata tersedia
1. Masukkan data nyata ke aplikasi (pastikan `data_readiness` = siap pada periode uji).
2. Salin input yang **sama persis** ke `docs/golden/fx02.json` (atau isi salinan workbook `docs/templates/Allamanda_HPP_Template_Pengumpulan_Data.xlsx` lalu konversi lewat `python3 tools/import_template.py <file>.xlsx --json docs/golden/fx02.json`).
3. Jalankan verifikasi tiga tingkat dan hasilkan skrip SQL Tingkat 1:
   ```bash
   python3 tools/verify_fx02.py docs/golden/fx02.json \
     --tier2-json <excel_hpp.json> \
     --business-ref <acuan_lapangan.json> \
     --sql-out /tmp/verify_fx02.sql \
     --json-out /tmp/fx02_report.json
   ```
4. Jalankan skrip SQL Tingkat 1 terhadap PostgreSQL/Supabase (otomatis `rollback`, tidak mengubah database):
   ```bash
   psql "$DB_URL" -v ON_ERROR_STOP=1 -f /tmp/verify_fx02.sql
   ```
5. Dokumentasikan hasil Tingkat 1, Tingkat 2, serta tabel penjelasan selisih Tingkat 3 beserta proporsi masukan `Estimasi`/`Aktual` di `docs/08-DECISIONS-AND-OPEN-QUESTIONS.md` dan `docs/09-ACCURACY-AND-VALIDATION.md` §5.
