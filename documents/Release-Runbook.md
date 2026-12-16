# Release & Rollback Runbook — Freelancer Hub (Paket 18)

Tanggal pembaruan: 16 Desember 2026 WIB

## 1. Gerbang Pra-Promosi (Wajib Hijau Sebelum Rilis)
- [ ] SHA commit yang diuji pada CI `.github/workflows/ci.yml` cocok dengan artefak rilis.
- [ ] Bukti pemulihan backup production tercatat di `documents/Recovery.md`.
- [ ] Migrasi lulus pada jalur fresh (A) dan upgrade legacy (B) tanpa diff Prisma.
- [ ] Hasil baca-saja `scripts/reconcile-invoices.ts` pada target telah ditinjau pemilik.
- [ ] Variabel lingkungan (`DATABASE_URL`, `DIRECT_URL`, `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `NEXTAUTH_SECRET`, `ENCRYPTION_KEY`, `CRON_SECRET`, `RESEND_API_KEY`, `RESEND_FROM_EMAIL`, `NOTIFICATION_EMAIL`, `NEXT_PUBLIC_APP_URL`) terverifikasi.

## 2. Latihan Staging (Pengiriman Eksternal Mati)
1. Set `EMAIL_WORKER_PAUSED=true` di staging.
2. Jalankan migrasi melalui `.github/workflows/release.yml`, lalu deploy aplikasi staging.
3. Jalankan uji tamu & alur lengkap (Paket 07 & 14).
4. Picu satu simulasi cron untuk tiap jenis pesan (`/api/cron/domain-reminders`, `/api/cron/invoice-reminders`), lalu ulangi sekali lagi — pastikan tidak ada duplikasi pada `EmailDelivery` dan `DomainReminderLog`.
5. Pastikan versi aplikasi sebelumnya tetap kompatibel terhadap schema baru sebelum cutover.

## 3. Jendela Rilis Production (Hanya dengan Persetujuan Pemilik)
1. Catat referensi backup terakhir Supabase dan ID deployment Vercel sebelumnya.
2. Jalankan satu job migrasi (`prisma migrate deploy`) lalu periksa `prisma migrate status`.
3. Promosikan artefak aplikasi di Vercel.
4. Verifikasi login admin, dashboard, `/portfolio`, tautan proposal uji, dan laporan keuangan.
5. Aktifkan worker satu per satu (`EMAIL_WORKER_PAUSED=false`, lalu aktifkan jadwal `deliveries.yml`, `invoice-reminders.yml`, `domain-expiry-cron.yml`).

## 4. Pemantauan 24 Jam Pertama
- Cocokkan jumlah pesan terkirim, log provider Resend, status cron (tidak melewati ambang 26 jam), selisih pembukuan (`reconcile-invoices.ts`), HTTP 5xx, dan waktu muat dashboard dengan baseline staging.

## 5. Prosedur Pembatalan & Penanganan Insiden
- **Kebocoran data publik:** cabut publikasi proyek / profil atau nonaktifkan rute publik terkait segera.
- **Email ganda atau status `UNCERTAIN`:** set `EMAIL_WORKER_PAUSED=true`, hentikan workflow `deliveries.yml`, rekonsiliasi ID pesan di Resend sebelum mengirim ulang. Jangan pernah mengulang email yang sudah diterima provider.
- **Selisih pembukuan:** hentikan penulisan invoice terkait, simpan snapshot database, jalankan `scripts/reconcile-invoices.ts` dalam mode baca saja sebelum koreksi transaksional.
- **Migrasi gagal:** hentikan promosi aplikasi dan periksa `prisma migrate status`; versi aplikasi lama tetap melayani trafik.
- **Rollback aplikasi:** kembalikan deployment Vercel ke artefak kompatibel terakhir; utamakan migrasi korektif yang mempertahankan data daripada reset database.

## 6. Transisi Skema DP & Pelunasan Bertahap (DP09)
- **Sebelum migrasi `202612160003_invoice_receipts`:**
  1. Jalankan `npx tsx scripts/audit-invoice-payments.ts` pada salinan target dan tinjau seluruh `SUSPECTED_MANUAL_DP` bersama pemilik. Jangan menghubungkan nominal mirip secara otomatis.
  2. Hentikan penulis lama (mode maintenance / blokir penulisan) dan set `EMAIL_WORKER_PAUSED=true` sebelum mencabut indeks unik `Transaction_invoiceId_key`.
  3. Migrasi otomatis menolak data ambigu (`DO $$ ... RAISE EXCEPTION`) jika ada duplikat atau ketidakcocokan mata uang.
- **Rollback vs Fix-Forward:**
  - **Sebelum pembayaran bertahap pertama tercatat:** aman mengembalikan artefak aplikasi sebelumnya dan memulihkan dump pra-migrasi ke database target jika diperlukan.
  - **Setelah ada pembayaran bertahap (>1 penerimaan pada satu invoice):** hentikan penulis & worker, simpan backup terbaru, dan lakukan **fix-forward**. Jangan pernah mengaktifkan kembali penulis 1-transaksi lama atau memulihkan dump lama di atas penerimaan baru.
