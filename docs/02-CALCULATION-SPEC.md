# 02 — Spesifikasi Perhitungan (sumber kebenaran rumus, formula_version = 1)

Implementasi resmi: fungsi Postgres di `supabase/migrations/0001_init.sql` (`activity_rates`, `hpp_calculate`, `price_suggest`, `save_calculation`, `period_reconciliation`). Pembanding independen: `tools/abc_reference.py` (pecahan eksak, tanpa floating point). **Jika dokumen, SQL, dan referensi berbeda, itu bug; jangan dikompromikan.**

## 1. Model ABC dua tahap
```
Biaya sumber daya (listrik, gaji, sewa, penyusutan)      ← diinput per bulan
        │  tahap 1: dialokasikan ke aktivitas dengan persentase (total tepat 100%)
        ▼
Pool biaya aktivitas  ──►  tarif = pool ÷ kapasitas (atau ÷ driver terpakai)
        │  tahap 2: menu memakai driver sebanyak driver_qty_per_batch
        ▼
Biaya aktivitas per menu  +  bahan baku langsung (dengan susut)  =  HPP
```

## 2. Rumus
```
unitCost(bahan)        = purchase_price / purchase_qty_base
materialLine           = qty_base / (1 − waste_pct) × unitCost
materialTotal          = Σ materialLine

pool(a, periode)       = Σ  resource_cost.amount × share_pct / 100      (alokasi ke a)
consumed(a, periode)   = Σ  units_produced / yield_qty × driver_qty_per_batch   (semua menu)

rate(a)  [mode capacity]   = pool / capacity_qty
rate(a)  [mode absorb_all] = pool / consumed
absorbed(a) = rate × consumed        unused(a) = pool − absorbed

activityCost(menu, a)  = rate(a) × driver_qty_per_batch(menu, a)
laborTotal / overheadTotal = Σ activityCost menurut cost_class aktivitas
batchCost  = materialTotal + laborTotal + overheadTotal
unitCost   = batchCost / yield_qty

markup : harga = unitCost × (1 + m/100),   m ≥ 0
margin : harga = unitCost / (1 − g/100),   0 ≤ g < 100
harga disarankan = ceil( round(harga / step, 6) ) × step
```
Ekuivalensi: margin g setara markup g/(100−g)×100 %. (Margin 20% = markup 25%.)

## 3. Dua mode tarif (`workspaces.capacity_mode`)
| Mode | Tarif | Arti | Gunakan jika |
|---|---|---|---|
| `capacity` (default, sesuai PRD) | pool ÷ kapasitas driver | Harga per unit driver "normal"; biaya kapasitas menganggur dilaporkan terpisah | Kapasitas bulanan diketahui (mis. 8.000 shot) |
| `absorb_all` | pool ÷ driver terpakai | Seluruh biaya terserap menu → HPP lebih konservatif | Ingin harga jual menutup semua biaya |

Kedua mode: absorbed + unused = pool (tidak ada rupiah hilang). Mode dipilih klien (docs 08 D-04).

## 4. Presisi dan pembulatan
- Semua `NUMERIC` tak terbatas (desimal eksak). Tidak ada pembulatan antara.
- Harga jual dibulatkan **ke atas** ke kelipatan `rounding_step` (default 1). Nilai dalam jarak 1e‑6 dari kelipatan dianggap kelipatan tersebut (agar sisa pembulatan pembagian tidak menaikkan harga satu langkah).
- Tampilan UI: rupiah terdekat. Nilai penuh tersimpan di snapshot.
- Toleransi uji: selisih ≤ 0,000001 rupiah antara Postgres dan referensi eksak.

## 5. Kegagalan yang disengaja ("fail loudly")
Lebih baik menolak menghitung daripada menghasilkan HPP yang diam-diam salah.
| Kondisi | Pesan |
|---|---|
| Menu tanpa resep | "Resep minimal 1 bahan baku" |
| Alokasi sebuah biaya ≠ 100% | "Total alokasi biaya harus tepat 100 persen" (trigger, saat commit) |
| Biaya sumber daya periode itu belum dialokasikan | "…belum dialokasikan ke aktivitas" |
| Aktivitas dipakai menu tetapi kapasitas/volume kosong | "Kapasitas atau volume driver belum diisi…" |
| Margin ≥ 100% atau persentase negatif | "Margin harus di bawah 100 persen" / "Persentase tidak boleh negatif" |
| Periode bukan tanggal 1 | "Periode harus tanggal 1 bulan" |
Peringatan (tidak memblokir): menu tanpa pemakaian aktivitas; pemakaian driver melebihi kapasitas.

