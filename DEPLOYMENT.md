# Panduan Deployment & Rilis — Freelancer Hub

## 1. Pemisahan Koneksi Database (Supabase)

- **`DATABASE_URL`** — koneksi runtime aplikasi melalui Transaction Pooler (port `6543`, `?pgbouncer=true`).
- **`DIRECT_URL`** — koneksi langsung (port `5432`) khusus untuk `prisma migrate deploy`.
- **Region:** `vercel.json` menjalankan aplikasi di Seoul (`icn1`) karena database ada di `ap-northeast-2`. Kalau database dipindah, ubah region ini juga.
- **Data API Supabase:** peran `anon` dan `authenticated` tidak punya akses ke tabel mana pun, dan RLS aktif. Aplikasi masuk sebagai pemilik tabel, jadi tidak terpengaruh. Migrasi yang membuat tabel baru perlu menyertakan `ENABLE ROW LEVEL SECURITY`.

## 2. Pemisahan Variabel Vercel vs GitHub Actions

### Vercel (Runtime Aplikasi)
- `DATABASE_URL`, `DIRECT_URL`
- `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `NEXTAUTH_SECRET` (`openssl rand -hex 32`)
- `ENCRYPTION_KEY` (pertahankan kunci lama untuk ciphertext eksisting; instalasi baru gunakan `openssl rand -hex 32`)
- `CRON_SECRET` (`openssl rand -hex 32`)
- `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `NOTIFICATION_EMAIL`
- `NEXT_PUBLIC_APP_URL` (URL publik aplikasi untuk tautan di email & PDF)
- `TRUSTED_IP_HEADER` (opsional, hanya jika reverse proxy menimpa header IP klien tunggal)
- `EMAIL_WORKER_PAUSED` (`"true"` untuk menjeda worker email tanpa menghapus antrean)

### GitHub Actions (Secrets)
- `APP_URL` — URL target untuk cron workflow (`deliveries.yml`, `invoice-reminders.yml`, `domain-expiry-cron.yml`)
- `CRON_SECRET` — harus identik dengan `CRON_SECRET` di Vercel
- `DATABASE_URL` & `DIRECT_URL` target pada job `.github/workflows/release.yml`

## 3. Urutan Build & Migrasi Rilis

Build aplikasi **tidak** lagi menjalankan migrasi database:
- `npm run build` → `prisma generate && next build`
- `npm run migrate:deploy` → `prisma migrate deploy`

Urutan rilis yang wajib diikuti:
1. PR ke `develop` / `main` harus hijau pada `.github/workflows/ci.yml`.
2. Nonaktifkan auto-deploy Vercel yang mendahului migrasi, atau gunakan job tunggal `.github/workflows/release.yml` untuk menjalankan `prisma migrate deploy` terlebih dahulu sebelum promosi aplikasi.
3. Jika migrasi gagal, hentikan promosi — versi aplikasi sebelumnya tetap melayani trafik.

## 4. Menonaktifkan Job & Pembatalan Darurat

- **Jeda pengiriman email tanpa menghapus antrean:** set `EMAIL_WORKER_PAUSED=true` pada environment Vercel atau tabel `Setting`, lalu nonaktifkan jadwal workflow di GitHub Actions.
- **Menonaktifkan cron tertentu:** buka tab **Actions** GitHub → pilih workflow (`deliveries.yml`, `invoice-reminders.yml`, atau `domain-expiry-cron.yml`) → **Disable workflow**.
- **Rollback aplikasi:** kembalikan deployment Vercel ke artefak kompatibel terakhir; utamakan migrasi korektif yang mempertahankan data daripada reset database. Lihat detail lengkap di [documents/Release-Runbook.md](documents/Release-Runbook.md) dan [documents/Recovery.md](documents/Recovery.md).

## Persetujuan migrasi

Jalankan workflow manual dari `main` dengan `artifact_sha` yang sama dengan SHA commit yang ditinjau. Tetapkan variabel repositori `ALLOW_PRODUCTION_MIGRATION=true` hanya selama jendela rilis yang disetujui. Konfigurasikan peninjau untuk environment `production`.

Simpan sidik skema sebelum migrasi yang sudah ditinjau sebagai `REVIEWED_SCHEMA_SHA256` dari `npx tsx scripts/schema-fingerprint.ts` pada target yang diizinkan. Jika hasil pemeriksaan berbeda, hentikan rilis dan tinjau perubahan skema. Promosi aplikasi dilakukan manual setelah job sukses. Job yang dilewati tidak memberi izin promosi.
