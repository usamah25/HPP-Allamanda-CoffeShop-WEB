# 05 — Panduan UI/UX

Prototipe interaktif (HTML) adalah acuan visual: https://claude.ai/artifact/F2z2gkz3mfFnvena7TBusW . Angka di prototipe hanya ilustrasi.

## Gaya
Putih bersih, aksen oranye tunggal, tombol hitam, tipografi besar dan ringan, bergaya editorial seperti referensi "Cold Brew". Profesional, tanpa emoji dan tanpa animasi berlebihan. Tanpa foto stok; foto menu opsional dari klien.

## Token
| Token | Nilai |
|---|---|
| accent | `#F26A1B` |
| ink | `#111111` |
| muted | `#777777` |
| line | `#EBEBEB` |
| surface | `#F6F6F6` |
| background | `#FFFFFF` |
| Font | Outfit (google_fonts); angka besar bobot 300, judul/aksen 500 |
| Radius | tombol 5, kartu 10, input 8 |

Oranye untuk aksen dan angka kunci; teks kecil memakai ink agar kontras terjaga.

## Komponen khas
- **Tombol utama**: persegi hitam, teks putih (radius 5). Tombol sekunder: putih berbingkai hitam.
- **Cincin statistik**: lingkaran abu muda dengan busur oranye (CustomPainter), angka di tengah, bintang kecil oranye di atas.
- **Kartu siku (bracket)**: garis oranye 1,5 px di sudut kiri-atas dan kanan-bawah, untuk informasi penting.
- **Judul**: satu kata berwarna oranye (mis. "Laporan **HPP**").
- **Navigasi bawah**: 5 tab ikon garis; tab aktif oranye dengan garis oranye di atasnya.
- **Ikon**: set garis konsisten (stroke 1,6), tanpa emoji.

## Layar (5 tab)
1. **Beranda**: angka HPP rata-rata besar, tombol Hitung HPP, harga jual saran, 3 cincin statistik, produk HPP tertinggi, ringkasan HPP produk.
2. **Bahan**: daftar + tambah/ubah; harga per satuan dasar otomatis.
3. **Resep & Harga Jual**: komposisi biaya, cincin margin, pilihan Markup/Profit margin, slider persen, simpan ke riwayat.
4. **ABC**: total biaya aktivitas, kartu aktivitas (tarif × pemakaian), tambah aktivitas.
5. **Laporan**: komposisi HPP, tren bulanan, riwayat, unduh PDF/Excel.
Tambahan yang belum ada di prototipe: Login, daftar & detail menu, form resep, pemakaian aktivitas per menu, pengaturan.

## Prinsip UX
Bahasa Indonesia sederhana; rumus ditampilkan sebagai kalimat ("Rp2.400.000 ÷ 8.000 shot = Rp300/shot"); validasi inline; konfirmasi sebelum hapus; state kosong yang memandu ("Belum ada bahan, tambah bahan pertama"); target sentuh ≥ 44 px; dukung font besar sistem.

## Tambahan untuk ABC (layar yang wajib ada)
- **Alokasi biaya**: baris tiap biaya sumber daya dengan persentase per aktivitas; baris terakhir menghitung sisa otomatis; indikator "Total 100%" hijau, selain itu merah dan tombol Simpan nonaktif.
- **Rekonsiliasi**: total biaya, terserap, menganggur, tidak teralokasi; utilisasi kapasitas per aktivitas dengan peringatan.
- **Pesan kegagalan hitung** ditampilkan apa adanya dan menunjuk layar yang perlu dilengkapi.
