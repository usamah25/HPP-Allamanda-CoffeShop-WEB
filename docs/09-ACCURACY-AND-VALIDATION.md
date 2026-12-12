# 09 — Akurasi dan Validasi

## 1. Apa arti "akurat 95% / 99%" di proyek ini
Tiga hal berbeda, dengan target dan cara ukur berbeda:
| Tingkat | Pertanyaan | Target | Cara membuktikan |
|---|---|---|---|
| **A. Ketepatan hitung** | Apakah program menghitung rumus tanpa salah? | **100%** (deterministik; bukan persentase statistik). Toleransi 0,000001 rupiah | Oracle eksak + test emas SQL + 5.000 kasus acak |
| **B. Konsistensi aliran biaya** | Apakah setiap rupiah biaya tercatat sekali? | Selisih **0**: `resource_total = allocated_total + unallocated_total`; `allocated_total = absorbed_total + unused_total` | `period_reconciliation`, invarian di oracle & `tools/verify_fx02.py` |
| **C. Kedekatan dengan kenyataan** | Apakah HPP mendekati biaya sebenarnya? | ≥ **95%** menu dalam ±5% dari hasil Excel/audit klien (target 99% dalam ±1%) | Validasi FX-02 dan UAT (§4) |
Rumus bisa dibuat tepat (A, B). Tingkat C bergantung pada **data**: volume, kapasitas, pemakaian driver per menu, susut, dan harga bahan. Tidak ada rumus yang bisa menjamin 99% bila datanya perkiraan kasar; aplikasi mengukur dan menampakkan kualitas data (§3) agar pemilik tahu seberapa jauh bisa dipercaya.

## 2. Pembuktian A dan B (perintah)
```bash
python3 tools/test_reference.py          # 8 tes: angka hitung tangan + 5.000 kasus acak, invarian eksak
python3 tools/gen_golden.py              # regenerasi data emas; git diff harus kosong
supabase start && supabase db reset      # terapkan migrasi
psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/golden_abc.sql
# harus mencetak: ALL GOLDEN TESTS PASSED  (transaksi di-rollback; DB bersih)
```
Invarian yang diuji acak (semua dengan pecahan eksak, selisih 0): total sumber daya = total pool; terserap + menganggur = pool; biaya yang dipikul seluruh unit = biaya terserap; HPP×yield = biaya batch; menggandakan biaya sumber daya menggandakan biaya aktivitas tanpa mengubah bahan; definisi margin; ekuivalensi markup–margin; pembulatan kelipatan step dan tidak di bawah harga mentah.

## 3. Indikator kualitas data (tampilkan di Laporan)
- **Utilisasi kapasitas** per aktivitas = consumed ÷ capacity. Peringatan bila < 60% (kapasitas terlalu besar) atau > 100% (kapasitas salah).
- **Biaya menganggur** (% dari pool). Peringatan bila > 20%.
- **Kelengkapan**: persen menu yang punya resep, pemakaian driver, dan volume.
- **Usia harga bahan**: peringatan bila harga bahan utama > 30 hari belum diperbarui.
- **Perbandingan ABC vs bagi rata** (contoh docs 02 §6) untuk menunjukkan nilai tambah metode.

## 4. Validasi tingkat C — dengan atau tanpa Excel klien
File Excel klien **tidak wajib**. Fungsinya hanya sebagai bukti independen; bukti yang sama dapat dibuat dengan **template** di `docs/templates/` (Excel berumus yang mengimplementasikan docs 02 sendiri, sudah dicocokkan dengan oracle pada kedua mode, selisih maksimum 4e‑11).

### 4.1 Hierarki sumber kebenaran (dari terkuat)
1. **Excel/catatan klien yang sudah ada** (jika ada) → pembanding tambahan.
2. **Hitung tangan yang disetujui pemilik**: isi template dengan data klien (3–5 menu), periksa tiap langkah bersama pemilik. Hasil yang ia setujui = **FX‑02**.
3. **Bukti fisik untuk tiap angka masukan**: nota (harga bahan), timbangan (takaran), stopwatch ±10 gelas per menu (menit), hitungan shot, tagihan PLN, slip gaji, kontrak sewa. Tulis di kolom "bukti".
4. **Backtest 1–3 bulan**: bandingkan Σ(volume × HPP) + biaya menganggur + bahan terpakai dengan biaya sebenarnya di catatan kas/nota. Selisih ≤ 5% (ideal ≤ 1–2%).
5. **Uji kewajaran** (kasar, hanya menangkap kesalahan besar; bukan bukti akurasi).

### 4.2 Alur kerja
1. Wawancara klien memakai template (urutan di sheet Petunjuk). Sheet `Rekonsiliasi` harus **SEIMBANG** dan semua status `OK` sebelum angka dipakai.
2. `python3 tools/import_template.py file_terisi.xlsx --json fx02.json` → oracle menghitung dari data yang sama.
3. Masukkan data yang sama ke aplikasi; tempel HPP per unit aplikasi ke sheet `Validasi` kolom C.
4. Kriteria penerimaan: **≥ 95% menu COCOK/DEKAT (≤ Rp1 atau ≤ 1%)**, ideal ≥ 99%; semua menu yang BEDA punya penjelasan tertulis; pemilik menyetujui (kolom G).
5. Catat versi rumus (`formula_version`) dan tanggal validasi.

