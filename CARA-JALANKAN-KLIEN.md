# Panduan Menjalankan Source Code Allamanda HPP Web (Untuk Klien)

Panduan ini disiapkan agar paket ZIP source code **Allamanda HPP Web** dapat dijalankan dengan aman dan lancar di laptop/komputer baru (Windows maupun macOS) **tanpa error**.

> **Catatan Keamanan:** Paket ZIP ini sengaja **tidak** menyertakan folder `node_modules/`, `.next/`, `.git/`, maupun file `.env.local` berisi kredensial agar ukurannya ringan, tidak error karena perbedaan sistem operasi, dan aman secara kredensial.

---

## 1. Prasyarat di Laptop

1. **Node.js versi 20 LTS atau 22 LTS** (disarankan **Node.js 22 LTS**).
   - Unduh dari situs resmi: `https://nodejs.org/` (pilih versi **LTS**).
   - Setelah terpasang, buka **Command Prompt / Terminal**, lalu cek dengan perintah:
     ```bash
     node -v
     npm -v
     ```
   - Pastikan versi Node minimal `v20.x.x` atau `v22.x.x`.
2. **Koneksi internet** (dibutuhkan sekali saat `npm install` dan saat aplikasi mengakses database Supabase Cloud).
   - *Catatan:* Font **Outfit** sudah dibundel lokal di dalam folder `public/fonts/`, sehingga proses build tidak akan gagal meski jaringan memblokir Google Fonts.

---

## 2. Langkah Ekstrak File ZIP (Wajib!)

1. **Ekstrak seluruh isi ZIP terlebih dahulu** — jangan menjalankan perintah dari dalam file `.zip` yang belum diekstrak.
2. Pilih alamat folder yang **pendek dan sederhana** agar tidak terkena batas panjang path Windows, misalnya:
   - Windows: `C:\allamanda-hpp-web`
   - macOS / Linux: `~/allamanda-hpp-web`
3. Buka folder hasil ekstrak tersebut (yang berisi `package.json`, `src/`, `public/`, `docs/`, `supabase/`).

---

## 3. Siapkan Koneksi Database (`.env.local`)

1. Di dalam folder utama proyek, salin file `.env.example` lalu ubah nama salinannya menjadi **`.env.local`**.
   - **Windows (Command Prompt):**
     ```cmd
     copy .env.example .env.local
     ```
   - **macOS / Linux / Git Bash:**
     ```bash
     cp .env.example .env.local
     ```
2. Buka file `.env.local` menggunakan Notepad / VS Code, lalu isi 2 baris berikut sesuai proyek Supabase Allamanda Kopi Bintaro (bisa dilihat di **Supabase Dashboard → Project Settings → API**):
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://<kode-proyek-supabase>.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<publishable-atau-anon-key>
   ```
3. **PENTING:**
   - Hanya masukkan **Publishable / Anon Key** (`NEXT_PUBLIC_SUPABASE_ANON_KEY`).
   - **JANGAN PERNAH** menaruh `service_role` key, secret key, atau password database di dalam `.env.local` atau kode frontend. Keamanan data sudah dijaga di server oleh Row Level Security (RLS) Supabase.

---

## 4. Install Dependensi & Jalankan Aplikasi

Buka **Command Prompt (CMD)** atau **Terminal** di dalam folder `allamanda-hpp-web`, lalu jalankan:

### A. Install paket (cukup dilakukan 1 kali pertama kali)

```bash
npm ci
```

*(Jika `npm ci` mengalami kendala hak akses di Windows, gunakan `npm install`.)*

> Karena file `package-lock.json` sudah disertakan di dalam ZIP, versi seluruh library yang terpasang di laptop klien akan **identik 100%** dengan versi yang sudah lolos pengujian.

### B. Jalankan mode lokal (Development)

```bash
npm run dev
```

Setelah muncul tulisan `Ready` di terminal, buka browser (Chrome / Edge / Safari) ke alamat:

```text
http://localhost:3000
```

### C. Menjalankan dalam Mode Produksi Lokal (Opsional)

```bash
npm run build
npm run start
```

---

## 5. Perintah Verifikasi Teknis (Opsional untuk Tim IT)

Jika ingin memastikan semua pengecekan kode, tipe data, dan pengujian berjalan bersih di laptop baru:

```bash
npm run typecheck
npm run lint
npm run test
npm run build
```

---

## 6. Solusi Kendala Umum di Laptop Klien

| Gejala / Pesan Error | Penyebab | Solusi |
|---|---|---|
| `'node' is not recognized` | Node.js belum terpasang atau terminal belum dibuka ulang | Pasang Node.js 22 LTS dari `nodejs.org`, tutup lalu buka ulang terminal |
| `running scripts is disabled on this system` (PowerShell Windows) | Kebijakan keamanan PowerShell memblokir `npm.ps1` | Gunakan **Command Prompt (CMD)**, atau awali perintah dengan `cmd /c npm install` dan `cmd /c npm run dev` |
| Error `NEXT_PUBLIC_SUPABASE_URL` kosong / gagal login | File `.env.local` belum dibuat atau masih berisi placeholder | Pastikan nama file tepat `.env.local` (bukan `.env.local.txt`), lalu restart `npm run dev` |
| `Port 3000 is already in use` | Port 3000 sedang dipakai program lain | Jalankan di port lain: `npx next dev -p 3001`, lalu buka `http://localhost:3001` |
| Error saat `npm install` karena izin folder / antivirus | Folder diekstrak di `OneDrive` atau path sangat panjang | Pindahkan folder proyek ke `C:\allamanda-hpp-web` (di luar OneDrive), hapus folder `node_modules` jika ada, lalu ulangi `npm install` |

---

## 7. Ringkasan Isi Paket ZIP

- `src/` — Kode aplikasi web Next.js 16 + TypeScript + Tailwind CSS (UI, fitur Bahan, Menu & Resep, Biaya, Produksi, Hitung HPP, Laporan & Ekspor PDF/Excel).
- `public/` — Ikon aplikasi dan font lokal **Outfit** (self-hosted).
- `supabase/` — Seluruh migrasi SQL `0001`–`0014` (mesin hitung HPP ABC PostgreSQL, tabel, indeks, fungsi RPC, kebijakan RLS, pengujian SQL) serta Edge Function `manage-workspace-users` untuk manajemen pengguna khusus Pemilik.
- `tools/` — Oracle referensi Python (`abc_reference.py`, `test_reference.py`) dan pengujian validasi FX-02.
- `docs/` — Panduan pengguna klien (`PANDUAN_PENGGUNA_ALLAMANDA.md`), dokumentasi teknis & runbook produksi (`PRODUCTION-RUNBOOK.md`), serta seluruh 31 diagram sistem terbaru di `docs/diagrams/` (ERD, Transformasi ERD ke LRS, LRS, Use Case, Class Diagram, 13 Activity Diagram, dan 13 Sequence Diagram).
- `package.json` & `package-lock.json` — Daftar paket terkunci agar instalasi stabil dan bebas perbedaan versi.
