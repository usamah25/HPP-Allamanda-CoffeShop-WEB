# Allamanda HPP — Web Application (Next.js + Supabase)

Aplikasi web manajemen **Harga Pokok Produksi (HPP)**, pengeluaran operasional, bahan baku, resep menu, rekomendasi harga jual, serta laporan PDF/Excel untuk **Allamanda Kopi Bintaro**.

## Tech Stack
- **Frontend:** Next.js 16 (App Router) + React 19 + TypeScript + Tailwind CSS v4 + font Outfit
- **Backend & Database:** Supabase Cloud (PostgreSQL 17, 14 migrasi `supabase/migrations/0001`–`0014`, RLS aktif, 29 RPC ABC server-side, Storage privat `product-photos` & `expense-receipts`)
- **Keakuratan Finansial:** PostgreSQL `NUMERIC` di server, `decimal.js` di klien (tanpa `float`/`number` pada jalur uang), snapshot riwayat HPP *immutable* lewat RPC `save_calculation`
- **Grafik & Ekspor:** Recharts, jsPDF + Outfit TTF (PDF), ExcelJS (`.xlsx`)
- **Hosting Rekomendasi (Gratis / $0):** Vercel Free + Supabase Free

## Menjalankan Secara Lokal

1. Pastikan **Node.js 22+** terpasang, lalu instal dependensi:
   ```bash
   npm install
   ```
2. Salin `.env.example` menjadi `.env.local` dan isi URL serta *Publishable / Anon key* Supabase (jangan pernah menaruh `service_role` key di sini):
   ```bash
   cp .env.example .env.local
   ```
   ```env
   NEXT_PUBLIC_SUPABASE_URL=https://<project-ref>.supabase.co
   NEXT_PUBLIC_SUPABASE_ANON_KEY=<sb_publishable_...>
   ```
3. Jalankan server development:
   ```bash
   npm run dev
   ```
   Buka `http://localhost:3000` (otomatis diarahkan ke `/login` bila belum masuk).

## Perintah Penting

```bash
npm run dev        # Jalankan lokal (hot reload)
npm run typecheck  # Pemeriksaan TypeScript (tsc --noEmit)
npm run lint       # Pemeriksaan ESLint
npm test           # Jalankan unit test Vitest (Decimal, Rp, Pricing, Alokasi, Laporan)
npm run build      # Build produksi Next.js
```

### Verifikasi Oracle & Rumus ABC (Python)
```bash
python tools/test_reference.py
python tools/test_verify_fx02.py
```

## Deploy ke Vercel (Gratis / $0)
1. Import repositori ini di **Vercel Dashboard** (`Framework Preset: Next.js`).
2. Tambahkan 2 Environment Variables:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
3. Klik **Deploy**.
4. Di **Supabase Dashboard → Authentication → URL Configuration**, tambahkan domain produksi Vercel (mis. `https://allamanda-hpp.vercel.app`) ke **Site URL** dan **Redirect URLs**.

## Dokumentasi
- **Panduan Owner & Admin (bahasa sederhana):** `docs/PANDUAN_PENGGUNA_ALLAMANDA.md`
- **Spesifikasi Rumus HPP & ABC:** `docs/02-CALCULATION-SPEC.md`
- **Skema Database & RLS:** `docs/04-DATABASE.md`
- **Runbook Produksi Supabase Cloud:** `docs/PRODUCTION-RUNBOOK.md`
