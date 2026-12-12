# 12 — Rencana Implementasi FASE 6 (Revisi v2 — Diselaraskan Arahan Pemilik Proyek)

> **Status dokumen:** Arahan perencanaan (`P6-01`–`P6-07`) disetujui — **Menunggu persetujuan eksplisit pemilik proyek untuk memulai implementasi FASE 6.**
> **Tanggal finalisasi GATE 5 & pembaruan rencana:** 2026-12-02
> **Baseline GATE 5 resmi:** Annotated tag `gate-5` pada `main` commit `a7995fa` (tag object `a9b4cbc`, pushed ke `origin`, CI Run #21 GREEN)
> **Sumber kebenaran rumus:** `docs/02-CALCULATION-SPEC.md` (`formula_version = 1`) & `supabase/migrations/0001_init.sql`
> **Aturan kerja:** `AGENTS.md`

---

## 1. Ringkasan Tujuan FASE 6

FASE 5 telah menyelesaikan siklus **hitung HPP (`US-502`)**, **rekonsiliasi biaya periode (`US-503`)**, dan **perangkat validasi tiga tingkat (`US-504`)**. FASE 6 melengkapi siklus pemakaian hasil HPP bagi pemilik dan pengelola **Allamanda Kopi Bintaro** agar angka HPP langsung berguna untuk pengambilan keputusan harga dan pelaporan berkala:

1. **US-601 — Rekomendasi Harga Jual:** menentukan harga jual menggunakan metode **markup** maupun **target profit margin**, lengkap dengan slider interaktif, pembulatan sesuai `workspaces.rounding_step`, serta tampilan laba per unit dan margin aktual.
2. **US-602 — Penyimpanan & Riwayat HPP Immutable:** menyimpan snapshot perhitungan HPP + rekomendasi harga jual melalui RPC server-side `public.save_calculation(...)` sehingga perubahan harga bahan atau resep di masa depan tidak pernah mengubah riwayat lama.
3. **US-603 — Laporan Komposisi Biaya & Tren Bulanan:** menampilkan visualisasi komposisi biaya (bahan baku, tenaga kerja, overhead) dan tren HPP bulanan berbasis snapshot immutable menggunakan `fl_chart` pada Tab 5 (`Laporan`).
4. **US-604 — Ekspor PDF & Excel:** menghasilkan dokumen **Laporan Periode** dan **Lembar Rincian Satu Snapshot HPP** dalam format PDF dan Excel (`.xlsx`) yang konsisten dengan tampilan aplikasi serta berfungsi pada Android dan Chrome (Web).

**Batas Ruang Lingkup (Scope Guard — `AGENTS.md` §3.7):**
FASE 6 **tidak** mencakup POS, transaksi penjualan, pelanggan, penggajian, pembukuan akuntansi lengkap, pembayaran digital, stok real-time, `US-203` (Dashboard beranda), maupun `US-408` (Salin dari bulan lalu).

---

## 2. Baseline dan Kondisi GATE 5 (Terfinalisasi & Terverifikasi)

| Aspek | Kondisi Terverifikasi | Bukti |
|---|---|---|
| **Keputusan GATE 5** | **`PASS WITH DEFERRED BUSINESS VALIDATION`** | Disetujui pemilik proyek |
| **Annotated Tag `gate-5`** | **Terpasang & didorong ke `origin`** pada commit **`a7995fa695d97db22d127bff0c02d6bb031f2775`** (`a7995fa`, tag object `a9b4cbc`) | `git show gate-5 --no-patch` & `git ls-remote --tags origin gate-5` |
| **Dokumen Rencana FASE 6** | Diamankan dalam **commit dokumentasi terpisah** di atas `a7995fa` (terpisah dari baseline tag `gate-5`) | Sesuai keputusan `P6-01` |
| **Folder sementara `web/`** | **Dipertahankan untracked** untuk preview Chrome aktif (`http://localhost:8088`), tidak di-commit dan tidak dihapus | Sesuai keputusan `P6-01` |
| **GitHub Actions CI — Run #19 (`6708171`)** | **Success (`3m 11s`)** — `test` Success (`1m 21s`), `engine` Success (`3m 9s`), 0 gagal/dilewati | https://github.com/usamah25/HPP-Allamanda-CoffeShop/actions/runs/46805530135 |
| **GitHub Actions CI — Run #21 (`a7995fa`, target `gate-5`)** | **Success (`3m 37s`)** — `test`: `No issues found!`, **`128 tests passed`**; `engine`: `test_reference.py` 8/8 OK, `test_verify_fx02.py` 5/5 OK, `gen_golden.py` diff 0, `golden_abc.sql` PASSED, `rls_test.sql` PASSED, `data_entry_test.sql` PASSED, self-test FX-01 PASSED | https://github.com/usamah25/HPP-Allamanda-CoffeShop/actions/runs/46831506391 |
| **Verifikasi lokal pada `a7995fa`** | `flutter analyze` `No issues found!`; `flutter test` **128/128 passed**; `test_reference.py` **8/8 OK**; `test_verify_fx02.py` **5/5 OK** | Dijalankan non-destruktif 2026-12-02 |
| **Berkas beku (`0001`, `0002`, `golden_abc.sql`, `fx01.json`, `abc_reference.py`, `fixtures.py`)** | **0 byte berubah** (`git diff gate-4..gate-5` kosong) | 5 migrasi (`0001`–`0005`), 0 migrasi baru di FASE 5 |

**Status Terpisah Validasi FX-02 (`US-504` / `D-21`):**
1. **Kesiapan alat validasi:** **SIAP** (`tools/verify_fx02.py`, `tools/test_verify_fx02.py` 5/5 OK, `docs/11-FX02-VALIDATION-PROTOCOL.md`).
2. **Kelulusan pengujian mesin:** **LULUS** (Tingkat 1 oracle ↔ PostgreSQL `≤ Rp0,000001` dan kedua identitas konservasi `id1=True, id2=True` lulus pada self-test FX-01 di CI Run #19 & #21).
3. **Validasi bisnis menggunakan data nyata Allamanda Kopi Bintaro:** **BELUM / DITUNDA — MENUNGGU DATA NYATA LAPANGAN** (tidak ada data bisnis fiktif dibuat; `Q-21` dan toleransi Tingkat 3 tetap berstatus `ASUMSI`).

---

## 3. Status Setiap User Story

| Fase / US | Ringkasan | Status Saat Ini | Target di FASE 6 |
|---|---|---|---|
| **FASE 0–4** (`US-103`, `US-201..202`, `US-301..303`, `US-401..407`) | Setup, Auth, Workspace, Bahan, Harga History, Menu, Resep, Aktivitas, Biaya & Alokasi 100%, Kapasitas, Pemakaian, Volume, Readiness, Seed FX-01 | **Selesai** (`gate-4`) | Dipakai ulang tanpa regresi |
| **US-203 & US-408** | Dashboard ringkasan beranda & Salin dari bulan lalu | **Ditunda** | Tetap ditunda (di luar cakupan FASE 6) |
| **US-501** | Mesin ABC SQL + golden test | **Lulus (GATE 4) & Regresi CI Aktif** | Tetap menjadi gerbang regresi CI di setiap branch FASE 6 |
| **US-502** | Hitung HPP via `rpc('hpp_calculate')` | **Selesai (`gate-5`)** | Ditambah tombol aksi menuju `US-601` (Harga Jual) |
| **US-503** | Laporan rekonsiliasi periode (`period_reconciliation`) | **Selesai (`gate-5`)** | Tetap aktif sebagai sub-tab pertama di Tab 5 `/laporan` |
| **US-504** | Perangkat & protokol validasi FX-02 | **Alat Siap · Data Nyata Menunggu** | Tetap terpisah; dieksekusi kapan pun data nyata tersedia |
| **US-601** | Rekomendasi harga jual (Markup & Profit Margin, slider, rounding) | **Direncanakan** | **Tahap 6.1** |
| **US-602** | Simpan & lihat riwayat HPP immutable via `rpc('save_calculation')` | **Direncanakan** | **Tahap 6.2** |
| **US-603** | Laporan komposisi biaya & tren HPP bulanan (`fl_chart`) | **Direncanakan** | **Tahap 6.3** |
| **US-604** | Ekspor PDF & Excel (Laporan Periode + Rincian 1 Snapshot) | **Direncanakan** | **Tahap 6.4** |

---

## 4. Analisis Kebutuhan Bisnis

### 4.1 Perbedaan Tegas Markup vs Profit Margin (`docs/02-CALCULATION-SPEC.md` §2)
- **Markup ($m \ge 0$):**
  $$\text{Harga Mentah} = \text{HPP} \times \left(1 + \frac{m}{100}\right)$$
  Contoh FX-01 (`HPP = Rp12.405`, markup `80%`): `Rp12.405 × 1,80 = Rp22.329` (laba `Rp9.924`, margin aktual `44,4%`).
- **Target Profit Margin ($0 \le g < 100$):**
  $$\text{Harga Mentah} = \frac{\text{HPP}}{1 - \frac{g}{100}}$$
  Contoh FX-01 (`HPP = Rp12.405`, margin `55%`): `Rp12.405 ÷ 0,45 = Rp27.566,67` → `Rp27.567` (step `1`) atau `Rp28.000` (step `500`), laba aktual `Rp15.595`, margin aktual `55,7%`.
- **Ekuivalensi:** Margin `20%` setara Markup `25%` (`Rp20.000 → Rp25.000`), bukan Markup `20%` (`Rp24.000`). Margin `≥ 100%` **wajib ditolak**.
- **Pembulatan (`D-06`, `D-10`, `0001_init.sql:13,380`):**
  $$\text{Harga Disarankan} = \left\lceil \operatorname{round}\!\left(\frac{\text{Harga Mentah}}{\text{step}},\, 6\right) \right\rceil \times \text{step}$$
  Nilai default `rounding_step` mengikuti spesifikasi & skema yang sudah ada: **`1`** (`workspaces.rounding_step integer not null default 1 check (rounding_step >= 1)` di `0001_init.sql:13`, `docs/02` §4, `docs/08 D-06`). Pilihan cepat di UI (`1`, `100`, `500`, `1.000`) mengikuti `docs/08 D-06`, tanpa mengarang angka default baru.

### 4.2 Keutuhan Audit Riwayat & Revisi (`D-02`, `D-13`, `D-16`, `P6-06`)
- Setiap penyimpanan menciptakan **baris snapshot baru yang immutable** pada `public.calculations`.
- **Revisi dalam periode yang sama diizinkan (`P6-06`):** jika harga bahan atau resep berubah di pertengahan bulan, pengguna dapat menyimpan snapshot revisi baru untuk `(menu, periode)` yang sama tanpa menimpa revisi sebelumnya.
- **Konfirmasi simpan identik (`P6-06`):** apabila snapshot terakhir pada `(menu, periode)` yang sama memiliki nilai `unit_cost`, `pricing_method`, `pricing_percent`, dan `suggested_price` yang identik, UI menampilkan dialog konfirmasi sebelum memanggil `save_calculation`.
- Mengubah harga bahan, resep, menonaktifkan menu (`is_active = false`), atau mengarsipkan bahan (`is_archived = true`) di masa depan tidak pernah mengubah snapshot historis.

### 4.3 Kejujuran Data Laporan & Status Pertanyaan Bisnis (`D-14`, `D-18`, `P6-07`)
- Laporan komposisi, tren, dan ekspor **hanya membaca data nyata/snapshot tersimpan di workspace**, tidak pernah memakai angka dummy sebagai laporan bisnis.
- Data contoh FX-01 atau masukan `is_estimate = true` tetap diberi label eksplisit (`Estimasi` / `Data contoh`) pada layar laporan maupun header PDF/Excel.
- **`Q-06`, `Q-07`, dan `Q-21` tidak diubah/dikarang (`P6-07`):** seluruhnya tetap berstatus `ASUMSI` pada `docs/08-DECISIONS-AND-OPEN-QUESTIONS.md` hingga informasi bisnis nyata Allamanda Kopi Bintaro tersedia.

---

## 5. Analisis Teknis & Pemanfaatan Kode Eksisting

### 5.1 Komponen Eksisting yang Digunakan Kembali
- **Design System (`lib/core/theme/`, `lib/core/widgets/`):** `AppColors`, `AppTheme`, `AccentTitle`, `BracketCard`, `StatRing`, `StatusBadge`, `PrimaryButton`, `SecondaryButton`, `SectionMicroLabel`, `KeyValueLine`, `EditorialProgressBar`, `EditorialBackButton`, `AppLoadingView`, `AppEmptyView`, `AppErrorView`, `InlineErrorBanner`.
- **Format & Parsing Presisi (`lib/core/formatters/`):** `CurrencyFormatter`, `IndonesianNumberParser`.
- **Kontrak JSONB Display-Only (`lib/core/json/display_decimal.dart`):** `parseDisplayDecimal`, `parseOptionalDisplayDecimal`.
- **Periode & Auth (`lib/core/period/`, `lib/features/auth/`):** `selectedPeriodProvider`, `PeriodSelectorBar`, `formatPeriodIndonesian`, `formatPeriodSql`, `activeWorkspaceProvider` (`Workspace.role`, `Workspace.roundingStep`, `Workspace.capacityMode`).
- **Fitur FASE 5:** `HppCalculationScreen`, `hppCalculationProvider`, `HppResult`, `PeriodReconciliationScreen`, `periodReconciliationProvider`, `dataReadinessProvider`, `productsProvider`.

### 5.2 Struktur Direktori Fitur FASE 6
```text
lib/features/
  pricing/                        # US-601
    domain/
      pricing_models.dart         # PricingMethod ('markup' | 'margin'), PriceSuggestion
      pricing_math.dart           # Exact Decimal mirror of public.price_suggest (slider preview ONLY)
    data/
      pricing_repository.dart     # rpc('price_suggest') verification
    presentation/
      pricing_providers.dart
      pricing_screen.dart         # /hitung/harga (Layar 9 acuan HTML)
  history/                        # US-602
    domain/
      calculation_history_models.dart  # CalculationRecord, CalculationSnapshot (immutable)
    data/
      calculation_history_repository.dart  # rpc('save_calculation') + SELECT calculations
    presentation/
      history_providers.dart
      calculation_history_tab.dart         # Sub-tab Riwayat pada Tab 5 /laporan
      calculation_detail_screen.dart       # /laporan/riwayat/:id
  reports/                        # US-603 & US-604
    domain/
      report_models.dart          # CostCompositionSummary, MonthlyTrendPoint, PeriodReportBundle
      report_aggregator.dart      # Pure Decimal aggregation over immutable CalculationRecord lists
    data/
      pdf_report_builder.dart     # Pure Dart PDF bytes (Laporan Periode & Rincian 1 Snapshot)
      excel_report_builder.dart   # Pure Dart XLSX bytes via excel.encode() (Laporan Periode & 1 Snapshot)
      report_file_exporter.dart   # Conditional adapter (Android printing/share_plus vs Chrome printing/package:web Blob)
    presentation/
      report_providers.dart
      reports_hub_screen.dart     # Tab 5 /laporan switcher: Rekonsiliasi | Riwayat | Analisis & Ekspor
      cost_trends_tab.dart        # fl_chart composition + monthly trend + export buttons
```

### 5.3 Verifikasi Kontrak Role `admin` & `rounding_step` (`P6-03`)
Verifikasi langsung pada skema database dan kode Flutter eksisting membuktikan:
1. **Keberadaan peran `admin` sudah resmi di database dan aplikasi (bukan peran baru):**
   - `supabase/migrations/0001_init.sql:4`: `create type public.member_role as enum ('owner','admin');`
   - `supabase/migrations/0001_init.sql:21`: `role public.member_role not null default 'admin'`
   - `lib/features/auth/domain/auth_models.dart:24–39`: `enum WorkspaceRole { owner('owner', 'Pemilik'), admin('admin', 'Admin') }`
   - Pola tampilan berbasis peran ini sudah aktif di produksi pada `DataReadinessScreen` (`lib/features/readiness/presentation/data_readiness_screen.dart:161`: `final isOwner = workspace?.role == WorkspaceRole.owner;`) dan teruji otomatis pada `test/features/readiness/presentation/data_readiness_screen_test.dart:315`.
2. **Kontrak pembaruan `workspaces.rounding_step` sudah ditetapkan oleh RLS `0001_init.sql` (tidak ada policy baru):**
   - `supabase/migrations/0001_init.sql:439–441`: policy `workspaces_update` hanya mengizinkan `UPDATE` pada `public.workspaces` untuk anggota dengan `m.role = 'owner'`.
   - `supabase/migrations/0001_init.sql:401`: `public.save_calculation` membaca `rounding_step` langsung dari `public.workspaces` (tidak menerima parameter `p_step`).
3. **Desain FASE 6 mematuhi kontrak eksisting tanpa menambah role atau policy baru:**
   - Peran **`owner`**: dapat mengubah `workspaces.rounding_step` (melalui metode baru `WorkspaceRepository.updateRoundingStep`, pola identik dengan `updateCapacityMode`) menggunakan default sistem `1` dan pilihan `1` / `100` / `500` / `1.000` (`D-06`), sehingga pratinjau slider selalu cocok 100% dengan nilai yang disimpan `save_calculation`.
   - Peran **`admin`**: dapat membuka layar Harga Jual, menjalankan simulasi slider, dan memanggil `save_calculation`, sementara `rounding_step` ditampilkan baca-saja mengikuti nilai workspace yang ditetapkan `owner`.

### 5.4 Penyelarasan Kontrak Presisi (`D-02`, `D-20`)
1. `PricingMath.suggest(...)` memakai **`Decimal` penuh** (nol `double` pada aritmetika uang) dan diuji paritas 0-selisih melawan 7 test vector `price_suggest` + 2 kasus error `golden_abc.sql`.
2. `save_calculation` **hanya** menerima `(p_product, p_period, p_method, p_percent)`; klien tidak pernah mengirim nilai HPP maupun harga jual.
3. Pembacaan `SELECT` dari `calculations` melewati decoder JSON PostgREST (`double` untuk pecahan), sehingga diparsing lewat `parseDisplayDecimal` dan diperlakukan **khusus tampilan, grafik, dan ekspor** sesuai `D-20`.

---

## 6. Analisis Database & Pembuktian Kebutuhan Migrasi `0006` (`P6-02`)

### 6.1 Bukti Audit Skema `0001`–`0005` pada `public.calculations`
Pemeriksaan menyeluruh atas seluruh migrasi `supabase/migrations/0001_init.sql` sampai `0005_seed_demo_data.sql` membuktikan tepat dua celah teknis berikut:

| Kebutuhan Teknis | Bukti Fakta pada `0001`–`0005` | Dampak Jika Tidak Ditambah di `0006` |
|---|---|---|
| **1. Indeks query filter periode & tren per menu (`US-602`, `US-603`)** | Pada `0001_init.sql:240`, `public.calculations` hanya memiliki **1 indeks**: `(workspace_id, calculated_at desc)`. Tidak ada indeks yang menyertakan kolom `period` maupun `product_id` di migrasi `0001`–`0005`. | Query laporan per periode (`WHERE workspace_id = $1 AND period = $2 ORDER BY calculated_at DESC`) dan tren per menu (`WHERE workspace_id = $1 AND product_id = $2 ORDER BY period ASC, calculated_at DESC`) harus memindai seluruh baris riwayat workspace. |
| **2. Proteksi anti-`DELETE` lapis trigger (`US-602`, paritas dengan `0003`)** | Pada `0001_init.sql:231–234`, `public.calculations` hanya memiliki trigger `BEFORE UPDATE` (`trg_calc_immutable`). Tidak ada trigger `BEFORE DELETE` di `0001`–`0005` (berbeda dengan `ingredient_price_history` yang sudah memiliki **keduanya**: `trg_price_history_no_update` dan `trg_price_history_no_delete` di `0003_catalog_and_recipe_hardening.sql:96–112`). | Penghapusan dari klien `authenticated` sudah diblokir RLS (`calc_select` only), tetapi `DELETE` oleh role berhak tinggi (`service_role`/superuser/skrip admin tak sengaja) masih dapat menghapus baris riwayat secara senyap. |

### 6.2 Rancangan Migrasi Aditif `0006_phase6_history_hardening.sql` (Opsi B — Disetujui `P6-02`)
**Migrasi ini BELUM dibuat saat ini** (baru akan dibuat pada Tahap 6.0 setelah izin mulai implementasi). Tidak satu pun baris pada `0001`–`0005` diubah.

1. **Dua indeks aditif (`CREATE INDEX IF NOT EXISTS`):**
   - `idx_calculations_ws_period_calc_at` pada `public.calculations (workspace_id, period desc, calculated_at desc)` — melayani daftar Riwayat & Laporan Periode (`US-602`, `US-603`, `US-604`).
   - `idx_calculations_ws_product_period` pada `public.calculations (workspace_id, product_id, period asc, calculated_at desc)` — melayani query Tren HPP Bulanan per menu & deteksi snapshot terakhir (`US-602`, `US-603`).
2. **Trigger `BEFORE DELETE` (`trg_calc_no_delete`) — pola identik `0003`:**
   - Fungsi `public.forbid_calculation_delete()` (`language plpgsql set search_path = public, pg_temp`): memblokir `DELETE` (`raise exception 'Riwayat perhitungan tidak boleh dihapus'`) selama parent workspace masih ada (`exists (select 1 from public.workspaces w where w.id = old.workspace_id)`), namun tetap mengizinkan `ON DELETE CASCADE` bila seluruh workspace dihapus.
3. **Tidak ada tabel baru, tidak ada perubahan kolom, tidak ada perubahan policy RLS eksisting, dan tidak ada constraint `UNIQUE (workspace_id, product_id, period)`** (agar revisi dalam periode yang sama tetap didukung sesuai `P6-06`).
4. **Strategi Rollback:** sepenuhnya non-destruktif (`DROP TRIGGER IF EXISTS trg_calc_no_delete ON public.calculations; DROP FUNCTION IF EXISTS public.forbid_calculation_delete(); DROP INDEX IF EXISTS ...;`) tanpa risiko kehilangan data.

---

## 7. Analisis Keamanan

| Aspek Keamanan | Mekanisme & Verifikasi |
|---|---|
| **Isolasi Workspace & RLS** | `calculations` tetap memakai policy `calc_select` (`is_member(workspace_id)`). Non-member & `anon` menerima 0 baris. |
| **Integritas Snapshot Server-Side** | Klien dilarang `INSERT`/`UPDATE`/`DELETE` langsung pada `calculations`. Satu-satunya jalur tulis adalah `rpc('save_calculation')` (`SECURITY DEFINER` + cek `auth.uid()` & `is_member(v_ws)`). |
| **Defense-in-Depth Immutability** | `trg_calc_immutable` (`BEFORE UPDATE`, `0001`) + `trg_calc_no_delete` (`BEFORE DELETE`, `0006`) mencegah modifikasi/penghapusan riwayat bahkan bila RLS dilewati. |
| **Hak Akses Peran (`owner` vs `admin`)** | Memakai enum `public.member_role` & policy `workspaces_update` yang sudah ada di `0001_init.sql` (tanpa menciptakan peran atau policy baru). |
| **Validasi Input** | Penolakan `p_percent < 0`, `margin >= 100%`, `p_step < 1`, periode bukan tanggal 1 di Dart dan PostgreSQL. |
| **Kerahasiaan Kunci & File Ekspor** | Nol `service_role` di kode/build/log; PDF & Excel dibangkitkan 100% lokal di memori perangkat dengan sanitasi nama file (`[^a-zA-Z0-9_-]`). |

---

## 8. Rancangan UI/UX (Menjaga Identitas Editorial v2)

Seluruh layar baru mempertahankan identitas visual v2 (`#FFFFFF`, font `Outfit`, `#F26A1B`, `#111111`, `BracketCard`, `StatRing`, baris hairline `#EBEBEB`, `EditorialBackButton`, bahasa Indonesia sederhana, navigasi bawah 5 tab tetap).

### 8.1 Pemetaan Halaman & Alur Navigasi
1. **Hitung HPP (`/hitung` — diperbarui minor):** menambah tombol utama `"Tentukan Harga Jual"` di bawah hasil HPP valid menuju `/hitung/harga`.
2. **Rekomendasi Harga Jual (`/hitung/harga`, `parentNavigatorKey: root` — baru, `US-601`):**
   - Single AppBar + `EditorialBackButton`, `BracketCard` berisi `StatRing` margin aktual + harga disarankan (`42px w300 #F26A1B`).
   - Toggle `Markup` / `Profit Margin`, slider interaktif + input persen manual, chip `rounding_step` (`Rp1` default sistem, `Rp100`, `Rp500`, `Rp1.000` — editable khusus `owner`, baca-saja untuk `admin`).
   - Baris `KeyValueLine`: HPP per unit, Harga mentah, Harga disarankan, Laba per unit, Margin aktual, Ekuivalensi markup ↔ margin.
   - Validasi `.ban.r` untuk margin `≥ 100%` atau persen `< 0%` + tombol `"Simpan ke Riwayat"` (`US-602`, terkunci saat submit + dialog konfirmasi bila angka identik dengan snapshot terakhir pada menu & periode sama sesuai `P6-06`).
3. **Tab 5 Laporan (`/laporan` — diperbarui modular):**
   - Strip pemilih 3 sub-tab di bawah judul: **`Rekonsiliasi`** (existing `US-503`) · **`Riwayat`** (`US-602`) · **`Analisis & Ekspor`** (`US-603` & `US-604`).
   - Sub-tab `Riwayat`: daftar snapshot immutable per periode/menu + label revisi jika terdapat > 1 simpanan pada bulan yang sama → ketuk baris menuju `/laporan/riwayat/:id`.
   - Sub-tab `Analisis & Ekspor`: grafik komposisi biaya HPP & tren HPP bulanan (`fl_chart`), filter menu/periode, indikator kualitas/estimasi data, dan tombol **`Ekspor Laporan Periode (PDF)`** & **`Ekspor Laporan Periode (Excel)`** (`P6-05`).
4. **Detail Snapshot Riwayat (`/laporan/riwayat/:id`, `parentNavigatorKey: root` — baru, `US-602` & `US-604`):**
   - Single AppBar + `EditorialBackButton`, badge `"Riwayat Permanen (Terkunci)"`, `BracketCard` HPP & harga jual tersimpan, baris `KeyValueLine` rincian bahan & aktivitas beku dari `snapshot`, tanggal simpan, mode tarif, `formula_version`, serta tombol **`Ekspor Rincian Snapshot (PDF)`** & **`Ekspor Rincian Snapshot (Excel)`** (`P6-05`).

### 8.2 State & Responsivitas (Android & Chrome)
- Menangani penuh: loading (`AppLoadingView`), kosong (`AppEmptyView` dengan CTA nyata, tombol ekspor nonaktif saat kosong), error (`AppErrorView`/`InlineErrorBanner`), tren 1-periode (tanpa crash sumbu X `fl_chart`), dan label `Estimasi` / `Data contoh`.
- Target sentuh `≥ 44 px`, `FittedBox` untuk angka besar, scrollable penuh tanpa overflow pada viewport Android (`360–412dp`) maupun Chrome Web.

---

## 9. Evaluasi Dependensi Package Berbasis Bukti (`P6-04`)

Seluruh metadata di bawah ini diverifikasi langsung dari live API **`https://pub.dev/api/packages/<nama>`** pada tanggal **2026-12-02** terhadap toolchain proyek yang terpasang saat ini: **Flutter `3.38.9` / Dart `3.10.8`** (`pubspec.yaml:22` `sdk: ^3.10.8`, `.github/workflows/ci.yml:15` `flutter-version: '3.38.9'`). **Belum ada paket yang ditambahkan ke `pubspec.yaml`.**

### 9.1 Evaluasi Khusus Paket Excel (`US-604` — Wajib `P6-04`)

| Kandidat Paket | Versi Tertinggi untuk Dart `3.10.8` | Rilis Terakhir | Lisensi | Constraint SDK & Dependensi Kunci | Android & Chrome Web | Kompatibilitas dg `pdf 3.12.0` + `fl_chart 1.3.2` | Keputusan Evaluasi |
|---|---|---|---|---|---|---|---|
| **`excel`** | **`4.0.6`** | `2024-08-20` (~2 thn lalu) | **MIT** | `sdk: >=3.0.0 <4.0.0`, `xml: >=5.0.0 <7.0.0`, `archive: ^3.6.1`, `equatable: ^2.0.0`, `collection: ^1.15.0` | **Ya** (hanya memakai `excel.encode()` murni Dart bytes; tidak memakai `excel.save()` bawaan) | **100% KOMPATIBEL** (`xml` cocok `<7.0.0`, `archive` cocok `<4.1.0`, `equatable` cocok `>=2.1.0 <4.0.0`) | **DIREKOMENDASIKAN (Utama)** selama toolchain tetap Dart `3.10.8` |
| **`excel_community` (`1.0.10`)** | `1.0.10` *(v2.6.2 konflik `xml`)* | `2026-05-01` (v1.x) / `2026-10-25` (v2.6.2) | **MIT** | v1.0.10: `sdk: >=3.6.0 <4.0.0`, `xml: ^6.6.1`, `archive: >=4.0.9 <=5.0.0`, `web: ^1.1.1`. *(v2.6.2: `xml >=7.0.0 <8.0.0`)* | **Ya** (memakai `package:web ^1.1.1`) | **v2.6.2 KONFLIK** (`xml >=7` vs `pdf 3.12.0` `xml <7`); **v1.0.10 kompatibel sempit** (terkunci tepat pada `archive == 4.0.9`) | **Alternatif Terverifikasi** bila ingin fork 2026 (dgn risiko pin sempit `archive 4.0.9`) |
| **`excel_ce`** | **Tidak ada** (`5.0.1` butuh `sdk >=3.12.0`) | `2026-09-18` | MIT | `sdk: >=3.12.0 <4.0.0`, `xml: ^7.0.1`, `archive: ^4.0.4`, `equatable: ^3.0.0` | Tidak dapat di-resolve pada Dart `3.10.8` | **TIDAK KOMPATIBEL** (SDK terlalu tinggi + konflik `xml`) | **DITOLAK** untuk Dart `3.10.8` |
| **`excel_plus`** | **Tidak ada** (`2.29.3` butuh `sdk ^3.11.4`) | `2026-11-12` | MIT | `sdk: ^3.11.4`, `xml: ^7.0.1`, `archive: ^4.5.1` | Tidak dapat di-resolve pada Dart `3.10.8` | **TIDAK KOMPATIBEL** (SDK terlalu tinggi + konflik `xml`/`archive`) | **DITOLAK** untuk Dart `3.10.8` |
| **`syncfusion_flutter_xlsio`** | — | Aktif | Komersial / Community terbatas | — | Ya | — | **DITOLAK** (bukan lisensi permisif bebas syarat komersial) |

**Kesimpulan & Rekomendasi `P6-04`:**
- **Rekomendasi Utama:** Gunakan **`excel ^4.0.6`** (MIT, sesuai `AGENTS.md` §4 & `docs/03-ARCHITECTURE.md` §2) karena **satu-satunya opsi yang sepenuhnya bebas konflik transitif** bersama `pdf 3.12.0` (`xml >=6.3.0 <7.0.0`, `archive >=3.4.0 <4.1.0`) dan `fl_chart 1.3.2` (`equatable >=2.1.0 <4.0.0`) pada Dart `3.10.8` / Flutter `3.38.9` tanpa mengunci `archive` pada satu patch tunggal.
- **Aturan Penggunaan Wajib:** Kode hanya boleh memanggil **`excel.encode()`** (murni Dart menghasilkan `List<int>`/`.xlsx` bytes, tanpa menyentuh helper `excel.save()` lama) dan menyalurkan bytes ke `ReportFileExporter` lintas platform.
- **Jalur Upgrade Masa Depan:** Jika di kemudian hari proyek menaikkan SDK ke Flutter `≥ 3.41.0` / Dart `≥ 3.12.0`, rantai `pdf 3.13.x` + `printing 5.15.x` + `excel_community 2.6.x` dapat ditingkatkan serentak karena seluruhnya menggunakan `xml >=7.0.0` dan `archive >=4.x`.

### 9.2 Evaluasi Paket FASE 6 Lainnya (Terverifikasi `pub.dev` untuk Flutter `3.38.9` / Dart `3.10.8`)

| Paket | Versi Kompatibel Dart `3.10.8` | Rilis | Lisensi | Constraint SDK & Dependensi | Peran & Catatan |
|---|---|---|---|---|---|
| **`fl_chart`** | `1.3.2` | `2026-11-27` | **MIT** | `sdk: >=3.6.2 <4.0.0`, `flutter: >=3.27.4`, `equatable: >=2.1.0 <4.0.0` | Grafik komposisi biaya & tren bulanan (`US-603`); sangat aktif, Android & Web penuh |
| **`pdf`** | `3.12.0` *(3.13.1 butuh Dart 3.12)* | `2026-03-15` | **Apache-2.0** | `sdk: >=2.19.0 <4.0.0`, `xml: >=6.3.0 <7.0.0`, `archive: >=3.4.0 <4.1.0` | Generator PDF murni Dart (`US-604`); gunakan aset font TTF lokal (`Outfit`) agar Unicode aman saat offline/test |
| **`printing`** | `5.14.3` *(5.15.1 butuh Flutter 3.41)* | `2026-03-15` | **Apache-2.0** | `sdk: >=3.3.0 <4.0.0`, `flutter: >=3.22.0`, `pdf: ^3.10.0`, `web: ^1.0.0` | Pratinjau, cetak, bagikan & unduh PDF native di Android dan Chrome Web (`pdf.js`) |
| **`share_plus`** | `13.3.1` | `2026-10-01` | **BSD-3-Clause** | `sdk: >=3.10.0 <4.0.0`, `flutter: >=3.38.1`, `web: ^1.1.1` | Membagikan file `.xlsx` di Android via `XFile.fromData` (tanpa izin `WRITE_EXTERNAL_STORAGE`) |
| **`web` *(sudah ada di `pubspec.lock` `1.1.1`)*** | `1.1.1` (transitif) | Aktif (Dart team) | **BSD-3-Clause** | Sudah terpasang | Unduh `.xlsx` via Blob anchor di Chrome Web (menghindari tambahan `file_saver` yang v0.7.0-nya butuh Flutter `≥ 3.44.0`) |

---

## 10. Urutan Implementasi

| Tahap | Branch | Cakupan | Gerbang CI |
|---|---|---|---|
| **6.0** | `phase6/foundation` | (a) Tambah `'phase6/**'` di `.github/workflows/ci.yml`; (b) Tambah migrasi aditif `0006_phase6_history_hardening.sql` (2 indeks `calculations` + `trg_calc_no_delete`, tanpa menyentuh `0001`–`0005`) + uji SQL pada `rls_test.sql`; (c) Tambah `WorkspaceRepository.updateRoundingStep(...)` (khusus `owner`) + unit test; (d) Tambah domain murni `PricingMath` (`Decimal`) + golden parity unit test. | `test` + `engine` GREEN → merge ke `main` |
| **6.1** | `phase6/pricing` | **US-601:** `PricingRepository` (`rpc('price_suggest')`), `PricingScreen` (`/hitung/harga`), CTA dari `HppCalculationScreen`, widget test lengkap (slider, Markup/Margin, default `rounding_step = 1`, peran `owner` vs `admin`, penolakan margin `≥ 100%`). | `test` + `engine` GREEN → merge ke `main` |
| **6.2** | `phase6/history` | **US-602:** `CalculationHistoryRepository` (`rpc('save_calculation')` + `SELECT calculations`), wiring tombol *"Simpan ke Riwayat"* (revisi periode sama diizinkan + konfirmasi simpan identik sesuai `P6-06`), sub-tab `Riwayat` pada Tab 5 `/laporan`, dan `CalculationDetailScreen` (`/laporan/riwayat/:id`). | `test` + `engine` GREEN → merge ke `main` |
| **6.3** | `phase6/reports` | **US-603:** `flutter pub add fl_chart`, `ReportAggregator` (`Decimal`), sub-tab `Analisis & Ekspor` pada Tab 5 `/laporan` (komposisi biaya + tren HPP bulanan dari snapshot immutable + state kosong/1-periode + label `Estimasi`). | `test` + `engine` GREEN → merge ke `main` |
| **6.4** | `phase6/export` | **US-604:** `flutter pub add pdf printing excel share_plus` (verifikasi solver Dart `3.10.8` menghasilkan `pdf 3.12.x`, `printing 5.14.x`, `excel 4.0.6`, `share_plus 13.3.x`), aset font Outfit TTF untuk PDF, `PdfReportBuilder` & `ExcelReportBuilder` (`excel.encode()`) untuk **Laporan Periode** dan **Lembar Rincian Satu Snapshot HPP** (`P6-05`), `ReportFileExporter` (Android + Chrome Web), serta unit test paritas isi dokumen. | `test` + `engine` GREEN → merge ke `main` |
| **6.5** | `phase6/integration` | Integration test E2E penuh (Bahan → Resep → Hitung HPP → Harga Jual → Simpan Riwayat → Revisi & Ubah Harga Bahan → Snapshot Lama Tetap → Laporan & Ekspor), preview visual Android/Chrome (0 overflow, 0 console error), pembaruan `docs/04`, `docs/08`, `docs/09`, dan Laporan Audit **GATE 6**. | `test` + `engine` GREEN → merge ke `main` → **Berhenti di GATE 6** |

---

## 11. Acceptance Criteria Terukur

### US-601 — Rekomendasi Harga Jual
- **AC-601.1:** Seluruh 7 test vector `price_suggest` di `golden_abc.sql` cocok **selisih `0`** pada `PricingMath` (Dart `Decimal`) maupun `rpc('price_suggest')`.
- **AC-601.2:** Margin `≥ 100%` dan persentase `< 0%` ditolak dengan pesan tepat (`"Margin harus di bawah 100 persen"` / `"Persentase tidak boleh negatif"`) dan menonaktifkan simpan.
- **AC-601.3:** `HPP = Rp0` atau `persen = 0%` tidak menyebabkan pembagian nol atau crash; margin aktual tampil `0%`.
- **AC-601.4:** Layar menampilkan HPP, harga saran, laba per unit, margin aktual, dan ekuivalensi markup ↔ margin.
- **AC-601.5:** Default `rounding_step` mengikuti nilai workspace (`1` dari `0001_init.sql`); `owner` dapat memperbarui `workspaces.rounding_step`, sedangkan `admin` melihat nilai workspace secara baca-saja sesuai kontrak RLS eksisting (`P6-03`).

### US-602 — Penyimpanan & Riwayat HPP Immutable
- **AC-602.1:** `saveCalculation` hanya mengirim `{p_product, p_period, p_method, p_percent}` ke `rpc('save_calculation')` tanpa mengirim angka biaya/harga dari klien.
- **AC-602.2:** Mengubah harga bahan atau resep setelah penyimpanan tidak mengubah `unit_cost`, `suggested_price`, maupun rincian pada snapshot lama di `/laporan/riwayat/:id`.
- **AC-602.3:** Revisi pada `(menu, periode)` yang sama tersimpan sebagai baris baru yang immutable tanpa menimpa revisi sebelumnya; percobaan menyimpan ulang hasil yang identik dengan snapshot terakhir memunculkan dialog konfirmasi (`P6-06`).
- **AC-602.4:** `INSERT`/`UPDATE`/`DELETE` langsung oleh klien `authenticated` ditolak RLS; `UPDATE` dan `DELETE` oleh role berhak tinggi ditolak trigger `trg_calc_immutable` (`0001`) dan `trg_calc_no_delete` (`0006`).
- **AC-602.5:** Non-member workspace lain dan `anon` menerima **0 baris** dan ditolak saat memanggil `save_calculation`.
- **AC-602.6:** Menu nonaktif (`is_active = false`) dan bahan terarsip (`is_archived = true`) tetap tampil utuh pada riwayat lama.

### US-603 — Laporan Komposisi Biaya & Tren Bulanan
- **AC-603.1:** `material_cost + labor_cost + overhead_cost == total_cost` (toleransi tampilan `Rp0,000001`) dan komposisi persentase sesuai angka detail.
- **AC-603.2:** Tren bulanan (`fl_chart`) hanya bersumber dari snapshot immutable `calculations`, terurut kronologis per periode, dan konsisten dengan detail riwayat.
- **AC-603.3:** Menangani 0 data (empty state informatif tanpa data dummy) dan 1 periode (single point tanpa crash).
- **AC-603.4:** Menampilkan penanda eksplisit bila data mengandung masukan `Estimasi` / `Data contoh`.

### US-604 — Ekspor PDF & Excel (`P6-05`)
- **AC-604.1:** Tersedia dua cakupan ekspor: **(1) Laporan Periode** (ringkasan riwayat HPP periode + komposisi biaya + ringkasan rekonsiliasi) dan **(2) Lembar Rincian Satu Snapshot HPP** (header snapshot, HPP, harga jual, komponen, rincian bahan & aktivitas beku).
- **AC-604.2:** Output PDF valid (`%PDF-`, > 0 byte) dengan format Rupiah (`Rp12.405`), tanggal Indonesia, identitas `Allamanda HPP`, dan status data (`Aktual`/`Estimasi`).
- **AC-604.3:** Output Excel (`.xlsx`) valid (header ZIP `PK`, dapat didekode ulang di unit test) dengan nilai numerik sel 100% konsisten terhadap data laporan aplikasi.
- **AC-604.4:** Berfungsi pada Android (share/print native) dan Chrome Web (print/unduh file) tanpa crash, serta menonaktifkan ekspor saat data kosong.
- **AC-604.5:** Nol regresi pada **128 test** baseline `gate-5` (`a7995fa`), `flutter analyze` `No issues found!`.

---

## 12. Rencana Unit Test

1. **`test/features/pricing/domain/pricing_math_test.dart`:** 7 golden vector `price_suggest`, batas `1e-6`, ekuivalensi markup↔margin, `unitCost == 0`, `percent == 0`, `percent < 0`, `margin >= 100%`, `step < 1`.
2. **`test/features/pricing/data/pricing_repository_test.dart`:** serialisasi `Decimal` string ke `rpc('price_suggest')` dan pemetaan `AppFailure`.
3. **`test/features/auth/data/workspace_repository_test.dart`:** penambahan uji `updateRoundingStep` (validasi `step >= 1`, error non-owner).
4. **`test/features/history/data/calculation_history_repository_test.dart`:** verifikasi payload `save_calculation` (4 parameter saja) dan mapping `CalculationRecord` + `snapshot` immutable.
5. **`test/features/reports/domain/report_aggregator_test.dart`:** konservasi komposisi = HPP, pemilihan revisi terbaru per `(menu, periode)` untuk tren, urutan kronologis, 0 & 1 periode.
6. **`test/features/reports/data/pdf_report_builder_test.dart` & `excel_report_builder_test.dart`:** validasi bytes `%PDF-` dan `.xlsx` (didekode ulang untuk memeriksa sheet & paritas angka) untuk Laporan Periode, Lembar Rincian 1 Snapshot, dan dataset multi-halaman (50 baris).

---

## 13. Rencana Integration & Widget Test

1. **`test/features/pricing/presentation/pricing_screen_test.dart`:** toggle `Markup`/`Margin`, slider, input manual, `rounding_step` untuk `owner` vs `admin`, error margin `≥ 100%`.
2. **`test/features/history/presentation/history_screens_test.dart`:** simpan snapshot → daftar Riwayat → `CalculationDetailScreen`, guard klik ganda, dialog konfirmasi simpan identik (`P6-06`).
3. **`test/features/reports/presentation/reports_hub_screen_test.dart`:** navigasi sub-tab Tab 5 (`Rekonsiliasi` ↔ `Riwayat` ↔ `Analisis & Ekspor`) tanpa merusak `period_reconciliation_screen_test.dart`, render `fl_chart` pada 0/1/3 periode, pemicu ekspor Laporan Periode & 1 Snapshot.
4. **`test/features/reports/integration/phase6_end_to_end_flow_test.dart`:** alur penuh Hitung HPP → Harga Jual → Simpan Riwayat → Revisi & Ubah Harga Bahan → Snapshot Lama Tetap → Analisis & Ekspor.

---

## 14. Rencana SQL Regression Test

Pada setiap branch `phase6/**` di CI (`engine`):
- Regresi penuh eksisting: `test_reference.py` (8/8), `test_verify_fx02.py` (5/5), `gen_golden.py` & `gen_demo_seed.py` (`git diff --exit-code`), `supabase db reset` (`0001`–`0006`), `golden_abc.sql`, `rls_test.sql`, `data_entry_test.sql`, serta `verify_fx02.py --self-test-fx01` + Postgres check.
- Tambahan uji di `rls_test.sql` (seluruhnya `ROLLBACK`):
  1. Verifikasi 2 indeks baru `0006` eksis pada `pg_indexes`.
  2. Verifikasi `trg_calc_no_delete` menolak `DELETE` oleh superuser selama workspace masih ada (`'Riwayat perhitungan tidak boleh dihapus'`), tetapi `DELETE FROM public.workspaces` tetap bersih via cascade.
  3. Verifikasi `save_calculation` setelah `owner` mengubah `workspaces.rounding_step` ke `500` menghasilkan `suggested_price = 28000` untuk FX-01 margin `55%`.
  4. Verifikasi 2 simpanan berturut-turut untuk `(prod_a, '2026-11-01')` menciptakan 2 baris immutable terpisah tanpa menimpa baris pertama.

---

## 15. Rencana Golden Test

- Berkas beku (`golden_abc.sql`, `fx01.json`, `abc_reference.py`, `fixtures.py`) **tidak diubah**.
- Paritas penuh `PricingMath` (Dart `Decimal`) diuji terhadap seluruh 7 kasus + 2 kasus error `price_suggest` di `golden_abc.sql` baris 98–118 & 165–176.

---

## 16. Rencana RLS Test

Memperluas `supabase/tests/rls_test.sql`:
- Mempertahankan seluruh pengujian `calculations` yang sudah hijau (isolasi workspace B, `anon`, blokir `INSERT`/`UPDATE`/`DELETE` langsung, `trg_calc_immutable`).
- Menambahkan anggota kedua berperan **`admin`** pada `ws_a`: memverifikasi `admin` dapat `SELECT calculations` & memanggil `save_calculation`, tetapi **`UPDATE public.workspaces SET rounding_step = 500`** oleh `admin` mengenai **0 baris** (hanya `owner` yang diizinkan sesuai `workspaces_update` di `0001_init.sql:439–441`).
- Memverifikasi `trg_calc_no_delete` pada `0006` memblokir `DELETE` bahkan saat RLS dilewati.

---

## 17. Risiko Teknis dan Mitigasi

| # | Risiko | Dampak | Mitigasi |
|---|---|---|---|
| **R-01** | `pdf 3.13.x`, `printing 5.15.x`, `excel_ce 5.x`, `excel_plus 2.x`, dan `file_saver 0.7.x` menuntut Dart `≥ 3.11/3.12` (di atas toolchain proyek `3.10.8`) | `flutter pub get` gagal jika memilih paket salah | Gunakan set kompatibel terverifikasi untuk Dart `3.10.8`: `fl_chart ^1.3.2`, `pdf ^3.12.0`, `printing ^5.14.3`, `excel ^4.0.6` (`encode()` saja), `share_plus ^13.3.1`, dan `package:web` untuk Blob download Chrome. |
| **R-02** | `excel 4.0.6` stagnan sejak Agt 2024 & `excel.save()` tidak modern untuk Web WASM | Crash jika memanggil `excel.save()` di Chrome | Larang pemanggilan `excel.save()`; bungkus `excel.encode()` di `ExcelReportBuilder` agar mudah ditukar ke `excel_community 2.6.x` begitu Flutter/Dart di-upgrade di masa depan. |
| **R-03** | Font standar PDF tidak mendukung simbol Unicode (`÷`, `×`, `—`, `−`) saat offline/test | Karakter hilang di PDF | Bundel `Outfit-Regular.ttf` & `Outfit-Medium.ttf` di `assets/fonts/` untuk `package:pdf` dan uji di `flutter test` tanpa jaringan. |
| **R-04** | Perbedaan ekspor file Android vs Chrome Web | Gagal simpan `.xlsx` di salah satu platform | Conditional import (`dart.library.io` vs `dart.library.js_interop`) pada `ReportFileExporter`; uji unit + preview Chrome + build Android. |
| **R-05** | Ketidaksinkronan `rounding_step` antara pratinjau slider dan `save_calculation` | Harga tersimpan beda dari pratinjau | `owner` memperbarui `workspaces.rounding_step` terlebih dulu; `admin` memakai `rounding_step` workspace baca-saja (`P6-03`). |
| **R-06** | Pertumbuhan riwayat besar memperlambat grafik/PDF | `TooManyPagesException` / lag | Indeks `0006`, pagination riwayat, filter periode default, `pw.MultiPage`. |
| **R-07** | Keterbatasan presisi JSONB → `double` (`D-20`) | Selisih mikro ~`1e-12` di Dart | Parsing via `parseDisplayDecimal` khusus tampilan/grafik/ekspor; simpan selalu lewat `save_calculation` (`NUMERIC`). |

---

## 18. Definition of Done (FASE 6)

1. Seluruh Acceptance Criteria `US-601`..`US-604` (§11) terpenuhi dan teruji otomatis.
2. `flutter analyze` → `No issues found!`; `flutter test` lulus 100% (nol regresi pada 128 test baseline `gate-5` + seluruh test baru FASE 6).
3. CI GitHub Actions (`test` & `engine`) GREEN pada setiap branch `phase6/**` dan pada `main`.
4. Nol perubahan pada migrasi `0001`–`0005` dan berkas beku.
5. Nol `double` pada aritmetika uang/harga jual; nol `service_role` di kode aplikasi.
6. Seluruh state UI & responsivitas Android/Chrome terverifikasi tanpa overflow maupun console error.
7. Dokumentasi diperbarui (`docs/04-DATABASE.md`, `docs/08-DECISIONS-AND-OPEN-QUESTIONS.md` tanpa mengarang jawaban bisnis, `docs/09-ACCURACY-AND-VALIDATION.md`).

---

## 19. Kriteria GATE 6

1. Seluruh `US-601`..`US-604` ter-merge ke `main` dengan CI `test` & `engine` hijau.
2. Terbukti: paritas 0-selisih `PricingMath` vs `price_suggest`, immutability snapshot (`UPDATE` & `DELETE` terblokir, data tetap saat harga bahan berubah), isolasi RLS `owner`/`admin`/non-member/`anon`, grafik dari snapshot nyata (bukan dummy), serta ekspor PDF & `.xlsx` (Laporan Periode + 1 Snapshot) konsisten pada Android & Chrome.
3. Berkas beku 0 diff dan working tree bersih dari perubahan kode yang belum diamankan.
4. Laporan audit GATE 6 disetujui sebelum FASE 7.

---

## 20. Log Keputusan Perencanaan (`P6-01`–`P6-07`) & Status Terbuka

| ID | Keputusan Pemilik Proyek | Status |
|---|---|---|
| **P6-01** | Annotated tag `gate-5` dipasang pada `a7995fa` (CI Run #21 GREEN); dokumen rencana FASE 6 di-commit terpisah di atas `gate-5`; folder `web/` dipertahankan untracked untuk preview Chrome. | **FINAL (Selesai dilaksanakan)** |
| **P6-02** | Memilih **Opsi B**: migrasi aditif `0006_phase6_history_hardening.sql` (2 indeks `calculations` + `trg_calc_no_delete`, bukti teknis pada §6.1), tanpa menyentuh `0001`–`0005`. | **DISETUJUI (Belum dibuat; menanti izin mulai implementasi)** |
| **P6-03** | `rounding_step` mengikuti kontrak eksisting: `member_role` (`owner`/`admin`) & `workspaces_update` (`0001_init.sql:4,439`) terverifikasi; `owner` dapat mengubah, `admin` baca-saja; default tetap `1` sesuai spesifikasi (`0001_init.sql:13`, `D-06`), tanpa role/policy baru. | **DISETUJUI & TERVERIFIKASI** |
| **P6-04** | Evaluasi paket Excel berbasis bukti Dart `3.10.8` / Flutter `3.38.9` terdokumentasi pada §9.1: **`excel ^4.0.6`** (`encode()` saja) direkomendasikan utama, **`excel_community ^1.0.10`** alternatif, `excel_ce` / `excel_plus` / `syncfusion` ditolak. | **TERDOKUMENTASI (Menunggu persetujuan pilihan paket & izin mulai implementasi)** |
| **P6-05** | Ekspor mencakup **Laporan Periode** dan **Lembar Rincian Satu Snapshot HPP** (PDF & `.xlsx`). | **DISETUJUI** |
| **P6-06** | Revisi snapshot dalam periode yang sama diizinkan (selalu baris baru immutable, revisi lama tidak tertimpa); dialog konfirmasi ditampilkan bila hasil yang hendak disimpan identik dengan snapshot terakhir. | **DISETUJUI** |
| **P6-07** | `Q-06`, `Q-07`, dan `Q-21` tidak diubah/dikarang; tetap berstatus `ASUMSI` menunggu data/jawaban bisnis nyata Allamanda Kopi Bintaro. | **DISETUJUI (Terbuka menunggu data bisnis nyata)** |
