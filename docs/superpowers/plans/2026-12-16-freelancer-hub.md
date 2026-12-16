# Freelancer Hub Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Menutup gap audit 16 Desember 2026 dengan bukti bahwa data tetap konsisten, klien bisa memakai tautan publik, dan tim dapat mengulang proses rilis dari database kosong maupun instalasi lama.

**Architecture:** Pertahankan Next.js App Router dan PostgreSQL. Route memvalidasi permintaan, layanan bisnis mengelola transaksi Prisma, dan pekerja terjadwal mengirim email dari antrean persisten. Pisahkan data yang boleh tampil di halaman publik dari data internal.

**Tech Stack:** Next.js 16, React 19, TypeScript strict, Tailwind 4, Prisma 6, PostgreSQL/Supabase, jose, Zod, jsPDF, Resend, GitHub Actions, Vercel. Tambahan yang diusulkan untuk pengujian adalah tsx dan Playwright.

**Spec:** [PRD](../../../documents/PRD.md), [panduan pengembangan](../../../documents/Development-Guidelines.md), [desain](../../../DESIGN.md), [panduan visual](../../../documents/Visual-UI-Guidelines.md), [deployment](../../../DEPLOYMENT.md) dan checklist fase 1–5 di `documents/`.

## Global Constraints

- Acuan awal adalah commit lokal `9f6a691`. Semua kotak masih terbuka. Audit hanya membaca repo. Kondisi database, backup, konfigurasi hosting dan perilaku aplikasi di production belum terverifikasi.
- Semua path kode relatif terhadap root repo. Baca `AGENTS.md`, jalankan `npm ci`, lalu baca panduan lokal di `node_modules/next/dist/docs/` sesuai area sebelum menulis kode. Periksa konvensi middleware/proxy versi terpasang. Saat audit, folder tersebut belum tersedia.
- Pertahankan single-user v1, pembayaran manual, IDR dan USD. Jangan menambah payment gateway, akun tim atau time tracker. Target PRD untuk dashboard kurang dari 2 detik dengan ratusan proyek dan invoice.
- Gunakan PostgreSQL terisolasi dengan data sintetis untuk CI. Periksa tujuan `DATABASE_URL` dan `DIRECT_URL` sebelum migrasi. Build saat ini menjalankan migrasi. Jangan menjalankan build dengan koneksi production untuk pengujian.
- Jadwal email, masa aktif tautan, ambang performa pengujian dan strategi rilis di bawah adalah usulan. Catat keputusan pemilik di checkpoint sebelum mengaktifkan perubahan eksternal. Gunakan email penampung dan mock Cloudflare selama pengujian.

## Review Focus

| Kasus yang mudah terlewat | Hasil yang wajib diuji | Paket |
|---|---|---|
| Database lama sudah memiliki sebagian kolom | Migrasi mempertahankan isi dan riwayat | 02 |
| Dua permintaan pelunasan bersamaan | Satu pemasukan dan waktu lunas tetap | 04 |
| Proyek selesai memuat informasi internal | Hanya konten pilihan pemilik yang tampil | 05 |
| Klien mengirim dua keputusan berlawanan | Satu keputusan final dan maksimal satu proyek | 06 |
| Provider menerima email lalu koneksi putus | Sistem menahan pengiriman ulang sampai status jelas | 09 |

## Urutan pelaksanaan

| Gelombang | Paket | Syarat lanjut |
|---|---|---|
| Fondasi | 01 → 02, 03 dan 16 | CI bisa menguji database baru, upgrade dan sesi |
| P0 | 04 dan 05 → 06 → 07 | Rekonsiliasi bersih, akses publik terbatas, alur tamu lulus |
| P1 | 08 → 09 → 10 dan 11, lalu 12–14 | Laporan cocok, pengiriman terkontrol, alur bisnis lulus |
| P2 dan rilis | 15, 17 dan 18 | Bukti QA, pemulihan dan handoff lengkap |

Paket independen boleh masuk lewat PR terpisah ke `develop`. Rilis ke `main` melalui PR. Paket 05 dan 06 dapat diuji terpisah, tetapi aktifkan rute publik pada 07 setelah keduanya lulus. Paket 06 memuat kontrol akses P0 dan otomasi P1 yang bisa dipisah dalam dua commit.

**Siklus tiap paket.** Tulis kasus uji di file yang disebut, jalankan satu file dan catat kegagalan yang sesuai. Bila perilaku sudah benar, simpan hasil sebagai bukti regresi. Buat perubahan minimal, ulangi uji terarah lalu jalankan seluruh pemeriksaan 01. Untuk paket operasional, simpan bukti sebelum dan sesudah. Tinjau diff, commit per paket, dan catat SHA, hasil, risiko tersisa serta cara membatalkan perubahan di `documents/Checkpoint.md`. Jangan masukkan rahasia atau data klien ke bukti.