### 4.3 Jika klien tidak punya catatan sama sekali
Rumus tetap tepat, tetapi angka masukan adalah tebakan. Karena itu: (a) mulai dari data minimum yang wajib; (b) tandai angka estimasi dan tampilkan indikator kualitas data (§3); (c) jalankan **pilot 2–4 minggu** (catat volume harian, ukur waktu dengan stopwatch); (d) perbarui data, hitung ulang; (e) sampaikan ke klien bahwa hasil awal berupa **estimasi** yang makin akurat seiring data masuk.

### 4.4 Studi waktu singkat
Ukur menit persiapan/pembuatan dan shot per menu pada ±10 gelas, ambil rata-rata; jangan menebak. Pemakaian driver per menu adalah sumber galat terbesar.

## 5. Status verifikasi saat ini (jujur)
| Bukti | Status |
|---|---|
| Oracle eksak: angka hitung tangan (8 tes) dan 5.000 kasus acak | **Sudah dijalankan, lulus** (`tools/test_reference.py`) |
| Dokumen ↔ oracle ↔ data emas konsisten | Dibuat dari sumber yang sama (`gen_golden.py`, `git diff --exit-code` hijau di CI) |
| SQL dijalankan di Supabase Postgres nyata (CI `engine`) | **Sudah dijalankan, lulus** (`golden_abc.sql`, `rls_test.sql`, `data_entry_test.sql`, `migration_0006_upgrade_test.sql`, `expenses_test.sql`, `demo_oct_nov_2026_test.sql`, `migration_0007_0008_upgrade_test.sql`, dan `unified_seed_and_copy_test.sql` hijau di CI Supabase CLI v2 + Postgres 15.8) |
| Dart/Flutter (FASE 1–7) | **Lulus** (`flutter analyze` 0 isu; 180 test lulus termasuk paritas `PricingMath`, presisi decoder JSONB `postgrest`, alur snapshot immutable + revisi, manajemen pengeluaran operasional + sinkronisasi ABC + penguncian `resource_costs` + workspace switcher/demo guard, grafik `fl_chart`, dan validasi PDF + round-trip decoding Excel `.xlsx` termasuk sheet `Pengeluaran`) |
| Generator data demo Okt–Nov 2026 (`tools/gen_demo_oct_nov_2026.py`) | **Lulus deterministik** (`git diff --exit-code` hijau; 39 tx Okt = `Rp80.651.000` / ABC `Rp19.200.000`, 40 tx Nov = `Rp90.300.500` / ABC `Rp20.270.000`, `sync_gap = 0`, 17 snapshot via `save_calculation()`). *Seluruhnya simulasi `[SIMULASI DEMO]`, bukan data nyata FX-02.* |
| Template Excel (`docs/templates`) lawan oracle, mode capacity dan absorb_all | **Sudah dijalankan, lulus** (selisih maks 4e‑11); 4 kasus data tidak lengkap ditandai dengan benar |
| Importer template → oracle (`tools/import_template.py`) & alat verifikasi 3 tingkat (`tools/verify_fx02.py`) | **Sudah diuji & lulus self-test alat (FX-01)** termasuk eksekusi SQL Tingkat 1 terhadap Supabase Postgres di CI — *bukan* data nyata FX-02 |
| Validasi lapangan dengan data nyata Allamanda Kopi Bintaro (FX‑02) | **Belum — menunggu pengumpulan data nyata lapangan** (protokol siap di `docs/11-FX02-VALIDATION-PROTOCOL.md`; tidak ada data bisnis fiktif dibuat) |
**Gerbang Go/No‑Go**: Regresi `US-501` (`ALL GOLDEN TESTS PASSED` di CI Supabase) dipertahankan hijau di setiap branch. Penerimaan akhir (pemakaian sungguhan) memerlukan FX‑02 nyata yang diverifikasi terpisah menurut 3 tingkat toleransi (`D-21`). Bila SQL gagal, perbaiki SQL (oracle dan angka emas jangan diubah tanpa alasan tertulis).

## 6. Batas dan asumsi yang diketahui
- Biaya tenaga kerja dikategorikan per **aktivitas** (`labor`/`overhead`), bukan per rupiah. Aktivitas bercampur dikelompokkan pada jenis dominan.
- Pemakaian driver per menu adalah **estimasi** → sumber galat terbesar; ukur, jangan tebak.
- Harga bahan memakai **harga pembelian terakhir** (riwayat tersimpan); rata-rata tertimbang adalah opsi masa depan (docs 08 D-08).
- Susut (`waste_pct`) adalah estimasi pengguna.
- Pembulatan: dalam 1e‑6 dari kelipatan step dianggap kelipatan itu.
