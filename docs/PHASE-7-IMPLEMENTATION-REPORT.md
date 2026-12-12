# Phase 7 Implementation Report — Operational Expenses + Complete Demo Data

- **Project:** Allamanda Kopi Bintaro — HPP Management Application (Activity-Based Costing)
- **Branch:** `phase7/operational-expenses` (branched from `main` @ `b8acc704dcff920be930f38ef8d917c41d40b524`)
- **Primary Specification:** `docs/PHASE-7-OPERATIONAL-EXPENSES-AND-DEMO-DATA.md`
- **Release Tag Policy:** No release tag (`gate-6` / `gate-7`) was created; `main` remains untouched pending review and approval.
- **New `pubspec.yaml` Dependencies:** **None (0)** — reuses `supabase_flutter`, `flutter_riverpod`, `go_router`, `decimal`, `fl_chart`, `pdf` (bundled Outfit TTF), `printing`, `excel` (`excel.encode()`), `share_plus`, `web`, `image_picker`, `flutter_image_compress`.

---

## 1. Executive Summary

Phase 7 transforms the application from an HPP calculator into the central single-entry operational expense & ABC costing platform for Allamanda Kopi Bintaro, accompanied by a complete, deterministic, realistic two-month simulation dataset (**October–November 2026**) isolated behind `workspaces.is_demo = true`.

Key principles preserved throughout:
- **Zero double counting:** Only `abc_labor` and `abc_overhead` synchronize into `public.resource_costs` (`source_type = 'expense_ledger'`). Raw material invoices (`direct_material`) stay in the expense ledger for cashflow reporting & indicative recipe variance backtest without entering ABC pools. `period_expense` and `unexpected_expense` remain separated outside HPP.
- **Zero `double` in financial calculations:** PostgreSQL `NUMERIC` is the source of truth; `expense_period_summary` and `full_cost_reconciliation` return every `NUMERIC` value serialized as **`TEXT`** (`::text`), parsed with exact `Decimal.parse` in Dart.
- **Frozen baseline intact:** Migrations `0001`–`0006`, `supabase/tests/golden_abc.sql`, `docs/golden/fx01.json`, `tools/abc_reference.py`, and `tools/fixtures.py` were **never modified**.

---

## 2. Database & Backend Changes (Migrations 0007–0009)

| File | Purpose |
|---|---|
| `supabase/migrations/0007_operational_expenses_schema.sql` | Enums (`expense_classification`, `payment_method`, `expense_allocation_mode`, `resource_cost_source`); `workspaces.is_demo`; tables `expense_categories`, `expense_category_default_allocations` (deferrable `SUM = 100` trigger), `recurring_expense_templates`, `expenses` (`SELECT`-only RLS, composite FKs, `ON DELETE NO ACTION` on `category_id`, 4 operational indexes); additive linkage columns on `resource_costs` + `trg_rc_protect_expense_ledger`; private Storage bucket `expense-receipts` (300 KB limit, WebP/JPEG, UUID-guarded RLS). |
| `supabase/migrations/0008_operational_expenses_rpcs.sql` | Atomic `SECURITY DEFINER` RPCs `save_expense`, `delete_expense`, `apply_recurring_expenses`, `seed_default_expense_categories`, `delete_demo_workspace`, plus `save_category_default_allocations`, `expense_period_summary` (exact `::text`), and `full_cost_reconciliation` (exact `::text`). |
| `tools/gen_demo_oct_nov_2026.py` + `supabase/migrations/0009_seed_demo_oct_nov_2026.sql` | Deterministic generator & on-demand RPCs `seed_demo_oct_nov_2026(p_workspace)` and `create_and_seed_demo_oct_nov_2026(p_name)` (verified with `fractions.Fraction`; zero auto-insert on migration). |
| `supabase/tests/expenses_test.sql` | 12-section test suite covering RLS, direct `INSERT` block, multi-token PLN roll-up, `bool_or(is_estimate)`, auto-copied default 100% splits, manual `UPDATE`/`DELETE` lock on `expense_ledger` rows, non-ABC non-leakage, individual allocation mode + inline split, exact summary/reconciliation (`sync_gap = 0`), reclassification & empty pool cleanup, recurring idempotency, cross-tenant isolation, and `delete_demo_workspace` guards (`owner` + `is_demo = true`). |
| `supabase/tests/demo_oct_nov_2026_test.sql` | 8-section test suite verifying exact record counts, `[SIMULASI DEMO]` markers, exact Oct/Nov totals, `sync_gap = 0`, 17 official `save_calculation()` snapshots, HPP escalation across months, re-seed rejection, and clean cascading deletion with 0 orphans. |
| `supabase/tests/migration_0007_0008_upgrade_test.sql` | Idempotent re-run verification of `0007` and `0008`. |

