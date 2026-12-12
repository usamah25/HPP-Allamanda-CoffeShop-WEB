# FASE 7 — Audit Arsitektur & Spesifikasi Teknis: Manajemen Pengeluaran Operasional + Data Demo Lengkap (Oktober–November 2026)

> **Status Dokumen**: `DRAFT PERENCANAAN — MENUNGGU PERSETUJUAN PEMILIK PROYEK`
> **Tanggal Audit**: 4 Desember 2026
> **Baseline Diverifikasi**: Branch `main`, commit `b8acc704dcff920be930f38ef8d917c41d40b524` (`b8acc70`, FASE 6 selesai & CI Run #35 GREEN)
> **Tag Terakhir**: `gate-5` pada `a7995fa695d97db22d127bff0c02d6bb031f2775` (**`gate-6` belum dibuat**)
> **Penting**: Dokumen ini adalah hasil audit & perencanaan teknis. **Belum ada** migrasi SQL baru, kode Flutter baru, ataupun baris data demo baru yang diimplementasikan.

---

## Ringkasan Keputusan Arsitektur Kunci

1. **Kelayakan Integrasi ABC**: Kebutuhan baru **dapat diintegrasikan secara aman** ke model ABC dua tahap yang ada **tanpa mengubah rumus inti `formula_version = 1`**, tanpa menyentuh migrasi beku `0001`–`0005` maupun `0006`, dan tanpa mengubah `golden_abc.sql` / `abc_reference.py`.
2. **Pemisahan Lapisan (Opsi A — Direkomendasikan)**: Pertahankan `public.resource_costs` + `public.resource_allocations` sebagai lapisan input **cost pool ABC Tahap 1 murni**. Tambahkan lapisan baru **Buku Pengeluaran Operasional** (`expense_categories`, `expenses`, `expense_category_default_allocations`, `recurring_expense_templates`) yang **hanya menyinkronkan** pengeluaran berklasifikasi `abc_labor` dan `abc_overhead` secara atomik (roll-up bulanan per kategori atau override per transaksi) ke `public.resource_costs`.
3. **Anti Hitung Ganda di Level Skema**:
   - Invoice pembelian bahan baku langsung & kemasan resep (`cup`, `lid`, `sedotan`, `botol`) diklasifikasikan sebagai `direct_material` — **tercatat di laporan pengeluaran kas, DILARANG masuk ke `resource_costs`** karena sudah dihitung per resep melalui `recipe_items × ingredients.purchase_price / purchase_qty_base`.
   - Biaya periode non-produksi (`period_expense`, mis. Wi-Fi pelanggan, promosi IG Ads, gaji admin non-produksi, biaya admin bank) dan pengeluaran tak terduga (`unexpected_expense`, mis. pipa bocor, servis darurat chiller) **tidak pernah masuk ke `resource_costs` maupun HPP**.
   - Baris `resource_costs` yang dikelola oleh modul pengeluaran ditandai `source_type = 'expense_ledger'` dan dilindungi trigger agar tidak bisa diubah/dihapus manual di luar RPC sinkronisasi — mencegah drift dan alokasi ganda.
4. **Penjagaan Scope (`AGENTS.md` §3 #7 & PRD §2.2)**: Fitur ini adalah **pencatatan pengeluaran single-entry & pengelompokan biaya terintegrasi ABC** — **bukan** sistem penggajian/HR (absensi, PPh 21, BPJS, slip gaji), **bukan** akuntansi double-entry (jurnal umum, neraca, buku besar kas/bank), **bukan** POS/pendapatan penjualan, dan **bukan** stok inventaris real-time.
5. **Data Demo Oktober–November 2026**: Dibangun melalui generator deterministik baru (`tools/gen_demo_oct_nov_2026.py` → migrasi aditif + RPC `seed_demo_oct_nov_2026`), **tidak memodifikasi** `0005_seed_demo_data.sql` (`seed_demo_data` FX-01 yang diverifikasi `git diff --exit-code` di CI). Seluruh snapshot `calculations` Oktober dan November **wajib dihasilkan lewat RPC resmi `public.save_calculation()`** secara kronologis (harga bahan Oktober → snapshot Oktober → `UPDATE` harga bahan November → snapshot November).

---

## Bagian 1 — Audit Sistem Saat Ini (Kondisi Aktual Repositori)

Pemeriksaan dilakukan langsung pada working tree lokal (`d:\Learning\My Project\CoffeeShop Allamanda`) pada 4 Desember 2026.

### 1.1 Status Git & Inventaris Repositori

| Aspek | Kondisi Aktual Terverifikasi |
|---|---|
| Branch aktif | `main` |
| Commit `HEAD` | `b8acc704dcff920be930f38ef8d917c41d40b524` (`Merge branch 'phase6/integration' into main`) |
| Annotated tags | `gate-3`, `gate-4`, `gate-5` (`a7995fa`). Belum ada `gate-6`. |
| Working tree | Bersih kecuali `?? web/` (untracked, sengaja dipertahankan untuk preview Chrome per `P6-01`). |
| Jumlah berkas | `lib/`: **102** file Dart · `test/`: **41** file Dart (39 test + 2 helper) · `supabase/migrations/`: **6** file SQL · `supabase/tests/`: **4** file SQL · `tools/`: **9** skrip Python · `docs/`: **12** dokumen. |
| Toolchain CI | Flutter `3.38.9` (stable) / Dart `^3.10.8`, Supabase CLI v2, Python 3. Trigger CI di `.github/workflows/ci.yml`: `[main, 'phase4/**', 'phase5/**', 'phase6/**']` (**belum** mencakup `'phase7/**'`). |

### 1.2 Audit Struktur Database Aktual (`supabase/migrations/0001`–`0006`)

#### Daftar Migrasi
1. `0001_init.sql` *(beku, 479 baris)* — 5 enum (`member_role`, `base_unit`, `cost_class`, `pricing_method`, `capacity_mode`), 13 tabel inti, composite FK `(workspace_id, id)` lintas seluruh relasi, deferrable constraint trigger `trg_check_allocation_total` (total `share_pct` = 100), trigger `trg_calc_immutable` (`BEFORE UPDATE` pada `calculations`), 5 fungsi kalkulasi inti (`activity_rates`, `hpp_calculate`, `price_suggest`, `save_calculation`, `period_reconciliation`), `is_member`, `create_workspace`, RLS di semua tabel, dan bucket privat `product-photos`.
2. `0002_estimate_metadata.sql` *(beku, 35 baris)* — Menambah `is_estimate boolean not null default true`, `source_note text`, dan `CHECK (is_estimate or (source_note is not null and btrim(source_note) <> ''))` pada 5 tabel input kuantitatif: `ingredients`, `resource_costs`, `activity_capacity`, `product_activity_usage`, `production_volumes`.
3. `0003_catalog_and_recipe_hardening.sql` *(beku, 142 baris)* — Check non-blank nama/label, trigger `trg_ingredients_lock_used_base_unit`, pengerasan `ingredient_price_history` (append-only via `log_ingredient_price()` `SECURITY DEFINER`, `trg_price_history_no_update`, `trg_price_history_no_delete` dengan pengecualian cascade workspace, FK `ON DELETE RESTRICT`, RLS `SELECT`-only), 5 indeks, dan limit bucket `product-photos` (`307200` byte / 300 KB, MIME `image/webp` & `image/jpeg`).
4. `0004_data_entry_support.sql` *(beku, 466 baris)* — Check non-blank `activities` & `resource_costs`, 4 indeks ABC, RPC `save_allocations(p_resource_cost, p_items)` (atomic replace dengan `set constraints all deferred`), RPC `data_readiness(p_workspace, p_period)` (10 langkah), dan RPC `recipe_material_breakdown(p_product)` (mengembalikan seluruh `NUMERIC` sebagai `TEXT` untuk parsing `Decimal` eksak).
5. `0005_seed_demo_data.sql` *(beku & auto-generated oleh `tools/gen_demo_seed.py`, 74 baris)* — RPC on-demand `seed_demo_data(p_workspace, p_period)` untuk workspace kosong (6 bahan, 3 menu, 4 aktivitas, 4 biaya FX-01, tanpa snapshot `calculations`). **Diverifikasi di CI dengan `python3 tools/gen_demo_seed.py && git diff --exit-code`.**
6. `0006_phase6_history_hardening.sql` *(33 baris)* — 2 indeks komposit pada `calculations` (`idx_calculations_ws_period_calc_at`, `idx_calculations_ws_product_period`) dan trigger `trg_calc_no_delete` (`forbid_calculation_delete()`, melarang `DELETE` langsung sambil mempertahankan whole-workspace `ON DELETE CASCADE`).

#### Ringkasan Tabel & Kebijakan RLS Saat Ini
| Tabel | Peran | Kolom Kunci & Tipe Uang | RLS `authenticated` | Proteksi Khusus |
|---|---|---|---|---|
| `workspaces` | Tenant usaha | `rounding_step int (>=1)`, `capacity_mode` | `SELECT` member; `UPDATE` **`owner` saja**; **tanpa `INSERT`/`DELETE` langsung** | Pembuatan via `create_workspace()` (`SECURITY DEFINER`) |
| `workspace_members` | Keanggotaan | `(workspace_id, user_id)`, `role` (`owner`\|`admin`) | `SELECT` member | Tidak ada mutasi langsung klien |
| `ingredient_categories` | Kategori bahan | `unique(workspace_id, name)` | `FOR ALL` member | Non-blank check |
| `ingredients` | Master bahan baku | `purchase_price numeric`, `purchase_qty_base numeric`, `waste_pct numeric [0,1)`, `is_estimate`, `source_note` | `FOR ALL` member | Lock `base_unit` jika dipakai resep; trigger log harga |
| `ingredient_price_history` | Riwayat harga | `purchase_price numeric`, `purchase_qty_base numeric`, `purchased_at date` | **`SELECT` only** | Trigger no-update, no-delete (kecuali cascade workspace), FK `RESTRICT` |
| `products` | Katalog menu | `yield_qty numeric (>0)`, `yield_label`, `photo_path`, `is_active` | `FOR ALL` member | Nonaktifkan via `is_active = false` jika punya riwayat (`D-13`) |
| `recipe_items` | Resep per menu | `qty_base numeric (>0)`, `unique(product_id, ingredient_id)` | `FOR ALL` member | FK `ingredients` `ON DELETE RESTRICT` |
| `activities` | Aktivitas ABC | `cost_class` (`labor`\|`overhead`), `driver_name` | `FOR ALL` member | Non-blank check |
| `resource_costs` | Cost pool bulanan ABC Tahap 1 | `period date (day=1)`, `name`, `amount numeric (>=0)`, `is_estimate`, `source_note` | `FOR ALL` member | **Tidak punya** tanggal transaksi, kategori, klasifikasi non-HPP, metode bayar, lampiran, `created_by`, maupun `timestamps` |
| `resource_allocations` | Alokasi Tahap 1 (%) | `(resource_cost_id, activity_id)`, `share_pct numeric (0,100]` | `FOR ALL` member (mutasi app via `save_allocations`) | Deferrable trigger: `SUM(share_pct) = 100` |
| `activity_capacity` | Kapasitas driver | `(activity_id, period)`, `capacity_qty numeric (>0)` | `FOR ALL` member | `period` day = 1 |
| `product_activity_usage` | Driver per batch | `(product_id, activity_id)`, `driver_qty_per_batch numeric (>=0)` | `FOR ALL` member | Tidak period-scoped (berlaku lintas bulan) |
| `production_volumes` | Volume bulanan | `(product_id, period)`, `units_produced numeric (>=0)` | `FOR ALL` member | `period` day = 1 |
| `calculations` | Snapshot HPP & harga | Semua nominal `numeric`, `snapshot jsonb`, `formula_version int` | **`SELECT` only** | Tulis hanya via `save_calculation()`; no-update (`0001`), no-delete (`0006`) |

#### Bukti Cascade Delete (`supabase/tests/rls_test.sql:707-723`)
Test Section 6e telah membuktikan `DELETE FROM public.workspaces WHERE id = v_ws_tmp` **berhasil bersih** (0 baris yatim di `calculations`) meskipun `trg_price_history_no_delete` (`0003`) dan `trg_calc_no_delete` (`0006`) aktif. Ini penting untuk strategi reset workspace demo yang aman.

### 1.3 Audit Alur Perhitungan & Integritas Finansial

```mermaid
flowchart LR
  ING["ingredients<br/>(purchase_price saat ini)"] --> HPP["hpp_calculate()"]
  REC["recipe_items<br/>(qty_base)"] --> HPP
  RC["resource_costs<br/>(SEMUA baris periode)"] --> RA["resource_allocations<br/>(wajib SUM = 100%)"]
  RA --> AR["activity_rates()"]
  CAP["activity_capacity"] --> AR
  VOL["production_volumes"] --> AR
  PAU["product_activity_usage"] --> AR
  AR --> HPP
  RC --> RECON["period_reconciliation()"]
  AR --> RECON
  HPP --> SAVE["save_calculation()<br/>(server-side only)"]
  PS["price_suggest()"] --> SAVE
  SAVE --> CALC["calculations<br/>(immutable snapshot)"]
```

- **Sumber kebenaran**: PostgreSQL unconstrained `NUMERIC` di `0001_init.sql` (`formula_version = 1`).
- **Fail-loudly pada `hpp_calculate` (`0001_init.sql:306-310`)**:
  ```sql
  if exists (select 1 from public.resource_costs rc
             where rc.workspace_id = v_ws and rc.period = p_period
               and not exists (select 1 from public.resource_allocations ra where ra.resource_cost_id = rc.id)) then
    raise exception 'Ada biaya sumber daya periode % yang belum dialokasikan ke aktivitas', p_period;
  end if;
  ```
  **Temuan Kritis**: **Setiap baris** di `resource_costs` pada `p_period` **wajib** memiliki alokasi tepat 100% ke aktivitas, dan **seluruhnya** masuk ke `period_reconciliation().resource_total` serta `activity_rates().pool`. Oleh karena itu, biaya non-HPP (`period_expense`, `unexpected_expense`, `direct_material`) **tidak boleh** dimasukkan ke `resource_costs`.
- **Harga bahan pada `hpp_calculate` (`0001_init.sql:319`)**:
  Membaca `ingredients.purchase_price / ingredients.purchase_qty_base` **terkini** (`D-08`), **bukan** lookup historis dari `ingredient_price_history` berdasarkan `p_period`. Konsekuensinya:
  - Snapshot `calculations` yang disimpan pada Oktober membekukan harga Oktober secara permanen.
  - Pratinjau live `hpp_calculate(prod, '2026-10-01')` yang dipanggil setelah harga diperbarui pada November akan memakai harga bahan November (dengan pool & kapasitas Oktober).
- **Dekoder JSONB (`D-20`)**: `postgrest` mendekode angka JSON berpecahan menjadi `double` sebelum menyentuh kode Dart (`test/core/json/jsonb_precision_test.dart`). Hasil RPC non-TEXT (`hpp_calculate`, `period_reconciliation`, `calculations`) bersifat display-only (`isDisplayOnly => true`). Sebaliknya, `recipe_material_breakdown` (`0004_data_entry_support.sql:426`) melakukan cast `::text` — **pola ini harus diikuti pada seluruh RPC ringkasan pengeluaran baru di FASE 7.**
- **Catatan audit kecil**: `SupabaseCostRepository.mapResourceCostRow` (`lib/features/costs/data/cost_repository.dart:196, 205`) memanggil `Decimal.parse(row['amount'].toString())` langsung alih-alih `parseDisplayDecimal(..., field: ...)`. Aman untuk nominal bulat, namun pada repository `expenses` baru wajib memakai `parseDisplayDecimal` (atau cast `::text` di RPC).

### 1.4 Audit Arsitektur Flutter & Komponen Reusable

- **Pola**: Feature-first (`data/` · `domain/` · `presentation/`), state management Riverpod (`AsyncNotifierProvider` / `FutureProvider`), routing `go_router` dengan `StatefulShellRoute.indexedStack` 5 tab (`Beranda`, `Bahan`, `Resep`, `ABC`, `Laporan`) di [app_shell.dart](file:///d:/Learning/My%20Project/CoffeeShop%20Allamanda/lib/features/shell/presentation/app_shell.dart) dan [app_router.dart](file:///d:/Learning/My%20Project/CoffeeShop%20Allamanda/lib/core/router/app_router.dart).
- **Komponen siap pakai ulang (tanpa duplikasi)**:
  - `AppColors`, `AppRadius`, `AppSpacing`, `AppTheme` (`#F26A1B` accent, `#111111` ink, `#777777` muted, `#EBEBEB` line, `#F6F6F6` surface, `#FFFFFF` background, font `Outfit`).
  - `AccentTitle`, `BracketCard`, `StatRing`, `SectionMicroLabel`, `KeyValueLine`, `EditorialBackButton`, `PrimaryButton`, `SecondaryButton`, `StatusBadge`, `AppLoadingView`, `AppEmptyView`, `AppErrorView`, `InlineErrorBanner`.
  - `SourceNoteSection` (`lib/core/widgets/source_note_field.dart`) — toggle `Estimasi` / `Aktual (ada bukti)` + wajib `source_note` (`D-19`).
  - `PeriodSelectorBar` + `selectedPeriodProvider` + `formatPeriodSql` / `formatPeriodIndonesian` / `formatPeriodShortIndonesian` / `formatTimestampIndonesian` (`lib/core/period/period_provider.dart`).
  - `CurrencyFormatter` (`formatRupiah`, `formatDecimal`) & `IndonesianNumberParser` (`tryParse`).
  - `AllocationMath` (`lib/features/costs/domain/cost_models.dart`) — auto-balance baris terakhir `100 - sum(preceding)` dan serialisasi `share_pct` sebagai `String` eksak.
  - `AdaptiveProductImageCompressor` (`lib/core/media/product_image_compressor.dart`) — kompresi WebP primary / JPEG fallback target ≤ 200 KB (siap dipakai ulang untuk foto struk/nota pengeluaran tanpa paket baru!).
  - `PdfReportBuilder` (`Outfit` TTF lokal OFL 1.1), `ExcelReportBuilder` (`excel.encode()`, bukan `excel.save()`), `ReportFileExporter` lintas Android (`share_plus`) & Chrome Web (`package:web` Blob download), `report_filename.dart`.
  - `fl_chart ^1.3.2` untuk grafik komposisi & tren pengeluaran bulanan.
- **File legacy tak terpakai**: `lib/features/shell/presentation/tab_placeholder_screen.dart` (observasi bersih-bersih opsional).

### 1.5 Keterbatasan & Kesenjangan Sistem Saat Ini terhadap Kebutuhan Klien

| # | Kesenjangan | Lokasi Sumber | Dampak |
|---|---|---|---|
| 1 | `resource_costs` hanya menyimpan 1 total agregat teks bebas per periode — tanpa kategori, tanggal transaksi, deskripsi, metode bayar, lampiran struk, `created_by`, maupun timestamp. | `0001_init.sql:135-142` | Tidak bisa mencatat banyak transaksi kas (mis. 2× beli token PLN dalam 1 bulan) beserta bukti nota dan audit siapa yang mencatat. |
| 2 | Tidak ada klasifikasi biaya (`direct_material`, `abc_labor`, `abc_overhead`, `period_expense`, `unexpected_expense`). | `0001_init.sql:135, 306` | Semua baris `resource_costs` dipaksa dialokasikan 100% ke HPP; tidak bisa mencatat Wi-Fi pelanggan, promosi, atau biaya tak terduga. |
| 3 | Tidak ada dukungan pengingat / template biaya rutin bulanan (gaji, sewa, internet, listrik). | — | Pemilik harus mengetik ulang pos rutin setiap awal bulan. |
| 4 | `activeWorkspaceProvider` selalu memilih `workspaces.first` tanpa UI pemilih workspace (`workspace switcher`). | `auth_providers.dart:119-120` | Pengguna yang punya workspace produksi + workspace demo belum bisa berpindah workspace di UI. |
| 5 | `workspaces` tidak punya policy `DELETE` maupun kolom `is_demo`. | `0001_init.sql:10-16, 438-441` | Workspace demo belum ditandai eksplisit dan belum bisa dihapus aman oleh `owner` dari dalam app. |
| 6 | `seed_demo_data` hanya memuat FX-01 sederhana (1 bulan, 6 bahan, 3 menu, 4 biaya, tanpa riwayat snapshot `calculations`, tanpa transaksi pengeluaran harian). | `0005_seed_demo_data.sql` | Belum memenuhi demo profesional 2 bulan (Oktober–November 2026) yang diminta klien. |
| 7 | `.github/workflows/ci.yml` hanya memicu `phase4/**`, `phase5/**`, `phase6/**`. | `.github/workflows/ci.yml:5` | Branch `phase7/**` perlu ditambahkan agar CI otomatis berjalan pada tiap PR/tahap. |

---

## Bagian 2 — Kebutuhan Bisnis & Penjagaan Ruang Lingkup

### 2.1 Penjagaan Ruang Lingkup (`AGENTS.md` §3 #7 & PRD §2.2)

| **MASUK LINGKUP FASE 7** | **TETAP DI LUAR LINGKUP (TOLAK / TUNDA)** |
|---|---|
| Buku catatan pengeluaran bisnis single-entry per transaksi (kas & non-kas seperti penyusutan). | Akuntansi double-entry (jurnal debit/kredit, neraca, buku besar bank, rekonsiliasi mutasi rekening). |
| Pencatatan pengeluaran gaji/upah/lembur sebagai **transaksi biaya**. | Modul HR/Penggajian penuh (absensi, shift scheduler, PPh 21, BPJS, generasi slip gaji karyawan). |
| Pencatatan invoice pembelian bahan baku sebagai catatan arus keluar (`direct_material`). | Manajemen stok real-time / kartu persediaan FIFO/LIFO / reorder point otomatis. |
| Lampiran foto struk/nota opsional (WebP/JPEG terkompresi). | OCR otomatis pembaca struk berbasis AI berbayar. |
| Ringkasan pengeluaran bulanan, perbandingan antar bulan, & dampak ke ABC/HPP (termasuk ekspor PDF/Excel). | POS, transaksi penjualan, data pelanggan, pembayaran digital (QRIS/Midtrans), laporan laba-rugi berbasis omzet kasir. |

### 2.2 Kebutuhan Fungsional (Functional Requirements)

| ID | User Story / Kebutuhan | Prioritas |
|---|---|---|
| **FR-701** | Kelola kategori pengeluaran yang dapat dikonfigurasi (`owner` & `admin` CRUD; preset default awal dapat dibuat sekali saat setup; kategori yang dipakai transaksi tidak boleh dihapus permanen — gunakan `is_active = false`). | Wajib |
| **FR-702** | Catat, ubah, filter, dan hapus transaksi pengeluaran operasional dengan field tervalidasi, tanggal transaksi, periode akuntansi (`YYYY-MM-01`), klasifikasi biaya, status `Estimasi`/`Aktual` + `source_note` (`D-19`), metode bayar, dan lampiran nota opsional. | Wajib |
| **FR-703** | Klasifikasikan setiap pengeluaran secara eksplisit ke salah satu dari 5 kelas biaya (`direct_material`, `abc_labor`, `abc_overhead`, `period_expense`, `unexpected_expense`) dengan default pintar dari kategori yang dipilih dan peringatan anti hitung ganda. | Wajib |
| **FR-704** | Sinkronisasi atomik & deterministik pengeluaran `abc_labor` dan `abc_overhead` ke `public.resource_costs` (roll-up bulanan per kategori atau alokasi khusus per transaksi), lengkap dengan template alokasi default per kategori (`SUM = 100%`). | Wajib |
| **FR-705** | Dukungan template pengeluaran rutin bulanan (`recurring_expense_templates`): pemilik dapat menandai pos rutin (gaji, sewa, internet, penyusutan) lalu menekan **"Terapkan Pos Rutin Bulan Ini"** (1 klik, idempoten, dapat disesuaikan nominalnya sebelum/sesudah dibuat — **tanpa** cron job diam-diam yang menciptakan angka palsu). | Disarankan (ringan & bernilai tinggi) |
| **FR-706** | Ringkasan pengeluaran bulanan: total seluruh pengeluaran, pisahan kas vs non-kas, breakdown per klasifikasi (`Masuk HPP/ABC`, `Pembelian Bahan`, `Biaya Periode`, `Tak Terduga`), breakdown per kategori (`fl_chart`), dan perbandingan Oktober vs November (MoM). | Wajib |
| **FR-707** | Rekonsiliasi menyeluruh (Full Expense-to-HPP Bridge): menghubungkan **Total Pengeluaran Tercatat** → porsi non-HPP & bahan baku → **Pool Biaya ABC (`resource_costs`)** → **Terserap Menu** + **Kapasitas Menganggur**. | Wajib |
| **FR-708** | Ekspor PDF & Excel diperluas agar Laporan Periode mencakup ringkasan & daftar transaksi pengeluaran bulanan (tetap memakai `excel.encode()` dan font lokal `Outfit`). | Wajib |
| **FR-709** | Pemilih workspace (`workspace switcher`) & RPC on-demand `seed_demo_oct_nov_2026` + `delete_demo_workspace` untuk memuat/menghapus dataset demo profesional **Oktober–November 2026** secara aman, idempoten, terisolasi, dan berlabel simulasi jelas. | Wajib |

### 2.3 Evaluasi Field Transaksi Pengeluaran (Minim Field Tak Perlu)

| Field | Wajib? | Tipe | Alasan Bisnis |
|---|---|---|---|
| `name` | Ya | `text` (non-blank) | Nama singkat yang mudah dipahami non-akuntan (mis. *"Token Listrik PLN #1"*). |
| `category_id` | Ya | `uuid` (composite FK) | Pengelompokan laporan & sumber default klasifikasi + default alokasi ABC. |
| `classification` | Ya | `public.expense_classification` | Menentukan apakah masuk ABC/HPP, pembelian bahan, biaya periode, atau tak terduga. Default dari kategori, bisa dioverride (mis. servis darurat → `unexpected_expense`). |
| `amount` | Ya | `numeric` (`> 0`) | Nominal eksak rupiah tanpa floating point (`CHECK (amount > 0)` karena transaksi pengeluaran Rp0 tidak bermakna di buku kas). |
| `transaction_date` | Ya | `date` | Tanggal aktual bayar/nota (mis. `2026-10-19`). |
| `period` | Ya | `date` (`day = 1`) | Periode akuntansi bulan (default otomatis = awal bulan `transaction_date`, boleh berbeda mis. bayar listrik Okt pada 2 Nov tetap masuk periode `2026-10-01`!). |
| `payment_method` | Opsional | `public.payment_method` | Ringkas dan berguna (`cash`, `bank_transfer`, `qris_ewallet`, `card`, `non_cash` — `non_cash` penting untuk memisahkan penyusutan mesin dari arus kas keluar!). Default `bank_transfer` / `cash`. |
| `is_estimate` + `source_note` | Ya | `boolean` + `text` | Konsisten dengan `D-14`, `D-18`, `D-19` & `SourceNoteSection` yang sudah ada. |
| `notes` | Opsional | `text` | Keterangan tambahan / nama vendor / nomor meteran / detail kerusakan. |
| `receipt_path` | Opsional | `text` | Path Storage privat `expense-receipts` (`{workspace_id}/{expense_id}_{uuid}.{ext}`). |
| `allocation_mode` | Ya (untuk ABC) | `public.expense_allocation_mode` | `category_pool` (default: digabung ke 1 `resource_costs` bulanan per kategori) atau `individual` (punya 1 `resource_costs` sendiri jika alokasi unik). |
| `is_recurring_generated` / `template_id` | Opsional (sistem) | `uuid` nullable | Mencegah duplikasi saat tombol *"Terapkan Pos Rutin Bulan Ini"* ditekan dua kali (`UNIQUE (template_id, period)`). |
| `created_by` / `updated_by` | Otomatis | `uuid` (`auth.uid()`) | Jejak audit siapa pencatat/pengubah transaksi (owner vs admin). |
| `created_at` / `updated_at` | Otomatis | `timestamptz` | Jejak waktu audit (via trigger `set_updated_at`). |

**Field yang sengaja TIDAK dimasukkan** (menghindari bloat): `vendor_table_id` (relasi master supplier tersendiri — cukup tulis di `notes`/`source_note` di v1), `tax_ppn_amount` / `pph_withholding` (masuk ranah perpajakan/akuntansi penuh), `approval_workflow_status` (hanya 2 peran kecil: owner & admin), `bank_account_id` (masuk ranah rekonsiliasi bank/buku besar), `currency_code` (seluruh operasi Rupiah IDR).

### 2.4 Daftar Kategori Pengeluaran Default (15 Preset, Dapat Dikonfigurasi)

Saat workspace menginisialisasi modul pengeluaran (atau menekan *"Buat Kategori Bawaan"*), sistem menyediakan 15 kategori yang mencakup seluruh 11 kebutuhan klien — dan pemilik bebas menambah, mengganti nama, mengubah default klasifikasi, atau menonaktifkan (`is_active = false`):

| # | Kode / Nama Kategori | Default Klasifikasi | Masuk ABC/HPP? | Contoh Transaksi |
|---|---|---|---|---|
| 1 | Gaji & Upah Barista | `abc_labor` | **Ya** | Gaji pokok barista, uang lembur produksi, bonus shift |
| 2 | Gaji Admin & Non-Produksi | `period_expense` | Tidak | Gaji kasir murni/admin pembukuan/kebersihan area parkir |
| 3 | Listrik (PLN) | `abc_overhead` | **Ya** | Token prabayar PLN / tagihan pascabayar area bar & mesin |
| 4 | Air (PDAM & Sanitasi) | `abc_overhead` | **Ya** | Tagihan PDAM, air cuci peralatan |
| 5 | Gas (LPG Dapur/Oven) | `abc_overhead` | **Ya** | Isi ulang Bright Gas 12 kg untuk oven pastry / kompor pantry |
| 6 | Sewa Area Produksi | `abc_overhead` | **Ya** | Porsi sewa ruko/kios area bar, dapur, penyimpanan bahan |
| 7 | Sewa Area Non-Produksi | `period_expense` | Tidak | Porsi sewa area duduk pelanggan (dine-in) / parkir / kantor |
| 8 | Kebersihan & Sanitasi | `abc_overhead` | **Ya** | Sabun food-grade, disinfektan, chemical cafiza/puly caff |
| 9 | Perawatan Mesin Rutin | `abc_overhead` | **Ya** | Ganti gasket group head, descaling rutin, kalibrasi grinder |
| 10 | Perlengkapan Operasional Non-Resep | `abc_overhead` | **Ya** | Tisu dispenser, plastik sampah, lap microfiber, lakban |
| 11 | Penyusutan Peralatan | `abc_overhead` | **Ya** *(non-kas)* | Alokasi penyusutan bulanan mesin espresso, grinder, oven, chiller |
| 12 | Internet & Wi-Fi | `period_expense` | Tidak | Tagihan internet bulanan & Wi-Fi tamu |
| 13 | Pembelian Bahan Baku & Kemasan Resep | `direct_material` | **Tidak** *(via resep)* | Invoice biji kopi, susu, sirup, cup, lid, sedotan, frozen pastry |
| 14 | Pemasaran, Admin & Bank | `period_expense` | Tidak | IG/TikTok Ads, cetak menu/flyer, biaya admin bank, iuran RT |
| 15 | Pengeluaran Tak Terduga & Lain-lain | `unexpected_expense` | Tidak | Pipa bocor, servis darurat chiller, lampu neon sign mati, denda |

*(Catatan: kategori dapat ditambah bebas oleh pengguna untuk kebutuhan khusus Allamanda, mis. "Pengiriman / Ongkir Supplier", "Seragam Barista", atau "Perizinan".)*

### 2.5 Alur Kerja Pemilik (Owner & Admin) & Hak Akses

Hak akses **mempertahankan 2 peran eksisting (`owner` | `admin`) tanpa membuat sistem peran baru**:
- **`owner` & `admin`**: dapat mencatat, melihat, mengubah, dan menghapus transaksi pengeluaran; mengelola kategori pengeluaran; menerapkan template rutin; melihat ringkasan pengeluaran; serta mengatur alokasi 100% ke aktivitas (selaras `0001_init.sql:447-452` & `D-02`).
- **`owner` saja**: mengubah `workspaces.capacity_mode`, `workspaces.rounding_step`, dan menghapus **workspace demo** (`delete_demo_workspace`). *(Pertanyaan bisnis `Q-26` di Bagian 9 mencatat apakah klien kelak ingin membatasi hapus/edit pengeluaran > 7 hari hanya untuk `owner`.)*

Alur kerja harian/bulanan:
1. Buka **Pengeluaran** (dari CTA cepat di **Beranda** atau Tab 4 **Biaya / ABC**).
2. Pilih kategori pengeluaran yang ada (atau buat kategori baru inline).
3. Isi nama transaksi, nominal (Rp), metode bayar (`Tunai` / `Transfer` / `QRIS` / `Kartu` / `Non-Kas`), catatan/vendor, status `Estimasi`/`Aktual` + `source_note`, dan foto nota opsional.
4. Pilih tanggal transaksi → periode akuntansi otomatis mengikuti bulan tanggal transaksi (bisa disesuaikan jika bayar lintas bulan).
5. Periksa klasifikasi biaya (otomatis terisi dari kategori; jika user memilih `Pembelian Bahan Baku`, tampilkan banner info bahwa biaya ini tidak akan digandakan ke `resource_costs`; jika user memilih `Masuk ABC/HPP`, tampilkan preview pool aktivitas tujuan).
6. Tekan **Simpan** → RPC atomik menyimpan transaksi **dan** (jika `abc_labor`/`abc_overhead`) menyinkronkan `resource_costs` + menerapkan template alokasi default 100% jika tersedia.
7. Lihat ringkasan bulanan & grafik komposisi pengeluaran (total kas keluar, non-kas, 5 klasifikasi, per kategori).
8. Buka **Dampak ke ABC & HPP** (tautan langsung ke **Alokasi 100%** jika ada pool baru yang belum dialokasikan, **Hitung HPP**, dan **Rekonsiliasi Periode**).

---

## Bagian 3 — Proposal Desain Database (Migrasi Aditif Baru)

> **Aturan Mutlak**: Migrasi `0001`–`0006` **TIDAK BOLEH DIUBAH**. Seluruh perubahan diusulkan sebagai migrasi aditif baru `0007`, `0008`, dan `0009`.

### 3.1 Perbandingan Opsi Integrasi ke `resource_costs`

| Kriteria | **Opsi A (Direkomendasikan)**: Dual-Layer + Sinkronisasi Atomik ke `resource_costs` | Opsi B: Modifikasi `resource_costs` + Ubah `hpp_calculate` & `period_reconciliation` |
|---|---|---|
| Dampak ke `0001_init.sql` & `golden_abc.sql` | **Nol** — seluruh fungsi ABC inti tetap 100% identik (`formula_version = 1`). | Tinggi — harus mengganti isi `hpp_calculate`, `activity_rates`, `period_reconciliation`, dan `data_readiness`. |
| Multi-transaksi per kategori per bulan (mis. 2× token PLN) | **Sangat rapi** — banyak baris di `expenses`, tergulung ke 1 baris `resource_costs` bulanan per kategori (atau 1-ke-1 bila `individual`). | Berantakan — 15 transaksi listrik/kebersihan memaksa user mengalokasikan 15 baris satu per satu. |
| Risiko salah memasukkan biaya non-HPP ke HPP | **Mustahil secara struktural** — hanya `abc_labor`/`abc_overhead` yang disinkronkan oleh RPC server. | Rentan bug filter `WHERE is_abc_eligible` di banyak query/RPC. |
| Backward compatibility data lama (`FX-01`, `data_entry_test.sql`) | **100% kompatibel** — baris `resource_costs` manual lama bertipe `source_type = 'manual'`. | Perlu migrasi kolom default & penyesuaian test lama. |
| Kompleksitas trigger/RPC | Sedang — 1 RPC atomik `sync_expense_resource_cost()` + trigger proteksi anti edit manual pada baris `expense_ledger`. | Tinggi di permukaan kalkulasi inti yang sensitif. |

### 3.2 Diagram Relasi Entitas (ERD Usulan)

```mermaid
erDiagram
  workspaces ||--o{ expense_categories : owns
  workspaces ||--o{ expenses : owns
  workspaces ||--o{ recurring_expense_templates : owns
  workspaces ||--o{ resource_costs : owns
  expense_categories ||--o{ expenses : categorizes
  expense_categories ||--o{ expense_category_default_allocations : has_default_split
  activities ||--o{ expense_category_default_allocations : target_activity
  expense_categories ||--o{ recurring_expense_templates : template_category
  recurring_expense_templates ||--o{ expenses : generates
  resource_costs |o--o{ expenses : aggregates_abc_pool
  resource_costs ||--o{ resource_allocations : split_100pct
  activities ||--o{ resource_allocations : receives
```

### 3.3 Rencana Pembagian Migrasi

| Migrasi | Isi | Sifat |
|---|---|---|
| `0007_operational_expenses_schema.sql` | Enum baru (`expense_classification`, `payment_method`, `expense_allocation_mode`, `resource_cost_source`), kolom `workspaces.is_demo`, kolom linkage di `resource_costs`, tabel `expense_categories`, `expense_category_default_allocations`, `recurring_expense_templates`, `expenses`, constraint, composite FK, indeks, trigger, RLS, dan bucket privat `expense-receipts`. | Aditif murni |
| `0008_operational_expenses_rpcs.sql` | RPC `seed_default_expense_categories`, `save_category_default_allocations`, `save_expense`, `delete_expense`, `apply_recurring_expenses`, `expense_period_summary` (output `NUMERIC::text`), `full_cost_reconciliation` (output `NUMERIC::text`), dan `delete_demo_workspace` (`owner` + `is_demo = true`). | Aditif murni |
| `0009_seed_demo_oct_nov_2026.sql` | Auto-generated oleh `tools/gen_demo_oct_nov_2026.py`: RPC on-demand `seed_demo_oct_nov_2026(p_workspace uuid)` (tidak pernah auto-insert saat migrasi!). | Aditif & terverifikasi `git diff --exit-code` |

### 3.4 Detail DDL Usulan (`0007_operational_expenses_schema.sql`)

#### A. Enum Baru
```sql
create type public.expense_classification as enum (
  'direct_material',     -- Pembelian bahan baku & kemasan resep (non-resource_costs; cegah hitung ganda)
  'abc_labor',           -- Tenaga kerja produksi (sinkron ke resource_costs -> aktivitas labor)
  'abc_overhead',        -- Overhead produksi dapat dialokasikan (sinkron ke resource_costs -> aktivitas)
  'period_expense',      -- Biaya periode operasional non-HPP (Wi-Fi, promo, admin, sewa dine-in)
  'unexpected_expense'   -- Pengeluaran tak terduga / insidental (non-HPP, dipisah di laporan)
);

create type public.payment_method as enum (
  'cash',
  'bank_transfer',
  'qris_ewallet',
  'card',
  'non_cash'             -- Khusus penyusutan / amortisasi / penyesuaian non-kas
);

create type public.expense_allocation_mode as enum (
  'category_pool',       -- Roll-up bulanan per (workspace, category, period) ke 1 resource_costs
  'individual'           -- 1 resource_costs tersendiri per transaksi (untuk alokasi unik)
);

create type public.resource_cost_source as enum (
  'manual',              -- Baris lama / input langsung via ABC Hub (kompatibel 0001..0006 & golden test)
  'expense_ledger'       -- Dikelola otomatis oleh RPC modul pengeluaran (terkunci dari edit/delete manual)
);
```

#### B. Penambahan Kolom Aditif pada Tabel Eksisting
1. **`public.workspaces`**:
   - `is_demo boolean not null default false` — menandai workspace simulasi/demo secara eksplisit di level DB.
2. **`public.resource_costs`**:
   - `source_type public.resource_cost_source not null default 'manual'`
   - `expense_category_id uuid` *(nullable; terisi bila `source_type = 'expense_ledger'` dan mode `category_pool`)*
   - `source_expense_id uuid` *(nullable; terisi bila `source_type = 'expense_ledger'` dan mode `individual`)*
   - **Unique partial indexes** (menjamin mustahil ada 2 cost pool untuk kategori+periode atau transaksi yang sama!):
     - `create unique index uq_rc_expense_category_period on public.resource_costs (workspace_id, expense_category_id, period) where source_type = 'expense_ledger' and expense_category_id is not null;`
     - `create unique index uq_rc_source_expense on public.resource_costs (source_expense_id) where source_type = 'expense_ledger' and source_expense_id is not null;`
   - **Check constraint konsistensi**:
     - `source_type = 'manual'` → `expense_category_id is null and source_expense_id is null`
     - `source_type = 'expense_ledger'` → tepat salah satu dari `expense_category_id` atau `source_expense_id` tidak null (`num_nonnulls(expense_category_id, source_expense_id) = 1`).
   - **Trigger proteksi anti-drift**: `BEFORE UPDATE OR DELETE` pada `public.resource_costs` menolak mutasi langsung oleh klien jika `old.source_type = 'expense_ledger'` kecuali flag session lokal `current_setting('allamanda.expense_sync', true) = '1'` diset di dalam RPC resmi (`save_expense` / `delete_expense`), atau workspace sedang di-cascade delete (`not exists (select 1 from workspaces where id = old.workspace_id)`). *(Catatan: mutasi `resource_allocations` lewat `save_allocations()` tetap diperbolehkan penuh!)*

#### C. Tabel Baru: `public.expense_categories`
| Kolom | Tipe | Constraint |
|---|---|---|
| `id` | `uuid` | `primary key default gen_random_uuid()` |
| `workspace_id` | `uuid` | `not null references public.workspaces(id) on delete cascade` |
| `name` | `text` | `not null check (btrim(name) <> '')` |
| `default_classification` | `public.expense_classification` | `not null` |
| `description` | `text` | nullable |
| `is_system_preset` | `boolean` | `not null default false` |
| `is_active` | `boolean` | `not null default true` |
| `sort_order` | `integer` | `not null default 100` |
| `created_at` | `timestamptz` | `not null default now()` |
| `updated_at` | `timestamptz` | `not null default now()` |

- Unique: `(workspace_id, name)`, `(workspace_id, id)` *(untuk composite FK)*.
- Indeks: `idx_expense_categories_ws_active_sort (workspace_id, is_active, sort_order, name)`.

#### D. Tabel Baru: `public.expense_category_default_allocations`
Menyimpan template persentase alokasi Tahap 1 per kategori agar setiap kali pemilik mencatat transaksi `Listrik` atau `Gaji Barista` baru di bulan baru, pool `resource_costs` otomatis teralokasi 100% (tetap bisa diubah per periode via `save_allocations()`!).

| Kolom | Tipe | Constraint |
|---|---|---|
| `workspace_id` | `uuid` | `not null references public.workspaces(id) on delete cascade` |
| `category_id` | `uuid` | `not null`, composite FK `(workspace_id, category_id) references expense_categories(workspace_id, id) on delete cascade` |
| `activity_id` | `uuid` | `not null`, composite FK `(workspace_id, activity_id) references activities(workspace_id, id) on delete cascade` |
| `share_pct` | `numeric` | `not null check (share_pct > 0 and share_pct <= 100)` |

- PK: `(category_id, activity_id)`.
- Deferrable constraint trigger (identik dengan `trg_check_allocation_total`): bila sebuah kategori memiliki baris template, `SUM(share_pct)` **wajib tepat `100`**.

#### E. Tabel Baru: `public.recurring_expense_templates`
| Kolom | Tipe | Constraint |
|---|---|---|
| `id` | `uuid` | `primary key default gen_random_uuid()` |
| `workspace_id` | `uuid` | `not null references public.workspaces(id) on delete cascade` |
| `category_id` | `uuid` | `not null`, composite FK `(workspace_id, category_id) references expense_categories(workspace_id, id) on delete restrict` |
| `name` | `text` | `not null check (btrim(name) <> '')` |
| `classification` | `public.expense_classification` | `not null` |
| `default_amount` | `numeric` | `not null check (default_amount > 0)` |
| `payment_method` | `public.payment_method` | `not null default 'bank_transfer'` |
| `day_of_month` | `smallint` | `not null default 1 check (day_of_month between 1 and 28)` *(aman untuk Februari!)* |
| `allocation_mode` | `public.expense_allocation_mode` | `not null default 'category_pool'` |
| `notes` | `text` | nullable |
| `is_estimate_default` | `boolean` | `not null default true` |
| `source_note_default` | `text` | `not null default 'Template biaya rutin bulanan' check (btrim(source_note_default) <> '')` |
| `is_active` | `boolean` | `not null default true` |
| `created_by` | `uuid` | `default auth.uid() references auth.users(id)` |
| `created_at` / `updated_at` | `timestamptz` | `not null default now()` |

- Unique: `(workspace_id, id)`, `(workspace_id, name)`.

#### F. Tabel Baru: `public.expenses`
| Kolom | Tipe | Constraint |
|---|---|---|
| `id` | `uuid` | `primary key default gen_random_uuid()` |
| `workspace_id` | `uuid` | `not null references public.workspaces(id) on delete cascade` |
| `category_id` | `uuid` | `not null`, composite FK `(workspace_id, category_id) references expense_categories(workspace_id, id) on delete restrict` |
| `name` | `text` | `not null check (btrim(name) <> '')` |
| `classification` | `public.expense_classification` | `not null` |
| `amount` | `numeric` | `not null check (amount > 0)` |
| `transaction_date` | `date` | `not null` |
| `period` | `date` | `not null check (extract(day from period) = 1)` |
| `payment_method` | `public.payment_method` | `not null default 'bank_transfer'` |
| `notes` | `text` | nullable |
| `receipt_path` | `text` | nullable |
| `is_estimate` | `boolean` | `not null default true` |
| `source_note` | `text` | `check (is_estimate or (source_note is not null and btrim(source_note) <> ''))` |
| `allocation_mode` | `public.expense_allocation_mode` | `not null default 'category_pool'` |
| `resource_cost_id` | `uuid` | nullable, composite FK `(workspace_id, resource_cost_id) references resource_costs(workspace_id, id) on delete set null (resource_cost_id)` |
| `recurring_template_id` | `uuid` | nullable, composite FK `(workspace_id, recurring_template_id) references recurring_expense_templates(workspace_id, id) on delete set null (recurring_template_id)` |
| `created_by` | `uuid` | `default auth.uid() references auth.users(id)` |
| `updated_by` | `uuid` | `default auth.uid() references auth.users(id)` |
| `created_at` | `timestamptz` | `not null default now()` |
| `updated_at` | `timestamptz` | `not null default now()` |

- **Check constraint anti kebocoran non-HPP**:
  ```sql
  check (
    (classification in ('abc_labor', 'abc_overhead'))
    or (resource_cost_id is null)
  )
  ```
- **Unique partial index anti duplikasi template rutin**:
  ```sql
  create unique index uq_expenses_recurring_period
    on public.expenses (recurring_template_id, period)
    where recurring_template_id is not null;
  ```
- **Indeks kueri operasional**:
  - `idx_expenses_ws_period_date (workspace_id, period desc, transaction_date desc, created_at desc)`
  - `idx_expenses_ws_period_class (workspace_id, period, classification)`
  - `idx_expenses_ws_category_period (workspace_id, category_id, period)`
  - `idx_expenses_ws_resource_cost (workspace_id, resource_cost_id) where resource_cost_id is not null`

#### G. Kebijakan RLS & Storage Bucket Baru
- **Semua 4 tabel baru** wajib `ENABLE ROW LEVEL SECURITY`.
  - `expense_categories`, `expense_category_default_allocations`, `recurring_expense_templates`: `FOR ALL TO authenticated USING (public.is_member(workspace_id)) WITH CHECK (public.is_member(workspace_id))`.
  - **`public.expenses`**: **`SELECT` only** untuk klien `authenticated` (`using (public.is_member(workspace_id))`) — seluruh `INSERT`, `UPDATE`, dan `DELETE` **wajib melalui RPC atomik** `save_expense()` dan `delete_expense()` (`SECURITY DEFINER` dengan validasi `auth.uid() IS NOT NULL` + `is_member(workspace_id)`, atau `SECURITY INVOKER`? *Catatan*: memakai `SELECT`-only + `SECURITY DEFINER` RPC **menjamin tidak ada klien yang bisa menulis baris `expenses` tanpa sinkronisasi atomik ke `resource_costs`!**).
- **Private Storage bucket `expense-receipts`**:
  - `public = false`, `file_size_limit = 307200` (300 KB; selaras `product-photos` dan ramah kuota Free Plan 1 GB), `allowed_mime_types = array['image/webp', 'image/jpeg']`.
  - Path: `"{workspace_id}/{expense_id}_{uuid}.{ext}"`.
  - Kebijakan RLS Storage meniru pola UUID-guard `CASE WHEN` dari `0001_init.sql:461-479`.
  - Cleanup file baru bila RPC DB gagal setelah upload, dan kegagalan hapus nota lama tidak membatalkan transaksi yang berhasil (identik dengan `D-17`).

### 3.5 Kontrak RPC Baru (`0008_operational_expenses_rpcs.sql`)

1. `seed_default_expense_categories(p_workspace uuid) returns integer` — idempoten (`ON CONFLICT (workspace_id, name) DO NOTHING`), mengisi 15 kategori preset.
2. `save_category_default_allocations(p_category uuid, p_items jsonb) returns void` — atomic replace template 100% per kategori (menerima array kosong `[]` untuk menghapus template).
3. `save_expense(p_payload jsonb) returns uuid` — create/update satu transaksi pengeluaran dalam **1 transaksi atomik**:
   - Validasi autentikasi, membership workspace, `amount > 0`, `period` tanggal 1, `source_note` bila `Aktual`, dan validitas `category_id`.
   - Set flag lokal `set_config('allamanda.expense_sync', '1', true)`.
   - Jika baris baru/diubah pindah periode, pindah kategori, pindah `allocation_mode`, atau berubah dari `abc_*` ↔ non-ABC: **recompute pool `resource_costs` lama DAN pool `resource_costs` baru** (`SUM(amount)` dari `expenses` yang aktif menunjuk pool tersebut; `is_estimate = bool_or(is_estimate)`; jika `COUNT = 0`, hapus baris `resource_costs` tersebut).
   - Bila pool `resource_costs` baru terbentuk dan `expense_category_default_allocations` tersedia (total 100%), **otomatis salin** alokasi default ke `resource_allocations` dalam transaksi yang sama!
   - Snapshot historis `public.calculations` **tidak pernah disentuh**.
4. `delete_expense(p_expense uuid) returns void` — hapus transaksi + recompute (atau hapus jika `COUNT = 0`) pool `resource_costs` terkait secara atomik.
5. `apply_recurring_expenses(p_workspace uuid, p_period date, p_template_ids uuid[] default null) returns integer` — membuat transaksi pengeluaran dari template aktif untuk `p_period` secara **idempoten** (melewati template yang sudah ada di `uq_expenses_recurring_period`) dan menyinkronkan pool ABC terkait.
6. `expense_period_summary(p_workspace uuid, p_period date) returns jsonb` — mengembalikan seluruh angka **`NUMERIC` sebagai `TEXT`** (`total_all`, `total_cash`, `total_non_cash`, breakdown per 5 klasifikasi, breakdown per kategori, jumlah transaksi estimasi vs aktual, perbandingan MoM vs bulan sebelumnya).
7. `full_cost_reconciliation(p_workspace uuid, p_period date) returns jsonb` — memanggil `period_reconciliation(p_workspace, p_period)` dan menggabungkannya dengan ringkasan `expenses` + baris `resource_costs` bertipe `manual` (semua `NUMERIC` sebagai `TEXT`) untuk audit total rupiah periode.
8. `delete_demo_workspace(p_workspace uuid) returns void` — `SECURITY DEFINER`, wajib: `auth.uid() IS NOT NULL`, `role = 'owner'` di `workspace_members`, **DAN** `workspaces.is_demo = true` (menolak keras workspace produksi dengan pesan `'Hanya workspace demo yang dapat dihapus melalui fungsi ini'`).

---

## Bagian 4 — Aturan Perhitungan Finansial & Anti Hitung Ganda

### 4.1 Matriks Perlakuan 5 Klasifikasi Biaya

| Klasifikasi | Contoh Kategori | Masuk `expenses`? | Masuk Laporan Pengeluaran? | Masuk `resource_costs` (ABC)? | Masuk HPP Menu? | Dampak Arus Kas |
|---|---|---|---|---|---|---|
| `direct_material` | Invoice kopi, susu, gula aren, sirup, cup, tutup, sedotan, frozen pastry | Ya | Ya (terpisah) | **TIDAK** | **Via resep** (`recipe_items × ingredients`) | Kas keluar (jika `payment_method ≠ non_cash`) |
| `abc_labor` | Gaji barista, lembur produksi, bonus shift | Ya | Ya | **YA** (sinkron atomik) | **Ya** (via tarif aktivitas `labor`) | Kas keluar |
| `abc_overhead` | Listrik bar/mesin, air PDAM, gas LPG, sewa area produksi, kebersihan, servis rutin, perlengkapan non-resep, penyusutan mesin | Ya | Ya | **YA** (sinkron atomik) | **Ya** (via tarif aktivitas `overhead`) | Kas keluar (`non_cash` dipisah untuk penyusutan) |
| `period_expense` | Wi-Fi tamu, IG Ads, gaji admin/kasir non-produksi, sewa area dine-in, admin bank, iuran RT | Ya | Ya | **TIDAK** | **TIDAK** | Kas keluar |
| `unexpected_expense` | Pipa bocor, servis darurat chiller, lampu neon sign mati, denda/kehilangan | Ya | Ya (disorot terpisah) | **TIDAK** | **TIDAK** | Kas keluar |

### 4.2 Pemilihan Cost Driver & Aturan Alokasi ABC yang Wajar

Prinsip utama ABC: biaya dibebankan menurut **pemicu konsumsi (cause-and-effect)**, **bukan dibagi rata per gelas**.

| Pos Biaya `abc_*` | Aktivitas Tujuan | Cost Class | Cost Driver | Rasionalitas ABC |
|---|---|---|---|---|
| Gaji & Lembur Barista | Persiapan Bahan (25%), Peracikan Bar (65%), Sanitasi Bar (10%) | `labor` / `overhead` | `menit kerja`, `menit barista`, `siklus cuci` | Mengikuti proporsi waktu kerja nyata staf bar (dapat diukur stopwatch `docs/09 §4.4`). |
| Listrik (PLN) | Mesin Espresso (55%), Oven & Pantry (15%), Sanitasi (15%), Pengemasan (15%) | `overhead` | `shot espresso`, `menit oven`, `siklus cuci`, `unit kemasan` | Mesin espresso & grinder adalah konsumen watt terbesar; minuman non-kopi tidak ikut menanggung listrik mesin espresso! |
| Air (PDAM) | Sanitasi & Cuci (85%), Persiapan Bahan (15%) | `overhead` | `siklus cuci`, `menit kerja` | Mayoritas pemakaian PDAM adalah pencucian pitcher/shaker/peralatan bar. *(Air minum dalam resep berasal dari galon `ingredients`.)* |
| Gas LPG | Pemanasan Oven & Pantry (100%) | `overhead` | `menit oven` | **Hanya menu yang dipanaskan/dipanggang** (mis. `Butter Croissant`) yang menanggung biaya gas LPG — bukan `Iced Americano`! |
| Sewa Area Produksi (60% sewa ruko) | Persiapan (20%), Bar (40%), Mesin (20%), Oven (10%), Pengemasan (10%) | `overhead` | driver masing-masing | Berdasarkan luas m² workstation produksi. Sisa 40% area duduk pelanggan dicatat sebagai `period_expense`. |
| Kebersihan & Sanitasi | Sanitasi & Cuci (100%) | `overhead` | `siklus cuci` | Chemical bar, sabun food-grade, dan disinfektan langsung dipicu frekuensi cuci. |
| Perawatan Mesin Rutin | Operasi Mesin Espresso (100%) | `overhead` | `shot espresso` | Gasket, backflush, & descaling rutin dipicu intensitas ekstraksi shot. |
| Perlengkapan Non-Resep | Pengemasan & Serah Terima (100%) | `overhead` | `unit kemasan` | Tisu, lap, kantong sampah, lakban (bukan cup/tutup/sedotan resep!). |
| Penyusutan Peralatan *(non-kas)* | Mesin Espresso (75%), Oven & Pantry (25%) | `overhead` | `shot espresso`, `menit oven` | Rasio nilai perolehan aset produksi per bulan. |

> **Catatan tentang biaya bercampur (`cost_class` pada aktivitas)**: Per `docs/09 §6`, `cost_class` (`labor`/`overhead`) melekat pada **aktivitas**, bukan per rupiah sumber daya (contoh: 10% waktu barista yang dialokasikan ke aktivitas `Sanitasi Bar` mengikuti `cost_class` aktivitas `Sanitasi Bar` = `overhead`). Aturan ini mempertahankan kompatibilitas 100% dengan `0001_init.sql:338-339`.

> **Catatan tentang biaya sewa/listrik campuran (produksi vs area dine-in)**: Pada v1, direkomendasikan **pencatatan terpisah sebagai 2 baris transaksi** (mis. 60% `Sewa Area Produksi` `abc_overhead` + 40% `Sewa Area Non-Produksi` `period_expense`, merujuk nota/bukti yang sama) — jauh lebih transparan bagi non-akuntan daripada persentase ganda bertingkat. (Dikonfirmasi pada `Q-25` Bagian 9.)

### 4.3 Identitas Rekonsiliasi Bulanan Menyeluruh (3 Tingkat, Selisih = 0)

FASE 7 **mempertahankan utuh** kedua identitas universal ABC `D-21` dan menambahkan 1 jembatan atas dari buku pengeluaran:

1. **Identitas 0 — Buku Pengeluaran Bulanan**:
   ```
   total_recorded_expenses
     = direct_material_total
     + abc_eligible_expense_total        (abc_labor + abc_overhead)
     + period_expense_total
     + unexpected_expense_total

   total_recorded_expenses = total_cash_outflow + total_non_cash_expense
   ```
2. **Identitas 1 — Jembatan ke Cost Pool ABC (`resource_costs`)**:
   ```
   resource_total (ABC) = abc_eligible_expense_total + manual_resource_cost_total
   resource_total (ABC) = allocated_total + unallocated_total
   ```
   *(Menangkap dengan jujur jika masih ada baris `resource_costs` manual lama dari FASE 4 / FX-01.)*
3. **Identitas 2 — Alokasi Tahap 2 ABC (`D-21`)**:
   ```
   allocated_total = absorbed_total + unused_total
   ```
4. **Identitas Backtest Bahan Baku (Indikatif / Non-Blocking)**:
   ```
   material_purchase_variance = direct_material_invoices - Σ(units_produced / yield_qty × material_cost_per_batch)
   ```
   Selisih positif kecil (+1% s.d. +10%) wajar karena pembelian kemasan utuh / stok sisa akhir bulan; selisih negatif atau lonjakan besar (> 15%) menjadi sinyal kualitas data (mis. susut kurang dicatat atau ada pembelian belum diinput).

### 4.4 Mekanisme Pencegahan Hitung Ganda (5 Lapis Pertahanan)

1. **Constraint DB**: `CHECK` pada `expenses` melarang `resource_cost_id IS NOT NULL` untuk `direct_material`, `period_expense`, dan `unexpected_expense`.
2. **Unique Partial Index**: `uq_rc_expense_category_period` & `uq_rc_source_expense` melarang satu kategori/transaksi menghasilkan dua baris `resource_costs`.
3. **Trigger Anti Edit Manual**: `resource_costs` dengan `source_type = 'expense_ledger'` tidak dapat diubah/dihapus manual di layar ABC Hub — pengguna diarahkan untuk mengedit sumber transaksinya di menu Pengeluaran.
4. **Validasi Peringatan UI**:
   - Memilih kategori `Pembelian Bahan Baku` atau `Kemasan` → banner penjelasan otomatis (`Q-20` / `docs/02 §8`).
   - Memilih `abc_labor` / `abc_overhead` saat terdapat baris `resource_costs` manual (`source_type = 'manual'`) pada periode yang sama dengan nama mirip → tampilkan **warning potensi duplikasi** agar pemilik tidak mencatat "Gaji Barista" dua kali (sekali manual lama, sekali di Pengeluaran).
5. **Immutability Snapshot**: Mengedit atau menghapus transaksi pengeluaran **hanya** memengaruhi pratinjau `hpp_calculate` & rekonsiliasi berjalan — **tidak pernah** mengubah baris `public.calculations` yang sudah tersimpan (`trg_calc_immutable`, `trg_calc_no_delete`).

### 4.5 Aturan `is_estimate` pada Pool Roll-Up

Saat beberapa transaksi `expenses` pada kategori yang sama digabung menjadi 1 baris `resource_costs`:
- `resource_costs.amount = SUM(expenses.amount)`
- `resource_costs.is_estimate = BOOL_OR(expenses.is_estimate)` *(konservatif: jika 1 dari 3 transaksi masih estimasi, pool bertanda estimasi)*
- `resource_costs.source_note`: `'Agregasi N transaksi pengeluaran (M aktual, K estimasi)'` — selalu non-blank sehingga lolos constraint `0002_estimate_metadata.sql` baik saat `is_estimate = false` maupun `true`.

---

## Bagian 5 — Spesifikasi Data Demo Lengkap: Oktober & November 2026

> **Label Simulasi Wajib**: Seluruh angka di bawah adalah **DATA SIMULASI / DEMO (`[SIMULASI DEMO]`)** untuk mendemonstrasikan aplikasi Allamanda HPP secara realistis dan profesional. **Bukan** transaksi nyata Allamanda Kopi Bintaro.
> **Verifikasi Matematis**: Seluruh angka berikut telah dihitung secara eksak dengan pecahan rasional (`python fractions.Fraction`) sesuai rumus `docs/02-CALCULATION-SPEC.md` (`formula_version = 1`, mode `capacity`, `rounding_step = 500`).

### 5.1 Identitas Workspace Demo
- Nama: `Allamanda Kopi — Demo Okt–Nov 2026`
- `is_demo = true`, `capacity_mode = 'capacity'`, `rounding_step = 500`
- Rentang periode: **Oktober 2026** (`2026-10-01` s.d. `2026-10-31`) dan **November 2026** (`2026-11-01` s.d. `2026-11-30`)
- Konvensi penandaan: seluruh baris input memiliki `is_estimate = true` dan `source_note` diawali `[SIMULASI DEMO]`.

### 5.2 Master Bahan Baku & Perubahan Harga (13 Bahan, 5 Kategori)

| # | Kategori | Nama Bahan | Satuan | Kemasan | Susut (`waste_pct`) | Harga Okt 2026 (`2026-10-02`) | Harga Nov 2026 (`2026-11-03`) | Perubahan |
|---|---|---|---|---:|---:|---:|---:|---:|
| 1 | Kopi & Teh | Biji Kopi Espresso Blend | `g` | 1.000 g (1 kg) | 2% | Rp280.000 (`Rp280/g`) | Rp300.000 (`Rp300/g`) | **+7,1%** |
| 2 | Susu & Krimer | Susu Fresh Milk Full Cream | `ml` | 1.000 ml (1 L) | 3% | Rp22.000 (`Rp22/ml`) | Rp23.500 (`Rp23,5/ml`) | **+6,8%** |
| 3 | Susu & Krimer | Susu Oat Barista | `ml` | 1.000 ml (1 L) | 3% | Rp46.000 (`Rp46/ml`) | Rp48.000 (`Rp48/ml`) | **+4,3%** |
| 4 | Pemanis & Sirup | Gula Aren Cair Organik | `ml` | 1.000 ml (1 L) | 1% | Rp48.000 (`Rp48/ml`) | Rp48.000 (`Rp48/ml`) | Tetap |
| 5 | Pemanis & Sirup | Sirup Karamel | `ml` | 750 ml | 2% | Rp96.000 (`Rp128/ml`) | Rp102.000 (`Rp136/ml`) | **+6,3%** |
| 6 | Kopi & Teh | Bubuk Matcha Ceremonial | `g` | 500 g | 2% | Rp225.000 (`Rp450/g`) | Rp240.000 (`Rp480/g`) | **+6,7%** |
| 7 | Kopi & Teh | Bubuk Cokelat Dark | `g` | 1.000 g (1 kg) | 2% | Rp135.000 (`Rp135/g`) | Rp135.000 (`Rp135/g`) | Tetap |
| 8 | Air, Es & Kemasan | Air Mineral Galon | `ml` | 19.000 ml (19 L) | 0% | Rp19.000 (`Rp1/ml`) | Rp19.000 (`Rp1/ml`) | Tetap |
| 9 | Air, Es & Kemasan | Es Batu Kristal | `g` | 10.000 g (10 kg) | 10% | Rp18.000 (`Rp1,8/g`) | Rp18.000 (`Rp1,8/g`) | Tetap |
| 10 | Air, Es & Kemasan | Cup + Tutup PET 14 oz | `pcs` | 50 pcs | 2% | Rp45.000 (`Rp900/pcs`) | Rp47.500 (`Rp950/pcs`) | **+5,6%** |
| 11 | Air, Es & Kemasan | Sedotan & Sleeve Cup | `pcs` | 100 pcs | 0% | Rp25.000 (`Rp250/pcs`) | Rp25.000 (`Rp250/pcs`) | Tetap |
| 12 | Air, Es & Kemasan | Botol PET 250 ml + Tutup | `pcs` | 50 pcs | 0% | Rp90.000 (`Rp1.800/pcs`) | Rp95.000 (`Rp1.900/pcs`) | **+5,6%** |
| 13 | Pastry & Bakery | Butter Croissant (Frozen) | `pcs` | 10 pcs | 5% | Rp95.000 (`Rp9.500/pcs`) | Rp98.000 (`Rp9.800/pcs`) | **+3,2%** |

*Riwayat harga (`ingredient_price_history`): 13 baris dari `INSERT` awal Oktober + 8 baris otomatis dari `UPDATE` bahan yang naik harga pada 3 November = **21 baris riwayat harga append-only** (dihasilkan alami oleh `trg_log_ingredient_price`!).*

### 5.3 Menu, Resep, Pemakaian Driver ABC & Volume Produksi (8 Menu)

| # | Menu (Kategori) | Yield/Batch | Resep per Batch | Driver (`prep`/`bar`/`machine`/`oven`/`clean`/`pack`) | Vol Okt | Vol Nov |
|---|---|---:|---|---|---:|---:|
| 1 | **Es Kopi Gula Aren** *(Kopi Susu)* | 1 gelas | Kopi 18g, Susu 120ml, Aren 25ml, Es 110g, Cup 1, Sedotan 1 | `1,5 / 2,5 / 1 / 0 / 1 / 1` | 1.450 | 1.520 |
| 2 | **Cafe Latte** *(Kopi Susu)* | 1 gelas | Kopi 18g, Susu 180ml, Es 90g, Cup 1, Sedotan 1 | `1,5 / 3,0 / 1 / 0 / 1 / 1` | 720 | 810 |
| 3 | **Oat Caramel Latte** *(Kopi Susu)* | 1 gelas | Kopi 18g, Oat 170ml, Karamel 15ml, Es 90g, Cup 1, Sedotan 1 | `2,0 / 3,5 / 1 / 0 / 1 / 1` | 480 | 540 |
| 4 | **Iced Americano** *(Kopi Hitam)* | 1 gelas | Kopi 18g, Air 180ml, Es 120g, Cup 1, Sedotan 1 | `1,0 / 1,5 / 1 / 0 / 1 / 1` | 860 | 810 |
| 5 | **Cold Brew Botol 250ml** *(Kopi Hitam)* | **4 botol** | Kopi 100g, Air 1.000ml, Botol 4 | `10,0 / 6,0 / 0 / 0 / 3 / 4` | 240 *(60 batch)* | 260 *(65 batch)* |
| 6 | **Iced Matcha Latte** *(Non-Kopi)* | 1 gelas | Matcha 8g, Susu 170ml, Aren 15ml, Es 100g, Cup 1, Sedotan 1 | `2,0 / 3,0 / 0 / 0 / 1 / 1` | 520 | 590 |
| 7 | **Iced Dark Chocolate** *(Non-Kopi)* | 1 gelas | Cokelat 22g, Susu 160ml, Aren 15ml, Es 100g, Cup 1, Sedotan 1 | `1,5 / 2,5 / 0 / 0 / 1 / 1` | 410 | 470 |
| 8 | **Butter Croissant** *(Pastry)* | 1 pcs | Croissant 1 pcs | `1,0 / 0,5 / 0 / 4 / 0,5 / 1` | 540 | 630 |
| | **Total Unit / Bulan** | | | | **5.220** | **5.630** |

### 5.4 Ringkasan Transaksi Pengeluaran Operasional (79 Transaksi Variatif)

- **Oktober 2026 (`2026-10-01` s.d. `2026-10-31`)**: **39 transaksi** — Total tercatat **Rp80.651.000** (Kas keluar: **Rp79.151.000** + Non-kas penyusutan: **Rp1.500.000**).
- **November 2026 (`2026-11-01` s.d. `2026-11-30`)**: **40 transaksi** — Total tercatat **Rp90.300.500** (Kas keluar: **Rp88.800.500** + Non-kas penyusutan: **Rp1.500.000**).

| Klasifikasi | Jumlah Tx Okt | Total Okt 2026 (Rp) | Jumlah Tx Nov | Total Nov 2026 (Rp) | Delta MoM |
|---|---:|---:|---:|---:|---:|
| `abc_labor` (Gaji & lembur barista) | 3 | **8.400.000** | 3 | **8.850.000** | +Rp450.000 (+5,4%) |
| `abc_overhead` — kas (Listrik, air, gas, sewa produksi, sanitasi, servis rutin, non-resep) | 11 | **9.300.000** | 11 | **9.920.000** | +Rp620.000 (+6,7%) |
| `abc_overhead` — non-kas (Penyusutan peralatan) | 1 | **1.500.000** | 1 | **1.500.000** | Rp0 (0%) |
| *Subtotal Pool ABC (`resource_costs`)* | *15* | ***19.200.000*** | *15* | ***20.270.000*** | *+Rp1.070.000 (+5,6%)* |
| `period_expense` (Sewa dine-in, gaji admin, Wi-Fi, IG Ads, admin bank/RT) | 7 | **7.695.000** | 7 | **7.745.000** | +Rp50.000 (+0,6%) |
| `unexpected_expense` (Perbaikan insidental darurat) | 2 | **550.000** | 3 | **1.095.000** | +Rp545.000 (+99,1%) |
| `direct_material` (Invoice pembelian bahan & kemasan kemasan utuh — **non-ABC**) | 15 | **53.206.000** | 15 | **61.190.500** | +Rp7.984.500 (+15,0%) |
| **TOTAL PENGELUARAN TERCATAT** | **39** | **80.651.000** | **40** | **90.300.500** | **+Rp9.649.500 (+12,0%)** |

#### Rincian Transaksi Contoh (Non-Bahan Baku — Semua Nominal Berbeda & Realistis)
| Kategori (Klasifikasi) | Contoh Transaksi Oktober 2026 | Total Okt | Contoh Transaksi November 2026 | Total Nov |
|---|---|---:|---|---:|
| Gaji Barista (`abc_labor`) | 25 Okt: Barista A Rp3.800.000 · Barista B Rp3.800.000 · 30 Okt: Lembur akhir pekan Rp800.000 | 8.400.000 | 25 Nov: Barista A Rp3.800.000 · Barista B Rp3.800.000 · 29 Nov: Lembur & bonus shift hujan Rp1.250.000 | 8.850.000 |
| Listrik PLN (`abc_overhead`) | 05 Okt: Token PLN #1 Rp1.180.000 · 19 Okt: Token PLN #2 Rp1.020.000 | 2.200.000 | 04 Nov: Token PLN #1 Rp1.310.000 · 18 Nov: Token PLN #2 Rp1.150.000 | 2.460.000 |
| Air PDAM (`abc_overhead`) | 10 Okt: Tagihan PDAM Okt Rp520.000 | 520.000 | 10 Nov: Tagihan PDAM Nov Rp560.000 | 560.000 |
| Gas LPG (`abc_overhead`) | 06 Okt: Bright Gas 12kg #1 Rp210.000 · 21 Okt: #2 Rp210.000 | 420.000 | 05 Nov: Bright Gas 12kg #1 Rp245.000 · 19 Nov: #2 Rp245.000 | 490.000 |
| Sewa Area Produksi (`abc_overhead`) | 01 Okt: 60% sewa ruko Bintaro (area bar/dapur) Rp4.500.000 | 4.500.000 | 01 Nov: 60% sewa ruko Bintaro Rp4.500.000 | 4.500.000 |
| Kebersihan & Sanitasi (`abc_overhead`) | 04 Okt: Cafiza, sabun, lap Rp385.000 · 22 Okt: Disinfektan & pel Rp255.000 | 640.000 | 06 Nov: Cafiza, milk cleaner Rp415.000 · 23 Nov: Sabun & handsoap Rp280.000 | 695.000 |
| Perawatan Mesin Rutin (`abc_overhead`) | 14 Okt: Ganti gasket group head + backflush Rp480.000 | 480.000 | 15 Nov: Descaling boiler + kalibrasi grinder Rp625.000 | 625.000 |
| Perlengkapan Non-Resep (`abc_overhead`) | 08 Okt: Tisu & kantong sampah Rp315.000 · 24 Okt: Lakban & plastik carrier Rp225.000 | 540.000 | 07 Nov: Tisu & trash bag Rp340.000 · 22 Nov: Carrier & label stiker Rp250.000 | 590.000 |
| Penyusutan Peralatan (`abc_overhead`, `non_cash`) | 31 Okt: Penyusutan mesin espresso, grinder, oven Rp1.500.000 | 1.500.000 | 30 Nov: Penyusutan mesin espresso, grinder, oven Rp1.500.000 | 1.500.000 |
| Sewa Area Dine-In (`period_expense`) | 01 Okt: 40% sewa ruko (area duduk tamu) Rp3.000.000 | 3.000.000 | 01 Nov: 40% sewa ruko (area duduk tamu) Rp3.000.000 | 3.000.000 |
| Gaji Admin/Kasir (`period_expense`) | 25 Okt: Gaji kasir & admin non-produksi Rp3.200.000 | 3.200.000 | 25 Nov: Gaji kasir & admin non-produksi Rp3.200.000 | 3.200.000 |
| Internet & Wi-Fi (`period_expense`) | 07 Okt: Tagihan Biznet Wi-Fi tamu Rp485.000 | 485.000 | 07 Nov: Tagihan Biznet Wi-Fi tamu Rp485.000 | 485.000 |
| Pemasaran (`period_expense`) | 11 Okt: IG Ads promo kopi susu Rp450.000 · 18 Okt: Cetak tent card Rp325.000 | 775.000 | 09 Nov: IG Ads bundling croissant Rp520.000 · 20 Nov: Poster menu Rp290.000 | 810.000 |
| Admin Bank & RT (`period_expense`) | 15 Okt: Iuran keamanan/sampah Rp140.000 · 31 Okt: Biaya admin bank Rp95.000 | 235.000 | 15 Nov: Iuran keamanan/sampah Rp140.000 · 30 Nov: Biaya admin bank Rp110.000 | 250.000 |
| Tak Terduga (`unexpected_expense`) | 12 Okt: Perbaikan pipa wastafel bocor Rp385.000 · 27 Okt: Ganti stop kontak bar Rp165.000 | 550.000 | 11 Nov: Servis darurat chiller susu Rp640.000 · 16 Nov: Ganti lampu neon sign teras Rp275.000 · 26 Nov: Kunci pintu gudang Rp180.000 | 1.095.000 |

*(Konsistensi pembelian bahan baku `direct_material`: Oktober membeli kemasan utuh **Rp53.206.000** vs konsumsi teoritis resep **Rp52.702.815** = buffer **+0,95%** / Rp503.185; November membeli **Rp61.190.500** vs konsumsi teoritis resep **Rp60.454.153** = buffer **+1,22%** / Rp736.347. Pembelian kopi & susu dipecah 2× pengiriman per bulan agar realistis.)*

### 5.5 Hasil Pool, Tarif, Utilisasi, & Rekonsiliasi ABC (Terverifikasi Eksak)

| Aktivitas (Class, Driver) | Kapasitas/Bln | Pool Okt (Rp) | Tarif Okt (Rp) | Util Okt | Pool Nov (Rp) | Tarif Nov (Rp) | Util Nov |
|---|---:|---:|---:|---:|---:|---:|---:|
| Persiapan Bahan & Dapur (`labor`, menit kerja) | 10.000 | 3.078.000 | 307,80 | 78,7% | 3.196.500 | 319,65 | 85,5% |
| Peracikan Minuman & Bar (`labor`, menit barista) | 14.000 | 7.260.000 | 518,57 | 85,5% | 7.552.500 | 539,46 | 92,8% |
| Operasi Mesin Espresso (`overhead`, shot) | 4.200 | 3.715.000 | 884,52 | 83,6% | 4.003.000 | 953,10 | 87,6% |
| Pemanasan Oven & Pantry (`overhead`, menit oven) | 2.800 | 1.575.000 | 562,50 | 77,1% | 1.684.000 | 601,43 | 90,0% |
| Sanitasi & Cuci Bar (`overhead`, siklus cuci) | 6.500 | 2.252.000 | 346,46 | 75,2% | 2.425.000 | 373,08 | 80,8% |
| Pengemasan & Serah Terima (`overhead`, unit) | 6.500 | 1.320.000 | 203,08 | 80,3% | 1.409.000 | 216,77 | 86,6% |
| **TOTAL REKONSILIASI** | | **19.200.000** | | **Terserap: Rp15.703.623 · Menganggur: Rp3.496.377 (18,21%)** | **20.270.000** | | **Terserap: Rp17.940.006 · Menganggur: Rp2.329.994 (11,49%)** |

*Seluruh utilisasi berada di rentang sehat 75,2%–92,8% (tidak ada < 60% maupun > 100%; biaya menganggur turun dari 18,21% ke 11,49% seiring kenaikan volume 5.220 → 5.630 unit).*

### 5.6 Snapshot HPP & Rekomendasi Harga Jual (16 Snapshot Resmi via `save_calculation`)

| Menu | Aturan Harga (`step = Rp500`) | HPP Okt 2026 | Harga Okt | HPP Nov 2026 | Harga Nov | Δ HPP (MoM) |
|---|---|---:|---:|---:|---:|---:|
| Es Kopi Gula Aren | Profit Margin 50% | Rp13.657,19 | **Rp27.500** | Rp14.440,01 | **Rp29.000** | +Rp782,82 (+5,7%) |
| Cafe Latte | Profit Margin 50% | Rp14.025,18 | **Rp28.500** | Rp14.911,23 | **Rp30.000** | +Rp886,05 (+6,3%) |
| Oat Caramel Latte | Profit Margin 50% | Rp20.376,93 | **Rp41.000** | Rp21.473,96 | **Rp43.000** | +Rp1.097,03 (+5,4%) |
| Iced Americano | Markup 110% | Rp9.250,94 | **Rp19.500** | Rp9.821,38 | **Rp21.000** | +Rp570,44 (+6,2%) |
| Cold Brew Botol 250ml *(y=4)* | Markup 100% | Rp11.203,14 | **Rp22.500** | Rp11.907,96 | **Rp24.000** | +Rp704,82 (+6,3%) |
| Iced Matcha Latte | Profit Margin 50% | Rp12.345,63 | **Rp25.000** | Rp13.031,12 | **Rp26.500** | +Rp685,49 (+5,6%) |
| Iced Dark Chocolate | Profit Margin 50% | Rp11.062,79 | **Rp22.500** | Rp11.471,54 | **Rp23.000** | +Rp408,75 (+3,7%) |
| Butter Croissant | Markup 90% | Rp13.193,39 | **Rp25.500** | Rp13.714,19 | **Rp26.500** | +Rp520,80 (+3,9%) |

*(Opsional: tambah 1 revisi kedua pada `Es Kopi Gula Aren` di November — mis. simulasi Markup 100% → Rp29.000 — agar badge **`Revisi #2`** di tab Riwayat langsung terlihat saat demo!)*

### 5.7 Urutan Seeding Kronologis, Idempotensi & Strategi Reset Aman

**Mengapa urutan kronologis wajib** (karena `hpp_calculate` membaca `ingredients.purchase_price` saat ini per `0001_init.sql:319`):
1. Verifikasi autentikasi, `is_member(p_workspace)`, dan workspace **benar-benar kosong** (cek `ingredients`, `products`, `activities`, `resource_costs`, `expenses`, `calculations`). Jika sudah pernah di-seed dengan marker yang sama atau tidak kosong → **tolak dengan pesan jelas** (idempoten & tidak pernah menimpa data klien!).
2. Tandai `workspaces.is_demo = true`, `rounding_step = 500`, `capacity_mode = 'capacity'`.
3. Insert 5 `ingredient_categories`, 13 `ingredients` **dengan harga Oktober 2026 (`purchased_at = '2026-10-02'`)** → trigger otomatis mencatat 13 baris `ingredient_price_history`.
4. Insert 8 `products`, `recipe_items`, 6 `activities`, `product_activity_usage`, 15 `expense_categories` + `expense_category_default_allocations`, serta 7 `recurring_expense_templates`.
5. Insert 39 transaksi `expenses` **Oktober 2026** melalui `save_expense()` → otomatis membentuk & mengalokasikan 9 pool `resource_costs` Oktober (total `Rp19.200.000`). Insert `activity_capacity` & `production_volumes` Oktober.
6. Panggil **`public.save_calculation(prod_id, '2026-10-01', method, pct)`** untuk ke-8 menu → **membekukan 8 snapshot resmi Oktober** dengan harga bahan Oktober!
7. **`UPDATE public.ingredients`** untuk 8 bahan yang naik harga pada **`2026-11-03`** → trigger otomatis menambah 8 baris `ingredient_price_history` (append-only, total 21 baris).
8. Insert 40 transaksi `expenses` **November 2026** melalui `save_expense()` → otomatis membentuk & mengalokasikan 9 pool `resource_costs` November (total `Rp20.270.000`). Insert `activity_capacity` & `production_volumes` November.
9. Panggil **`public.save_calculation(prod_id, '2026-11-01', method, pct)`** untuk ke-8 menu → **membekukan 8 snapshot resmi November** dengan harga bahan & pool November!

**Strategi Hapus / Reset Aman**:
- Karena `trg_price_history_no_delete` (`0003`) dan `trg_calc_no_delete` (`0006`) melarang hapus baris satuan selama workspace masih ada, data demo **harus dimuat ke workspace demo terpisah** (tombol **"Buat Workspace Demo Okt–Nov 2026"**).
- Menghapus/mereset demo cukup memanggil RPC `delete_demo_workspace(ws_id)` (hanya `owner` & `is_demo = true`) → `ON DELETE CASCADE` membersihkan seluruh tabel anak secara atomik **tanpa menonaktifkan trigger immutability dan tanpa menyentuh workspace produksi**.

> **Catatan Jujur untuk Demo Live**: Karena `hpp_calculate` (`0001_init.sql:319`) membaca harga bahan terkini (`D-08`), membuka **Riwayat HPP Oktober 2026** menampilkan angka historis Oktober yang tepat (`Es Kopi Gula Aren Rp13.657`), sedangkan membuka pratinjau live **Hitung HPP** lalu memutar periode mundur ke Oktober akan memakai harga bahan November dengan tarif aktivitas Oktober. Tampilkan catatan kecil di UI bila periode live < bulan perubahan harga bahan terakhir.

---

## Bagian 6 — Spesifikasi UI/UX (Selaras Desain Editorial Allamanda)

Seluruh layar mempertahankan desain yang sudah disetujui (`docs/05-UI-GUIDE.md`): latar `#FFFFFF`, tinta `#111111`, abu sekunder `#777777`, hairline `#EBEBEB`, kartu `#F6F6F6`, aksen oranye tunggal **`#F26A1B`**, tipografi **`Outfit`**, **tanpa** dark theme, **tanpa** emoji, **tanpa** animasi berlebihan, target sentuh ≥ 44 px.

### 6.1 Evaluasi Penempatan Navigasi

| Opsi | Struktur | Penilaian |
|---|---|---|
| **Opsi A (Direkomendasikan)** | Pertahankan **5 tab bawah** (`Beranda`, `Bahan`, `Resep`, **`Biaya`**, `Laporan`). Tab 4 (`Biaya`, ikon `account_balance_wallet_outlined` / `tune_outlined`) memiliki switcher 2 segmen: **`Pengeluaran`** (default harian) & **`ABC`**. Tab 5 (`Laporan`) menambah segmen **`Pengeluaran`** (`Rekonsiliasi` \| `Pengeluaran` \| `Riwayat` \| `Analisis`). CTA cepat **"Catat Pengeluaran"** di Beranda. | **Terbaik** — menjaga kenyamanan layar 360–412 px, konsisten dengan kontrak 5 tab `docs/05-UI-GUIDE.md`, menempatkan entri pengeluaran 1 tap dari bottom bar. |
| Opsi B | Ubah bottom bar menjadi 6 tab (`Beranda`, `Bahan`, `Resep`, `Pengeluaran`, `ABC`, `Laporan`). | Ditolak — label "Pengeluaran" terpotong di 360 px dan menyalahi panduan 5 tab. |
| Opsi C | Sembunyikan pencatatan pengeluaran di dalam Tab 5 `Laporan`. | Ditolak — mencampur laporan baca-saja dengan alur input transaksi harian. |

*(Penggantian label Tab 4 dari `ABC` → `Biaya` atau tetap `ABC` dapat dikonfirmasi cepat di `Q-27`; rute internal `/abc/...` tetap dipertahankan agar tidak memutus test eksisting, dengan rute baru `/biaya/pengeluaran/...`.)*

### 6.2 Peta Layar & Rute Baru (`go_router`)

| Rute | Layar | Parent Navigator | Fungsi Utama |
|---|---|---|---|
| `/biaya` *(atau Tab 4 `/abc`)* | `CostsAndExpensesHubScreen` | Shell Tab 4 | Switcher 2 segmen: **`Pengeluaran`** (overview + daftar) & **`Pengaturan ABC`** (`AbcHubScreen` eksisting) |
| `/abc/pengeluaran/baru` | `ExpenseFormScreen` | Root | Tambah transaksi pengeluaran + upload/kompresi nota + info anti hitung ganda |
| `/abc/pengeluaran/:id` | `ExpenseDetailScreen` | Root | Detail transaksi, preview nota, link ke pool `resource_costs` ABC terkait, tombol Ubah/Hapus |
| `/abc/pengeluaran/:id/edit` | `ExpenseFormScreen` | Root | Edit transaksi (re-sync pool ABC otomatis via `save_expense`) |
| `/abc/pengeluaran/kategori` | `ExpenseCategoriesScreen` | Root | CRUD kategori + arsip `is_active = false` + tombol *"Atur Alokasi Default 100%"* |
| `/abc/pengeluaran/kategori/:id/alokasi` | `CategoryDefaultAllocationScreen` | Root | Editor alokasi default 100% (memakai ulang `AllocationMath`!) |
| `/abc/pengeluaran/rutin` | `RecurringExpensesScreen` | Root | Daftar template biaya rutin bulanan + tombol 1-klik *"Terapkan ke Bulan Ini"* |
| Tab 5 `/laporan` (sub-tab baru) | `ExpenseReportTab` | Shell Tab 5 | Breakdown kategori (`fl_chart` horizontal/vertical bar), jembatan Full Expense-to-HPP, perbandingan MoM |
| AppBar `AppShell` | `WorkspaceSwitcherSheet` | Modal bottom sheet | Pindah workspace (Produksi ↔ Demo), buat workspace baru, buat/hapus **Workspace Demo Okt–Nov 2026** |

### 6.3 Deskripsi Singkat Layar Kunci & Penanganan State

- **Banner Mode Demo**: Jika `workspace.isDemo == true`, tampilkan strip tipis di bawah AppBar (`AppColors.warningSurface`): `Mode Demo (Data Simulasi — bukan data nyata Allamanda)`.
- **Overview Pengeluaran (Tab 4 → `Pengeluaran`)**:
  - `PeriodSelectorBar` + tombol utama hitam `Catat Pengeluaran` + shortcut chips (`Kategori`, `Pos Rutin`).
  - `BracketCard` hero: **Total Pengeluaran Bulan Ini** (`Rp80.651.000`), sub-teks `Kas keluar Rp79.151.000 · Non-kas Rp1.500.000`, dan 4 mini-angka klasifikasi (`ABC/HPP`, `Bahan Baku`, `Periode`, `Tak Terduga`).
  - Filter chip klasifikasi (`Semua`, `Masuk HPP`, `Bahan Baku`, `Periode`, `Tak Terduga`) + pencarian teks ringan.
  - Daftar transaksi bergaris hairline (`.rw`): tanggal (`19 Okt`), nama transaksi, badge kategori & klasifikasi, ikon klip kecil bila ada foto nota, dan nominal tabular di kanan.
- **Form Pengeluaran (`ExpenseFormScreen`)**:
  - Kategori dropdown (dengan tombol `+ Kategori baru` inline), otomatis mengisi default `classification`.
  - Chip pilihan 5 klasifikasi dengan penjelasan 1 kalimat bahasa Indonesia awam (tanpa jargon).
  - Banner info otomatis:
    - `direct_material`: *"Dicatat di laporan pengeluaran kas saja; tidak dimasukkan ke pool ABC agar tidak dihitung ganda dengan resep."*
    - `abc_labor` / `abc_overhead`: *"Akan otomatis masuk ke pool biaya ABC periode terpilih."* (+ toggle lanjutan `Gabung ke pool kategori` vs `Alokasi khusus transaksi ini`).
    - `period_expense` / `unexpected_expense`: *"Dicatat terpisah di laporan operasional; tidak membebani HPP per menu."*
  - Nominal (`IndonesianNumberParser`), tanggal transaksi (`showDatePicker`), periode akuntansi (default bulan tanggal transaksi), metode bayar, `SourceNoteSection` (`Estimasi`/`Aktual` + wajib `source_note`), catatan opsional, dan upload foto nota opsional (reusable `AdaptiveProductImageCompressor`).
- **Penyesuaian `ResourceCostsScreen` (Tab 4 → `ABC` → Langkah 2)**:
  - Baris `source_type = 'expense_ledger'` menampilkan badge `Dari Pengeluaran (N tx)`, tombol **`Atur Alokasi 100%`** tetap aktif, sedangkan tombol edit/hapus diganti **`Lihat Transaksi`** (mengarah ke daftar pengeluaran terfilter kategori tersebut).
- **Semua State Wajib**:
  - **Loading**: `AppLoadingView` dengan label kontekstual bahasa Indonesia.
  - **Empty**: `AppEmptyView` memandu (*"Belum ada pengeluaran pada bulan ini"*, CTA `Catat Pengeluaran Pertama` atau `Terapkan Pos Rutin`).
  - **Success**: Banner hijau/snackbar ringkas dengan tautan langsung bila pool ABC baru membutuhkan alokasi 100%.
  - **Error**: `AppErrorView` / `InlineErrorBanner` eksplisit via `AppErrorMapper.map(error)` (tidak pernah `try/catch` kosong).

---

## Bagian 7 — Roadmap Implementasi Bertahap (FASE 7)

Setiap tahap menggunakan branch terpisah `phase7/<tahap>`, lulus `flutter analyze`, `flutter test`, dan CI `engine` (termasuk seluruh test regresi emas & upgrade migrasi) sebelum merge `--no-ff` ke `main`.

| Tahap | Branch | Ruang Lingkup & Perubahan Utama | Estimasi Kompleksitas | Kriteria Penerimaan & Uji Wajib |
|---|---|---|---|---|
| **7.0 Foundation DB & CI** | `phase7/db-foundation` | Tambah `0007_operational_expenses_schema.sql` & `0008_operational_expenses_rpcs.sql`; tambah `'phase7/**'` di `.github/workflows/ci.yml`; tulis `supabase/tests/expenses_test.sql` & `migration_0007_0008_upgrade_test.sql`. | **Sedang–Tinggi** | `golden_abc.sql`, `rls_test.sql`, `data_entry_test.sql`, `migration_0006_upgrade_test.sql` tetap 100% PASS; test SQL baru membuktikan roll-up atomik, anti hitung ganda, blokir edit manual `expense_ledger`, RLS lintas workspace, `delete_demo_workspace` menolak workspace non-demo. |
| **7.1 Kategori, Form & Daftar Pengeluaran** | `phase7/expenses-core` | Fitur `lib/features/expenses/` (`domain/`, `data/`, `presentation/`): model immutable `Decimal`, repository via RPC `save_expense`/`delete_expense`, `ExpenseCategoriesScreen`, `CategoryDefaultAllocationScreen`, `ExpenseFormScreen` (+ kompresi foto nota reuse `AdaptiveProductImageCompressor`), `ExpenseDetailScreen`, dan hub Tab 4. | **Tinggi** | Unit test model/parser/payload (0 `double` finansial); widget test CRUD kategori, warning anti hitung ganda, create/edit/delete pengeluaran, upload nota gagal tidak menghilangkan isi form, `ResourceCostsScreen` mengunci edit manual baris `expense_ledger`. |
| **7.2 Pos Rutin & Workspace Switcher** | `phase7/recurring-workspace` | `RecurringExpensesScreen` (`apply_recurring_expenses` idempoten), `selectedWorkspaceIdProvider`, `WorkspaceSwitcherSheet` di AppBar `AppShell`, dan banner `Mode Demo` bila `workspace.isDemo`. | **Sedang** | Widget test terapkan pos rutin 2× tidak menciptakan duplikasi; owner bisa switch workspace & hapus workspace demo; admin tidak melihat tombol hapus workspace demo. |
| **7.3 Laporan Pengeluaran & Ekspor** | `phase7/expense-reports` | Sub-tab `Pengeluaran` di Tab 5 `Laporan` (grafik `fl_chart`, breakdown 5 klasifikasi, jembatan rekonsiliasi 3 tingkat `full_cost_reconciliation`, perbandingan MoM); perluas `PdfReportBuilder` & `ExcelReportBuilder` (tambah sheet `Pengeluaran` pada Laporan Periode, tetap `excel.encode()` + font `Outfit`). | **Sedang** | Unit test `ExpenseReportAggregator` (murni `Decimal`), round-trip decode `.xlsx` dengan sheet `Pengeluaran`, stress test PDF multi-page, widget test empty/1-month/MoM states. |
| **7.4 Generator Data Demo Okt–Nov 2026** | `phase7/demo-oct-nov-2026` | `tools/gen_demo_oct_nov_2026.py` + `0009_seed_demo_oct_nov_2026.sql` (`seed_demo_oct_nov_2026`) + cek `git diff --exit-code` di CI + `supabase/tests/demo_oct_nov_2026_test.sql` + UI tombol **"Buat Workspace Demo Okt–Nov 2026"**. | **Sedang** | SQL test memverifikasi: 13 bahan, 21 riwayat harga, 8 menu, 6 aktivitas, 39 tx Okt (`Rp80.651.000`), 40 tx Nov (`Rp90.300.500`), 16+ snapshot `calculations` via `save_calculation()`, selisih rekonsiliasi = `0`, idempoten (tolak workspace tak kosong), hapus bersih via `delete_demo_workspace`. |
| **7.5 Integrasi E2E, Preview Chrome & Docs** | `phase7/integration` | Test E2E penuh (catat pengeluaran → sinkron ABC → hitung HPP → simpan snapshot → laporan & ekspor → reset demo), perbarui `.dart_tool/preview_fx01_main.dart` dengan dataset demo Okt–Nov 2026 lengkap, verifikasi Chrome `412×915`, perbarui `docs/04`, `docs/08`, `docs/09`, audit final sebelum **GATE 7**. | **Rendah–Sedang** | 0 issue `flutter analyze`, 100% `flutter test` lulus, CI `main` GREEN, 0 console error / overflow di Chrome, 0 diff pada berkas beku `0001`–`0006` + `golden_abc.sql`. |

**Ketergantungan antar tahap**: `7.0 → 7.1 → {7.2, 7.3} → 7.4 → 7.5`. (Tahap `7.2` dan `7.3` dapat dikerjakan berurutan atau paralel setelah `7.1` selesai.)

---

## Bagian 8 — Penilaian Risiko & Mitigasi

| Kategori | Risiko | Tingkat | Mitigasi Spesifik |
|---|---|---|---|
| **Finansial** | Hitung ganda bahan baku / kemasan (user mencatat invoice kopi/cup sebagai `abc_overhead`). | **Tinggi** | Default kategori `Pembelian Bahan Baku & Kemasan Resep` = `direct_material`; constraint DB menolak `resource_cost_id` pada `direct_material`; banner peringatan jelas saat memilih `Kemasan`. |
| **Finansial** | Hitung ganda saat migrasi dari `resource_costs` manual lama (user sudah punya `"Gaji barista"` manual lalu menambah transaksi gaji di Pengeluaran). | **Tinggi** | Kolom `source_type` (`manual` vs `expense_ledger`); rekonsiliasi menampilkan keduanya terpisah; warning UI jika periode sama masih punya baris `manual`. |
| **Finansial** | Salah membebankan biaya periode / tak terduga ke HPP (mendistorsi harga jual). | **Sedang** | 5 klasifikasi eksplisit; hanya `abc_labor` & `abc_overhead` yang dapat disinkronkan ke `resource_costs`; `unexpected_expense` dipisahkan di laporan. |
| **Finansial** | Kebingungan user saat membuka pratinjau live `Hitung HPP` untuk bulan lalu (`Oktober 2026`) setelah harga bahan berubah di November (`D-08`). | **Sedang** | Edukasi & catatan kontekstual di UI: angka historis resmi dibaca dari `Riwayat` (`calculations`), bukan hitung ulang live; opsi future `point-in-time pricing` dicatat terpisah tanpa mengubah `formula_version = 1`. |
| **Integritas Data** | Drift antara `SUM(expenses)` dan `resource_costs.amount`. | **Tinggi** | RLS `expenses` `SELECT`-only; seluruh mutasi melalui RPC atomik `save_expense()`/`delete_expense()`; trigger menolak edit/hapus manual pada `resource_costs` bertipe `expense_ledger`. |
| **Integritas Data** | Transaksi pengeluaran non-kas (penyusutan) tercampur sebagai arus kas keluar. | **Sedang** | Nilai enum `payment_method = 'non_cash'`; laporan selalu memisahkan `Kas keluar` vs `Non-kas (penyusutan)`. |
| **Migrasi & CI** | Merusak test emas / `0005_seed_demo_data.sql` (`git diff --exit-code`). | **Sedang** | `0001`–`0006` tidak diubah; generator baru terpisah (`gen_demo_oct_nov_2026.py`); test upgrade SQL khusus di CI. |
| **RLS & Keamanan** | Kebocoran data pengeluaran/nota lintas workspace atau terhapusnya workspace produksi oleh fungsi reset demo. | **Tinggi** | Composite FK `(workspace_id, id)` di semua tabel baru; RLS `is_member(workspace_id)` + validasi `CASE WHEN` UUID pada bucket `expense-receipts`; `delete_demo_workspace` wajib `role = 'owner'` **DAN** `is_demo = true`. |
| **Kuota Free Tier** | Lampiran foto nota memenuhi batas Storage 1 GB Supabase Free. | **Rendah–Sedang** | Kompresi klien WebP/JPEG ≤ 200 KB (`AdaptiveProductImageCompressor`) + batas server 300 KB (~45 MB/tahun untuk 300 nota). |
| **UX** | Non-akuntan bingung memilih 5 istilah klasifikasi biaya. | **Sedang** | Gunakan label Indonesia sederhana di UI (*"Pembelian Bahan"*, *"Tenaga Kerja (HPP)"*, *"Operasional Produksi (HPP)"*, *"Biaya Kantor & Promo"*, *"Tak Terduga"*), default otomatis dari kategori, dan tooltip 1 kalimat. |

---

## Bagian 9 — Pertanyaan yang Membutuhkan Konfirmasi Klien vs Keputusan Teknis

### 9.1 Pertanyaan Bisnis Nyata (Perlu Konfirmasi Pemilik/Klien — Tidak Memblokir Start!)

| ID | Pertanyaan Bisnis | Default Aman yang Diusulkan (Jika Belum Dijawab) | Status |
|---|---|---|---|
| **Q-24** | Bagaimana status transaksi pembelian bahan baku (`direct_material`): apakah pemilik ingin mencatat **semua invoice belanja bahan** di Pengeluaran, atau hanya biaya non-bahan (karena harga bahan sudah ada di tab Bahan)? | **Keduanya didukung**: kategori `Pembelian Bahan Baku` tersedia sebagai `direct_material` (tercatat di laporan kas keluar, otomatis dikecualikan dari `resource_costs`). Pemilik bebas memakainya atau hanya mencatat biaya non-bahan. | `ASUMSI` |
| **Q-25** | Untuk biaya campuran seperti **sewa ruko** (area bar/dapur vs area duduk tamu) atau **listrik** (mesin vs AC ruang tamu), berapa rasio porsi produksi Allamanda sebenarnya? | Pada v1, dicatat sebagai 2 baris terpisah (contoh demo: 60% produksi `abc_overhead` / 40% non-produksi `period_expense`), dapat disesuaikan bebas oleh pemilik tanpa hardcode. | `ASUMSI` |
| **Q-26** | Apakah peran **`admin`** boleh mengubah/menghapus transaksi pengeluaran yang sudah dicatat, atau hanya boleh mencatat baru sementara edit/hapus khusus **`owner`**? | Mengikuti kontrak eksisting (`0001_init.sql` & `Q-07`): `owner` dan `admin` sama-sama dapat CRUD pengeluaran (`created_by`/`updated_by` tercatat untuk audit). | `ASUMSI` |
| **Q-27** | Apakah lampiran bukti nota cukup berupa **foto (WebP/JPEG ≤ 300 KB)** atau juga membutuhkan unggah file **PDF invoice**? | Foto `image/webp` & `image/jpeg` ≤ 300 KB (nol paket baru, ramah kuota Free Plan 1 GB). PDF dapat ditambahkan di iterasi berikutnya jika dibutuhkan. | `ASUMSI` |
| **Q-28** | Apakah label Tab 4 di navigasi bawah lebih nyaman diubah dari **`ABC`** menjadi **`Biaya`** (berisi sub-tab `Pengeluaran` & `ABC`) agar lebih akrab bagi pemilik non-akuntan? | Mengubah label visual Tab 4 menjadi **`Biaya`** dengan tetap mempertahankan 5 tab bawah & rute `/abc` di belakang layar. | `ASUMSI` |
| **Q-29** | Apakah biaya **Internet/Wi-Fi** Allamanda dianggap biaya periode non-HPP (`period_expense`) atau sebagian dialokasikan ke overhead produksi (mis. untuk terima order online)? | Default kategori `Internet & Wi-Fi` = `period_expense` (non-HPP), namun pemilik dapat mengubah klasifikasi kategori kapan saja. | `ASUMSI` |
| **Q-30** | Pertanyaan bisnis terdahulu dari `docs/08-DECISIONS-AND-OPEN-QUESTIONS.md` (`Q-06`, `Q-07`, `Q-15`, `Q-20`, `Q-21`) serta pengumpulan data lapangan nyata **FX-02** tetap terbuka. | Tetap mempertahankan status `ASUMSI` dan validasi FX-02 terpisah dari data demo simulasi Okt–Nov 2026. | `ASUMSI` |

### 9.2 Keputusan Teknis yang Sudah Dapat Ditetapkan (Siap Dieksekusi Setelah Approval)

- Memakai **Opsi A** (dual-layer ledger + sinkronisasi atomik RPC ke `resource_costs`) tanpa mengubah `0001`–`0006` maupun `formula_version = 1`.
- Memakai roll-up default `category_pool` dengan opsi per-transaksi `individual`.
- Memakai `SELECT`-only RLS pada `expenses` + mutasi via `save_expense()` / `delete_expense()` untuk menjamin sinkronisasi atomik tanpa bypass.
- Mengembalikan semua nominal `NUMERIC` pada RPC baru (`expense_period_summary`, `full_cost_reconciliation`) sebagai `TEXT` (`::text`) agar Flutter parsing `Decimal.parse` bebas galat `double` (`D-20`).
- Mempertahankan `0005_seed_demo_data.sql` (`FX-01`) utuh dan menyediakan generator baru `tools/gen_demo_oct_nov_2026.py` → `0009_seed_demo_oct_nov_2026.sql` untuk workspace demo terpisah (`is_demo = true`).
- Menggunakan kembali `AdaptiveProductImageCompressor`, `SourceNoteSection`, `AllocationMath`, `fl_chart ^1.3.2`, `pdf ^3.12.0` (`Outfit` TTF lokal), dan `excel ^4.0.6` (`excel.encode()`) — **tanpa menambah satu pun dependency baru** di `pubspec.yaml`!
- Menghasilkan seluruh 16+ snapshot `calculations` Oktober & November 2026 melalui RPC resmi `public.save_calculation()` dalam urutan kronologis.

---

## Lampiran — Ringkasan Prasyarat Persetujuan

Sebelum Tahap 7.0 dimulai, mohon konfirmasi:
1. Apakah Anda menyetujui **tag `gate-6`** dibuat lebih dulu pada commit `b8acc70` *(opsional, disarankan sebagai baseline bersih sebelum FASE 7)*?
2. Apakah Anda menyetujui pendekatan **Opsi A** (dual-layer ledger + migrasi aditif `0007`–`0009`, `0001`–`0006` tetap beku)?
3. Apakah default sementara pada `Q-24`–`Q-29` (termasuk label Tab 4 `Biaya`, lampiran foto ≤ 300 KB, dan penyertaan template pos rutin) disetujui, atau ada yang ingin diubah sebelum implementasi?