## 01 · P0 · Bangun jalur uji yang bisa diulang

- [ ] Inventarisasi `tests/finance.test.ts` dan `tests/invoice.test.ts` berdasarkan assertion. Keduanya belum membuktikan sinkronisasi database. Pisahkan pengujian kalkulator, status dan laporan sesuai isi.
- [ ] Di `package.json` dan lockfile, tambahkan tsx dan @playwright/test sebagai dev dependency. Pertahankan node:test. Definisikan `test` sebagai `tsx --test tests/*.test.ts`, `test:integration` sebagai `tsx --test --test-concurrency=1 tests/integration/*.test.ts`, `test:e2e` sebagai `playwright test`, `typecheck` sebagai `tsc --noEmit`.
- [ ] Buat `tests/integration/database.test.ts` untuk membuat dan membaca satu klien sintetis, lalu bersihkan milik tes tersebut. Di `tests/helpers/database.ts`, tolak reset jika host dan nama database tidak cocok dengan database uji yang disediakan CI.
- [ ] Buat `playwright.config.ts` dan `tests/e2e/session.spec.ts` untuk menguji pengalihan tamu dari dashboard ke login. Gunakan aplikasi hasil build dengan sesi dan koneksi uji.
- [ ] Buat `.github/workflows/ci.yml` untuk PR dengan PostgreSQL sementara. Urutkan `npm ci`, `npx prisma validate`, `npx prisma generate`, `npx prisma migrate deploy`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:integration`, `npm run build`, `npx playwright install --with-deps chromium`, `npm run test:e2e`. Catat kegagalan awal pada paket pemiliknya. Wajibkan seluruh tahapan hijau sebelum rilis.
- [ ] Verifikasi satu kegagalan assertion membuat CI merah. Pulihkan assertion. Untuk paket berikut gunakan `npx tsx --test <file.test.ts>` atau `npx playwright test <file.spec.ts>` dengan path lengkap.

## 02 · P0 · Samakan schema, migration dan database

**Lokasi** `prisma/schema.prisma`, `prisma/migrations/0_init/migration.sql`, migrasi baru `prisma/migrations/<timestamp>_align_domain/migration.sql`, `tests/integration/migrations.test.ts`.

- [ ] Buat dua database uji. A dimulai kosong. B memakai riwayat lama dan contoh domain dengan registrar, tanggal kedaluwarsa serta log pengingat jika sudah ada. Simpan jumlah baris, nilai kunci dan relasi sebelum upgrade.
- [ ] Bandingkan riwayat migrasi, hasil introspeksi salinan staging dan schema repo. Periksa seluruh tabel, enum, indeks unik, foreign key dan default. Awali dengan `Domain.registrar`, `Domain.expiresAt` dan `DomainReminderLog`. Jangan menyimpulkan struktur production dari Git.
- [ ] Hasilkan SQL tambahan di database pengembangan. Pertahankan `0_init`. Untuk objek yang sudah ada, verifikasi definisinya sebelum melewati operasi. Bila tipe atau isi berbeda, gunakan kolom tambahan, salin data, validasi lalu alihkan pembacaan. Hentikan jika data ambigu. Jangan reset database bersama.
- [ ] Jalankan deploy dua kali pada A dan B. Uji baca/tulis domain dan log. Jalankan `npx prisma migrate status` dan `npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --exit-code` dengan Prisma 6 terpasang. Harapkan status bersih, exit 0 dan seluruh data awal utuh.
- [ ] Pisahkan `prisma generate && next build` dari `prisma migrate deploy` di `package.json`. Siapkan job rilis tunggal di `.github/workflows/release.yml` yang memigrasikan target sebelum promosi aplikasi. Pastikan auto-deploy Vercel tidak mendahului job. Simulasikan migrasi gagal dan buktikan versi lama tetap melayani trafik. Ulangi pemeriksaan A/B untuk setiap perubahan schema berikutnya.

## 03 · P0 · Konfigurasi dan autentikasi

- [ ] Tambah `tests/integration/auth.test.ts` untuk konfigurasi kosong, kredensial salah, sesi kedaluwarsa, logout dan permintaan API privat tanpa sesi. Harapkan konfigurasi tidak valid menghentikan layanan terkait, login salah 401 dan logout menghapus cookie.
- [ ] Di `lib/config/server.ts` buat `readAuthConfig(): {email: string, password: string, secret: string}` dengan Zod. Validasi ADMIN_EMAIL, ADMIN_PASSWORD, NEXTAUTH_SECRET. Hapus fallback dari `lib/auth.ts` dan `app/api/auth/login/route.ts`. Pertahankan sesi jose tujuh hari. Periksa HttpOnly, SameSite, Secure di HTTPS dan path cookie saat logout.
- [ ] Audit `lib/services/crypto.ts` dan konfigurasi cron. Tolak kunci kosong, uji round-trip token sintetis, dan pastikan respons/log tidak memuat token. Inventarisasi kunci enkripsi lama sebelum rotasi agar data lama tetap terbaca. Pisahkan rotasi JWT yang mengakhiri sesi dari migrasi kunci data.
- [ ] Cocokkan `.env.example` dengan pemakaian aktual. Periksa impor next-auth sebelum menghapus dependency yang tidak dipakai. Uji login ulang setelah rotasi sesi di staging. Dokumentasikan pemulihan menggunakan konfigurasi valid dari pengelola rahasia.

## 04 · P0 · Jaga konsistensi invoice dan pembukuan

**Lokasi** `app/api/invoices/route.ts`, `app/api/invoices/[id]/route.ts`, `app/api/finance/transactions/[id]/route.ts`, `lib/services/finance/transactions.ts`, layanan baru `lib/services/invoice/payment.ts`.

- [ ] Buat `tests/integration/payment.test.ts`. Gunakan invoice IDR 125000. Uji matriks di bawah, termasuk kegagalan tulis di tengah transaksi. Periksa isi database setelah respons, bukan hanya status HTTP.
- [ ] Implementasikan `setInvoiceStatus(id: string, status: InvoiceStatus): Promise<Invoice>` dan `deleteInvoice(id: string): Promise<void>`. Gunakan satu Prisma transaction untuk membaca status, mengubah invoice dan mengubah pemasukan. Teruskan `Prisma.TransactionClient` ke helper. Serialisasi perubahan per invoice, gunakan indeks unik invoiceId dan retry terbatas untuk konflik transaksi.
- [ ] Terapkan aturan yang sama saat membuat invoice langsung lunas. Hitung total dari item di server. Cegah perubahan langsung atas transaksi terhubung lewat API keuangan. Bedakan validasi 400, data hilang 404, konflik 409 dan kegagalan database 500. Di `app/(dashboard)/invoices/page.tsx` pertahankan data lama saat gagal dan tampilkan pesan yang bisa ditindaklanjuti.
- [ ] Buat `scripts/reconcile-invoices.ts` dengan mode awal baca saja. Laporkan ID invoice lunas tanpa transaksi, nominal/mata uang berbeda, transaksi pada invoice belum lunas dan referensi yatim. Tinjau sumber pembayaran sebelum koreksi. Simpan snapshot, jalankan koreksi terpilih dalam transaksi, lalu ulangi laporan hingga selisih terjelaskan.

| Operasi uji | Hasil |
|---|---|
| UNPAID → PAID dua kali atau bersamaan | Tepat satu INCOME 125000, paidAt pertama tetap |
| PAID → UNPAID → PAID | Transaksi hilang saat batal, satu kembali saat lunas |
| Insert atau delete transaksi gagal | Seluruh perubahan batal dan UI tidak menyatakan sukses |
| Hapus invoice gagal setelah penghapusan pemasukan | Kedua baris tetap ada |
| Hapus berhasil | Invoice dan pemasukan terkait hilang, transaksi manual tetap ada |

## 05 · P0 · Kendalikan publikasi portfolio dan profil

- [ ] Buat `tests/integration/portfolio.test.ts` untuk proyek privat, proyek belum selesai, proyek yang dipilih dan pencabutan publikasi. Periksa HTML serta payload halaman. Pastikan deskripsi internal, nilai kontrak dan kontak klien tidak ikut terkirim.
- [ ] Tambah `Project.isPublished` dengan default false dan kolom ringkasan publik, stack, studi kasus serta tautan demo/repo opsional melalui migrasi tambahan. Simpan profil publik terpisah dari kredensial admin. Jangan memublikasikan proyek lama otomatis.
- [ ] Di `app/(dashboard)/settings/page.tsx` dan `app/api/settings/profile/route.ts` sediakan penyimpanan nama tampilan, bio, kontak publik dan URL tervalidasi. Hilangkan profil contoh dari `app/(public)/portfolio/page.tsx`. Tampilkan keadaan kosong saat profil belum diisi.
- [ ] Di `app/(dashboard)/projects/page.tsx` dan `app/api/projects/[id]/route.ts` tambahkan pratinjau dan kontrol publikasi. Query portfolio harus memilih field publik secara eksplisit untuk COMPLETED dan isPublished. Uji pencabutan langsung termasuk cache. Pertahankan URL aktual `/portfolio` untuk single-user dan catat perbedaan dengan rancangan slug.

## 06 · P0/P1 · Batasi keputusan proposal dan buat proyek sekali

**Lokasi** `app/api/public/proposal/[token]/route.ts`, `app/api/proposals/[id]/route.ts`, `app/(dashboard)/proposals/new/page.tsx`, `app/(public)/proposal/[token]/page.tsx`, `lib/services/proposal/decision.ts` dan schema Prisma.

- [ ] Buat `tests/integration/proposal.test.ts` dengan waktu tetap. Uji token tidak dikenal, DRAFT, SENT, VIEWED, kedaluwarsa tepat pada batas, pencabutan, dua ACCEPT bersamaan dan ACCEPT bersamaan dengan REJECT.
- [ ] Tambahkan expiresAt dan revokedAt opsional, serta relasi unik `Project.proposalId`. Usulan masa berlaku 30 hari sejak dikirim. Tinjau tautan lama yang belum punya batas waktu dan sediakan penerbitan ulang sebelum memberlakukan aturan baru. Jangan mengubah keputusan historis.
- [ ] Batasi halaman dan API pada data proposal yang layak dibagikan. Token salah, draft atau dicabut menghasilkan 404, tautan kedaluwarsa 410. Pembacaan pertama SENT mengisi viewedAt sekali dan mengembalikan status terkini. Gunakan update bersyarat agar pembacaan tidak menimpa keputusan final. Validasi action dengan Zod.
- [ ] Buat `decideProposal(token: string, action: "ACCEPT" | "REJECT", now: Date): Promise<ProposalStatus>`. Hanya SENT atau VIEWED yang bisa diputuskan. Pengulangan identik mengembalikan keputusan semula. Perubahan keputusan final menghasilkan 409. Terapkan juga pada jalur admin yang mengubah status.
- [ ] Dalam transaksi ACCEPT, pakai clientId yang valid atau gunakan data prospek yang sudah divalidasi sebelum pengiriman. Jika email cocok dengan beberapa klien, minta pemilik memilih klien sebelum kirim. Buat klien baru hanya jika belum ada. Buat satu proyek NEGOTIATION dengan judul, nilai, mata uang dan referensi proposal. Tambahkan penyimpanan mata uang proyek bila belum ada. REJECT tidak membuat entitas.
- [ ] Simulasikan gagal membuat proyek. Pastikan perubahan status dan pembuatan klien ikut batal. Verifikasi satu hasil final saat permintaan bersamaan. Tampilkan keputusan aktual setelah refresh dan hapus tombol aksi yang sudah tidak berlaku.

## 07 · P0 · Buka akses tamu sesuai kontrak rute

- [ ] Buat `tests/e2e/public.spec.ts` memakai browser tanpa cookie. Buktikan hasil matriks di bawah melalui navigasi langsung, refresh dan fetch. Uji ulang setelah login.
- [ ] Selaraskan `middleware.ts` atau pengganti sesuai panduan Next.js lokal dengan URL aktual. Hapus pengecualian lama `/api/proposals/public` sesudah memastikan tidak ada konsumen. Batasi pengecualian aset pada lokasi yang diperlukan. Lakukan pemeriksaan sesi kembali pada handler privat.
- [ ] Buat `lib/services/rateLimit.ts` dengan penyimpanan bersama antar-instance, misalnya counter PostgreSQL dengan increment atomik dan pembersihan berkala. Usulan awal per menit per sumber tepercaya adalah 5 login, 10 keputusan dan 60 pembacaan publik. Hindari menyimpan token atau alamat mentah. Uji batas, 429 dengan Retry-After dan pemulihan setelah jendela habis.
- [ ] Pastikan endpoint cron memeriksa rahasia sendiri dan hanya menerima metode yang dipakai workflow. Uji permintaan tanpa otorisasi tidak memulai pekerjaan.

| Permintaan tamu | Harapan |
|---|---|
| GET /portfolio | 200, hanya konten yang diterbitkan |
| GET /proposal/[token] valid dan GET API terkait | 200, tanpa redirect login |
| POST /api/public/proposal/[token] | Mengikuti aturan 06 |
| Halaman dashboard dan API privat | Halaman ke login, API JSON 401 |
| Aset PWA dan login | Tetap dapat dimuat tanpa sesi |

## 08 · P1 · Laporan keuangan dan mata uang

- [ ] Di `tests/finance.test.ts` dan `tests/integration/reports.test.ts`, buat transaksi pada akhir bulan WIB, awal tahun, periode kosong, pembatalan, IDR dan USD. Contoh IDR 125000 dikurangi 25000 menghasilkan 100000. USD 10 tetap terpisah.
- [ ] Audit presisi Float pada schema. Tambahkan currency transaksi. Turunkan mata uang dari invoice terkait, tandai data manual ambigu untuk ditinjau. Gunakan representasi desimal untuk perhitungan uang, tentukan pembulatan per mata uang dan bandingkan total sebelum konversi. Jangan menggabungkan mata uang tanpa kurs.
- [ ] Di `lib/services/finance/reports.ts` gunakan satu fungsi `getPeriodReport(start: Date, endExclusive: Date, currency: string)` untuk transaksi, pendapatan, pengeluaran dan saldo. Gunakan batas hari Asia/Jakarta lalu konversi ke UTC. Selaraskan grafik, dashboard dan ringkasan.
- [ ] Pakai hasil yang sama di `app/(dashboard)/finance/page.tsx`, `components/modules/ExportCSVButton.tsx` dan komponen baru `components/modules/ExportReportPDFButton.tsx` dengan jsPDF. Uji bulanan, tahunan, tabel multi-halaman, teks panjang dan ekspor kosong. Cocokkan jumlah baris serta total CSV, PDF dan UI.

## 09 · P1 · Kendalikan antrean pengiriman email

- [ ] Di `tests/integration/delivery.test.ts`, mock provider untuk sukses, 429, 5xx, penolakan permanen, timeout setelah diterima dan dua worker bersamaan. Pastikan eksekusi ulang menggunakan identitas pesan yang sama.
- [ ] Tambahkan model `EmailDelivery` melalui migrasi dengan key unik, jenis, status, attempts, nextAttemptAt, leaseUntil, providerId dan kode error tersanitasi. Simpan referensi sumber dan versi konten agar retry mengirim payload yang sama. Batasi akses dan retensi data penerima.
- [ ] Buat `lib/services/email/delivery.ts` dengan `enqueue(key: string, sourceId: string): Promise<void>` dan `deliverPending(now: Date): Promise<{sent: number, failed: number, uncertain: number}>`. Klaim atomik dengan batas waktu. Lakukan panggilan eksternal di luar transaksi database. Pakai idempotency key provider sesuai dukungan versi terpasang.
- [ ] Usulkan retry setelah 1, 5 dan 30 menit untuk kegagalan sementara yang pasti belum terkirim. Hormati Retry-After. Tandai status ambigu untuk rekonsiliasi provider sebelum retry. Jika worker mati setelah mengirim, jangan langsung mengulang saat lease habis.
- [ ] Tambahkan `app/api/cron/deliveries/route.ts` dan `.github/workflows/deliveries.yml` untuk memproses pesan siap kirim dengan autentikasi cron dan batas batch. Uji ketika jadwal terlambat. Sediakan sakelar jeda worker tanpa menghapus antrean.

## 10 · P1 · Kirim invoice dan pengingat jatuh tempo

- [ ] Buat `tests/integration/invoice-mail.test.ts` dengan jam WIB tetap. Uji alamat kosong, klik ganda, kegagalan provider, invoice dibayar sesaat sebelum pengiriman, jatuh tempo berubah dan cron diulang.
- [ ] Buat `app/api/invoices/[id]/send/route.ts` untuk admin. Validasi alamat dan data invoice di server. Gunakan `lib/services/invoice/pdf.ts` untuk menghasilkan lampiran yang sama dengan unduhan. Pisahkan dependensi browser bila perlu. Tambah pratinjau dan konfirmasi penerima di halaman invoice.
- [ ] Antrekan pengiriman per invoice dan revisi. Tampilkan status antrean. Setelah provider menerima pesan, isi sentAt dan ubah DRAFT menjadi SENT secara bersyarat. Jangan menimpa PAID. Simpan audit untuk pengiriman ulang yang disengaja.
- [ ] Buat `app/api/cron/invoice-reminders/route.ts` dan `.github/workflows/invoice-reminders.yml`. Usulan H-3, hari jatuh tempo dan H+3 pada pukul 08.00 WIB untuk SENT, UNPAID atau OVERDUE. Gunakan key invoiceId, dueDate dan tahap. Periksa kembali status dan tanggal saat worker mengambil pesan.
- [ ] Pertahankan banner UI. Uji transisi overdue tanpa mengubah invoice lunas. Verifikasi dengan email penampung, lalu aktifkan reminder eksternal hanya setelah pemilik memilih jadwal dan pengirim.

## 11 · P1 · Domain, DNS dan keandalan digest

- [ ] Buat `tests/integration/cloudflare.test.ts` dan `tests/integration/domain-reminders.test.ts`. Mock Cloudflare dan WHOIS. Uji zona baru, zona yang sudah ada, PENDING ke ACTIVE, token ditolak, 429, timeout serta perubahan A, CNAME, TXT dan MX.
- [ ] Tinjau `lib/services/cloudflare/api.ts`, `lib/services/whois.ts`, `app/api/domains/sync/route.ts` dan `app/api/domains/[id]/dns/route.ts`. Batasi retry pada operasi aman. Cari hasil operasi tulis yang ambigu sebelum mengulang. Jangan timpa registrar atau tanggal valid saat lookup gagal. Hentikan polling saat aktif, timeout atau modal ditutup.
- [ ] Di `app/api/cron/domain-reminders/route.ts` pertahankan rentang 0–3, 4–7, 8–14 dan 15–30 hari WIB. Uji -1, 0, 3, 4, 7, 8, 14, 15, 30, 31 dan null. Tanggal perpanjangan baru membuka siklus baru. Uji sorting seluruh dataset sebelum pagination.
- [ ] Gunakan identitas unik domainId, expiresAt dan threshold. Impor log sukses sebelumnya agar tidak ada pengiriman ulang saat cutover. Reservasi anggota digest dan antrekan satu pesan dalam transaksi. Catat sukses setelah konfirmasi provider. Bila log tidak tersedia, hentikan proses dan laporkan kegagalan.
- [ ] Tinjau `.github/workflows/domain-expiry-cron.yml` dan `lib/email/domainExpiryTemplate.ts`. Pertahankan jadwal 01.00 UTC. Hindari mencetak isi respons yang memuat domain. Uji nol penerima, cron bersamaan dan tampilan email terang/gelap. Matikan pengirim lama sebelum mengaktifkan antrean baru.

## 12 · P1 · Klien, tugas dan histori pekerjaan

- [ ] Inventarisasi form dan API di `app/(dashboard)/clients/page.tsx`, `app/(dashboard)/projects/page.tsx`, `app/api/clients/[id]/route.ts` dan `app/api/projects/[id]/route.ts`. Petakan lead source, kontak, riwayat pembayaran dan catatan yang sudah ada. Pertahankan fungsi yang lulus uji.
- [ ] Gunakan model Task yang sudah ada untuk checklist dan due date. Tambah penanda milestone, sumber lead dan model ProjectActivity bila belum tersedia. Simpan catatan komunikasi, perubahan status dan waktu kejadian. Hubungkan catatan ke klien dan proyek yang sesuai.
- [ ] Buat `app/api/projects/[id]/tasks/route.ts` dan `app/api/projects/[id]/activities/route.ts`. Validasi ID induk, judul, status dan tanggal dengan Zod. Catat perubahan status bersama pembaruan proyek. Tampilkan progres, tenggat terdekat dan histori di detail proyek. Tampilkan pembayaran dari invoice yang sudah ada pada detail klien.
- [ ] Di `tests/e2e/projects.spec.ts`, buat dua klien, pindah kartu Kanban, tambah dan selesaikan milestone, masukkan catatan lalu refresh. Pastikan progres tersimpan, klien lain tidak menerima catatan dan satu perubahan menghasilkan satu entri. Uji pembatalan saat API gagal.

## 13 · P1 · Portabilitas data

- [ ] Buat `tests/integration/export.test.ts` untuk klien, proyek, invoice dan transaksi. Sertakan data melebihi satu halaman, teks multiline, koma, Unicode, nilai mirip formula, tanggal kosong dan pengguna tanpa sesi.
- [ ] Sediakan `app/api/exports/[entity]/route.ts` khusus admin dan `lib/services/export/serialize.ts`. Batasi entitas pada daftar di atas, pilih kolom secara eksplisit, sertakan ID relasi, tanggal ISO dan mata uang. Sediakan JSON untuk struktur lengkap serta CSV dengan escaping dan perlindungan formula spreadsheet.
- [ ] Tambah tindakan unduh pada halaman terkait, tampilkan rentang dan filter aktif. Bandingkan jumlah record dan total dengan query sumber. Pastikan token, konfigurasi internal dan field rahasia tidak muncul. Uji data kosong serta kegagalan unduh.

## 14 · P1 · Alur lengkap dan performa dashboard

- [ ] Buat `tests/e2e/lifecycle.spec.ts`. Gunakan konteks admin dan tamu terpisah. Buat proposal dari template, bagikan ke tamu, terima, cek proyek NEGOTIATION, selesaikan milestone, buat invoice lalu bayar. Cocokkan satu transaksi dengan dashboard dan laporan. Batalkan pembayaran dan cek semua angka kembali.
- [ ] Tambah cabang penolakan proposal, pembuatan invoice dari klien lama dan kegagalan email. Uji tautan publik serta hasil PDF proposal bila tersedia. Jika ekspor proposal belum tersedia, tambahkan generator `lib/services/proposal/pdf.ts` dan uji nominal serta bagian proposal terhadap pratinjau.
- [ ] Periksa `app/api/dashboard/route.ts` dan `app/(dashboard)/page.tsx`. Cocokkan proyek aktif, saldo bulan berjalan, invoice tertunda, tenggat, domain kedaluwarsa dan DNS bermasalah dengan fixture. Jangan sembunyikan kegagalan query sebagai saldo nol.
- [ ] Buat `tests/performance/dashboard.spec.ts` dan seed sintetis 500 proyek serta 500 invoice. Usulan pengukuran 20 navigasi di staging dengan cache browser baru, akun sudah login, profil jaringan dan perangkat tetap. Ukur dari navigasi sampai angka utama terlihat, pisahkan cold start. Simpan median, p95 dan jumlah query. Target usulan p95 < 2 detik.
- [ ] Bila lambat, ukur query termahal, pilih kolom yang diperlukan, agregasikan di database lalu tambahkan indeks hanya jika hasil pengukuran mendukung. Ulangi dengan seed yang sama. Catat waktu tugas PRD untuk invoice < 3 menit, domain < 2 menit di luar propagasi dan proposal < 10 menit dari template.

## 15 · P2 · Konsistensi UI, aksesibilitas dan PWA

- [ ] Saat mulai pekerjaan frontend, ikuti aturan antislop dan RYUX di `AGENTS.md`. Bandingkan `DESIGN.md`, `documents/Visual-UI-Guidelines.md` dan `app/globals.css`. Inventarisasi warna serta font aktual. Keputusan pemilik 16 Desember 2026 mempertahankan biru Freelancer Hub dari aplikasi, terang `#0047AB` dan gelap `#3B82F6`. Pertahankan label dan warna status.
- [ ] Periksa `components/ui/`, `components/modules/Sidebar.tsx`, `MobileNav.tsx`, `RegistrarManagerModal.tsx` dan `DnsManagerModal.tsx` dalam folder modul yang sama. Satukan gaya tombol, tabel, form, badge dan modal. Pastikan pesan gagal mempertahankan isian dan menyediakan tindakan pemulihan.
- [ ] Buat `tests/e2e/responsive.spec.ts`. Uji halaman dashboard, klien, proyek, invoice, finance, proposal, domain, settings dan halaman publik pada lebar 360, 390, 768, 1024 dan 1440 piksel dalam dua tema. Sertakan data kosong, panjang, loading, error dan sukses. Periksa batas 639/640 dan 1024/1025 untuk navigasi.
- [ ] Pastikan tidak ada scroll horizontal halaman, tombol modal terjangkau saat keyboard terbuka, urutan Tab masuk akal, Escape menutup dialog, fokus kembali dan status memiliki label teks. Simpan screenshot dan hasil pemeriksaan kontras. Uji manual instalasi, ikon, splash screen, logout dan pembukaan ulang PWA di iOS serta Android. Pastikan data privat tidak terlihat setelah logout.
- [ ] Jalankan Delivery Gate RYUX dan pemeriksaan antislop. Catat perangkat yang belum diuji secara eksplisit agar hasil emulator tidak dianggap bukti perangkat fisik.