### Defect Found & Fixed During Phase 7 CI Verification (Run #36 → #37)
- **Finding:** CI Run #36 failed `expenses_test.sql` check `[4a]` (`manual UPDATE on expense_ledger resource_cost was allowed`) because `set_config('allamanda.expense_sync', '1', true)` persisted across statements inside the same SQL transaction. During inspection, a second bug was caught in `_sync_individual_expense_pool`: `if not found` checked the second `SELECT` (`resource_costs`) rather than `v_exp.id is null`.
- **Fix (commit `a7a8a7e`):** Saved & restored `v_prev_sync` before every return path across `_sync_category_expense_pool`, `_sync_individual_expense_pool`, `save_expense`, `delete_expense`, and `delete_demo_workspace`, and changed `not found` to `v_exp.id is null`.
- **Verification:** CI Run #37 (`https://github.com/usamah25/HPP-Allamanda-CoffeShop/actions/runs/47251718771`) passed 100% (`engine` & `test` GREEN).

---

## 3. Flutter Application Changes

### Feature Module: `lib/features/expenses/`
- **`domain/expense_models.dart`**: Enums (`ExpenseClassification`, `PaymentMethod`, `ExpenseAllocationMode`), immutable models (`ExpenseCategory`, `CategoryDefaultAllocation`, `ExpenseRecord`, `ExpenseInput`, `RecurringExpenseTemplate`, `RecurringExpenseInput`, `CategoryExpenseBreakdown`, `ExpensePeriodSummary`, `FullCostReconciliation`, `MonthlyExpenseTrendPoint`), and pure-`Decimal` `ExpenseAggregator`.
- **`data/expense_repository.dart`**: `ExpenseRepository` interface + `SupabaseExpenseRepository` strictly routing all mutations through `save_expense` / `delete_expense` / `apply_recurring_expenses` RPCs, parsing summary & reconciliation with `Decimal.parse`, and handling optional receipt compression (≤ 200 KB via `AdaptiveProductImageCompressor`) + orphan cleanup on DB failure (`D-17`).
- **`presentation/expense_providers.dart`**: Riverpod providers with full cross-module invalidation (`resourceCostsProvider`, `dataReadinessProvider`, `periodReconciliationProvider`, `hppCalculationProvider`, `expenseSummaryProvider`, `fullCostReconciliationProvider`).
- **`presentation/costs_and_expenses_hub_screen.dart`**: Tab 4 (`Biaya` / `/abc`, preserving `nav_tab_abc` key) 2-segment hub (`Pengeluaran` default + `Pengaturan ABC` embedding `AbcHubScreen`). Keeps the approved 5-tab bottom bar.
- **`presentation/expenses_overview_tab.dart`**: Hero summary `BracketCard` (Total, Kas vs Non-Kas, MoM delta badge, 4 classification tiles), interactive top-5 category bars, search input, classification filter pills, category dropdown filter, and hairline transaction ledger.
- **`presentation/expense_form_screen.dart`**: Add/edit transaction form with inline quick-create category dialog, 5 classifications with plain Indonesian explanations, contextual anti-double-counting banner (plus warning when manual `resource_costs` exist in the period), `category_pool` vs `individual` mode toggle, optional inline 100% ABC split (`AllocationMath`), date & period pickers, payment method chips, `SourceNoteSection`, notes, and optional receipt upload/preview.
- **`presentation/expense_detail_screen.dart`**: Full transaction metadata, receipt signed-URL preview, direct link to ABC 100% allocation, edit, and atomic delete with confirmation dialog.
- **`presentation/expense_categories_screen.dart`** & **`category_default_allocation_screen.dart`**: Category CRUD, 1-click 15 default presets, archive/reactivate (`is_active`), and atomic 100% default ABC allocation editor (auto-balance last row + clear option).
- **`presentation/recurring_expenses_screen.dart`**: Recurring template CRUD + idempotent `Terapkan ke Bulan` button showing exact generated count.

