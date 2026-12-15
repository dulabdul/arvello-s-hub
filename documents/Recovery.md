# Recovery & Observability Runbook — Freelancer Hub

Tanggal pembaruan: 16 Desember 2026 WIB

## 1. Status Backup & Pemulihan

### Lingkungan Uji Lokal (Terverifikasi)
- **Dump uji:** `~/Backups/freelancer-dashboard/20261216-003615-local-test/fh_test.dump`
- **Integritas:** SHA-256 terverifikasi cocok.
- **Latihan Restore:** Berhasil dipulihkan ke cluster PostgreSQL lokal terisolasi kedua melalui Unix socket dengan cron dan pengiriman email nonaktif.
- **Verifikasi data:** Jumlah baris pada seluruh 14 tabel cocok (termasuk 3 baris riwayat migrasi `_prisma_migrations` dan 3 baris `RateLimit`).
- **Catatan:** Dump ini berisi data sintetis uji, bukan data bisnis production.

### Lingkungan Production / Supabase (Belum Diverifikasi)
- Sesuai arahan pemilik pada jeda pengamanan database (16 Desember 2026, 00.36 WIB), database production tidak disentuh selama siklus stabilisasi lokal.
- Sebelum promosi rilis (Paket 18), pemilik wajib memverifikasi langsung di dashboard Supabase:
  1. Daily Backups aktif, retensi minimum, enkripsi penyimpanan, dan hak akses pemulihan.
  2. Satu latihan restore salinan backup production ke database terpisah (dengan `EMAIL_WORKER_PAUSED=true` dan cron nonaktif), lalu catat durasi restore (RTO) dan jarak waktu data hilang (RPO) di dokumen ini.

## 2. Observabilitas & Redaksi Log
- Modul terpusat: `lib/observability.ts` (`createLogEvent`, `logOperation`, `redactString`, `redactValue`), diverifikasi oleh `tests/observability.test.ts`.
- Field wajib per event: `timestamp`, `requestId`, `operation`, `statusCode`, `durationMs`.
- Data yang wajib diredaksi otomatis (termasuk di exception & output workflow): `Authorization`/`Bearer`, cookie sesi (`fh_session`), URL bertoken (`/proposal/[token]`), email/telepon kontak, nominal uang, serta isi dokumen/payload email.

## 3. Alarm Operasional & Ambang Batas (Usulan)
Hubungkan log aplikasi & GitHub Actions ke saluran peringatan pemilik sebelum promosi:
- **HTTP 5xx berulang:** > 5 event dalam 5 menit → periksa log `requestId` dan status database.
- **Migrasi gagal:** 1 kegagalan job `.github/workflows/release.yml` → hentikan promosi, versi lama tetap melayani trafik.
- **Selisih pembukuan:** temuan pada `scripts/reconcile-invoices.ts` → hentikan penulisan terkait, simpan snapshot sebelum koreksi.
- **Antrean email tertahan / `UNCERTAIN`:** status `UNCERTAIN` atau `PENDING` > 30 menit → set `EMAIL_WORKER_PAUSED=true`, rekonsiliasi ID pesan di Resend sebelum retry manual.
- **Cron harian tanpa sukses > 26 jam:** periksa workflow `domain-expiry-cron.yml`, `invoice-reminders.yml`, dan `deliveries.yml`.
- **Backup harian terlewat:** periksa status backup Supabase / lokasi cadangan terenkripsi.
