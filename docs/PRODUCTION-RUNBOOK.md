# Production Runbook — Allamanda Kopi Bintaro (HPP App)

Dokumen teknis operasional untuk admin/pengembang saat menyiapkan akun, menjalankan aplikasi terhadap **Supabase Cloud**, dan mem-build rilis distribusi. *(Dokumen ini **tidak** menyimpan kata sandi, API key, maupun `service_role` key.)*

---

## 1. Informasi Project Supabase Cloud

| Item | Nilai |
|---|---|
| Nama project | `allamanda-hpp` |
| Project ref | `feshknthmfwfahlxpheq` |
| Organisasi | `davichidave25@gmail.com's Org` (paket **Free / \$0**) |
| Region | `ap-southeast-1` (Singapura) |
| Engine | PostgreSQL `17.12` |
| API URL | `https://feshknthmfwfahlxpheq.supabase.co` |
| Migrasi repositori & Cloud | **`0001_init` s.d. `0014_ingredient_purchase_price_revert`** (**`14/14` terpasang & terverifikasi di Supabase Cloud**; versi terakhir `20261206105200`) |
| Storage bucket privat | `product-photos`, `expense-receipts` (`public = false`, batas `300 KB`, WebP/JPEG) |

> **Aturan keamanan:** Aplikasi Flutter **hanya** menggunakan *Publishable key* (`sb_publishable_...`) atau legacy `anon` key melalui `--dart-define`. `service_role` / *secret key* **tidak boleh** dimasukkan ke kode, repositori Git, file build, maupun log.

---

## 2. Menyiapkan Akun Owner & Admin

Aplikasi Flutter tidak menyediakan halaman *self-signup* publik (`signInWithPassword` saja). Pembuatan akun dilakukan resmi melalui **Supabase Dashboard**:

1. Buka **Authentication → Users**:  
   `https://supabase.com/dashboard/project/feshknthmfwfahlxpheq/auth/users`
2. Klik **Add user → Create new user** dan centang **Auto Confirm User**:
   - **Akun Owner** (mis. email pemilik usaha) + kata sandi kuat.
   - **Akun Admin** (mis. email pengelola/admin kedai) + kata sandi kuat.
3. **Inisialisasi workspace utama (oleh Owner):**
   - Login pertama kali di aplikasi Flutter menggunakan **akun Owner**.
   - Masukkan nama usaha **`Allamanda Kopi Bintaro`** pada layar pembuatan workspace.
   - Aplikasi otomatis memanggil RPC `create_workspace_with_initial_data('Allamanda Kopi Bintaro')` yang:
     - menetapkan akun tersebut sebagai **`owner`**,
     - menjaga `is_demo = false` (workspace utama, terlindungi dari `delete_demo_workspace`), dan
     - mengisi data awal **Oktober & November 2026** secara idempoten (`17` bahan, `10` menu, `15` kategori pengeluaran bawaan, Okt `Rp18.310.000`, Nov `Rp19.315.000`, `21` snapshot HPP).
4. **Menambahkan akun Admin ke workspace yang sama (lewat SQL Editor Dashboard):**
   Jalankan di `https://supabase.com/dashboard/project/feshknthmfwfahlxpheq/sql/new` *(ganti kedua placeholder email)*:
   ```sql
   insert into public.workspace_members (workspace_id, user_id, role)
   select wm.workspace_id, u_admin.id, 'admin'::public.member_role
     from public.workspace_members wm
     join auth.users u_owner on u_owner.id = wm.user_id
     join auth.users u_admin on u_admin.email = 'admin@domain-anda.com'
    where u_owner.email = 'owner@domain-anda.com'
      and wm.role = 'owner'
   on conflict (workspace_id, user_id) do nothing;
   ```
   - Hak **`owner`**: seluruh fitur operasional + ubah pengaturan workspace (`rounding_step`, `capacity_mode`) + fungsi *owner-only*.
   - Hak **`admin`**: seluruh fitur operasional (bahan, pembelian bahan, menu/resep, pengeluaran, volume produksi, hitung HPP, simpan snapshot, laporan/ekspor); **tidak** dapat mengubah `workspaces` (`0 rows` oleh RLS).
5. **Tutup self-signup publik (wajib setelah akun dibuat):**
   - Buka **Authentication → Sign In / Providers → Email** di Dashboard.
   - Nonaktifkan **Allow new users to sign up** (`disable_signup = true`), lalu **Save**.
   - Pastikan **Anonymous Sign-Ins** tetap nonaktif (`false`).
   - *(Opsional disarankan)* Minta klien segera mengganti kata sandi sementara setelah serah terima.

