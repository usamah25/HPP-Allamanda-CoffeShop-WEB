# 08 — Keputusan, Asumsi, dan Pertanyaan Klien

Status: `ASUMSI` (dipakai sampai klien menjawab), `FINAL` (sudah dikonfirmasi). Agen **tidak boleh** mengubah status ke FINAL tanpa konfirmasi manusia.

## Keputusan teknis
| ID | Keputusan | Status |
|---|---|---|
| D-01 | Flutter + Supabase Free Plan | FINAL (permintaan pengembang) |
| D-02 | Mesin hitung di Postgres (NUMERIC eksak), snapshot server-side via `save_calculation`, tanpa `INSERT`/`UPDATE`/`DELETE` langsung klien pada `calculations` | FINAL (konfirmasi pemilik proyek, GATE 1) |
| D-03 | Tenaga kerja = aktivitas berjenis `labor`; gaji dialokasikan ke aktivitas | ASUMSI |
| D-04 | Mode tarif: `capacity` (default, sesuai PRD) atau `absorb_all`; klien memilih | ASUMSI |
| D-05 | Online-only v1; Android dulu | ASUMSI |
| D-06 | Pembulatan harga jual ke atas, kelipatan `rounding_step` (default 1; 100/500/1000) | ASUMSI |
| D-07 | Susut bahan (`waste_pct`) dimasukkan ke biaya bahan | ASUMSI |
| D-08 | Harga bahan = harga pembelian terakhir (riwayat tersimpan); rata-rata tertimbang ditunda | ASUMSI |
| D-09 | Jenis biaya (`labor`/`overhead`) melekat pada aktivitas | ASUMSI |
| D-10 | Nilai dalam 1e-6 dari kelipatan step dianggap kelipatan itu | FINAL (teknis) |
| D-11 | Hitung ditolak bila data tidak lengkap (fail loudly) | FINAL (teknis) |
| D-12 | Excel klien TIDAK wajib; validasi memakai template independen, bukti fisik, dan persetujuan pemilik (docs 09 §4) | ASUMSI |
| D-13 | Produk yang sudah memiliki riwayat perhitungan tidak dihapus permanen melalui aplikasi (gunakan `is_active = false`) | FINAL (konfirmasi pemilik proyek, GATE 1) |
| D-14 | Metadata `is_estimate` (default `true`) & `source_note` pada 5 tabel input biaya (`ingredients`, `resource_costs`, `activity_capacity`, `product_activity_usage`, `production_volumes`); jika `is_estimate = false`, `source_note` wajib tidak kosong (`0002_estimate_metadata.sql`) | FINAL (konfirmasi pemilik proyek, GATE 1) |
| D-15 | `seed_demo_data` disediakan sebagai RPC on-demand di `supabase/migrations/0005_seed_demo_data.sql` (auto-generated oleh `tools/gen_demo_seed.py`, terverifikasi `git diff --exit-code` di CI) yang **tidak** menyisipkan data otomatis saat migrasi; hanya dapat dijalankan pada workspace kosong melalui tombol "Muat data contoh" (US-407, selaras D-18) | FINAL (diperbarui pemilik proyek, GATE 3.5) |
| D-16 | Bahan baku yang sudah memiliki riwayat harga (`ingredient_price_history`) atau digunakan pada resep tidak dihapus permanen (gunakan arsip `is_archived = true`, FK `ON DELETE RESTRICT`); `log_ingredient_price()` mencatat baris historis baru secara append-only ketika `purchase_price`, `purchase_qty_base`, `purchased_at`, `is_estimate`, atau `source_note` berubah (`IS DISTINCT FROM`) | FINAL (konfirmasi pemilik proyek, FASE 3) |
| D-17 | Foto produk bersifat opsional; format utama WebP (fallback JPEG), target kompresi klien ≤ 200 KB, batas server Storage 300 KB (`307200` byte), penamaan file unik ber-UUID (`{workspace_id}/{product_id}_{uuid}.{ext}`) dengan ekstensi dan MIME sesuai hasil kompresi, cleanup file baru bila update DB gagal setelah upload, dan kegagalan hapus foto lama tidak membatalkan perubahan yang sudah berhasil | FINAL (konfirmasi pemilik proyek, FASE 3) |
| D-18 | Konteks proyek tugas kuliah: "klien" adalah karyawan (bukan pemilik) dan tidak mau mengisi Excel; seluruh masukan diisi langsung lewat aplikasi secara bertahap dan dinamis. Konsekuensi: (1) alur input terpandu untuk non-akuntan dengan pesan jelas & nilai awal masuk akal; (2) hitung HPP dikunci sampai data lengkap (`data_readiness` readiness gate); (3) angka perkiraan boleh dimasukkan dengan `is_estimate = true` beserta `source_note` dan aplikasi menampilkan porsi masukan yang masih estimasi; (4) template Excel (`docs/templates`) hanya alat bantu pengembang, bukan alat klien | FINAL (konfirmasi pemilik proyek, GATE 3) |
| D-19 | Keterbatasan disengaja: constraint DB `0002` tidak memaksa `source_note` pada baris `is_estimate = true` demi menjaga kompatibilitas berkas beku `golden_abc.sql`. Kewajiban `source_note` untuk seluruh input baru (termasuk estimasi) ditegakkan di UI & repository Flutter (dengan chip saran cepat), sementara `data_readiness` melaporkan jumlah masukan tanpa catatan sumber secara transparan | FINAL (konfirmasi pemilik proyek, GATE 3.5) |

