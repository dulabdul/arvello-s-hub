# Freelancer Hub

Platform web personal (single-user) untuk mengelola operasional freelancer developer/IT: klien, proyek & milestone, invoice & pelunasan, laporan keuangan multi-mata uang (IDR/USD), portfolio publik, proposal klien, serta manajemen domain & DNS Cloudflare.

## Tech Stack

- **Framework:** Next.js 16 (App Router + `proxy.ts`), React 19, TypeScript strict, Tailwind CSS 4
- **Database:** PostgreSQL / Supabase + Prisma 6
- **Auth & Security:** `jose` (sesi cookie 7 hari, fail-closed), Zod, AES-256-GCM, rate limit PostgreSQL atomik
- **Dokumen & Email:** jsPDF (invoice, laporan, proposal), Resend + antrean persisten `EmailDelivery`
- **Pengujian & CI:** `node:test` + `tsx`, Playwright (Chromium), GitHub Actions

## Instalasi & Pengembangan Lokal

Gunakan salinan kerja terpisah tanpa kredensial produksi. Periksa juga variabel shell dan berkas `.env.local`. Perintah `npm run dev` dan `npm run migrate:deploy` memeriksa kedua alamat PostgreSQL lokal. Menjalankan Prisma langsung melewati pemeriksaan ini.

```bash
npm ci
cp -n .env.example .env
# Isi DATABASE_URL, DIRECT_URL, ADMIN_EMAIL, ADMIN_PASSWORD, NEXTAUTH_SECRET, ENCRYPTION_KEY
npx prisma generate
npm run migrate:deploy
npm run dev
```

## Database Uji Terisolasi & Perintah Pengujian

> **Peringatan keamanan:** Jangan pernah menjalankan pengujian, migrasi uji, atau build pengujian menggunakan koneksi database production. Seluruh integration & E2E test memverifikasi `DATABASE_URL === DIRECT_URL` pada `127.0.0.1` dengan nama database `fh_test`.

```bash
export DATABASE_URL="postgresql://fh_test:<password>@127.0.0.1:55784/fh_test"
export DIRECT_URL="$DATABASE_URL"

npx prisma validate
npm run migrate:deploy
npm run typecheck
npm run lint
npm test
npm run test:integration
npm run build
npm run test:e2e
npx playwright test -c tests/performance/playwright.config.ts
```

## Dokumentasi & Pelacakan Audit

- Rencana stabilisasi: [2026-12-16-freelancer-hub.md](docs/superpowers/plans/2026-12-16-freelancer-hub.md)
- Status & bukti per paket: [documents/Checkpoint.md](documents/Checkpoint.md)
- Handoff antar sesi: [documents/Handoff.md](documents/Handoff.md)
- Pemulihan & observabilitas: [documents/Recovery.md](documents/Recovery.md)
- Panduan rilis & rollback: [DEPLOYMENT.md](DEPLOYMENT.md) & [documents/Release-Runbook.md](documents/Release-Runbook.md)
- Peta dokumen produk: [documents/Master.md](documents/Master.md)
