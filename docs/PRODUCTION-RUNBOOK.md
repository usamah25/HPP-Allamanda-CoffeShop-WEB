# Production Runbook — Allamanda Kopi Bintaro (Allamanda HPP Web)

Dokumen teknis operasional untuk admin/pengembang saat mengelola akun, menjalankan aplikasi **Next.js (App Router)** terhadap **Supabase Cloud**, dan memelihara deployment produksi di **Vercel**. *(Dokumen ini **tidak** menyimpan kata sandi, API key, maupun `service_role` key.)*

---

## 1. Informasi Lingkungan Produksi (Gratis / $0)

| Item | Nilai |
|---|---|
| Aplikasi Web (Vercel) | `hpp-allamanda-coffe-shop-web` (paket **Hobby / $0**) |
| URL Produksi Live | `https://hpp-allamanda-coffe-shop-web.vercel.app` |
| Repositori GitHub | `https://github.com/usamah25/HPP-Allamanda-CoffeShop-WEB` (branch `main`) |
| Project Supabase Cloud | `supabase-aero-xylophone` (paket **Free / $0**) |
| Project Ref Supabase | `lhcaznwxwecbvusrzois` |
| Organisasi | `ruky` (terintegrasi melalui Vercel Marketplace) |
| Region Database | `ap-southeast-1` (Singapura) |
| Engine | PostgreSQL `17.12` |
| API URL | `https://lhcaznwxwecbvusrzois.supabase.co` |
| Migrasi repositori & Cloud | **`0001_init` s.d. `0014_ingredient_purchase_price_revert`** (**`14/14` terpasang & terverifikasi**) |
| Storage bucket privat | `product-photos`, `expense-receipts` (`public = false`, batas `300 KB`, WebP/JPEG) |

> **Aturan keamanan:** Aplikasi web Next.js **hanya** menggunakan *Publishable / Anon key* melalui environment variables `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_ANON_KEY`. `service_role` / *secret key* **tidak boleh** dimasukkan ke kode klien, repositori Git, maupun log.

---

## 2. Pengelolaan Akun Owner & Admin

Aplikasi tidak menyediakan halaman *self-signup* publik (`signInWithPassword` saja). Pembuatan atau penggantian akun dilakukan resmi melalui **Supabase Dashboard**:

1. Buka **Authentication → Users**:  
   `https://supabase.com/dashboard/project/lhcaznwxwecbvusrzois/auth/users`
2. Klik **Add user → Create new user** dan centang **Auto Confirm User**:
   - **Akun Owner** (`owner@allamandakopi.com`, peran `owner`)
   - **Akun Admin** (`admin@allamandakopi.com`, peran `admin`)
3. **Menambahkan anggota Admin baru ke workspace utama (`Allamanda Kopi Bintaro`):**
   Jalankan di `https://supabase.com/dashboard/project/lhcaznwxwecbvusrzois/sql/new` *(ganti placeholder email)*:
   ```sql
   insert into public.workspace_members (workspace_id, user_id, role)
   select wm.workspace_id, u_admin.id, 'admin'::public.member_role
     from public.workspace_members wm
     join auth.users u_owner on u_owner.id = wm.user_id
     join auth.users u_admin on u_admin.email = 'admin-baru@domain-anda.com'
    where u_owner.email = 'owner@allamandakopi.com'
      and wm.role = 'owner'
   on conflict (workspace_id, user_id) do nothing;
   ```
   - Hak **`owner`**: seluruh fitur operasional + ubah pengaturan workspace (`rounding_step`, `capacity_mode`) + fungsi *owner-only*.
   - Hak **`admin`**: seluruh fitur operasional (bahan, pembelian bahan, menu/resep, pengeluaran, volume produksi, hitung HPP, simpan snapshot, laporan/ekspor); **tidak** dapat mengubah `workspaces` (`0 rows` oleh RLS).
4. **Pengaturan Auth wajib (sudah diterapkan):**
   - **Authentication → Sign In / Providers → Email:** **Allow new users to sign up** = **OFF**.
   - **Authentication → URL Configuration:**
     - **Site URL:** `https://hpp-allamanda-coffe-shop-web.vercel.app`
     - **Redirect URLs:** `https://hpp-allamanda-coffe-shop-web.vercel.app/**`
   - **Vercel Project Settings → Deployment Protection:** Vercel Authentication hanya aktif pada *Preview*, **tidak** memblokir domain *Production* agar pemilik & admin kedai dapat langsung mengakses aplikasi dari browser/HP.

---

## 3. Menjalankan Secara Lokal

Salin `.env.example` menjadi `.env.local` (ter-ignore Git), isi `NEXT_PUBLIC_SUPABASE_URL` dan `NEXT_PUBLIC_SUPABASE_ANON_KEY` (Publishable key dari **Project Settings → API Keys**), lalu jalankan:

```bash
npm install
npm run dev
```

Verifikasi kualitas sebelum push ke `main`:

```bash
npm run typecheck
npm run lint
npm test
npm run build
python3 tools/test_reference.py
python3 tools/test_verify_fx02.py
```

---

## 4. Rekam Verifikasi Produksi (`lhcaznwxwecbvusrzois`, 2026-12-12)

- **Migrasi (`14/14` terpasang):** `0001_init` s.d. `0014_ingredient_purchase_price_revert` terkonfirmasi via `list_migrations`; `19/19` tabel `public` aktif RLS; `2/2` bucket Storage privat (`product-photos`, `expense-receipts`, `300 KB`, `image/webp` & `image/jpeg`).
- **Keamanan `0013` / `0014` & Security Advisors:** `0` critical; lint `0028` (`anon` execute) = **`0`**; lint `0011` (`search_path`) = **`0`**; `log_ingredient_price()` tidak dapat dieksekusi oleh `anon`/`authenticated`; `record_ingredient_purchase` & `delete_ingredient_purchase` hanya untuk `authenticated, service_role`; `copy_expenses_to_period` tidak ada (`false`).
- **Workspace Utama & Data Awal (`oct_nov_2026_v2`):**
  - Workspace **`Allamanda Kopi Bintaro`** (`is_demo = false`), anggota: `owner@allamandakopi.com` (`owner`) dan `admin@allamandakopi.com` (`admin`).
  - `17` bahan baku, `10` menu (`Kopi`, `Non-Kopi`, `Makanan`), `15` kategori pengeluaran bawaan, `21` snapshot HPP immutable.
  - Pengeluaran **Oktober 2026:** `9` transaksi (`Rp18.310.000`); **November 2026:** `10` transaksi (`Rp19.315.000`).
  - HPP **November 2026:** `Es Kopi Gula Aren` = `Rp13.863`, `Cireng Bumbu Rujak` = `Rp11.113`.