### Integration, Workspace Switcher & Exports
- **Resource Cost Locking (`lib/features/costs/`):** Added `ResourceCostSource` (`manual` | `expense_ledger`) and linkage fields. In `ResourceCostsScreen`, ledger-managed rows display a `Dari Pengeluaran` badge, keep `Atur/Ubah Alokasi 100%` active, and replace Edit/Delete icons with `Lihat Transaksi`.
- **Workspace Switcher & `DEMO` Guard (`lib/features/auth/`, `lib/features/shell/`):** Added `Workspace.isDemo`, `DemoWorkspaceRepository` (`create_and_seed_demo_oct_nov_2026`, `delete_demo_workspace`), `selectedWorkspaceIdProvider`, tappable AppBar workspace title opening `WorkspaceSwitcherSheet`, persistent amber `DEMO` banner when `workspace.isDemo == true`, and strictly `owner`-only delete action on `is_demo = true` workspaces.
- **Beranda Shortcut (`lib/features/readiness/presentation/data_readiness_screen.dart`):** Added `Catat Pengeluaran Operasional` CTA under `Hitung HPP` and `Buat Workspace Demo Okt–Nov 2026` inside the empty-workspace onboarding box.
- **Error Mapping (`lib/core/errors/app_failure.dart`):** Actionable Indonesian guidance for Phase 7 database validation & lock errors.
- **Expense Report Tab (`lib/features/reports/presentation/expense_report_tab.dart` & `reports_hub_screen.dart`):** Added 2nd sub-tab `Pengeluaran` (`Rekonsiliasi` | `Pengeluaran` | `Riwayat` | `Analisis`) featuring monthly summary + MoM delta, 5-classification `fl_chart` `BarChart`, category progress bars, multi-month `fl_chart` `LineChart`, 3-tier `full_cost_reconciliation` bridge (`sync_gap = Rp0` + indicative recipe variance), and multi-period HPP comparison table (Oct → Nov).
- **Extended PDF & Excel Exports (`pdf_report_builder.dart`, `excel_report_builder.dart`, `period_export_card.dart`):** Optional backwards-compatible parameters adding Section 3 (`Ringkasan & Daftar Pengeluaran Operasional`) in A4 PDF (bundled `Outfit` TTF) and Sheet 4 (`Pengeluaran`) + summary rows in `.xlsx` (strictly via `excel.encode()`, never `excel.save()`).

### Defect Caught & Fixed During Flutter Widget Testing
- `SecondaryButton` defaults to `expand: true` (`double.infinity` width), causing a `RenderFlex` layout assertion when placed directly inside a `Row` in `ResourceCostsScreen` (`Lihat Transaksi`) and `ExpenseCategoriesScreen` (`15 Bawaan`). Fixed by passing `expand: false`.

---

## 4. October–November 2026 Demo Dataset Summary (`[SIMULASI DEMO]`)

| Metric | October 2026 | November 2026 | Delta (MoM) |
|---|---:|---:|---:|
| Transactions | 39 | 40 | +1 |
| `direct_material` (whole-pack invoices) | Rp53.206.000 | Rp61.190.500 | +Rp7.984.500 (+15,0%) |
| `abc_labor` (barista payroll & overtime) | Rp8.400.000 | Rp8.850.000 | +Rp450.000 (+5,4%) |
| `abc_overhead` — cash | Rp9.300.000 | Rp9.920.000 | +Rp620.000 (+6,7%) |
| `abc_overhead` — non-cash (depreciation) | Rp1.500.000 | Rp1.500.000 | Rp0 |
| **Total ABC Pool (`resource_costs`)** | **Rp19.200.000** | **Rp20.270.000** | **+Rp1.070.000 (+5,6%)** |
| Absorbed into menus | Rp15.703.623,03 | Rp17.940.006,34 | +Rp2.236.383,31 |
| Unused capacity | Rp3.496.376,97 (18,21%) | Rp2.329.993,66 (11,49%) | -Rp1.166.383,31 |
| `period_expense` (non-HPP) | Rp7.695.000 | Rp7.745.000 | +Rp50.000 (+0,6%) |
| `unexpected_expense` (non-HPP) | Rp550.000 | Rp1.095.000 | +Rp545.000 (+99,1%) |
| **Grand Total All Expenses** | **Rp80.651.000** | **Rp90.300.500** | **+Rp9.649.500 (+12,0%)** |
| Cash Outflow | Rp79.151.000 | Rp88.800.500 | +Rp9.649.500 |
| Sync Gap (`abc_eligible - synced_rc`) | Rp0 | Rp0 | Rp0 |
| Theoretical recipe material (backtest) | Rp52.702.815 | Rp60.454.153 | Buffer +0,95% / +1,22% |
| Saved Official Snapshots (`save_calculation`) | 8 | 9 (incl. 2nd rev. Es Kopi Gula Aren) | Total: 17 |

