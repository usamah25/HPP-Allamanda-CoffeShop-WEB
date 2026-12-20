# Panduan Pengguna Aplikasi HPP — Allamanda Kopi Bintaro

**Untuk:** Pemilik usaha (*owner*) dan admin/pengelola kedai  
**Versi panduan:** 1.0 (Desember 2026)  
**Bahasa:** Indonesia — disusun khusus tanpa istilah akuntansi maupun istilah teknis pemrograman.

> **Info data awal:** Saat aplikasi pertama kali dibuka, sudah tersedia contoh data lengkap untuk **Oktober 2026** dan **November 2026** (17 bahan baku, 10 menu kopi/non-kopi/makanan, catatan pengeluaran, jumlah produksi bulanan, dan arsip perhitungan HPP) sebagai referensi presentasi dan latihan. Seluruh data awal tersebut berada langsung di ruang kerja utama dan **dapat diubah, ditambah, atau dihapus kapan saja** saat Anda mulai memasukkan data aktual kedai.

---

## Daftar Isi

- [Ringkasan Cepat Aktivitas Harian & Bulanan](#ringkasan-cepat-aktivitas-harian--bulanan)
- [BAB 1 — Mengenal Aplikasi](#bab-1--mengenal-aplikasi)
- [BAB 2 — Mengenal Dashboard (`Beranda`)](#bab-2--mengenal-dashboard-beranda)
- [BAB 3 — Mengelola Bahan Baku (`Bahan`)](#bab-3--mengelola-bahan-baku-bahan)
- [BAB 4 — Mengelola Menu dan Resep (`Resep`)](#bab-4--mengelola-menu-dan-resep-resep)
- [BAB 5 — Mencatat Pengeluaran Operasional (`Biaya`)](#bab-5--mencatat-pengeluaran-operasional-biaya)
- [BAB 6 — Menghitung HPP dan Menentukan Harga Jual](#bab-6--menghitung-hpp-dan-menentukan-harga-jual)
- [BAB 7 — Melihat Laporan & Unduh PDF/Excel (`Laporan`)](#bab-7--melihat-laporan--unduh-pdfexcel-laporan)
- [BAB 8 — Tips Penggunaan Rutin](#bab-8--tips-penggunaan-rutin)
- [BAB 9 — Pertanyaan yang Sering Diajukan (FAQ)](#bab-9--pertanyaan-yang-sering-diajukan-faq)

---

## Ringkasan Cepat Aktivitas Harian & Bulanan

| Kebutuhan Anda | Buka Tab | Tombol / Sub-tab | Hasil yang Didapat |
|---|---|---|---|
| Pantau kondisi kedai bulan ini | **Beranda** | Pemilih bulan `< November 2026 >` | Total pengeluaran, produksi, daftar HPP & margin menu |
| Baru belanja bahan baku (kopi, susu, cup, dll.) | **Bahan** | **Catat Pembelian (Restock)** | Total belanja tercatat & harga HPP otomatis pakai harga terbaru |
| Tambah jenis bahan baru | **Bahan** | **+ Tambah Bahan Baku** | Bahan siap dipilih saat menyusun resep menu |
| Tambah / ubah menu & takaran resep | **Resep** | **Tambah Menu** atau klik menu → **Ubah Menu** | Takaran bahan tersimpan + langsung lihat pratinjau modal bahan |
| Bayar gaji, sewa, listrik, air, gas, atau biaya tak terduga | **Biaya** | **+ Catat Pengeluaran** | Pengeluaran bulanan tercatat & porsi produksi otomatis masuk HPP |
| Isi jumlah gelas/porsi dibuat dalam sebulan | **Biaya** | Sub-tab **Produksi Bulanan** | Total unit bulanan rapi dan akurat |
| Cek modal per gelas/porsi & saran harga jual | **Beranda** | **Hitung HPP & Harga Jual** | Rincian modal + simulasi harga jual & laba per unit |
| Lihat laporan, arsip lama, atau kirim ke pimpinan | **Laporan** | **Pengeluaran** / **Riwayat HPP** / **Analisis** | Ringkasan grafik, arsip terkunci, unduh **PDF** & **Excel** |

---

## BAB 1 — Mengenal Aplikasi

### 1.1 Apa fungsi aplikasi ini?

Aplikasi **Allamanda Kopi Bintaro** membantu pemilik dan admin kedai:
1. **Mencatat pengeluaran usaha bulanan** di satu tempat (gaji, sewa, listrik, air, gas, hingga biaya tak terduga).
2. **Mencatat harga dan belanja ulang bahan baku** (biji kopi, susu, gula aren, sirup, bahan makanan, serta kemasan langsung seperti *cup* dan *paper tray*).
3. **Menyusun resep menu** untuk minuman kopi, non-kopi, maupun makanan/camilan.
4. **Menghitung HPP (Harga Pokok Produksi)** — yaitu **total modal nyata untuk membuat 1 gelas atau 1 porsi menu**, lengkap dengan porsi gaji dan biaya operasionalnya.
5. **Menentukan rekomendasi harga jual** beserta perkiraan keuntungan (*margin*) secara cepat dan konsisten.
6. **Menyimpan riwayat & mengunduh laporan** dalam format **PDF** dan **Excel** untuk evaluasi atau laporan ke pimpinan.

### 1.2 Masalah apa yang dibantu diselesaikan?

Sebelumnya, perhitungan modal di file Excel manual sering menimbulkan kendala:
- Rumus mudah rusak atau salah ketik saat menambah baris bahan/menu baru.
- Saat harga susu atau biji kopi naik, pemilik harus memperbarui banyak lembar kerja satu per satu.
- Biaya rutin seperti listrik, air, gas, gaji barista, dan sewa sering terlupakan atau hanya ditebak saat menentukan harga jual.
- Sulit membandingkan apakah modal bulan ini naik dibanding bulan lalu.

Dengan aplikasi ini, **cukup catat nota belanja bahan dan pengeluaran operasional** — semua konversi satuan (`kg` ke `g`, `L` ke `ml`), pembagian biaya operasional, perhitungan HPP, dan saran harga jual dilakukan otomatis oleh sistem.

### 1.3 Mengenal 5 menu navigasi utama

Di bagian bawah layar selalu tersedia **5 tab utama**:

1. **Beranda** — ringkasan singkat kondisi kedai bulan berjalan dan tombol akses cepat.
2. **Bahan** — daftar bahan baku, pembaruan harga, dan catatan pembelian ulang (*restock*).
3. **Resep** — daftar menu (`Kopi`, `Non-Kopi`, `Makanan`, atau kategori lain) beserta takaran resepnya.
4. **Biaya** — catatan pengeluaran operasional bulanan, pengelolaan kategori biaya, dan jumlah produksi bulanan.
5. **Laporan** — laporan pengeluaran bulanan, arsip **Riwayat HPP**, grafik **Analisis**, serta tombol unduh **PDF** & **Excel**.

### 1.4 Bagaimana semua data saling terhubung?

```text
[Tab Bahan]                         [Tab Biaya]
Catat harga & belanja bahan   +     Catat gaji, sewa, listrik, air, gas
(terpisah dari biaya op.)           + jumlah produksi bulanan
            │                                   │
            ▼                                   ▼
      [Tab Resep]                   Dibagikan otomatis secara adil
  Isi takaran bahan per menu        ke setiap gelas / porsi menu
            │                                   │
            └───────────────┬───────────────────┘
                            ▼
                [Hitung HPP & Harga Jual]
        Modal per gelas/porsi + saran harga jual
                            │
                            ▼
                      [Tab Laporan]
       Riwayat terkunci + grafik + ekspor PDF & Excel
```

> **Catatan batasan aplikasi:** Aplikasi ini dirancang fokus untuk mencatat biaya, mengelola resep, menghitung HPP, dan menentukan harga jual. Aplikasi ini **bukan** aplikasi kasir (POS), **bukan** pencatat stok gudang harian secara *real-time*, **bukan** aplikasi pembayaran digital, dan **bukan** perangkat lunak pajak/pembukuan lengkap.

---

## BAB 2 — Mengenal Dashboard (`Beranda`)

Halaman **Beranda** adalah layar pertama yang Anda lihat setiap kali membuka aplikasi. Seluruh angka penting untuk bulan yang dipilih dirangkum di sini.

![Tampilan Beranda November 2026](images/panduan/01-beranda.png)

### 2.1 Bagian-bagian utama di `Beranda`

1. **Header ruang kerja (paling atas):** Menampilkan nama usaha (**Allamanda Kopi Bintaro**), peran akun Anda (mis. `Peran: Pemilik`), dan ikon keluar di kanan atas.
2. **Pemilih bulan (`< November 2026 >`):** Klik panah kiri **`<`** untuk melihat bulan sebelumnya (mis. `Oktober 2026`) atau panah kanan **`>`** untuk bulan berikutnya.
3. **Kartu Ringkasan Pengeluaran:**
   - **Nominal besar berwarna oranye** (contoh Nov 2026: **`Rp19.315.000`**): total seluruh pengeluaran operasional yang dicatat di tab **Biaya** pada bulan tersebut (`10 transaksi`).
   - **Operasional HPP** (contoh: **`Rp18.490.000`**): bagian pengeluaran yang otomatis ikut masuk ke perhitungan modal menu (gaji barista, sewa area produksi, listrik, air, gas). Selisihnya (`Rp825.000`) adalah biaya tak terduga yang tetap tercatat di laporan pengeluaran, namun tidak langsung melambungkan HPP menu harian.
   - **Lencana `+5,5% MoM`** di pojok kanan atas kartu: menunjukkan perbandingan total pengeluaran bulan ini terhadap bulan sebelumnya (*Month-over-Month*). Pada data awal, pengeluaran naik `+5,5%` dari `Rp18.310.000` (Oktober) menjadi `Rp19.315.000` (November).
   - **Produksi Bulanan** (contoh: **`5.810 unit`**): total seluruh gelas minuman dan porsi makanan yang diproduksi pada bulan tersebut.
   - **Menu Aktif** (contoh: **`10 menu`**): jumlah menu yang sedang aktif dijual.
4. **Tombol akses cepat:**
   - **`+ Catat Pengeluaran`** (tombol hitam utama): langsung membuka form pencatatan biaya operasional baru.
   - **`Hitung HPP & Harga Jual`**: langsung menuju layar perhitungan modal per menu dan simulasi harga jual.
   - **`Produksi Bulanan`**: langsung mengatur jumlah gelas/porsi per bulan.
   - **`Laporan & Unduh`**: langsung membuka tab laporan dan unduh PDF/Excel bulanan.
5. **Daftar `HPP & MARGIN MENU (10)`:** Menampilkan ringkasan setiap menu beserta **HPP**, persentase **Margin**, **Harga Jual** (saran tersimpan), dan **Laba** per gelas/porsi. Klik **`Semua →`** untuk melihat daftar lengkap riwayat HPP.

### 2.2 Arti singkat istilah di `Beranda`

- **HPP:** Total modal untuk membuat **1 gelas / 1 porsi** menu (gabungan bahan baku + porsi tenaga kerja + porsi listrik/air/gas/sewa).
- **Harga Jual:** Saran harga jual ke pelanggan berdasarkan target keuntungan yang Anda pilih.
- **Laba:** Selisih antara Harga Jual dikurangi HPP (keuntungan kotor per gelas/porsi). Contoh pada *Cafe Latte*: `Rp29.000 − Rp14.330 = Rp14.670`.
- **Margin:** Berapa persen porsi laba dibandingkan Harga Jual. Contoh pada *Cafe Latte*: `Rp14.670 ÷ Rp29.000 = 50,6%`.

### 2.3 Informasi sumber data simulasi

Pada bulan yang masih memuat data contoh awal (Oktober & November 2026), aplikasi menampilkan catatan tenang bahwa data tersebut merupakan **simulasi awal untuk referensi presentasi** dan dapat diubah atau dihapus kapan saja. Begitu Anda mengubah suatu catatan, status asalnya otomatis berubah menjadi catatan Anda sendiri.

---

## BAB 3 — Mengelola Bahan Baku (`Bahan`)

Tab **Bahan** memiliki **2 sub-tab** di bagian atas:
- **`Daftar Bahan`** — seluruh bahan baku beserta harga per satuan dasar (`g`, `ml`, atau `pcs`).
- **`Riwayat Belanja`** — seluruh catatan pembelian ulang (*restock*) bahan per bulan dan total belanjanya.

![Daftar Bahan Baku](images/panduan/02-daftar-bahan.png)

> **Tips kemasan langsung:** Kemasan yang selalu habis bersama setiap pesanan — seperti *cup*, tutup, sedotan, *sleeve*, dan *paper tray* — dicatat sebagai **bahan baku** bersatuan **`pcs`**, lalu dimasukkan ke resep menu agar modalnya terhitung tepat dan tidak dobel dengan biaya operasional.

### 3.1 Menambah bahan baku baru

1. Buka tab **`Bahan`**, pastikan berada di **`Daftar Bahan`**.
2. Klik tombol **`+ Tambah Bahan Baku`**.
3. Isi kolom-kolom utama:
   - **Nama bahan:** tuliskan nama yang jelas, mis. `Biji Kopi Espresso Blend` atau `Susu Fresh Milk Full Cream`.
   - **Kategori (opsional):** klik kotak pemilih untuk memilih kategori (mis. `Kopi & Teh`, `Susu & Krimer`, `Pemanis & Sirup`, `Air, Es & Kemasan`, `Makanan & Dapur`, `Pastry & Bakery`). Anda juga bisa mengelola kategori lewat tombol **`Kategori`** di kanan atas halaman **Daftar Bahan**.
   - **Harga beli per kemasan (Rp):** masukkan harga satu kemasan yang Anda beli, mis. `300000` untuk 1 kg biji kopi atau `23500` untuk 1 liter susu.
   - **Isi kemasan & Satuan:** masukkan ukuran kemasan dan pilih satuan (`kg`, `g`, `L`, `ml`, atau `pcs`). Aplikasi otomatis mengonversinya ke satuan dasar (`1 kg = 1.000 g`, `1 L = 1.000 ml`).
   - **Tanggal beli:** pilih tanggal sesuai nota pembelian.
4. Klik **`Simpan Bahan`**.

![Form Tambah Bahan Baku](images/panduan/05-tambah-bahan.png)

### 3.2 Memahami `Opsi tambahan (opsional)`

Di bawah **Tanggal beli**, terdapat bagian **`Opsi tambahan (opsional)`** yang sengaja dilipat agar form tetap ringkas. Anda **tidak wajib** membukanya — bawaannya adalah `Susut 0% · Estimasi`. Klik panah di sebelah kanan jika ingin mengatur:

1. **Susut bahan (%):** Perkiraan porsi bahan yang hilang saat penyimpanan atau pembuatan sehingga tidak semuanya menjadi sajian.
   - *Contoh:* Es batu mencair sekitar **10%**, susu sedikit menempel di *pitcher* / *foaming* sekitar **3%**, biji kopi tercecer saat digiling sekitar **2%**, minyak goreng menyusut sekitar **5%**.
   - *Manfaat:* Modal bahan tidak terhitung terlalu rendah. Jika tidak yakin atau bahan berupa kemasan utuh (mis. sedotan), biarkan **0%**.
2. **Status data (`Estimasi` atau `Aktual`):**
   - Pilih **`Estimasi`** jika harga masih perkiraan atau rencana awal.
   - Pilih **`Aktual`** jika harga sudah sesuai struk/nota belanja asli.
3. **Catatan sumber:** Catatan bebas sebagai pengingat asal harga, misalnya `"Supplier Toko Kopi Nusantara, nota 03/11"`.

### 3.3 Melihat detail bahan & mengarsipkan bahan lama

Klik salah satu nama bahan di **`Daftar Bahan`** untuk membuka halaman **`Detail Bahan`**.

![Detail Bahan Susu Fresh Milk Full Cream](images/panduan/04-detail-bahan.png)

Di halaman ini Anda dapat:
- Melihat **harga per satuan dasar** yang saat ini dipakai menghitung HPP (contoh: **`Rp23,50 / ml`** dari `Rp23.500 / 1.000 ml`), persentase susut, tanggal beli terakhir, dan catatan sumber.
- Klik **`Catat Pembelian Baru`** untuk langsung mencatat belanja ulang bahan tersebut.
- Klik **`Ubah Bahan / Perbarui Harga`** untuk mengedit nama, kategori, susut, atau memperbarui harga manual.
- Klik **`Arsipkan Bahan`** jika bahan sudah tidak dipakai lagi. Bahan yang pernah masuk resep tidak dihapus permanen agar arsip perhitungan lama tetap utuh. Bahan arsip masih bisa dilihat dengan mengaktifkan chip **`Tampilkan Arsip`**.

> **Apa arti lencana `Harga > 30 hari`?** Tanda berwarna kuning kecokelatan di daftar bahan hanyalah **pengingat ramah** bahwa tanggal beli terakhir bahan tersebut sudah lewat lebih dari 30 hari, sehingga sebaiknya Anda cek apakah harga pemasok masih sama.

### 3.4 Mencatat pembelian bahan berulang & melihat `Riwayat Belanja`

Setiap kali Anda belanja ulang bahan baku (*restock*), catat melalui aplikasi agar total belanja terekam rapi dan harga HPP selalu mutakhir:

1. Anda bisa memulai dari **3 tempat yang sama nyamannya**:
   - Tombol **`Catat Pembelian (Restock)`** di `Bahan → Daftar Bahan`, atau
   - Tombol **`Catat Pembelian Bahan`** di `Bahan → Riwayat Belanja`, atau
   - Tombol **`Catat Pembelian Baru`** di dalam `Detail Bahan` (nama bahan langsung terpilih otomatis).
2. Pilih **bahan** (lewat jendela pemilih modern dengan kolom pencarian), isi **jumlah beli & satuan** (mis. `24 L` atau `10 kg`), isi **total harga bayar (Rp)**, **tanggal beli**, dan **catatan (opsional)**.
3. Klik simpan. Catatan langsung muncul di:
   - Sub-tab **`Riwayat Belanja`** (diringkas per bulan), dan
   - Bagian **`Riwayat Pembelian`** di dalam `Detail Bahan` tersebut.
4. Jika salah input, klik ikon **tempat sampah** di sisi kanan baris pembelian untuk menghapusnya — aplikasi otomatis menyesuaikan kembali harga aktif ke pembelian terbaru sebelumnya.

![Riwayat Belanja Bahan November 2026](images/panduan/03-riwayat-belanja-bahan.png)

> **Penting — terpisah dari biaya operasional:** Pada contoh November 2026 di atas, total belanja bahan adalah **`Rp3.924.000`** (3 pembelian: Adonan Cireng `Rp360.000`, Biji Kopi `Rp3.000.000`, Susu Fresh Milk `Rp564.000`). Angka ini **sengaja tidak dimasukkan** ke total biaya operasional di tab **Biaya** (`Rp19.315.000`) supaya biaya bahan tidak terhitung dua kali saat menghitung HPP.

### 3.5 Bagaimana harga pembelian terbaru memengaruhi HPP?

Aplikasi selalu menggunakan **harga pembelian terbaru** (bukan rata-rata lama) untuk menghitung HPP menu ke depan, karena harga itulah yang mencerminkan modal nyata saat Anda membeli bahan lagi hari ini.

**Contoh sederhana — kenaikan harga susu:**
- Tanggal **1 November**, Anda membeli susu **`Rp22.000 / L`** (`Rp22 / ml`). Untuk 1 gelas kopi dengan takaran `120 ml` susu (tanpa susut), modal susunya `120 × Rp22 = Rp2.640`.
- Tanggal **15 November**, harga pemasok naik dan Anda mencatat pembelian baru **`Rp24.000 / L`** (`Rp24 / ml`).
- Otomatis, **HPP yang dihitung mulai saat itu memakai harga terbaru `Rp24.000 / L`** → modal susu per gelas naik menjadi `120 × Rp24 = Rp2.880` (`+Rp240` per gelas sebelum susut).
- **Bagaimana jika Anda baru sempat mencatat nota lama yang tertinggal?** Misalnya pada 18 November Anda mencatat nota tanggal **5 November** (`Rp22.000 / L`). Catatan tersebut tetap masuk ke **Riwayat Belanja** dan menambah total belanja bulan November, **tetapi tidak menimpa** harga aktif `Rp24.000 / L` dari tanggal 15 November karena tanggalnya lebih lama!
- Pada data awal aplikasi, hal serupa dapat dilihat di `Detail Bahan → Susu Fresh Milk Full Cream`: harga naik dari **`Rp22.000 / L`** (`Rp22 / ml` pada `17/10/2026`) menjadi **`Rp23.500 / L`** (`Rp23,50 / ml` pada `03/11/2026`).

---

## BAB 4 — Mengelola Menu dan Resep (`Resep`)

Di tab **Resep**, Anda dapat mengelola seluruh menu kedai — mulai dari **Kopi**, **Non-Kopi**, **Makanan**, hingga kategori tambahan lain yang Anda buat sendiri — sekaligus menyusun takaran bahan langsung di dalam form menu.

![Daftar Menu di Tab Resep](images/panduan/06-daftar-menu.png)

Anda dapat memfilter daftar menu dengan:
- **Kolom pencarian** (`Cari nama atau kategori menu...`).
- **Filter status:** `Aktif`, `Nonaktif`, atau `Semua`.
- **Filter kategori:** `Semua kategori`, `Kopi`, `Non-Kopi`, `Makanan` (atau kategori khusus yang Anda tambahkan).

### 4.1 Langkah menambah menu & mengisi resep sekaligus

1. Buka tab **`Resep`**, lalu klik tombol **`Tambah Menu`**. (Untuk mengubah menu yang sudah ada, klik nama menu lalu pilih **`Ubah Menu`**.)
2. Isi informasi dasar menu:
   - **Nama menu** (mis. `Es Kopi Gula Aren` atau `Cireng Bumbu Rujak`).
   - **Kategori menu:** ketuk chip cepat **`Kopi`**, **`Non-Kopi`**, **`Makanan`**, atau ketik nama kategori baru (mis. `Pastry`, `Seasonal`, `Botolan`).
   - **Hasil per batch & satuan hasil:** umumnya **`1 gelas`** untuk minuman per sajian atau **`1 porsi`** untuk makanan. Jika Anda meracik sekaligus banyak (mis. *cold brew* botolan), Anda bisa menulis misalnya `10 botol` atau `2,5 liter` — aplikasi otomatis membagi modalnya per 1 unit.
3. Langsung di bawahnya, pada kotak **`Resep & Komposisi Bahan`**, klik **`+ Tambah Bahan ke Resep`** (atau **`+ Tambah Bahan Lain`**):
   - Pilih bahan dari jendela pemilih modern (harga otomatis terhubung ke tab **Bahan**).
   - Masukkan **takaran** sesuai resep (mis. `18 g`, `120 ml`, `1 pcs`).
   - Ulangi sampai seluruh bahan dan kemasan langsung masuk.
   - Untuk mengubah takaran klik ikon **pensil**; untuk menghapus baris klik ikon **`×`**.
4. Perhatikan baris **`Pratinjau bahan / gelas`** (atau **`/ porsi`**) berwarna oranye di bawah daftar bahan — angka ini langsung menghitung perkiraan total biaya bahan (termasuk susut masing-masing bahan) secara otomatis sebelum Anda menyimpan.
5. *(Opsional)* Tambahkan **Deskripsi**, atur toggle **Status menu aktif**, dan unggah **Foto menu** jika diperlukan.
6. Pilih salah satu tombol simpan di paling bawah:
   - **`Simpan Menu`** — menyimpan menu & resep lalu kembali ke daftar.
   - **`Simpan & Hitung HPP`** — menyimpan menu & resep lalu langsung membuka halaman perhitungan HPP menu tersebut.

![Form Ubah Menu dengan Resep Inline Es Kopi Gula Aren](images/panduan/07-form-menu-resep.png)

### 4.2 Contoh 1 — Resep minuman: `Es Kopi Gula Aren`

- **Kategori:** `Kopi` · **Hasil:** `1 gelas` · **Data harga:** November 2026

| Bahan Baku | Takaran | Susut | Perkiraan Biaya |
|---|---:|---:|---:|
| Biji Kopi Espresso Blend (`Rp300 / g`) | `18 g` | `2%` | `Rp5.510` |
| Susu Fresh Milk Full Cream (`Rp23,50 / ml`) | `120 ml` | `3%` | `Rp2.907` |
| Gula Aren Cair Organik (`Rp48 / ml`) | `25 ml` | `1%` | `Rp1.212` |
| Es Batu Kristal | `110 g` | `10%` | `Rp220` |
| Cup + Tutup PET 14 oz | `1 pcs` | `2%` | `Rp969` |
| Sedotan & Sleeve Cup | `1 pcs` | `0%` | `Rp250` |
| **Pratinjau total bahan / gelas** | | | **`Rp11.069`** |

*(Angka di atas sama persis dengan tangkapan layar di atas; perhitungan dilakukan dengan presisi penuh lalu dibulatkan ke rupiah terdekat saat ditampilkan.)*

### 4.3 Contoh 2 — Resep makanan: `Cireng Bumbu Rujak`

- **Kategori:** `Makanan` · **Hasil:** `1 porsi` · **Data harga:** November 2026

| Bahan Baku | Takaran | Susut | Perkiraan Biaya |
|---|---:|---:|---:|
| Adonan Cireng Siap Goreng (`Rp36 / g`) | `150 g` | `2%` | `Rp5.510` |
| Minyak Goreng Kemasan (`Rp19 / ml`) | `30 ml` | `5%` | `Rp600` |
| Bumbu Rujak & Saus Sambal (`Rp46 / ml`) | `35 ml` | `2%` | `Rp1.643` |
| Paper Tray & Kemasan Makanan (`Rp720 / pcs`) | `1 pcs` | `2%` | `Rp735` |
| **Pratinjau total bahan / porsi** | | | **`Rp8.488`** |

> **Pintar membedakan minuman & makanan:** Saat Anda menambahkan menu baru berkategori **Makanan**, aplikasi otomatis mengarahkan porsi biaya dapur/gas (bukan mesin espresso) ke menu tersebut sehingga perhitungan HPP makanan tetap wajar tanpa perlu pengaturan rumit.

> **Menonaktifkan menu lama:** Jika sebuah menu sudah tidak dijual tetapi pernah memiliki riwayat HPP, cukup matikan toggle **`Status menu aktif`** di `Ubah Menu`. Menu berpindah ke filter `Nonaktif` dan seluruh riwayat lamanya tetap aman.

---

## BAB 5 — Mencatat Pengeluaran Operasional (`Biaya`)

Tab **Biaya** adalah tempat mencatat seluruh pengeluaran bulanan kedai di luar belanja bahan baku, sekaligus mencatat jumlah produksi bulanan. Terdapat **2 sub-tab**: **`Pengeluaran`** dan **`Produksi Bulanan`**.

![Halaman Biaya Operasional November 2026](images/panduan/08-biaya-operasional.png)

> **PERHATIAN PENTING — Bedakan tempat mencatat belanja bahan vs biaya operasional!**  
> - **Pembelian bahan baku** (biji kopi, susu, gula, minyak goreng, cireng, *cup*, sedotan, *paper tray*) dicatat di **tab `Bahan` → `Catat Pembelian`**.  
> - **Biaya operasional kedai** (gaji, sewa, listrik, air, gas, internet, kebersihan, servis peralatan, biaya tak terduga) dicatat di **tab `Biaya` → `+ Catat Pengeluaran`**.  
>
> Pemisahan ini memastikan **tidak ada biaya yang terhitung ganda** dalam HPP. Karena itulah kotak `Belanja Bahan` di tab `Biaya` tampil `Rp0` ketika belanja bahan sudah dicatat rapi di tab `Bahan`.

### 5.1 Cara mencatat pengeluaran (4 kolom utama)

1. Buka tab **`Biaya`** → **`Pengeluaran`** (atau klik **`+ Catat Pengeluaran`** dari **Beranda**).
2. Klik tombol **`+ Catat Pengeluaran`**.
3. Isi 4 kolom utama berikut:
   - **Kategori:** klik kotak kategori untuk membuka jendela modern **`Pilih Kategori Pengeluaran`**. Anda bisa mengetik kata kunci di kolom pencarian (mis. `gas`, `listrik`, `sewa`, `gaji`). Setiap pilihan sudah memiliki lencana jelas:
     - **`HPP`** — biaya otomatis ikut dihitung ke dalam modal menu (mis. gaji barista, sewa area produksi, listrik, air, gas).
     - **`Non-HPP`** — tetap tercatat rapi dalam laporan pengeluaran bulanan, namun tidak membebani HPP harian (mis. biaya admin non-produksi atau perbaikan darurat tak terduga).
   - **Nominal (Rp):** masukkan jumlah rupiah yang dibayar.
   - **Tanggal:** pilih tanggal transaksi/nota.
   - **Catatan (opsional):** keterangan singkat, mis. `"Token listrik bar minggu #2"` atau `"Servis darurat chiller susu"`. Jika dikosongkan, aplikasi mengisi nama otomatis dari kategori & bulan.
4. *(Opsional)* Buka **`Opsi tambahan (opsional)`** jika ingin mengubah metode bayar (mis. `Transfer Bank`, `Tunai`, `QRIS`), status data (`Aktual` / `Estimasi`), bulan periode, atau melampirkan foto struk.
5. Klik tombol **Simpan**.

![Pemilih Kategori Pengeluaran Modern](images/panduan/09-catat-pengeluaran-kategori.png)

### 5.2 Contoh kategori pengeluaran pada data awal (November 2026)

Total **15 kategori bawaan** tersedia sejak awal (termasuk Internet, Kebersihan, Perawatan Peralatan, Kemasan Tambahan, dan lainnya). Pada data awal **November 2026 (`Rp19.315.000`, 10 transaksi)**, 6 kategori utama yang digunakan adalah:

| Kategori Pengeluaran | Jenis | Jumlah Transaksi | Total Nov 2026 | Total Okt 2026 |
|---|---|---:|---:|---:|
| **Gaji & Upah Barista** | Masuk HPP | 2 | `Rp8.900.000` | `Rp8.650.000` |
| **Sewa Area Produksi** | Masuk HPP | 1 | `Rp6.000.000` | `Rp6.000.000` |
| **Listrik (PLN)** | Masuk HPP | 2 | `Rp2.550.000` | `Rp2.350.000` |
| **Air (PDAM & Sanitasi)** | Masuk HPP | 1 | `Rp560.000` | `Rp520.000` |
| **Gas (LPG Dapur/Oven)** | Masuk HPP | 2 | `Rp480.000` | `Rp440.000` |
| *Subtotal Operasional HPP* | | *8* | *`Rp18.490.000`* | *`Rp17.960.000`* |
| **Pengeluaran Tak Terduga & Lain-lain** *(mis. servis chiller, ganti stop kontak)* | Non-HPP | 2 | `Rp825.000` | `Rp350.000` |
| **TOTAL PENGELUARAN** | | **10** | **`Rp19.315.000`** | **`Rp18.310.000`** |

### 5.3 Menambah kategori pengeluaran baru

Jika kedai memiliki jenis biaya baru (mis. *Iuran Keamanan*, *Langganan Musik*, atau *Pest Control*):
- Klik **`+ Tambah kategori baru`** di bagian bawah jendela `Pilih Kategori Pengeluaran` (atau ikon **`+`** di sebelah kotak kategori), **atau**
- Klik tombol **`Kelola Kategori (15)`** di halaman `Biaya → Pengeluaran`.

> **Keamanan data kategori:** Kategori yang sudah dipakai pada transaksi tidak dapat dihapus permanen agar catatan lama tidak rusak. Jika suatu kategori tidak dipakai lagi, Anda dapat menonaktifkannya (arsip).

### 5.4 Melihat riwayat, mengubah & menghapus transaksi

- Gulir ke bawah di halaman **`Biaya → Pengeluaran`** untuk melihat seluruh daftar transaksi bulan berjalan.
- Gunakan kolom **pencarian** atau chip filter (`Semua`, `Tenaga Kerja`, `Operasional`, `Bahan Baku`, `Non-HPP`, `Tak Terduga`).
- Klik transaksi untuk **mengubah** nominal/tanggal/catatan atau **menghapus** transaksi yang salah input. Laporan pengeluaran akan langsung menyesuaikan otomatis.

### 5.5 Mengisi `Produksi Bulanan`

Klik sub-tab **`Produksi Bulanan`** di bagian atas tab **Biaya** untuk mencatat berapa gelas minuman dan porsi makanan yang dihasilkan dalam bulan tersebut (contoh data awal: **Oktober 2026 = `5.340 unit`**, **November 2026 = `5.810 unit`**). Catatan ini membantu Anda memantau volume kerja kedai dari bulan ke bulan.

---

## BAB 6 — Menghitung HPP dan Menentukan Harga Jual

### 6.1 Cara menghitung HPP menu

1. Klik **`Hitung HPP & Harga Jual`** dari halaman **Beranda** (atau klik **`Simpan & Hitung HPP`** setelah mengisi resep di tab **Resep**).
2. Pilih **bulan** (`< November 2026 >`) dan pilih **Menu** melalui kotak pemilih modern.
3. Halaman **`Hasil HPP`** langsung menampilkan modal eksak per gelas atau per porsi.

![Hasil Perhitungan HPP Es Kopi Gula Aren](images/panduan/10-hasil-hpp.png)

### 6.2 Memahami 3 komponen pembentuk HPP

Setiap angka HPP terdiri dari **3 bagian sederhana**:

1. **Bahan baku** — total biaya bahan & kemasan langsung sesuai takaran resep (termasuk susut) menggunakan **harga pembelian terbaru**.
2. **Tenaga kerja** — porsi wajar dari gaji & upah barista/staf dapur untuk menyiapkan 1 gelas atau 1 porsi menu tersebut.
3. **Overhead** — porsi wajar dari biaya pendukung produksi (listrik, air, gas, dan sewa area produksi) untuk membuat 1 gelas atau 1 porsi menu tersebut.

**Perbandingan nyata 2 menu (November 2026):**

| Komponen Biaya | `Es Kopi Gula Aren` (`1 gelas`) | Porsi | `Cireng Bumbu Rujak` (`1 porsi`) | Porsi |
|---|---:|---:|---:|---:|
| Bahan baku | `Rp11.069` | `79,8%` | `Rp8.488` | `76,4%` |
| Tenaga kerja | `Rp1.864` | `13,4%` | `Rp979` | `8,8%` |
| Overhead (listrik, air, gas, sewa) | `Rp930` | `6,7%` | `Rp1.646` | `14,8%` |
| **Total HPP per unit** | **`Rp13.863`** | **100%** | **`Rp11.113`** | **100%** |
| *(Pembanding Oktober 2026)* | *`Rp13.180`* | | *`Rp10.666`* | |

*(Catatan: Porsi overhead *Cireng Bumbu Rujak* sedikit lebih besar dari *Es Kopi Gula Aren* karena memakai waktu pemanasan/penggorengan dapur & gas yang lebih lama.)*

> **Arti kotak kuning `38 dari 38 masukan masih berstatus estimasi`:** Pemberitahuan ini bukan error — melainkan penanda jujur bahwa angka-angka pendukungnya masih bertanda `Estimasi` (data contoh awal). Semakin banyak harga bahan dan pengeluaran yang Anda ubah ke status `Aktual`, semakin akurat pula hasil HPP Anda.

### 6.3 Menentukan harga jual & memahami margin

Dari halaman **Hasil HPP**, gulir ke bawah lalu klik tombol menuju **Harga Jual** (`Rekomendasi Harga`).

![Rekomendasi Harga Jual Es Kopi Gula Aren](images/panduan/11-rekomendasi-harga-jual.png)

1. **Pilih metode penetapan harga:**
   - **`Markup`** — menambahkan sekian persen **di atas HPP**.  
     *Rumus sederhana:* `HPP × (1 + persen ÷ 100)`.
   - **`Profit Margin`** — menentukan sekian persen porsi **laba dari Harga Jual** (wajib di bawah `100%`).  
     *Rumus sederhana:* `HPP ÷ (1 − persen ÷ 100)`.
   - *Patokan cepat agar tidak tertukar:* **`Profit Margin 50%` sama dengan `Markup 100%`**, dan **`Profit Margin 20%` sama dengan `Markup 25%`**.
2. **Atur persentase target:** ketik angka langsung di kolom persentase atau geser *slider* berwarna oranye ke kiri/kanan. Harga jual, lingkaran margin, dan nominal laba akan berubah seketika.
3. **Pilih `Kelipatan Pembulatan ke Atas`:** bawaan adalah **`Rp500`** agar harga terlihat rapi di buku menu (tersedia juga `Rp1`, `Rp100`, `Rp500`, `Rp1.000`).
4. **Simpan ke riwayat:** gulir ke bawah lalu klik tombol **Simpan** agar hasil HPP dan harga jual bulan tersebut terkunci sebagai arsip resmi di tab **`Laporan → Riwayat HPP`**.

**Contoh hitung nyata:**
- **`Es Kopi Gula Aren`** — HPP `Rp13.863`, target **`Profit Margin 50%`**, pembulatan ke atas **`Rp500`**:
  - Sebelum dibulatkan: `Rp13.863 ÷ (1 − 0,50) = Rp27.726`
  - Dibulatkan ke atas kelipatan `Rp500` → **Saran Harga Jual: `Rp28.000`**
  - **Laba bersih produk:** `Rp28.000 − Rp13.863 =` **`Rp14.137 / gelas`**
  - **Margin aktual:** `Rp14.137 ÷ Rp28.000 =` **`50,5%`** *(sedikit di atas 50% karena dibulatkan ke atas)*
- **`Cireng Bumbu Rujak`** — HPP `Rp11.113`, target **`Profit Margin 50%`**, pembulatan ke atas **`Rp500`**:
  - Sebelum dibulatkan: `Rp11.113 ÷ 0,50 = Rp22.226`
  - Dibulatkan ke atas kelipatan `Rp500` → **Saran Harga Jual: `Rp22.500`**
  - **Laba bersih produk:** `Rp22.500 − Rp11.113 =` **`Rp11.387 / porsi`** (`margin aktual 50,6%`)

### 6.4 Ringkasan HPP & harga jual 10 menu (data awal November 2026)

| Menu | Kategori | HPP | Metode & Target | Saran Harga Jual | Laba / Unit | Margin Aktual |
|---|---|---:|---|---:|---:|---:|
| Es Kopi Gula Aren | Kopi | `Rp13.863` | Margin 50% / Markup 100% | `Rp28.000` | `Rp14.137` | `50,5%` |
| Cafe Latte | Kopi | `Rp14.330` | Margin 50% | `Rp29.000` | `Rp14.670` | `50,6%` |
| Iced Americano | Kopi | `Rp9.233` | Markup 110% | `Rp19.500` | `Rp10.267` | `52,7%` |
| Cappuccino | Kopi | `Rp13.423` | Margin 50% | `Rp27.000` | `Rp13.577` | `50,3%` |
| Iced Matcha Latte | Non-Kopi | `Rp12.434` | Margin 50% | `Rp25.000` | `Rp12.566` | `50,3%` |
| Iced Dark Chocolate | Non-Kopi | `Rp11.304` | Margin 50% | `Rp23.000` | `Rp11.696` | `50,9%` |
| Lemon Tea | Non-Kopi | `Rp5.276` | Markup 110% | `Rp11.500` | `Rp6.224` | `54,1%` |
| Cireng Bumbu Rujak | Makanan | `Rp11.113` | Margin 50% | `Rp22.500` | `Rp11.387` | `50,6%` |
| Kentang Goreng | Makanan | `Rp11.419` | Margin 50% | `Rp23.000` | `Rp11.581` | `50,4%` |
| Butter Croissant | Makanan | `Rp12.944` | Markup 85% | `Rp24.000` | `Rp11.056` | `46,1%` |

---

## BAB 7 — Melihat Laporan & Unduh PDF/Excel (`Laporan`)

Tab **Laporan** merangkum seluruh angka penting dalam **3 sub-tab**: **`Pengeluaran`**, **`Riwayat HPP`**, dan **`Analisis`**.

### 7.1 Laporan `Pengeluaran`

![Laporan Pengeluaran November 2026](images/panduan/12-laporan-pengeluaran.png)

Di sub-tab **`Pengeluaran`**, Anda dapat melihat:
- **Total pengeluaran bulan dipilih** dan selisihnya dibanding bulan lalu (contoh Nov 2026: **`Rp19.315.000`**, **`+5,5%`** atau **`+Rp1.005.000`** dibanding Okt 2026 `Rp18.310.000`).
- **Pembagian kelompok biaya** beserta persentasenya (Nov 2026):
  - `Belanja bahan baku & kemasan`: **`Rp0`** (`0%` — karena pembelian bahan dicatat terpisah di tab **Bahan**)
  - `Gaji & tenaga kerja (masuk HPP)`: **`Rp8.900.000`** (`46,1%`)
  - `Operasional produksi (masuk HPP)`: **`Rp9.590.000`** (`49,7%`)
  - `Biaya usaha lainnya (non-HPP)`: **`Rp0`** (`0%`)
  - `Biaya tak terduga`: **`Rp825.000`** (`4,3%`)
- **Rincian per kategori** (gulir ke bawah) dengan jumlah transaksi dan batang persentase masing-masing.
- **Perbandingan biaya antarbulan** dan **perubahan HPP menu antarbulan** (Oktober → November 2026).
- **Tombol unduh PDF & Excel** di bagian bawah halaman.

*(Catatan pembulatan: persentase setiap baris dibulatkan ke 1 angka di belakang koma, sehingga jumlah tampilan dapat bervariasi ±0,1%, misalnya `46,1% + 49,7% + 4,3% = 100,1%`, sementara angka rupiahnya tetap 100% eksak.)*

### 7.2 Laporan `Riwayat HPP`

![Laporan Riwayat HPP Terkunci](images/panduan/13-laporan-riwayat-hpp.png)

- Menampilkan seluruh **arsip perhitungan HPP** yang pernah Anda simpan.
- Gunakan tombol **`Periode Ini`** (untuk 1 bulan saja) atau **`Semua Periode`** (untuk seluruh arsip), serta **`Filter Menu`** jika ingin melihat riwayat satu menu saja.
- Jika satu menu dihitung dan disimpan lebih dari sekali di bulan yang sama, muncul penanda revisi seperti **`Revisi #2`** — sehingga jejak keputusan harga Anda selalu terlihat.
- **Arsip bersifat permanen & terkunci:** seperti ditunjukkan pada keterangan berikon gembok, perubahan harga bahan di masa depan **tidak akan mengubah angka riwayat lama**.
- Klik salah satu baris untuk membuka rincian lengkap bahan dan biaya pada saat perhitungan itu dibuat, lengkap dengan tombol unduh **PDF** atau **Excel** khusus untuk 1 menu tersebut.

### 7.3 Laporan `Analisis` & Ekspor PDF / Excel

![Laporan Analisis dan Ekspor PDF/Excel](images/panduan/14-laporan-analisis-ekspor.png)

Sub-tab **`Analisis`** menyajikan:
1. **Kartu `EKSPOR LAPORAN PERIODE`:**
   - Klik **`Ekspor PDF`** untuk mengunduh laporan rapi siap cetak atau kirim ke WhatsApp pimpinan (contoh nama file: `Laporan_HPP_Allamanda_Kopi_Bintaro_2026-11.pdf`).
   - Klik **`Ekspor Excel`** untuk mengunduh file `.xlsx` yang dapat dibuka di Microsoft Excel atau Google Sheets (contoh nama file: `Laporan_HPP_Allamanda_Kopi_Bintaro_2026-11.xlsx`).
2. **Grafik `KOMPOSISI BIAYA PER MENU`:** Grafik batang bertumpuk untuk seluruh menu pada bulan yang dipilih agar mudah membandingkan mana menu dengan modal terbesar serta porsi **Bahan baku** (hitam), **Tenaga kerja** (oranye), dan **Overhead** (abu-abu).

---

## BAB 8 — Tips Penggunaan Rutin

Agar angka HPP dan laporan selalu dapat dipercaya untuk mengambil keputusan bisnis:

1. **Perbarui harga bahan setiap selesai belanja.** Biasakan langsung klik **`Catat Pembelian`** di tab **Bahan** setelah menerima struk/nota dari pemasok agar total belanja terekam dan HPP selalu memakai harga terkini.
2. **Catat pengeluaran operasional sesuai tanggal nota atau tagihan.** Jangan menunggu akhir tahun agar perbandingan antarbulan di tab **Laporan** akurat.
3. **Perbarui resep saat takaran atau kemasan berubah.** Misalnya jika ukuran *cup* berubah, takaran susu ditambah dari `100 ml` ke `120 ml`, atau ganti pemasok *paper tray*, segera sesuaikan di tab **Resep**.
4. **Isi atau cek `Produksi Bulanan` di akhir bulan.** Catat jumlah gelas dan porsi yang terjual/diproduksi setiap bulan di `Biaya → Produksi Bulanan`.
5. **Selalu cek HPP sebelum menentukan promo atau harga menu baru.** Pastikan setelah potongan diskon, harga jual masih menyisakan margin keuntungan yang sehat di atas HPP.
6. **Ganti status menjadi `Aktual` saat data nyata dimasukkan.** Ketika Anda mengganti data awal simulasi dengan nota/tagihan asli kedai, ubah statusnya dari `Estimasi` menjadi `Aktual` agar Anda tahu mana angka yang sudah terverifikasi.
7. **Simpan arsip HPP rutin setiap akhir bulan.** Dengan menekan **Simpan** di layar `Harga Jual`, Anda punya catatan resmi perkembangan modal kedai dari bulan ke bulan yang aman dari perubahan harga di masa depan.

**Contoh rutinitas ringan yang disarankan:**
- **Setiap kali belanja bahan:** catat di `Bahan → Catat Pembelian` (±1 menit).
- **Setiap kali bayar tagihan / gaji / servis:** catat di `Biaya → + Catat Pengeluaran` (±30 detik).
- **Setiap akhir bulan:** cek `Produksi Bulanan` → hitung ulang & simpan HPP menu utama → unduh **PDF / Excel** di `Laporan → Analisis`.

---

## BAB 9 — Pertanyaan yang Sering Diajukan (FAQ)

### 1. Kalau harga susu berubah-ubah setiap kali beli, harga mana yang dipakai untuk menghitung HPP?
Aplikasi selalu memakai **harga pembelian dengan tanggal paling baru**. Contoh: jika tanggal 1 Nov Anda beli `Rp22.000/L` lalu tanggal 15 Nov beli `Rp24.000/L`, HPP otomatis memakai **`Rp24.000/L`**. Jika setelah itu Anda baru sempat menginput nota tertinggal tanggal 5 Nov (`Rp22.000/L`), nota tersebut tetap tercatat di `Riwayat Belanja`, tetapi **tidak menimpa** harga terbaru `Rp24.000/L`.

### 2. Mengapa pembelian bahan baku tidak masuk ke laporan pengeluaran operasional?
Karena biaya bahan baku **sudah dihitung per gram/ml/pcs di dalam resep setiap menu** melalui tab **Bahan**. Jika belanja bahan juga dimasukkan ke total biaya operasional di tab **Biaya**, maka biaya kopi/susu akan **terhitung dua kali** dan membuat HPP terlihat jauh lebih mahal dari kenyataan. Untuk melihat total belanja bahan per bulan, buka **`Bahan → Riwayat Belanja`**.

### 3. Apakah saya bisa menambahkan menu makanan atau camilan selain kopi?
**Bisa.** Di tab **`Resep → Tambah Menu`**, tersedia pilihan kategori **`Kopi`**, **`Non-Kopi`**, **`Makanan`**, atau Anda bisa mengetik kategori baru sesuai kebutuhan (mis. *Pastry*, *Snack*, *Rice Bowl*, *Botolan*). Contoh makanan yang sudah tersedia sejak awal antara lain *Cireng Bumbu Rujak*, *Kentang Goreng*, dan *Butter Croissant*.

### 4. Bagaimana jika ada jenis pengeluaran baru yang belum ada di daftar kategori?
Anda dapat menambah kategori baru kapan saja tanpa batasan, langsung lewat tombol **`+ Tambah kategori baru`** di dalam jendela `Pilih Kategori Pengeluaran` atau lewat tombol **`Kelola Kategori`** di tab **`Biaya`**.

### 5. Apa bedanya HPP dengan harga jual?
- **HPP (Harga Pokok Produksi)** adalah **modal murni** untuk membuat 1 gelas/porsi (bahan + porsi tenaga kerja + porsi listrik/air/gas/sewa). Jika Anda menjual tepat di angka HPP, Anda **impas** (laba `Rp0`).
- **Harga jual** adalah **harga ke pelanggan** yang sudah ditambahkan target keuntungan (*Markup* atau *Profit Margin*) dan dibulatkan ke kelipatan rapi (bawaan `Rp500`).

### 6. Apakah data dan riwayat HPP bulan lalu tetap tersimpan jika harga bahan naik?
**Ya, tetap tersimpan dan tidak berubah.** Seluruh perhitungan yang sudah Anda simpan di **`Laporan → Riwayat HPP`** bersifat **permanen dan terkunci**. Kenaikan harga bahan hari ini hanya memengaruhi perhitungan HPP **yang baru** Anda jalankan.

### 7. Apa arti status `Estimasi` dan `Aktual`?
- **`Estimasi`** berarti angka masih berupa perkiraan atau data awal simulasi.
- **`Aktual`** berarti angka sudah sesuai dengan nota, struk, atau tagihan asli kedai.  
Tanda ini membantu pemilik mengetahui seberapa pasti hasil HPP yang sedang dilihat.

### 8. Apa itu `Susut bahan (%)` dan apakah wajib diisi?
**Tidak wajib** (bawaannya `0%`). `Susut bahan` adalah perkiraan bagian bahan yang terbuang/hilang alami saat dipakai — misalnya es batu mencair (`10%`) atau susu sedikit tersisa di *pitcher* (`3%`). Jika diisi, perhitungan modal bahan menjadi lebih realistis.

### 9. Apa arti label `Harga > 30 hari` di daftar bahan?
Label tersebut hanya pengingat bahwa pembaruan harga bahan tersebut sudah lebih dari **30 hari** yang lalu. Jika harga di pemasok masih sama, Anda tidak perlu khawatir; jika berubah, cukup catat pembelian terbaru di tab **Bahan**.

### 10. Apakah data awal Oktober dan November 2026 boleh diubah atau dihapus?
**Boleh.** Seluruh data Oktober dan November 2026 adalah contoh awal untuk presentasi dan latihan. Anda bebas mengedit angkanya sesuai kondisi nyata kedai, menghapus baris yang tidak diperlukan, atau langsung mulai mencatat transaksi aktual pada bulan berjalan.

### 11. Apa perbedaan hak akses Pemilik (Owner) dan Admin?
- **Pemilik (Owner)** memiliki akses penuh termasuk tombol **`Pengguna`** di kanan atas untuk **membuat akun user baru**, **mengganti kata sandi Admin**, **mencabut akses Admin** yang sudah tidak bekerja, serta mengatur pembulatan/pengaturan usaha.
- **Admin / Pengelola** dapat menjalankan seluruh operasional harian (bahan, resep, pengeluaran, produksi bulanan, hitung HPP, dan laporan) serta mengganti **kata sandi miliknya sendiri** melalui ikon kunci di kanan atas, tetapi **tidak dapat** membuat akun baru, melihat daftar pengguna, mengganti sandi akun lain, atau mencabut akses siapa pun.

---

## BAB 10 — Mengelola Pengguna & Kata Sandi (Pemilik vs Admin)

Aplikasi memisahkan peran **Pemilik (`Owner`)** dan **Admin (`Admin`)** agar pengelolaan akun kedai tetap aman ketika terjadi penambahan atau pergantian staf.

### 10.1 Membuka halaman `Kelola Pengguna` (Khusus Pemilik)

1. Masuk menggunakan akun **Pemilik**. Di baris atas kanan aplikasi akan terlihat tombol **`Pengguna`** beraksen oranye (tombol ini tidak tampil saat masuk sebagai Admin).
2. Klik **`Pengguna`** untuk melihat ringkasan jumlah akun (Total, Pemilik, Admin) serta daftar seluruh anggota usaha.

### 10.2 Menambah akun pengguna baru (Khusus Pemilik)

1. Di halaman **`Kelola Pengguna`**, klik tombol **`Tambah User`** di pojok kanan atas.
2. Isi **Nama Lengkap** *(opsional, mis. `Kasir Shift Pagi`)*, **Email Login**, pilih **Peran Akun** (`Admin / Pengelola` atau `Pemilik`), lalu masukkan **Kata Sandi Awal** *(minimal 6 karakter)* dan konfirmasinya.
3. Klik **`Buat Akun`**. Akun langsung aktif dan siap dipakai masuk ke usaha **Allamanda Kopi Bintaro**.

### 10.3 Mengganti kata sandi Admin & mencabut akses (Khusus Pemilik)

- **Ganti Sandi Admin:** pada baris akun Admin yang diinginkan, klik **`Ganti Sandi`**, masukkan kata sandi baru (minimal 6 karakter) dan konfirmasinya, lalu klik **`Simpan Sandi Baru`**. Kata sandi Admin langsung berubah seketika.
- **Cabut Akses Admin:** jika staf sudah tidak bekerja, klik **`Cabut Akses`** lalu konfirmasi. Akun tersebut langsung diblokir dari aplikasi, sementara **seluruh riwayat HPP dan pengeluaran yang pernah dicatat tetap tersimpan aman**.

### 10.4 Mengganti kata sandi sendiri (Pemilik & Admin)

Baik **Pemilik** maupun **Admin** dapat mengganti kata sandi akun miliknya sendiri kapan saja:
1. Klik ikon **kunci** di baris atas kanan aplikasi (di sebelah ikon keluar).
2. Masukkan **Kata Sandi Saat Ini**, **Kata Sandi Baru** (minimal 6 karakter), dan konfirmasinya.
3. Klik **`Simpan Sandi`**.

---

*Disusun untuk **Allamanda Kopi Bintaro** — jika membutuhkan bantuan teknis atau penyesuaian akun/server, hubungi tim pengembang aplikasi.*