---

## 3. Menjalankan Aplikasi Terhubung ke Supabase Cloud

Ambil *Publishable key* (`sb_publishable_...`) dari **Project Settings → API Keys** pada Supabase Dashboard, lalu jalankan:

```powershell
# Preview Chrome lokal terhubung ke Supabase Cloud (tanpa menulis key ke repo)
flutter run -d chrome --web-port 8088 `
  --dart-define=SUPABASE_URL=https://feshknthmfwfahlxpheq.supabase.co `
  --dart-define=SUPABASE_ANON_KEY=<PUBLISHABLE_OR_ANON_KEY>
```

---

## 4. Checklist Pengujian Produksi End-to-End (Cloud Live)

Setelah akun Owner & Admin aktif, jalankan seluruh langkah berikut pada aplikasi yang terhubung ke `https://feshknthmfwfahlxpheq.supabase.co`:

- [x] **Perlindungan route:** akses `/beranda` saat belum login → otomatis redirect ke `/login`.
- [x] **Login & Dashboard (`Beranda`):** login akun Owner, pastikan `November 2026` tampil `Rp19.315.000`, `5.810 unit`, `10 menu` (dan `Oktober 2026` `Rp18.310.000`).
- [x] **Pengeluaran (`Biaya`):** tambah transaksi uji → cek total naik & tampil di `Laporan → Pengeluaran` → ubah nominal → hapus transaksi uji → total kembali `Rp19.315.000` (`0 × HTTP 406`, `0` refetch ID terhapus pasca-`599f388`).
- [x] **Bahan baku (`Bahan`):** tambah/ubah bahan uji (atau arsipkan setelah selesai) dan cek `Opsi tambahan (opsional)`.
- [x] **Pembelian bahan (`0012` & `0014`):** catat pembelian ulang pada `Susu Fresh Milk Full Cream` → cek harga aktif berubah ke terbaru & total `Biaya` tetap `Rp19.315.000` (terpisah) → hapus catatan uji → harga kembali ke baseline yang tepat.
- [x] **Menu & resep (`Resep`):** uji filter `Kopi`/`Non-Kopi`/`Makanan`, buka `Ubah Menu` pada `Es Kopi Gula Aren` (pratinjau bahan `Rp11.069`), cek `Cireng Bumbu Rujak`.
- [x] **Hitung HPP & Harga Jual:** `Es Kopi Gula Aren` = `Rp13.863` → Margin `50%` bulat `Rp500` = `Rp28.000`; `Cireng Bumbu Rujak` = `Rp11.113`.
- [x] **Laporan & Ekspor:** buka `Pengeluaran`, `Riwayat HPP` (terkunci), `Analisis` → unduh **PDF** & **Excel (.xlsx)** dan pastikan file valid (`PDF` `22.624 bytes`, `%PDF-1.5`, shares `46,1%` / `49,7%` / `4,3%`).
- [x] **Persistensi sesi:** lakukan perubahan kecil (atau cek data), **Logout**, **Login kembali** sebagai Owner & Admin, pastikan data tetap tersimpan dan peran tampil sesuai (`Pemilik` vs `Admin`).

### 4.1 Rekam Verifikasi Cloud Terkini (2026-12-06)