*(Master data: 13 ingredients across 5 categories, 21 append-only `ingredient_price_history` rows with 8 Nov price rises, 8 menus, 6 ABC activities with 75,2%–92,8% utilization, 15 expense categories + 9 default 100% splits, 8 recurring templates.)*

---

## 5. Technical Decisions, Assumptions & Pending Client Validation

- New decisions & assumptions added to `docs/08-DECISIONS-AND-OPEN-QUESTIONS.md`: `D-26`–`D-29` and open client questions `Q-24`–`Q-29` (status `ASUMSI` pending owner confirmation).
- Field validation **FX-02** with real Allamanda Kopi Bintaro numbers remains deferred (`docs/11-FX02-VALIDATION-PROTOCOL.md`). Demo numbers are explicitly labeled `[SIMULASI DEMO]` and `DEMO`.

---

## 6. Verification Checklist (Filled Upon Final Run)

- Frozen files (`0001`–`0006`, `golden_abc.sql`, `fx01.json`, `abc_reference.py`, `fixtures.py`): **0 diffs**
- `service_role` in `lib/`: **0 usages**
- `excel.save(` in `lib/`: **0 usages** (`excel.encode()` only)
- `double` in `lib/features/expenses/{domain,data}/`: **0 occurrences**
- `python tools/test_reference.py`: **8/8 PASSED**
- `python tools/test_verify_fx02.py`: **5/5 PASSED**
- `python tools/gen_demo_oct_nov_2026.py && git diff --exit-code`: **PASSED (deterministic)**
- `flutter analyze --no-pub`: **0 issues** (`No issues found!`)
- `flutter test --no-pub`: **180/180 PASSED** (`164` existing + `16` new Phase 7 unit/repository/widget/export tests, 0 Helvetica warnings)
- Chrome preview QA (`http://localhost:8088`, Desktop `1280×800` & Mobile `412×915`): **PASSED** — 0 console errors, 0 failed network requests, 0 RenderFlex overflows. Verified:
  - November 2026: `Rp90.300.500` (40 tx, ABC pool `Rp20.270.000`, `+12% MoM`)
  - October 2026: `Rp80.651.000` (39 tx, ABC pool `Rp19.200.000`)
  - Live search (`PLN` → 2 tx = `Rp2.460.000`), classification filter, 15 preset categories (`Default 100%`), 8 recurring templates (`Rp20.805.000/bln`)
  - Live atomic create (`Token Listrik QA`, `Rp100.000`) → `Rp90.400.500` / ABC `Rp20.370.000` → delete → reverts cleanly to `Rp90.300.500` / ABC `Rp20.270.000`
  - `ResourceCostsScreen` ledger lock (`Dari Pengeluaran` badge + `Lihat Transaksi`, no edit/delete icons)
  - `WorkspaceSwitcherSheet` switching between `Demo Okt–Nov 2026` (`DEMO` banner visible, delete icon shown for `owner`) and `Preview FX-01` (`DEMO` banner hidden, no delete icon)
  - `Laporan → Pengeluaran`: summary, 5-classification `BarChart`, category bars, Oct–Nov `LineChart`, 3-tier reconciliation `Sinkron Rp0`, 8-menu Oct→Nov HPP comparison, PDF download (`Laporan_HPP_Allamanda_Kopi_Demo_OktNov_2026_2026-11.pdf`), and Excel download (`Laporan_HPP_Allamanda_Kopi_Demo_OktNov_2026_2026-11.xlsx`)
- GitHub Actions CI (`phase7/operational-expenses`):
  - SQL foundation Run #37 (`a7a8a7e`): **GREEN** (`https://github.com/usamah25/HPP-Allamanda-CoffeShop/actions/runs/47251718771`)
  - Initial Phase 7 Run #38 (`8259fa0`): **GREEN** (`https://github.com/usamah25/HPP-Allamanda-CoffeShop/actions/runs/47257498733` — `180/180` tests, `engine` & `test` Success)

---

## 7. Revision — Unified Primary Workspace, Provenance (`0010`) & Simplified Jargon-Free UX

Following client requirement correction, the application was unified into **one primary business workspace** (removing separate Demo Workspace separation, workspace switcher, prominent `DEMO` banner, and destructive demo reset button) while keeping the complete October & November 2026 initial simulation dataset editable and safe:

