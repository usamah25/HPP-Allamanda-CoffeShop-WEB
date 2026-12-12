# 01 — Domain: HPP dan Activity Based Costing

## 1. Masalah klien
Allamanda Kopi Bintaro menghitung HPP di Excel. Risikonya: salah input, harga bahan yang sulit diperbarui, dan rumit untuk banyak menu. Klien meminta versi **mobile** yang terstruktur: bahan → resep → biaya aktivitas → HPP → harga jual → riwayat → laporan.

## 2. Istilah inti
- **HPP / COGS (Harga Pokok Produksi)**: total biaya untuk menghasilkan satu produk.
- **Bahan baku langsung**: bahan yang masuk ke produk (kopi, susu, gula aren, air, es).
- **Tenaga kerja**: biaya pekerja yang membuat produk (di app ditangani sebagai aktivitas berjenis `labor`).
- **Overhead**: biaya tidak langsung (listrik, mesin, kemasan, dll; aktivitas berjenis `overhead`).
- **Aktivitas**: kegiatan yang memicu biaya (persiapan bahan, penggunaan mesin kopi, pembuatan minuman, pengemasan).
- **Cost driver**: ukuran pemakaian aktivitas (menit kerja, shot espresso, unit kemasan).
- **Tarif aktivitas**: `biaya aktivitas ÷ total kuantitas cost driver`.
- **Markup**: kenaikan di atas HPP. **Profit margin**: porsi laba dari harga jual.

## 3. ABC dalam 6 langkah (dua tahap)
1. **Tahap 1** — Catat biaya sumber daya per bulan (listrik, gaji, sewa, penyusutan) dan **alokasikan ke aktivitas dengan persentase yang totalnya tepat 100%** (listrik: 80% mesin, 10% persiapan, 10% pengemasan).
2. Tentukan cost driver tiap aktivitas dan **kapasitas driver** per bulan (mis. 8.000 shot).
3. Hitung tarif = pool biaya aktivitas ÷ kapasitas (mis. Rp2.400.000 ÷ 8.000 = Rp300/shot).
4. **Tahap 2** — Untuk tiap menu, catat **driver yang dipakai per batch** (Es Kopi Gula Aren: 1 shot, 3 menit barista, 1 kemasan).
5. Biaya aktivitas menu = Σ (tarif × pemakaian). HPP = bahan (dengan susut) + tenaga kerja + overhead.
6. **Rekonsiliasi** — dengan volume produksi, periksa biaya terserap + kapasitas menganggur = total biaya (tidak ada rupiah hilang).

Beda dengan cara tradisional: overhead tidak dibagi rata atau dengan satu dasar saja, tetapi mengikuti aktivitas yang benar-benar dipakai tiap menu. Menu yang memakai mesin dan waktu lebih banyak menanggung lebih banyak biaya.

## 4. Contoh klien (eksak vs dibulatkan)
| Bahan | Takaran | Harga beli | Biaya (eksak) | Klien menulis |
|---|---|---|---|---|
| Kopi | 18 g | Rp300.000 / 1.000 g | Rp5.400 | "5rb" |
| Susu | 50 ml | Rp80.000 / 1.000 ml | Rp4.000 | "4rb" |
| Gula aren, air, es | belum ada angka | — | — | — |

Klien: total produksi ≈ Rp20.000, saran jual Rp25.000 (setara **markup 25%**, atau **margin 20%**). Aplikasi menghitung eksak; selisih dengan angka dibulatkan klien perlu dikonfirmasi (docs 08 Q-04).

## 5. Contoh hitung lengkap
Lihat `docs/02-CALCULATION-SPEC.md` §6 (FX-01: alokasi sumber daya, tarif, HPP tiga menu, rekonsiliasi, perbandingan ABC vs bagi rata). Angka FX-01 ilustrasi, bukan data klien.

## 6. Yang belum tegas di PRD (dan sudah ditambahkan)
- **Pemakaian driver per menu** tidak ada di PRD. Tanpa ini ABC tidak bisa jalan → `product_activity_usage`.
- **Alokasi tahap 1** (biaya sumber daya → aktivitas dengan persentase) dan **volume produksi** untuk rekonsiliasi → `resource_allocations`, `production_volumes`.
- **Susut bahan** (`waste_pct`) untuk akurasi biaya bahan.
- **Batch vs satuan**: produk punya `yield_qty` (jumlah hasil per resep); HPP per unit = total batch ÷ yield.
- **Periode**: biaya operasional dicatat per bulan; tarif dihitung untuk periode yang dipilih.
- **Riwayat harga bahan**: disimpan agar perubahan harga terlacak.

## 7. Sumber kebenaran
Video Excel dari klien tidak dapat dibaca agen. **Minta file Excel asli klien**; hasilnya menjadi *golden test* tambahan (FX-02) di docs 02.