## 16 · P1 · Backup, pemantauan dan pemulihan

Kerjakan bersama 02 sebelum perubahan data production. Status backup dan monitoring harus dibuktikan dari lingkungan target.

- [ ] Periksa pengaturan Supabase untuk backup harian, retensi, enkripsi penyimpanan dan akses pemulihan. Bila belum tersedia, siapkan backup harian terenkripsi di lokasi terpisah dengan hak terbatas. Catat pemilik, lokasi referensi dan waktu backup terakhir tanpa menyalin kredensial.
- [ ] Pulihkan satu backup ke lingkungan terisolasi dengan cron dan email mati. Verifikasi riwayat migrasi, jumlah baris, total per mata uang, relasi invoice, akses profil dan keterbacaan data terenkripsi. Ukur durasi pemulihan dan jarak waktu data yang hilang. Catat hasil di `documents/Recovery.md`.
- [ ] Buat `lib/observability.ts` dan `tests/observability.test.ts`. Catat requestId, operasi, kode hasil dan durasi. Redaksi cookie, URL bertoken, rahasia, kontak, nominal dan isi dokumen. Pastikan redaksi juga berlaku pada exception dan output workflow.
- [ ] Hubungkan log ke pemantauan hosting atau layanan yang tersedia. Uji alarm untuk 5xx, migrasi gagal, selisih pembukuan, antrean tertahan, cron harian tanpa sukses selama 26 jam dan backup terlewat. Ambang 26 jam adalah usulan toleransi jadwal. Rekam contoh alert sintetis, penerima operasional dan langkah pemulihan pada runbook.