1. **Additive Migration `0010_unified_workspace_seed_and_copy.sql`** (`supabase/tests/unified_seed_and_copy_test.sql`):
   - Added enum `public.record_source_type` (`seed_simulation` | `user_entry`) and provenance columns on `expenses` (+ `seed_key`, `copied_from_expense_id`), `ingredients`, `ingredient_price_history`, `products`, `production_volumes`, `activity_capacity`, `calculations`, and `resource_costs.origin_type`.
   - `BEFORE INSERT` tagging triggers tag rows as `seed_simulation` at insert time (preserving immutable `calculations` without any `UPDATE`).
   - `BEFORE UPDATE` promotion triggers automatically promote an edited `seed_simulation` record to `user_entry` without modifying sibling rows or other months.
   - `ensure_initial_oct_nov_2026_seed(p_workspace)` and `create_workspace_with_initial_data(p_name)` preload Oct–Nov 2026 directly into the primary workspace (`is_demo = false`, protected from `delete_demo_workspace`), strictly **idempotent** (never duplicates, never overwrites edits, never re-inserts deleted rows).
   - `copy_expenses_to_period(p_workspace, p_target_period, p_items)` copies checked & edited prior-month rows into future months (e.g., December 2026+) as editable starting estimates (`is_estimate = true`, `source_type = 'user_entry'`), idempotent via `uq_expenses_copied_source_period`.
   - Background helpers `ensure_period_capacities` & `ensure_default_category_allocation` keep the exact two-stage ABC Postgres engine (`0001`–`0006` frozen) running seamlessly with zero manual ABC configuration in the UI.
   - `period_data_origin(p_workspace, p_period)` supplies understated disclosure text solely for periods containing `seed_simulation` rows.
2. **Simplified Jargon-Free Flutter UI:**
   - **Single Workspace Header (`AppShell`):** Removed `WorkspaceSwitcherSheet`, `DEMO` badge, amber `Mode Simulasi Demo` strip, and `DemoWorkspaceRepository`.
   - **Beranda (`DataReadinessScreen`):** Uncluttered owner dashboard (monthly expense total, MoM %, production total, active menu count, `Catat Pengeluaran`, `Hitung HPP & Harga Jual`, menu HPP & margin list, and `Salin Biaya Bulan Lalu` prompt on empty future months).
   - **Biaya Tab (`CostsAndExpensesHubScreen`):** 2 plain segments (`Pengeluaran` | `Produksi Bulanan`). Replaced `Pos Rutin` recurring engine & `Pengaturan ABC` submenu with **`Salin Bulan Lalu`** (`CopyPreviousMonthScreen`: checkboxes + editable Rupiah amounts, `unexpected_expense` & `direct_material` unchecked by default) and simple **`Kategori`** CRUD.
   - **4-Field Expense Form (`ExpenseFormScreen`):** `Kategori`, `Nominal (Rp)`, `Tanggal`, `Keterangan (opsional)` — with cara bayar, pengelompokan biaya, perkiraan/aktual, and optional receipt photo folded inside `Opsi tambahan`.
   - **Laporan Tab (`ReportsHubScreen` & `ExpenseReportTab`):** 3 plain tabs (`Pengeluaran` | `Riwayat HPP` | `Analisis`), zero `ABC`/`Cost Pool`/`sync_gap` jargon, calm note only on periods containing initial simulation rows, and plain Indonesian labels across PDF & Excel exports (Excel `Pengeluaran` sheet now includes `Asal Data` = `Simulasi awal` / `Dicatat pengguna`).
- GitHub Actions CI Run #40 (`a13c3d8`): **GREEN** (`https://github.com/usamah25/HPP-Allamanda-CoffeShop/actions/runs/47264973831` — `179/179` tests, `engine` & `test` Success).

---

## 8. Finalization — Focused Oct–Nov 2026 Dataset, Multi-Category Menus & Copy-Month Removal (`0011`)

Per the FASE 7 finalization directive on `phase7/operational-expenses` (leaving migrations `0001`–`0010` completely untouched):