## 6. Contoh hitung tangan FX-01 (bukan data klien)
**Tahap 1 — alokasi** (Rp): 
| Sumber daya | Jumlah | Persiapan | Mesin kopi | Pembuatan | Pengemasan |
|---|---:|---|---|---|---|
| Gaji barista | 6.500.000 | 20% | — | 80% | — |
| Listrik | 1.500.000 | 10% | 80% | — | 10% |
| Penyusutan mesin | 1.200.000 | — | 100% | — | — |
| Sewa & kebersihan | 800.000 | 25% | — | 50% | 25% |
| **Pool aktivitas** | **10.000.000** | **1.650.000** | **2.400.000** | **5.600.000** | **350.000** |

**Tahap 2 — tarif (mode capacity)**: kapasitas 16.500 menit, 8.000 shot, 22.400 menit, 8.750 unit → tarif **100, 300, 250, 40**.
Aktivitas: Persiapan & Pembuatan = `labor`; Mesin & Pengemasan = `overhead`.

**HPP Es Kopi Gula Aren** (pakai 2, 1, 3, 1 driver):
- Bahan: 18×300 + 50×80 + 20×60 + 30×0,5 + 100×5 = 5.400 + 4.000 + 1.200 + 15 + 500 = **11.115**
- Labor: 2×100 + 3×250 = **950**; Overhead: 1×300 + 1×40 = **340**
- **HPP = 12.405**. Markup 80% → 22.329. Margin 55% → 27.566,67 → 27.567 (step 500 → 28.000).

**Cafe Latte**: sirup 10 ml dengan susut 5% = 10 ÷ 0,95 × 120 = 1.263,16; bahan = 5.400 + 12.000 + 1.263,16 + 400 = 19.063,16; aktivitas 1.290 → **20.353,16**.
**Americano** (pakai 1, 1, 2, 1): bahan 6.000; aktivitas 100 + 300 + 500 + 40 = 940 → **6.940**.

**Rekonsiliasi (volume 3.000 + 2.000 + 2.500 gelas)**: driver terpakai 12.500 / 7.500 / 20.000 / 7.500 → biaya terserap Rp8.800.000, kapasitas menganggur **Rp1.200.000 (12%)** (400.000 + 150.000 + 600.000 + 50.000). Terserap + menganggur = 10.000.000 = total sumber daya.

**Mode absorb_all**: tarif 132, 320, 280, 46,67 → Es Kopi **12.585,67** (naik 180,67 = menyerap biaya menganggur); terserap 10.000.000, menganggur 0.

**Mengapa ABC (bukan bagi rata)**: dibagi rata, biaya non-bahan = 10.000.000 ÷ 7.500 gelas = 1.333,33 per gelas. Menurut ABC (absorb_all): Es Kopi/Latte 1.470,67 dan Americano 1.058,67. Cara bagi rata menyepelekan menu rumit sebesar 137,33 (9,3%) dan membebani Americano berlebih 274,67 (25,9%).

## 7. Snapshot riwayat
`calculations.snapshot` (JSONB) disimpan **oleh server** (`save_calculation`): bahan (qty, susut, unit cost, biaya), aktivitas (tarif, pemakaian, biaya), total, mode, periode, harga (raw + terbulat), `formula_version`. Tabel tidak bisa di-UPDATE (RLS + trigger). Mengubah harga bahan tidak mengubah riwayat.

## 8. Aturan anti hitung ganda
Satu biaya hanya boleh muncul sekali. Kemasan langsung (cup, tutup, sedotan) → masukkan sebagai **bahan baku (pcs)**, bukan biaya sumber daya. Gaji dan listrik hanya di sumber daya. Biaya yang sudah ada di aktivitas jangan diulang di resep.

## 9. Test vector (otomatis, lihat docs 09)
T1–T11 lama dipertahankan dan diperluas: kopi 5.400; susu 4.000; harga 20.000 → 25.000 (markup 25 / margin 20); margin 25% → 26.667 (step 100 → 26.700); FX‑01 pool/tarif/HPP semua mode; rekonsiliasi capacity (8,8 jt + 1,2 jt) dan absorb_all (10 jt + 0); snapshot dibekukan setelah harga bahan berubah; UPDATE riwayat ditolak; 6 kasus error dengan pesan tepat. Data emas: `docs/golden/fx01.json`, `supabase/tests/golden_abc.sql`.
