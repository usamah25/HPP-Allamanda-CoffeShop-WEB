# 06 — Backlog dan Sprint

Mengikuti rencana sprint PRD §6. Setiap story punya acceptance criteria (AC). Urutan sprint dapat disesuaikan dengan klien.

## Sprint 1 — Analisis dan UI/UX
- **US-101** Validasi PRD dengan klien (docs 08) dan kumpulkan Excel asli.
  AC: pertanyaan Q-01..Q-14 dijawab atau diberi asumsi tertulis; FX-02 tersedia.
- **US-102** Prototipe UI disetujui klien.
  AC: 5 tab utama + Login + detail menu disetujui.
- **US-103** Setup proyek.
  AC: repo Flutter, struktur folder, CI (analyze + test), proyek Supabase, migrasi 0001 terpasang.

## Sprint 2 — Auth dan Dashboard
- **US-201** Login/logout email + password.
  AC: sesi tersimpan; error jelas; tanpa login tidak bisa membaca data (RLS terbukti).
- **US-202** Buat workspace saat pertama masuk.
  AC: `create_workspace` memberi peran owner.
- **US-203** Dashboard: jumlah menu, jumlah bahan, total biaya produksi, HPP tertinggi/terendah.
  AC: angka cocok dengan data; state kosong dan loading tersedia.

## Sprint 3 — Bahan dan Produk
- **US-301** CRUD kategori dan bahan.
  AC: input harga + jumlah + satuan → harga per satuan dasar tampil otomatis (300/g untuk Rp300.000/1.000 g); satuan kg/L dikonversi.
- **US-302** Perubahan harga bahan tercatat di riwayat harga.
- **US-303** CRUD produk/menu (nama, kategori, deskripsi, foto opsional, status, yield).
  AC: foto dikompres ≤ ±200 KB; hapus menu meminta konfirmasi.

## Sprint 4 — Resep dan Aktivitas (input data ABC)
- **US-401** Resep: bahan + takaran satuan dasar + susut bahan + pratinjau biaya bahan dari server (`recipe_material_breakdown`). AC: resep ≥ 1 bahan; biaya per baris tampil sebagai pratinjau; sama persis dengan `hpp_calculate().material_cost`.
- **US-402** CRUD aktivitas (jenis labor/overhead, nama driver). AC: hapus aktivitas yang masih memiliki alokasi, pemakaian, atau kapasitas diblokir dengan pesan jelas (tanpa auto-cascade senyap).
- **US-403** Biaya sumber daya per bulan + **alokasi persentase ke aktivitas**. AC: total 100% tepat; UI menghitung sisa otomatis di baris terakhir; simpan nonaktif bila ≠ 100%; mutasi alokasi hanya melalui RPC `save_allocations()`.
- **US-404** Kapasitas driver per aktivitas per bulan dan pemakaian driver per batch per menu.
- **US-405** Volume produksi per menu per bulan.
- **US-406** Kesiapan data (`data_readiness`): ringkasan 10 langkah dengan status selesai/kurang/peringatan, tombol menuju layar yang perlu dilengkapi, proporsi masukan estimasi & catatan sumber kosong, pengunci hitung HPP saat belum lengkap, serta tombol ganti `capacity_mode` khusus owner. Dipasang pada tab Beranda sebagai pengganti sementara dashboard (US-203 tetap ditunda).
- **US-407** Muat data contoh (`seed_demo_data`): satu tombol untuk memuat data ilustrasi FX-01 ke workspace kosong; seluruh baris bertanda `is_estimate = true` dengan `source_note = 'Data contoh'`.
- **US-408** *(Backlog — ditunda, jangan dikerjakan di Fase 4)* "Salin dari bulan lalu" untuk biaya sumber daya, kapasitas, dan volume produksi.

## Sprint 5 — Mesin hitung ABC (gerbang akurasi)
- **US-501** Migrasi + `golden_abc.sql` dijalankan di Supabase lokal. AC: "ALL GOLDEN TESTS PASSED"; `tools/test_reference.py` OK; ini **gerbang** sebelum UI hitung.
- **US-502** Layar Hitung HPP via `rpc('hpp_calculate')`: rincian bahan, tenaga kerja, overhead; tampilkan peringatan dan pesan kegagalan dengan bahasa jelas.
  AC: FX-01 Es Kopi Gula Aren menampilkan Rp12.405 (mode capacity).
- **US-503** Laporan rekonsiliasi periode (`period_reconciliation`): terserap, menganggur, tidak teralokasi, utilisasi kapasitas.
- **US-504** Validasi terhadap Excel klien (FX-02). AC: selisih ≤ Rp1 per menu pada input identik atau dijelaskan di docs 08.

## Sprint 6 — Harga Jual dan Laporan
- **US-601** Rekomendasi harga: markup dan profit margin, slider persen, pembulatan sesuai pengaturan.
  AC: nilai sama dengan `price_suggest` (golden); margin ≥ 100% ditolak.
- **US-602** Simpan riwayat lewat `rpc('save_calculation')`.
  AC: mengubah harga bahan tidak mengubah riwayat lama; UPDATE ditolak.
- **US-603** Laporan: komposisi biaya, riwayat, tren.
- **US-604** Ekspor PDF/Excel (sesuai jawaban Q-08).

## Sprint 7 — Testing dan Penyempurnaan
- **US-701** Widget test form utama dan integration test alur Bahan → Resep → Hitung → Riwayat.
- **US-702** UAT dengan pemilik; perbaiki temuan.
- **US-703** Build APK rilis, panduan pengguna singkat, jadwal backup dan keepalive.

## Di luar scope (tolak)
POS, transaksi penjualan, pelanggan, penggajian, pembukuan lengkap, pembayaran digital, stok real-time.