1. **Additive Migration `0011_finalize_phase7_expenses_and_products.sql`** (auto-generated deterministically by `tools/gen_initial_oct_nov_2026.py`, verified with exact `Fraction` arithmetic):
   - **Removed `Salin Bulan Lalu` RPC:** `DROP FUNCTION IF EXISTS public.copy_expenses_to_period(uuid, date, jsonb);` (no historical rows touched).
   - **Added `ensure_default_product_activity_usage(p_workspace, p_product)`:** automatically assigns baseline estimated operational usage (`is_estimate = true`) when owners add new Kopi, Non-Kopi, or Makanan menus (e.g., Cireng receives kitchen/gas usage `4` and espresso `0`, so Gas & Listrik flow accurately into food HPP while espresso machine cost does not).
   - **Focused Primary-Workspace Initial Seed (`oct_nov_2026_v2`, `is_demo = false`, `source_type = 'seed_simulation'`):**
     - Retains **all 15 preset expense categories** active (with FK `ON DELETE NO ACTION` protection and archive support).
     - Focuses simulated expenses strictly on **6 prioritized categories**: `Gas (LPG Dapur/Oven)`, `Listrik (PLN)`, `Sewa Area Produksi`, `Gaji & Upah Barista`, `Air (PDAM & Sanitasi)`, and limited `Pengeluaran Tak Terduga & Lain-lain`.
     - **October 2026 (9 tx = `Rp18.310.000`):** Operasional HPP `Rp17.960.000` (Gaji `Rp8.650.000`, Sewa `Rp6.000.000`, Listrik `Rp2.350.000`, Air `Rp520.000`, Gas `Rp440.000`) + **1 transaksi Biaya Tak Terduga** (`Rp350.000`).
     - **November 2026 (10 tx = `Rp19.315.000`, `+5,5% MoM`):** Operasional HPP `Rp18.490.000` (Gaji `Rp8.900.000`, Sewa `Rp6.000.000`, Listrik `Rp2.550.000`, Air `Rp560.000`, Gas `Rp480.000`) + **2 transaksi Biaya Tak Terduga** (`Rp825.000`).
     - Raw material pricing remains strictly in `ingredients` (17 items), `ingredient_price_history`, and `recipe_items` (no mixed direct-material invoice clutter).
     - **10 menus** spanning **Kopi** (4: `Es Kopi Gula Aren`, `Cafe Latte`, `Iced Americano`, `Cappuccino`), **Non-Kopi** (3: `Iced Matcha Latte`, `Iced Dark Chocolate`, `Lemon Tea`), and **Makanan** (3: `Cireng Bumbu Rujak`, `Kentang Goreng`, `Butter Croissant`), with **21 authoritative immutable snapshots** via `public.save_calculation()`.
     - Uses calm `Data awal:` provenance notes (zero `[SIMULASI DEMO]` prefixes).
2. **Removed `Salin Bulan Lalu` from Flutter UX & Data Layer:**
   - Deleted `copy_previous_month_screen.dart`, route `/abc/pengeluaran/salin`, `CopyExpenseItemInput`, `copyExpensesToPeriod`, `previousPeriodExpensesProvider`, `copyFromPreviousMonth`, and all UI buttons/prompts across `Beranda`, `Biaya → Pengeluaran`, and `Laporan → Pengeluaran`.
3. **Simplified Form & Flexible Multi-Category Product Catalog:**
   - 4-field primary expense form (`Kategori`, `Nominal (Rp)`, `Tanggal`, `Catatan (opsional)`), with extra options collapsed in `Opsi tambahan (opsional)`.
   - `productCategorySuggestionsProvider` always provides 1-tap `Kopi`, `Non-Kopi`, and `Makanan` chips alongside any custom user-entered category.
   - `ProductsScreen` provides horizontal category filter chips when more than one distinct category exists, while preserving free-form custom categories.
   - `SupabaseProductRemoteDataSource.insertProduct` calls `ensure_default_product_activity_usage` after creating a new menu.


- GitHub Actions CI Run #42 (`3542a71`): **GREEN** (`https://github.com/usamah25/HPP-Allamanda-CoffeShop/actions/runs/47606230016` — `engine` & `test` Success).

---

## 9. Repeat Ingredient Purchases (`0012`), UX Polish & Final QA / Client Guide

