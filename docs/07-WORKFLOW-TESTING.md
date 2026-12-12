# 07 — Workflow, Testing, CI, Operasional

## Git
Branch `main` (stabil) ← `feat/<story-id>-<slug>`. Commit mengikuti Conventional Commits (`feat:`, `fix:`, `test:`, `docs:`, `chore:`). PR kecil, satu story. Jangan commit `.env`, kunci, atau `service_role`.

## Strategi test
| Lapisan | Alat | Target |
|---|---|---|
| Unit domain (kalkulator, konversi satuan, harga) | flutter_test | ≥ 95% cakupan, semua test vector docs 02 |
| Repository | mocktail | Memetakan error Supabase ke error domain |
| Widget | flutter_test | Form bahan/resep/harga, state loading-kosong-error |
| Integrasi | integration_test | Bahan → Resep → Hitung → Riwayat |
| Mesin hitung | `tools/test_reference.py` + `supabase/tests/golden_abc.sql` | Semua lulus, selisih ≤ 1e-6 (docs 09) |
| RLS | SQL test / `supabase test db` | Pengguna lain tidak bisa membaca data workspace |

## CI (GitHub Actions, gratis untuk repo umum/kuota privat)
```yaml
name: ci
on: [push, pull_request]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: subosito/flutter-action@v2
        with: { channel: stable }
      - run: flutter pub get
      - run: flutter analyze
      - run: flutter test
  engine:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - run: python3 tools/test_reference.py
      - run: python3 tools/gen_golden.py && git diff --exit-code
      - uses: supabase/setup-cli@v1
      - run: supabase start
      - run: psql "postgresql://postgres:postgres@127.0.0.1:54322/postgres" -v ON_ERROR_STOP=1 -f supabase/tests/golden_abc.sql
```

## Operasional Supabase Free
- **Anti-jeda**: jadwalkan GitHub Action berkala (mis. tiap 3 hari) yang memanggil API proyek dengan anon key. Pastikan benar-benar dihitung sebagai aktivitas; untuk produksi, Pro lebih andal.
- **Backup**: Free plan tidak punya backup otomatis. Jalankan `supabase db dump` terjadwal dan simpan di tempat aman; sediakan ekspor Excel di app.
- **Migrasi**: semua perubahan skema lewat `supabase/migrations`; tidak ada perubahan manual di dashboard.

## Definition of Done
Lihat AGENTS.md §7. Tambahan rilis: APK diuji di perangkat nyata, panduan pengguna ada, FX-02 lolos.