## 17 · P2 · Selaraskan dokumentasi dan handoff

- [ ] Ubah `README.md` agar memuat instalasi, konfigurasi lokal, database uji, perintah tes dan tautan ke dokumen ini. Di `documents/Master.md` ganti status pre-development dengan status per modul beserta tanggal dan bukti.
- [ ] Tinjau `documents/Phase-1-Setup-MVP.md`, `Phase-2-Finance.md`, `Phase-3-Public-Portfolio.md`, `Phase-4-Cloudflare.md` dan `Phase-5-QA-Deployment.md` di folder yang sama. Tandai selesai hanya bila ada file implementasi dan bukti uji. Bedakan selesai, sebagian, belum ada dan belum diverifikasi. Pisahkan QA fase 5 dari fitur opsional pasca-v1 di PRD.
- [ ] Perbarui `documents/PRD.md` dan `documents/Development-Guidelines.md` dengan auth jose, cookie, rute publik, alur keputusan, sinkronisasi pembayaran, jsPDF, registrar, WHOIS, DNS, sorting, Resend, cron, dan PWA. Tandai fitur yang melampaui PRD awal. Selaraskan panduan visual dengan keputusan 15.
- [ ] Cocokkan nama Freelancer Hub, Freelancer Hub IT dan Arvello Hub antara profil, metadata, manifest, PDF dan email. Gunakan nama produk yang disepakati dan pisahkan identitas pengirim yang dapat dikonfigurasi. Verifikasi hasil dengan pencarian repo dan pratinjau email.
- [ ] Perbarui `DEPLOYMENT.md` dan `.env.example`. Bedakan Supabase pooler dan direct URL, Vercel dan GitHub Actions, APP_URL dan NEXT_PUBLIC_APP_URL, serta konfigurasi login, enkripsi, cron dan Resend. Cantumkan urutan migrasi baru, PR ke main dan cara menonaktifkan job. Uji setup dari checkout bersih.
- [ ] Buat `documents/Handoff.md` yang menunjuk checkpoint terakhir. Gunakan format berikut dan perbarui setiap pergantian sesi.

