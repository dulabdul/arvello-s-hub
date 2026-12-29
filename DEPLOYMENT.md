# Panduan Deployment & Rilis — Freelancer Hub

## 1. Pemisahan Koneksi Database (Supabase)

- **`DATABASE_URL`** — koneksi runtime aplikasi melalui Transaction Pooler (port `6543`, `?pgbouncer=true`).
- **`DIRECT_URL`** — koneksi langsung (port `5432`) khusus untuk `prisma migrate deploy`.
- **Region:** `vercel.json` menjalankan aplikasi di Seoul (`icn1`) karena database ada di `ap-northeast-2`. Kalau database dipindah, ubah region ini juga.
- **Data API Supabase:** peran `anon` dan `authenticated` tidak punya akses ke tabel mana pun, dan RLS aktif. Aplikasi masuk sebagai pemilik tabel, jadi tidak terpengaruh. Migrasi yang membuat tabel baru perlu menyertakan `ENABLE ROW LEVEL SECURITY`.

## 2. Variabel di Vercel

- `DATABASE_URL`, `DIRECT_URL`
- `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `NEXTAUTH_SECRET` (`openssl rand -hex 32`)
- `ENCRYPTION_KEY` (pertahankan kunci lama untuk ciphertext eksisting; instalasi baru gunakan `openssl rand -hex 32`)
- `CRON_SECRET` (`openssl rand -hex 32`), sama dengan yang dipakai jadwal Supabase
- `RESEND_API_KEY`, `RESEND_FROM_EMAIL`
- `OPS_NOTIFY_URL`, `OPS_NOTIFY_APIKEY`, `OPS_NOTIFY_TOKEN` untuk pengingat Telegram
- `NEXT_PUBLIC_APP_URL` (URL publik aplikasi untuk tautan di email, PDF, dan Telegram)
- `TRUSTED_IP_HEADER` (opsional, hanya jika reverse proxy menimpa header IP klien tunggal)
- `EMAIL_WORKER_PAUSED` (`"true"` untuk menjeda pengiriman email tanpa menghapus antrean)

## 3. Urutan rilis

Proyek ini tidak memakai GitHub Actions. Setiap push ke `main` langsung dirilis Vercel ke Production, jadi urutannya:

1. Jalankan `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:integration`, `npm run build`, dan `npm run test:e2e` terhadap database lokal.
2. Kalau ada migrasi baru, terapkan ke production sebelum push. `npm run migrate:deploy` sengaja menolak database non-lokal, jadi migrasi production dijalankan dengan `npx prisma migrate deploy` setelah pemilik mengizinkannya.
3. Periksa `npx prisma migrate status`, lalu push ke `main`. Kalau migrasi gagal, jangan push; versi lama tetap berjalan.

## 4. Jadwal dan pengingat

`pg_cron` di Supabase memanggil aplikasi. Pasang atau perbarui jadwalnya dengan `node scripts/supabase-schedule.mjs --apply`, dan lihat hasil terakhirnya tanpa `--apply`.

| Jadwal | Waktu | Tugas |
|---|---|---|
| `arvello-reminders` | tiap jam, 08.05 sampai 21.05 WIB | draf tagihan rutin, status lewat tempo, pengingat invoice dan domain ke Telegram |
| `arvello-deliveries` | tiap 5 menit, hanya kalau ada antrean | mencoba lagi email yang gagal |
| `arvello-cron-log` | sekali sehari | menghapus log jadwal yang lebih dari 7 hari |

Pesan Telegram lewat OPS Monitor (`cf_dashboard-26`, `docs/ops-monitor.md`) dengan pelapor `arvello-hub`. Nama topiknya diambil dari kolom `project` di `ops_reporters`, yaitu "Arvello Hub". Setiap pesan punya id tetap, jadi panggilan berulang tidak membuat pesan dobel.

Setelah `CRON_SECRET` atau alamat aplikasi berubah, jalankan lagi perintah `--apply`.

## 5. Keadaan darurat

- **Menjeda email:** set `EMAIL_WORKER_PAUSED=true` di Vercel atau di tabel `Setting`.
- **Menghentikan satu jadwal:** jalankan `SELECT cron.unschedule('arvello-reminders');` di SQL Editor Supabase.
- **Menghentikan pesan Telegram:** kosongkan `OPS_NOTIFY_TOKEN` di Vercel, lalu deploy ulang.
- **Rollback aplikasi:** kembalikan deployment Vercel ke versi kompatibel terakhir. Utamakan migrasi korektif yang mempertahankan data daripada reset database. Lihat [documents/Release-Runbook.md](documents/Release-Runbook.md) dan [documents/Recovery.md](documents/Recovery.md).
