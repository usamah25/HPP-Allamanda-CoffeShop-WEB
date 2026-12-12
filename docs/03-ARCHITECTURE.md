# 03 — Arsitektur (Flutter + Supabase, gratis)

## 1. Gambaran
```
Flutter app (Android dulu)
  presentation (widget, Riverpod providers)
        │
  domain (entity tampilan, validasi form)
        │
  data (repository → supabase_flutter, panggil RPC)
        │  HTTPS + JWT pengguna (anon key)
Supabase: Auth · Postgres + RLS · Storage (foto menu)
  └─ Mesin hitung: hpp_calculate · activity_rates · price_suggest · save_calculation · period_reconciliation (NUMERIC eksak, diuji golden test)
  └─ Pendukung entri data: data_readiness · save_allocations · recipe_material_breakdown · seed_demo_data (migrasi 0004–0005)
```
Aplikasi **online-only** di v1 (tanpa mode offline). Offline-first adalah peningkatan masa depan.

## 2. Keputusan teknis
| Hal | Pilihan | Alasan |
|---|---|---|
| State | Riverpod | Testable, tanpa BuildContext |
| Navigasi | go_router + bottom nav 5 tab | Beranda, Bahan, Resep, ABC, Laporan |
| Uang | `decimal` (Dart), NUMERIC (SQL) | Hindari galat floating point |
| Kalkulasi | **Fungsi Postgres** (NUMERIC eksak), snapshot disimpan server | Satu sumber rumus yang dapat diaudit, hasil riwayat tidak bisa dipalsukan klien, diuji lawan oracle |
| Chart | fl_chart | Grafik batang laporan, cincin statistik via CustomPainter |
| Ekspor | `pdf` + `printing`, `excel` | Laporan PDF/Excel (konfirmasi Q-08) |
| Konfigurasi | `--dart-define` | Tidak ada kunci di repo |

## 3. Aturan lapisan
- Rumus biaya **tidak** ada di Dart; Flutter memanggil RPC. Pengecualian: slider harga jual boleh meniru `price_suggest` (rumus sederhana) dan wajib lulus test yang sama.
- Widget hanya membaca state; tidak ada rumus di widget.
- Repository mengembalikan entity domain, bukan JSON mentah.
- Satu fungsi konversi satuan (`core/units`).

## 4. Alur utama "Hitung HPP"
1. Pilih menu dan periode → `rpc('hpp_calculate')` → rincian + peringatan (atau pesan kegagalan data tidak lengkap).
2. Pilih metode harga (markup/margin) dan persen → `rpc('price_suggest')` (slider memakai tiruan lokal).
3. "Simpan ke riwayat" → `rpc('save_calculation')`: server menghitung ulang dan menyimpan snapshot immutable.
4. Laporan periode → `rpc('period_reconciliation')`.

## 5. Auth dan peran
Email + password (Supabase Auth). Pengguna terhubung ke `workspace` lewat `workspace_members` (`owner` | `admin`). Pembagian hak akses final menunggu klien (docs 08 Q-07). Default: keduanya dapat CRUD data; hanya `owner` mengelola anggota.

## 6. Batas Free Plan Supabase (penting untuk klien)
Per halaman harga Supabase saat dokumen ini ditulis (verifikasi ulang sebelum rilis):
- 500 MB database per proyek, 1 GB file storage, 5 GB egress, 50.000 MAU, maksimal 2 proyek aktif.
- **Proyek gratis dijeda setelah 1 minggu tanpa aktivitas.** Untuk usaha yang dipakai harian biasanya aman, tetapi libur panjang bisa memicu jeda. Opsi: pemakaian rutin, ping terjadwal (docs 07), atau naik ke Pro (±US$25/bulan) bila dipakai produksi.
- Free plan **tanpa backup otomatis** dan tanpa point-in-time recovery → jadwalkan `supabase db dump` berkala (docs 07).
- Foto menu: kompres di klien (maks ±200 KB) agar 1 GB cukup.
- Perkiraan data: ratusan bahan/menu/riwayat jauh di bawah 500 MB.

## 7. Distribusi aplikasi (gratis)
- **Android**: `flutter build apk --release` → bagikan APK langsung ke pemilik/admin (tanpa biaya). Play Store butuh biaya pendaftaran developer sekali bayar.
- **iOS**: butuh akun Apple Developer berbayar → tunda; Android lebih dulu.
- Alternatif cepat untuk demo: `flutter build web` di-host gratis (mis. GitHub Pages).

## 8. Risiko
| Risiko | Mitigasi |
|---|---|
| Proyek Supabase dijeda | Ping terjadwal / Pro / edukasi klien |
| Data klien hilang | Dump berkala + ekspor |
| Rumus salah | Test vector + validasi dengan Excel klien |
| Scope creep ke POS | Scope guard di AGENTS.md |