| Dokumen | Informasi wajib |
|---|---|
| Checkpoint.md | Tanggal WIB, branch, SHA, paket, perubahan, migrasi, perintah uji, hasil, bukti, rollback |
| Handoff.md | Tujuan sesi berikut, paket yang belum lulus, reproduksi, file awal, keputusan terbuka, kondisi staging dan production, tindakan pertama yang aman |

## 18 · Rilis dan pembatalan

- [ ] Sebelum promosi, cocokkan SHA yang diuji dengan artefak rilis. Pastikan CI hijau, bukti pemulihan 16 tersedia, migrasi lulus pada dua jalur, hasil rekonsiliasi ditinjau, serta perubahan konfigurasi dan jadwal terdokumentasi.
- [ ] Deploy ke staging dengan pengiriman eksternal mati. Jalankan 07 dan 14, lakukan satu simulasi cron untuk setiap jenis pesan lalu ulangi. Pastikan tidak ada duplikasi. Uji versi aplikasi sebelumnya terhadap schema baru.
- [ ] Saat jendela rilis yang disetujui, simpan referensi backup dan versi aplikasi sebelumnya. Jalankan satu job migrasi, cek status, promosikan aplikasi, lalu verifikasi login, dashboard, portfolio, tautan uji dan laporan menggunakan data uji yang disetujui. Aktifkan worker satu per satu.
- [ ] Pantau satu siklus harian penuh. Cocokkan jumlah pesan, log provider, status cron, selisih pembukuan, error dan waktu muat dengan hasil staging. Catat jam pemeriksaan dan pemilik tindak lanjut.
- [ ] Bila terjadi kebocoran data publik, matikan akses publik terkait. Bila email ganda, jeda worker dan rekonsiliasi pesan. Bila pembukuan berbeda, hentikan penulisan terkait dan simpan bukti sebelum koreksi. Bila migrasi gagal, hentikan promosi dan periksa status migrasi.
- [ ] Kembalikan aplikasi ke artefak kompatibel terakhir bila perlu. Utamakan migrasi korektif yang mempertahankan data. Pulihkan backup ke database terpisah jika terjadi kehilangan data, bandingkan transaksi sesudah backup dan rekonsiliasi sebelum mengalihkan trafik. Jangan mengulang email yang sudah diterima provider.

## Kriteria penutupan audit

| Area | Bukti minimum | Paket |
|---|---|---|
| Skema dan deployment | Dua jalur migrasi, diff bersih, latihan gagal dan pulih | 01, 02, 16, 18 |
| Akses dan privasi | Sesi valid, pengujian tamu, batas permintaan, kontrol publikasi | 03, 05–07 |
| Keuangan | Uji transaksi atomik, rekonsiliasi dan kesamaan laporan per mata uang | 04, 08, 14 |
| Operasional freelancer | Proposal sampai pembayaran, histori, milestone dan ekspor | 06, 10, 12–14 |
| Domain dan email | Mock integrasi, uji duplikasi, bukti satu siklus terjadwal | 09–11, 18 |
| Kualitas aplikasi | CI, angka performa, matriks perangkat, tema dan PWA | 01, 14, 15 |
| Dokumentasi | Setup bersih, checklist dengan bukti, checkpoint dan handoff terbaru | 17, 18 |

Paket hanya boleh ditutup bila bukti bisa ditelusuri ke versi yang diuji. Jika akses lingkungan belum tersedia, beri status belum terverifikasi beserta pemeriksaan yang tersisa.