## Keputusan teknis FASE 5 (detail: `docs/10-FASE5-PLAN.md`)
| ID | Keputusan | Status |
|---|---|---|
| D-20 | Hasil RPC `hpp_calculate` / `period_reconciliation` (jsonb) hanya untuk tampilan. `postgrest` mendekode angka JSON berpecahan menjadi `double` sebelum kode aplikasi berjalan (diverifikasi di `test/core/json/jsonb_precision_test.dart`), sehingga presisi `NUMERIC` tidak terjamin. Hasil tidak dipakai untuk perhitungan, tidak dikirim balik, tidak disimpan; perhitungan dan riwayat tetap di PostgreSQL `NUMERIC`. Tidak ada migrasi wrapper | FINAL (konfirmasi pemilik proyek, GATE 4) |
| D-21 | Validasi FX-02 memisahkan tiga toleransi: Tingkat 1 oracle↔PostgreSQL `≤ Rp0,000001` dan identitas `resource_total = allocated_total + unallocated_total`, `allocated_total = absorbed_total + unused_total`; Tingkat 2 Excel template `≤ Rp1`; Tingkat 3 bisnis/lapangan | Tingkat 1–2 FINAL (konfirmasi pemilik proyek, GATE 4); toleransi Tingkat 3 (`≤ 5%`, ideal `≤ 1–2%`) **ASUMSI** sampai Q-21 dijawab |

## Keputusan teknis FASE 6 (detail: `docs/12-PHASE-6-IMPLEMENTATION-PLAN.md`)
| ID | Keputusan | Status |
|---|---|---|
| D-22 | Migrasi aditif `0006_phase6_history_hardening.sql` menambah dua indeks komposit pada `public.calculations` (`idx_calculations_ws_period_calc_at`, `idx_calculations_ws_product_period`) serta trigger `trg_calc_no_delete` (`forbid_calculation_delete()`) yang menolak `DELETE` langsung sambil mempertahankan `ON DELETE CASCADE` ketika workspace dihapus. Migrasi `0001`–`0005` tetap beku | FINAL (konfirmasi pemilik proyek, P6-02) |
| D-23 | Pengaturan `workspaces.rounding_step` mengikuti RLS aktual: hanya peran `owner` yang dapat mengubah (dengan default sistem `1` sesuai `0001_init.sql`, opsi cepat `1`/`100`/`500`/`1000` per `D-06`), sedangkan `admin` melihat kelipatan aktif secara baca-saja dan tetap dapat menyimpan riwayat via `save_calculation` | FINAL (konfirmasi pemilik proyek, P6-03) |
| D-24 | Paket FASE 6 terverifikasi kompatibel dengan Dart `3.10.8` / Flutter `3.38.9` tanpa konflik transitif: `fl_chart ^1.3.2` (MIT), `pdf ^3.12.0` (Apache-2.0) + font lokal `Outfit` (SIL OFL 1.1), `printing ^5.14.3` (Apache-2.0), `excel ^4.0.6` (MIT, wajib `excel.encode()`, dilarang `excel.save()`), `share_plus ^13.3.1` (Android/IO), dan `web ^1.1.1` (Chrome Web Blob download). Ekspor mencakup Laporan Periode dan Lembar Rincian Satu Snapshot HPP | FINAL (konfirmasi pemilik proyek, P6-04 & P6-05) |
| D-25 | Revisi snapshot diperbolehkan dalam periode yang sama tanpa menimpa snapshot lama (`P6-06`); jika hasil HPP, metode, persentase, dan harga jual identik dengan snapshot terakhir produk pada periode yang sama, UI menampilkan dialog konfirmasi sebelum menyimpan baris baru | FINAL (konfirmasi pemilik proyek, P6-06) |