1. **Commit `8dd8a02` — Repeat Ingredient Purchases, Inline Recipe & Modern Selectors (CI Run #43 GREEN — `https://github.com/usamah25/HPP-Allamanda-CoffeShop/actions/runs/47610844726`):**
   - **Additive Migration `0012_ingredient_purchases.sql`** (`supabase/tests/ingredient_purchases_test.sql`): append-only/RPC-controlled `ingredient_purchases` ledger (`SELECT`-only RLS), atomic `record_ingredient_purchase`, `delete_ingredient_purchase`, and `ingredient_purchase_summary` with latest-purchase price sync and backdated purchase guard, strictly separate from operational expenses (`D-35`).
   - **Modern Selectors (`EditorialSelectorField<T>`):** replaced primary `DropdownButtonFormField` controls across 9 screens with responsive floating dialog (`>= 640px`) / modal bottom sheet (`< 640px`), search when `>= 6` items, badges, and optional pinned `+ Tambah` footer (`D-36`).
   - **Inline Recipe Builder & Collapsed Ingredient Options:** embedded `Resep & Komposisi Bahan` directly inside `ProductFormScreen` with exact `Decimal` preview + `Simpan & Hitung HPP`; folded `Susut bahan (%)`, `Status data`, and `Catatan sumber` under collapsed `Opsi tambahan (opsional)` in `IngredientFormScreen` (`D-36`).
   - Updated developer references in `docs/04-DATABASE.md` and `docs/08-DECISIONS-AND-OPEN-QUESTIONS.md` (`D-35`, `D-36`).
2. **Commit `6bfd1e1` — Final Phase QA, Bug Fix & Client Documentation (CI Run #44 GREEN):**
   - **QA Fix (`lib/features/reports/presentation/expense_report_tab.dart`):** replaced truncated `.toDecimal(scaleOnInfinitePrecision: 1)` with `.toDecimal(scaleOnInfinitePrecision: 4)` in `_pctText` (line 255) and `_HppPeriodComparisonSection` (line 526) so `CurrencyFormatter.formatDecimal(..., maxFractionDigits: 1)` applies consistent half-up rounding matching `report_aggregator.dart` and `hpp_calculation_screen.dart` (e.g., Nov 2026 expense shares display `46,1%`, `49,7%`, and `4,3%` instead of truncated `46%`, `49,6%`, and `4,2%`).
   - **Client User Guide (`docs/PANDUAN_PENGGUNA_ALLAMANDA.md`):** plain, jargon-free Indonesian guide (BAB 1–9 + FAQ) with 14 visually verified desktop screenshots saved under `docs/images/panduan/` (`01-beranda.png` .. `14-laporan-analisis-ekspor.png`). Kept strictly separate from technical developer documentation.
   - **Live Chrome QA (`http://localhost:8088`, Desktop `1280×800` & Mobile `412×915`):** 0 console errors, 0 failed network requests, 0 layout overflows; verified PDF (`Laporan_HPP_Allamanda_Kopi_Bintaro_2026-11.pdf`) & Excel (`Laporan_HPP_Allamanda_Kopi_Bintaro_2026-11.xlsx`) exports, repeat ingredient purchase latest-price sync & revert separation from operational expenses, `Makanan` filter + `Cireng Bumbu Rujak` HPP (`Rp11.113`), `Es Kopi Gula Aren` inline recipe (`Rp11.069` / HPP `Rp13.863` / price `Rp28.000`), and refreshed half-up rounded shares (`46,1%`, `49,7%`, `4,3%`).
3. **Commit `3a6baa8` — Production Readiness, Cloud Provisioning & Privilege Hardening (`0013`, CI Run #45 GREEN — `https://github.com/usamah25/HPP-Allamanda-CoffeShop/actions/runs/47617360763`):**
   - Provisioned Supabase Cloud Free project `allamanda-hpp` (`feshknthmfwfahlxpheq`, `ap-southeast-1`, PostgreSQL `17.12`, `ACTIVE_HEALTHY`) and applied migrations `0001`–`0012` verbatim (`19/19` tables with RLS enabled, `26/26` core RPCs, `2/2` private storage buckets `300 KB`).
   - Added additive migration `supabase/migrations/0013_security_definer_privilege_hardening.sql` (applied to Cloud & repo) revoking Supabase Cloud's default `EXECUTE` grants on internal helpers from `PUBLIC, anon, authenticated`, revoking `anon` on all 17 user-facing `SECURITY DEFINER` RPCs, and locking `search_path = public, pg_temp` on 12 `0001`/`0003` functions via `ALTER FUNCTION` (zero formula changes, zero modifications to `0001`–`0012`). Drops lint `0028` (`21 → 0`), lint `0011` (`9 → 0`), and removes all 4 internal/trigger `SECURITY DEFINER` functions from lint `0029` (`21 → 17`).
   - Updated `supabase/tests/rls_test.sql` (section `[2]` & new regression section `[6f]`) and added `docs/PRODUCTION-RUNBOOK.md` (zero secrets).
4. **Commit `599f388` — Pre-Merge Final Hardening (`0014` & post-delete HTTP 406 fix; CI Run #47 `push` GREEN `https://github.com/usamah25/HPP-Allamanda-CoffeShop/actions/runs/47641561700` & Run #48 `pull_request` GREEN `https://github.com/usamah25/HPP-Allamanda-CoffeShop/actions/runs/47641565032`, `3m 35s`):**
   - **Expense detail delete (`HTTP 406` fix):** switched `ExpenseRepository.getExpense` to `.maybeSingle()` (`Future<ExpenseRecord?>`), stopped `PeriodExpensesNotifier.deleteExpense` from invalidating `expenseDetailProvider(id)` while the screen is popping (`invalidateDetail: false`), made `expenseDetailProvider` `autoDispose`, and rendered friendly `AppEmptyView` states when an expense record is missing in `ExpenseDetailScreen` and `ExpenseFormScreen`. Added 2 widget regression tests in `test/features/expenses/presentation/expense_screens_test.dart`.
   - **Ingredient purchase price restoration (`supabase/migrations/0014_ingredient_purchase_price_revert.sql`):** added additive columns `from_purchase`, `purchase_qty_input`, and `purchase_unit_input` + partial index `idx_price_history_ws_ing_base_lookup` on `ingredient_price_history` (preserving append-only immutability); updated `log_ingredient_price`, `record_ingredient_purchase`, and `delete_ingredient_purchase` so deleting the sole or last purchase restores the exact newest non-purchase baseline (`seed_simulation` or manual edit) — never inventing a price and respecting manual edits newer than earlier purchases, while keeping `0013` `REVOKE/GRANT` hardening intact. Added SQL regression scenarios `[7c]`–`[7g]` in `supabase/tests/ingredient_purchases_test.sql`.
   - **Automated verification:** `flutter analyze --no-pub` (`0 issues`), `flutter test --no-pub` (`185/185` passed), `python tools/test_reference.py` (`8/8 OK`), `python tools/test_verify_fx02.py` (`5/5 OK`), plus all 10 SQL test suites (`0001`–`0014`, `golden_abc.sql`, `rls_test.sql`, `ingredient_purchases_test.sql`) in CI.
5. **Final Cloud Verification (`0001`–`0014`, `14/14`) & Documentation Sync (2026-12-06):**
   - **Cloud schema & privilege check (`feshknthmfwfahlxpheq`):** `list_migrations` confirms **`14/14`** applied (`0001_init` through `20261206105200` `0014_ingredient_purchase_price_revert`); `from_purchase`, `purchase_qty_input`, `purchase_unit_input` and `idx_price_history_ws_ing_base_lookup` active; `0013` `SECURITY DEFINER` privilege matrix intact (`log_ingredient_price()` revoked from `public`/`anon`/`authenticated`; `record_ingredient_purchase` & `delete_ingredient_purchase` executable only by `authenticated, service_role`).
   - **Live Cloud `HTTP 406` regression (`http://localhost:8088` → Cloud):** creating & deleting test expense returned `delete_expense` `204` with `0` post-delete `GET /rest/v1/expenses?id=eq.*` requests for the deleted ID, `0 × HTTP 406`, and `0` HTTP `>= 400` errors; navigating to a missing ID returned `HTTP 200` empty with `Transaksi tidak ditemukan`.
   - **Live Cloud `0014` `ROLLBACK`-safe regression (`CLOUD_0014_OK` as `authenticated` owner):** sole-purchase delete on `Susu Fresh Milk Full Cream` (which held a legacy pre-`0014` `2026-12-06` row) reverted cleanly to `Rp23.500 / 1 L @ 2026-11-03` (`is_estimate = true`, `seed_simulation`); multi-purchase delete on `Biji Kopi Espresso Blend` reverted `P2` → `P1` (`Rp310.000 / 1 kg @ 2026-12-05`) and `P1` → `Rp300.000 / 1 kg @ 2026-11-03` (`seed_simulation`). Confirmed `0` residual test rows after rollback (`milk_hist_rows = 5`, `coffee_hist_rows = 2`, `from_purchase = true` rows = `0`).
   - **Supabase Advisors (`get_issues` — `security`, `performance`, `health` all `complete`):** `0` critical, lint `0028` = `0`, lint `0011` = `0`; pre-existing non-critical baseline unchanged (`warning`: `auth_leaked_password_protection: 1`, `auth_rls_initplan: 1`, `0029: 17`; `info`: `0001: 17`, `0005: 6`).
   - **Production data integrity (zero DB resets, zero formula changes):** Oct 2026 `9` tx (`Rp18.310.000`), Nov 2026 `10` tx (`Rp19.315.000`), Nov HPP `Es Kopi Gula Aren` `Rp13.863` / `Cireng Bumbu Rujak` `Rp11.113`, `ingredient_purchases` `1` row (`Adonan Cireng Siap Goreng` `5 kg`, `Rp250.000`, `2026-11-01` preserved untouched), `calculations` `24` immutable snapshots (`21` initial seed + `3` saved during live preview session).
   - **Pull Request `#1` (`phase7/operational-expenses` → `main`):** transitioned from `Draft` to **`Open` (Ready for review)**; remains unmerged awaiting explicit owner approval.
