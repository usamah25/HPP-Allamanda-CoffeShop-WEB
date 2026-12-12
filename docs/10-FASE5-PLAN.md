# 10 — Rencana Teknis FASE 5 (Revisi v3, disetujui GATE 4)

Cakupan: **US-502** (Hitung HPP), **US-503** (Rekonsiliasi Periode), **US-504** (perangkat & protokol validasi FX-02).
**US-501** (mesin SQL + golden test) sudah terverifikasi pada CI GATE 4 dan hanya dipertahankan sebagai **pemeriksaan regresi CI** di setiap branch FASE 5.
Tidak ada migrasi SQL baru dan tidak ada perubahan berkas beku (`0001`, `0002`, `golden_abc.sql`, `fx01.json`, `abc_reference.py`, `fixtures.py`).
Pekerjaan FASE 6 (harga jual, `save_calculation`, riwayat, ekspor, `fl_chart`) **tidak** diambil.

## 1. Identitas rekonsiliasi (Tingkat 1) — koreksi v3
Biaya sumber daya yang belum dialokasikan masih mungkin ada, sehingga identitas yang berlaku adalah:

```
resource_total  = allocated_total + unallocated_total
allocated_total = absorbed_total  + unused_total
```
`resource_total = allocated_total` **bukan** identitas universal; ia hanya berlaku bila `unallocated_total = 0`
(keadaan FX-01, sehingga angka FX-01 di docs/02 tetap benar). UI dan `tools/verify_fx02.py` memeriksa kedua identitas di atas.

## 2. Kontrak JSONB → Decimal (terverifikasi, bukan asumsi)
Pernyataan "`Decimal.parse(raw.toString())` menjamin presisi" **tidak benar secara umum**. Hasil pemeriksaan kode:
- `postgrest-2.9.1` (`lib/src/postgrest_builder.dart`, baris ±476) memakai `jsonDecode(response.body)` dari `dart:convert`.
- `dart:convert` menguraikan angka JSON berpecahan menjadi **`double`** (IEEE-754, ±15–17 digit signifikan) dan bilangan bulat menjadi `int`.
- Karena itu angka `NUMERIC` yang dikembalikan `hpp_calculate` / `period_reconciliation` (jsonb number) **sudah menjadi `double` sebelum kode aplikasi menyentuhnya**.
  `Decimal.parse(double.toString())` hanya memulihkan representasi terpendek dari `double` itu, bukan nilai eksak PostgreSQL.

Pembuktian otomatis: `test/core/json/jsonb_precision_test.dart` (memakai `PostgrestClient` asli dengan klien HTTP palsu, jadi decoder yang
benar-benar dipakai aplikasi ikut diuji). Temuan terukur: nilai FX-01 `19063.157894736842` (17 digit signifikan) kembali sebagai `19063.157894736843` setelah melewati `double`
(selisih ≈ 1e-12, jauh di bawah toleransi tampilan `0,000001` tetapi **tidak eksak**). Karena itu angka FX-01 eksak (`20353.157894736842`)
hanya dibuktikan di sisi SQL/oracle (Tingkat 1), bukan dari layar aplikasi.

Aturan yang berlaku:
1. Hasil RPC tersebut **hanya untuk tampilan** (`isDisplayOnly = true` pada model). Tidak dipakai sebagai masukan hitung, tidak dikirim balik ke server, tidak disimpan.
2. Perhitungan presisi dan penyimpanan riwayat tetap di PostgreSQL `NUMERIC` (`save_calculation`, FASE 6).
3. Pemeriksaan keseimbangan di UI memakai toleransi tampilan `0,000001`, bukan kesamaan eksak.
4. Bukti ketepatan hitung tetap dari Tingkat 1 (oracle ↔ PostgreSQL), bukan dari angka yang terlihat di layar.

## 3. Tiga tingkat toleransi validasi FX-02 (tidak boleh dicampur)
| Tingkat | Pembanding | Kriteria | Sifat |
|---|---|---|---|
| 1 — Mesin | Oracle Python ↔ PostgreSQL, input identik | HPP/tarif selisih `≤ Rp0,000001`; kedua identitas §1 selisih `0` | Satu-satunya bukti kebenaran rumus |
| 2 — Excel template | Workbook template pengembang ↔ oracle, input identik | HPP per unit `≤ Rp1`; sheet Rekonsiliasi `SEIMBANG` | Audit independen terhadap docs/02 |
| 3 — Bisnis/lapangan | Aplikasi ↔ hitung tangan disepakati / backtest / angka lisan | Usulan `≤ 5%` (ideal `≤ 1–2%`), status **ASUMSI** sampai Q-21 dijawab | Mengukur kualitas data, bukan kebenaran mesin; angka lisan hanya dijelaskan selisihnya |

## 4. Branch dan gerbang
1. `phase5/calculation` — US-502.
2. `phase5/reconciliation` — US-503 (Tab 5 `/laporan`, struktur siap diperluas Riwayat/Ekspor di FASE 6).
3. `phase5/fx02-validation` — US-504 (alat + protokol; data nyata FX-02 hanya bila benar-benar diberikan; tidak ada data fiktif).

Merge ke `main` hanya setelah CI `test` dan `engine` hijau. Setelah ketiganya: **berhenti di GATE 5**.