- **Autentikasi & Workspace:** akun `owner@allamandakopi.com` (`owner`, terkonfirmasi) dan `admin@allamandakopi.com` (`admin`, terkonfirmasi) aktif pada workspace utama `Allamanda Kopi Bintaro` (`is_demo = false`, `initial_seed_version = oct_nov_2026_v2`); `disable_signup = true`, `anonymous_users = false`, `mailer_autoconfirm = false`. *(Ganti kata sandi sementara sebelum serah terima final ke klien.)*
- **Migrasi `0014` (`14/14` terpasang):** terkonfirmasi via `list_migrations` (`0001_init` s.d. `20261206105200` `0014_ingredient_purchase_price_revert`). Kolom `from_purchase`, `purchase_qty_input`, `purchase_unit_input` dan indeks parsial `idx_price_history_ws_ing_base_lookup` aktif. Hak akses `SECURITY DEFINER` (`0013`) terjaga: `log_ingredient_price()` tidak dapat dieksekusi oleh `public`/`anon`/`authenticated`; `record_ingredient_purchase(jsonb)` dan `delete_ingredient_purchase(uuid)` hanya untuk `authenticated, service_role`.
- **Regresi live `HTTP 406` (`599f388`):** pembuatan & penghapusan transaksi uji melalui UI (`http://localhost:8088` → Cloud) menghasilkan `delete_expense` `204`, **`0`** refetch `GET /rest/v1/expenses?id=eq.*` untuk ID terhapus, **`0 × HTTP 406`**, dan **`0`** request gagal (`status >= 400`). Akses langsung rute ID yang tidak ada menghasilkan **`HTTP 200`** kosong dan menampilkan **`Transaksi tidak ditemukan`**.
- **Regresi live `0014` berbasis `ROLLBACK` (`CLOUD_0014_OK`):** dijalankan sebagai peran `authenticated` (`owner`) dalam satu transaksi yang dibatalkan otomatis (`0` sisa data uji):
  - *Pembelian tunggal (`Susu Fresh Milk Full Cream`, memiliki riwayat lama pra-`0014` `2026-12-06`):* tambah `2 L` (`Rp56.000`, `2026-12-07`, tercatat `from_purchase = true`) → hapus via `delete_ingredient_purchase` → harga aktif pulih ke **`Rp23.500 / 1 L @ 2026-11-03`** (`is_estimate = true`, `source_type = seed_simulation`).
  - *Multi-pembelian (`Biji Kopi Espresso Blend`):* tambah `P1` (`1 kg`, `Rp310.000`, `2026-12-05`) & `P2` (`500 g`, `Rp175.000`, `2026-12-07`) → hapus `P2` → pulih ke **`P1` (`Rp310.000 / 1 kg @ 2026-12-05`)** → hapus `P1` → pulih ke **`Rp300.000 / 1 kg @ 2026-11-03`** (`seed_simulation`).
- **Supabase Advisors (`get_issues` — `security`, `performance`, `health` seluruhnya `complete`):** **`0` critical**, lint **`0028`** (`anon` execute) = **`0`**, lint **`0011`** (`search_path`) = **`0`**. Sisa temuan non-kritis tidak berubah sejak `0013`:
  - `warning`: `auth_leaked_password_protection` (`1`), `auth_rls_initplan` (`1`), `0029` `authenticated_security_definer_function_executable` (`17` RPC publik yang memang dipakai klien).
  - `info`: `0001` `unindexed_foreign_keys` (`17`), `0005` `unused_index` (`6`).
- **Integritas data produksi pasca-verifikasi (tanpa reset DB, rumus HPP tidak diubah):**
  - Pengeluaran **Oktober 2026:** `9` transaksi (`Rp18.310.000`); **November 2026:** `10` transaksi (`Rp19.315.000`).
  - HPP **November 2026:** `Es Kopi Gula Aren` = `Rp13.863`, `Cireng Bumbu Rujak` = `Rp11.113`.
  - Pembelian bahan (`ingredient_purchases`): `1` baris — **`Adonan Cireng Siap Goreng` (`5 kg`, `Rp250.000`, `2026-11-01`) utuh dan tidak dihapus**.
  - Riwayat harga (`ingredient_price_history`): Susu tetap `5` baris, Kopi tetap `2` baris, baris uji `from_purchase = true` = **`0`**.
  - Snapshot riwayat (`calculations`): **`24` baris immutable** *(seed awal `21` + `3` snapshot tambahan yang tersimpan saat sesi preview aktif)*.

---

## 5. Checklist Sebelum Build Release Android / Web

Temuan konfigurasi yang **wajib** diselesaikan sebelum mem-build APK/AAB rilis:

1. **Izin Internet Android (`android/app/src/main/AndroidManifest.xml`):** tambahkan `<uses-permission android:name="android.permission.INTERNET"/>` (saat ini baru ada di `src/debug/AndroidManifest.xml`).
2. **Branding aplikasi Android (label & ikon APK):** ubah `android:label="allamanda_hpp"` menjadi `"Allamanda HPP"` dan pasang ikon launcher APK (desain biji kopi putih berlatar `#F26A1B`, `1024×1024`, sudah diterima dari pemilik; belum diterapkan pada tahap *doc sync*).
3. **Lisensi Android SDK:** jalankan `flutter doctor --android-licenses`.
4. **Release Signing Keystore (`android/app/build.gradle.kts`):** ganti `signingConfigs.getByName("debug")` dengan keystore rilis (`key.jks` + `android/key.properties` yang masuk `.gitignore`).
5. **Perintah build (setelah poin 1–4 selesai):**
   ```powershell
   flutter build apk --release `
     --dart-define=SUPABASE_URL=https://feshknthmfwfahlxpheq.supabase.co `
     --dart-define=SUPABASE_ANON_KEY=<PUBLISHABLE_OR_ANON_KEY>
   ```
   *(Atau `flutter build appbundle --release` untuk Play Store / `flutter build web --release` untuk distribusi web.)*