## Keputusan teknis FASE 7 (detail: `docs/PHASE-7-OPERATIONAL-EXPENSES-AND-DEMO-DATA.md`)
| ID | Keputusan | Status |
|---|---|---|
| D-26 | **Single-entry ledger tanpa hitung ganda**: hanya pengeluaran berklasifikasi `abc_labor` dan `abc_overhead` yang disinkronkan secara atomik ke `public.resource_costs` (`source_type = 'expense_ledger'`). `direct_material` dicatat untuk laporan belanja/kas dan uji silang terhadap konsumsi resep teoritis (tidak masuk pool ABC karena resep sudah menghitung bahan). `period_expense` dan `unexpected_expense` dilaporkan terpisah di luar HPP | ASUMSI |
| D-27 | Penulisan `public.expenses` dilakukan hanya melalui RPC server-side `save_expense` dan `delete_expense` (`SECURITY DEFINER`, RLS tabel `SELECT`-only) yang mengembalikan ulang flag transaksi `allamanda.expense_sync` setelah setiap operasi. Baris `resource_costs` dengan `source_type = 'expense_ledger'` terkunci dari `UPDATE`/`DELETE` manual oleh trigger `trg_rc_protect_expense_ledger` | FINAL (teknis) |
| D-28 | RPC `expense_period_summary` dan `full_cost_reconciliation` menserialisasi seluruh angka `NUMERIC` sebagai **`TEXT`** (`::text`) agar Dart mem-parse secara eksak dengan `Decimal.parse` tanpa melewati `double` | FINAL (teknis) |
| D-29 | Data awal realistis **Oktober–November 2026** (`0009` + `0010_unified_workspace_seed_and_copy.sql`) dimuat **langsung ke satu workspace utama usaha (`is_demo = false`)** secara idempoten melalui `create_workspace_with_initial_data` / `ensure_initial_oct_nov_2026_seed` (tanpa Demo Workspace terpisah, tanpa workspace switcher, tanpa tombol reset demo destruktif). Seluruh baris awal ditandai **`source_type = 'seed_simulation'`** dan otomatis berubah menjadi **`'user_entry'`** ketika diedit pengguna; re-seed tidak pernah menimpa atau menyisipkan ulang data yang telah diubah/dihapus | FINAL (koreksi kebutuhan klien) |
| D-30 | **Mesin ABC tetap eksak di PostgreSQL, UI bebas jargon**: migrasi beku `0001`–`0006` dan seluruh golden test ABC tetap dipertahankan, namun seluruh istilah teknis (`ABC`, `Cost Pool`, `Cost Driver`, `Activity Allocation`, `sync_gap`) disembunyikan dari tampilan pengguna. Kategori operasional baru otomatis mendapat alokasi default 100% (`ensure_default_category_allocation`) dan kapasitas normal bulan baru disalin otomatis dari bulan terakhir sebelumnya (`ensure_period_capacities`) | FINAL (konfirmasi pengguna) |
| D-31 | ~~**Salin Biaya Bulan Lalu (`copy_expenses_to_period`)**~~ — **DIHAPUS pada finalisasi FASE 7 (`0011`)** sesuai arahan klien agar pemilik mencatat pengeluaran aktual tiap bulan tanpa tombol/layar penyalinan otomatis. Data historis Oktober–November 2026 tidak disentuh | DIGANTIKAN (finalisasi FASE 7) |
| D-32 | Form pencatatan pengeluaran disederhanakan menjadi 4 kolom utama (Kategori, Nominal, Tanggal, Catatan opsional); opsi cara bayar, pengelompokan biaya, status perkiraan/aktual, dan foto nota dilipat pada `Opsi tambahan`. Bila catatan dikosongkan, sistem mengisi `name` dari nama kategori + bulan singkat dan `source_note` default (`'Dicatat pengguna'` / `'Perkiraan bulanan'`) agar constraint DB tetap terpenuhi | ASUMSI |
| D-33 | **Data simulasi awal fokus 6 kategori inti (`oct_nov_2026_v2`, migrasi `0011`)**: seluruh 15 kategori pengeluaran bawaan tetap dipertahankan & aktif (owner bebas menambah kategori baru), tetapi transaksi simulasi Okt–Nov 2026 hanya memakai 6 kategori inti (Gas, Listrik, Sewa, Gaji, Air, dan Biaya Tak Terduga terbatas: 1 transaksi Okt `Rp350.000`, 2 transaksi Nov `Rp825.000`). Harga bahan baku tetap berada di tabel `ingredients` + `ingredient_price_history` + `recipe_items` tanpa mencampurkan invoice bahan ke biaya operasional simulasi | FINAL (finalisasi FASE 7) |
| D-34 | **Estimasi standar otomatis pemakaian aktivitas menu baru (`ensure_default_product_activity_usage`, migrasi `0011`)**: saat pemilik menambahkan produk baru (Kopi, Non-Kopi, Makanan seperti Cireng, atau kategori bebas lain) tanpa layar konfigurasi ABC manual, server secara otomatis menyisipkan estimasi `is_estimate = true` berdasarkan profil kategori (Makanan: oven/dapur gas `4`, espresso `0`; Non-Kopi: espresso `0`, oven `0`; Kopi/default: espresso `1`, oven `0`). Tetap *no-op* jika menu sudah punya pemakaian aktivitas atau workspace belum memiliki aktivitas | ASUMSI |
| D-35 | **Pencatatan pembelian bahan berulang (`0012_ingredient_purchases.sql`)**: setiap pembelian ulang bahan baku dicatat pada `public.ingredient_purchases` di tab **Bahan** (*terpisah* dari biaya operasional seperti Gas/Listrik/Sewa/Gaji/Air) dengan total belanja bulanan eksak (`NUMERIC` → `TEXT`). Sesuai konfirmasi pengguna, **HPP tetap memakai harga beli terbaru** (pembelian dengan `purchased_at >= ingredients.purchased_at` otomatis memperbarui `ingredients` & memicu append-only `ingredient_price_history`; pembelian mundur/*backdated* dicatat ke riwayat tanpa menimpa harga terbaru). Bukan modul stok gudang *real-time* / POS | FINAL (konfirmasi pengguna) |
| D-36 | **Penyederhanaan form Bahan & Menu+Resep terpadu**: kolom `Susut bahan (%)`, `Status data` (`Estimasi`/`Aktual`), dan `Catatan sumber` pada form **Bahan** dilipat dalam `Opsi tambahan (opsional)` (default `Susut 0%` & `Estimasi`). Form **Tambah/Ubah Menu** kini menyertakan penyusun resep inline (`InlineRecipeSection`) terhubung ke master `Bahan` + tombol `Simpan & Hitung HPP`, dan seluruh dropdown utama diganti dengan pemilih kustom editorial (`EditorialSelectorField`) | FINAL (konfirmasi pengguna) |

## Pertanyaan PRD §8 (dengan asumsi sementara)
| ID | Pertanyaan | Asumsi sementara |
|---|---|---|
| Q-01 | Punya data biaya operasional bulanan? | Ada; diinput manual per bulan |
| Q-02 | HPP saat ini hanya bahan atau sudah dengan tenaga kerja/overhead? | Bahan saja → ABC menambah dua komponen lain |
| Q-03 | Aktivitas apa saja yang dihitung? | Persiapan, mesin kopi, pembuatan, pengemasan |
| Q-04 | Setiap menu sudah punya resep tetap? Angka dibulatkan klien (5rb) vs eksak (5.400)? | Ada; app memakai eksak |
| Q-05 | Satu gelas, satu batch, atau keduanya? | Keduanya via `yield_qty` |
| Q-06 | Markup, profit margin, atau keduanya? | Keduanya |
| Q-07 | Siapa pengguna dan hak aksesnya? | Owner dan admin; keduanya CRUD |
| Q-08 | Laporan perlu PDF/Excel? | PDF dan Excel |
| Q-09 | Satu cabang saja? | Satu (skema siap multi-workspace) |
| Q-10 | Perlu riwayat harga/pembelian? | Ya, riwayat harga bahan |

## Pertanyaan baru dari analisis
| ID | Pertanyaan | Mengapa penting |
|---|---|---|
| Q-11 | Berapa cost driver yang dipakai tiap menu per aktivitas (mis. berapa shot, menit)? | ABC tidak bisa jalan tanpa ini |
| Q-12 | Total kuantitas driver per bulan dari mana (aktual atau target)? | Menentukan tarif |
| Q-13 | (Opsional) Apakah ada file Excel/catatan hitung yang dipakai sekarang? | Jika ada: pembanding tambahan. Jika tidak: pakai template di docs/templates |
| Q-14 | Total HPP Rp20.000 pada contoh itu mencakup tenaga kerja dan overhead? Rinciannya? | Memverifikasi rumus |
| Q-15 | Harga jual dibulatkan ke kelipatan berapa? | Pembulatan |
| Q-16 | Bagaimana biaya listrik/air/gaji dibagi ke aktivitas (persentase, meteran, jam kerja)? | Alokasi tahap 1 |
| Q-17 | Volume produksi per menu per bulan (angka nyata)? | Rekonsiliasi dan mode absorb_all |
| Q-18 | Kapasitas bulanan tiap aktivitas (jam mesin, menit barista)? | Tarif mode capacity |
| Q-19 | Persentase susut tiap bahan (es mencair, tumpah, sisa)? | Akurasi bahan |
| Q-20 | Kemasan (cup, tutup, sedotan) dicatat sebagai bahan per unit? | Hindari hitung ganda |
| Q-21 | Toleransi selisih yang dianggap cocok (usulan: ≤ Rp1 atau ≤ 1%)? | Kriteria penerimaan docs 09 |
| Q-22 | Siapa yang menyetujui hasil hitung tangan (pemilik/manajer) dan kapan? | Persetujuan FX-02 |
| Q-23 | Siapa mengumpulkan data pilot (volume harian, stopwatch) dan berapa minggu? | Kualitas data tingkat C |
| Q-24 | Berapa porsi sewa tempat untuk area produksi (bar/dapur) vs non-produksi (area duduk/teras)? (Asumsi demo: 60% / 40%) | Memisahkan `abc_overhead` dari `period_expense` |
| Q-25 | Apakah internet/Wi-Fi pelanggan, pemasaran, dan gaji kasir/admin murni diperlakukan sebagai biaya periode non-HPP? | Menentukan klasifikasi default kategori |
| Q-26 | Apakah pengeluaran tak terduga/perbaikan darurat selalu dipisahkan (`unexpected_expense`) agar tidak menggeser HPP rutin? | Stabilitas rekomendasi harga jual |
| Q-27 | Bagaimana metode dan jadwal penyusutan non-kas peralatan (mesin espresso, grinder, oven, chiller)? | Besaran `abc_overhead` non-kas bulanan |
| Q-28 | Apakah invoice pembelian bahan baku dicatat per nota pembelian (`direct_material`) untuk backtest stok/selisih bulanan? | Akurasi uji silang belanja vs resep |
| Q-29 | Apakah daftar 15 kategori bawaan pengeluaran dan 8 pos rutin sudah sesuai operasional nyata Allamanda Kopi Bintaro? | Kecepatan pencatatan harian |
