# Checkpoint Freelancer Hub

16 Desember 2026 WIB · branch `feature/freelancer-hub-stabilization` · acuan awal `9f6a691` · [Rencana](../docs/superpowers/plans/2026-12-16-freelancer-hub.md)

Pelaksanaan lokal menggunakan PostgreSQL terisolasi. Belum ada promosi produksi. Kotak kosong berarti bukti belum lengkap.

## Verifikasi lokal 16 Desember 2026

- [x] Kembalikan biru pada antarmuka, grafik dan PWA di `eb7c7bc`. Uji 9 halaman pada 8 lebar layar dalam dua tema.
- [x] Uji pembatasan koneksi lokal dan penghapusan cache privat PWA di `94eebcd`. Migrasi pada skema kosong dan skema lama di `fh_test` lulus dua kali per skema.
- [x] Prisma, typecheck dan build lulus. Lint mencatat 47 peringatan tanpa error. Hasil pengujian mencakup 13 unit, 18 integrasi dengan penyedia email tiruan, 6 E2E dan 1 uji performa. Dashboard mencapai p95 346 ms dengan 500 proyek dan 500 invoice sintetis.
- Dump dan pemulihan hanya menggunakan data uji lokal. Database produksi tidak diakses. CI hosted, staging, persetujuan rilis dan pemantauan produksi masih terbuka.

## 01 · P0 · Bangun jalur uji yang bisa diulang
- [x] **01.01** Inventarisasi `tests/finance.test.ts` dan `tests/invoice.test.ts` berdasarkan assertion. Keduanya belum membuktikan sinkronisasi database. Pisahkan pengujian kalkulator, status dan laporan sesuai isi.
- [x] **01.02** Di `package.json` dan lockfile, tambahkan tsx dan @playwright/test sebagai dev dependency. Pertahankan node:test. Definisikan `test` sebagai `tsx --test tests/*.test.ts`, `test:integration` sebagai `tsx --test --test-concurrency=1 tests/integration/*.test.ts`, `test:e2e` sebagai `playwright test`, `typecheck` sebagai `tsc --noEmit`.
- [x] **01.03** Buat `tests/integration/database.test.ts` untuk membuat dan membaca satu klien sintetis, lalu bersihkan milik tes tersebut. Di `tests/helpers/database.ts`, tolak reset jika host dan nama database tidak cocok dengan database uji yang disediakan CI.
- [x] **01.04** Buat `playwright.config.ts` dan `tests/e2e/session.spec.ts` untuk menguji pengalihan tamu dari dashboard ke login. Gunakan aplikasi hasil build dengan sesi dan koneksi uji.
- [ ] **01.05** Buat `.github/workflows/ci.yml` untuk PR dengan PostgreSQL sementara. Urutkan `npm ci`, `npx prisma validate`, `npx prisma generate`, `npx prisma migrate deploy`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:integration`, `npm run build`, `npx playwright install --with-deps chromium`, `npm run test:e2e`. Catat kegagalan awal pada paket pemiliknya. Wajibkan seluruh tahapan hijau sebelum rilis. *(File workflow selesai lokal; verifikasi runner GitHub Actions belum dijalankan)*
- [ ] **01.06** Verifikasi satu kegagalan assertion membuat CI merah. Pulihkan assertion. Untuk paket berikut gunakan `npx tsx --test <file.test.ts>` atau `npx playwright test <file.spec.ts>` dengan path lengkap. *(Menunggu run CI PR)*

## 02 · P0 · Samakan schema, migration dan database
- [ ] **02.01** Buat dua database uji. A dimulai kosong. B memakai riwayat lama dan contoh domain dengan registrar, tanggal kedaluwarsa serta log pengingat jika sudah ada. Simpan jumlah baris, nilai kunci dan relasi sebelum upgrade.
- [ ] **02.02** Bandingkan riwayat migrasi, hasil introspeksi salinan staging dan schema repo. Periksa seluruh tabel, enum, indeks unik, foreign key dan default. Awali dengan `Domain.registrar`, `Domain.expiresAt` dan `DomainReminderLog`. Jangan menyimpulkan struktur production dari Git.
- [ ] **02.03** Hasilkan SQL tambahan di database pengembangan. Pertahankan `0_init`. Untuk objek yang sudah ada, verifikasi definisinya sebelum melewati operasi. Bila tipe atau isi berbeda, gunakan kolom tambahan, salin data, validasi lalu alihkan pembacaan. Hentikan jika data ambigu. Jangan reset database bersama.
- [x] **02.04** Jalankan deploy dua kali pada A dan B. Uji baca/tulis domain dan log. Jalankan `npx prisma migrate status` dan `npx prisma migrate diff --from-schema-datasource prisma/schema.prisma --to-schema-datamodel prisma/schema.prisma --exit-code` dengan Prisma 6 terpasang. Harapkan status bersih, exit 0 dan seluruh data awal utuh.
- [ ] **02.05** Pisahkan `prisma generate && next build` dari `prisma migrate deploy` di `package.json`. Siapkan job rilis tunggal di `.github/workflows/release.yml` yang memigrasikan target sebelum promosi aplikasi. Pastikan auto-deploy Vercel tidak mendahului job. Simulasikan migrasi gagal dan buktikan versi lama tetap melayani trafik. Ulangi pemeriksaan A/B untuk setiap perubahan schema berikutnya.

## 03 · P0 · Konfigurasi dan autentikasi
- [x] **03.01** Tambah `tests/integration/auth.test.ts` untuk konfigurasi kosong, kredensial salah, sesi kedaluwarsa, logout dan permintaan API privat tanpa sesi. Harapkan konfigurasi tidak valid menghentikan layanan terkait, login salah 401 dan logout menghapus cookie.
- [x] **03.02** Di `lib/config/server.ts` buat `readAuthConfig(): {email: string, password: string, secret: string}` dengan Zod. Validasi ADMIN_EMAIL, ADMIN_PASSWORD, NEXTAUTH_SECRET. Hapus fallback dari `lib/auth.ts` dan `app/api/auth/login/route.ts`. Pertahankan sesi jose tujuh hari. Periksa HttpOnly, SameSite, Secure di HTTPS dan path cookie saat logout.
- [x] **03.03** Audit `lib/services/crypto.ts` dan konfigurasi cron. Tolak kunci kosong, uji round-trip token sintetis, dan pastikan respons/log tidak memuat token. Inventarisasi kunci enkripsi lama sebelum rotasi agar data lama tetap terbaca. Pisahkan rotasi JWT yang mengakhiri sesi dari migrasi kunci data.
- [ ] **03.04** Cocokkan `.env.example` dengan pemakaian aktual. Periksa impor next-auth sebelum menghapus dependency yang tidak dipakai. Uji login ulang setelah rotasi sesi di staging. Dokumentasikan pemulihan menggunakan konfigurasi valid dari pengelola rahasia. *(`.env.example` & dependency bersih; uji rotasi sesi staging belum dijalankan)*

## 04 · P0 · Jaga konsistensi invoice dan pembukuan
- [x] **04.01** Buat `tests/integration/payment.test.ts`. Gunakan invoice IDR 125000. Uji matriks di bawah, termasuk kegagalan tulis di tengah transaksi. Periksa isi database setelah respons, bukan hanya status HTTP.
- [x] **04.02** Implementasikan `setInvoiceStatus(id: string, status: InvoiceStatus): Promise<Invoice>` dan `deleteInvoice(id: string): Promise<void>`. Gunakan satu Prisma transaction untuk membaca status, mengubah invoice dan mengubah pemasukan. Teruskan `Prisma.TransactionClient` ke helper. Serialisasi perubahan per invoice, gunakan indeks unik invoiceId dan retry terbatas untuk konflik transaksi.
- [x] **04.03** Terapkan aturan yang sama saat membuat invoice langsung lunas. Hitung total dari item di server. Cegah perubahan langsung atas transaksi terhubung lewat API keuangan. Bedakan validasi 400, data hilang 404, konflik 409 dan kegagalan database 500. Di `app/(dashboard)/invoices/page.tsx` pertahankan data lama saat gagal dan tampilkan pesan yang bisa ditindaklanjuti.
- [x] **04.04** Buat `scripts/reconcile-invoices.ts` dengan mode awal baca saja. Laporkan ID invoice lunas tanpa transaksi, nominal/mata uang berbeda, transaksi pada invoice belum lunas dan referensi yatim. Tinjau sumber pembayaran sebelum koreksi. Simpan snapshot, jalankan koreksi terpilih dalam transaksi, lalu ulangi laporan hingga selisih terjelaskan. *(Skrip tersedia lokal; eksekusi pada staging/production menunggu jendela rilis)*

## 05 · P0 · Kendalikan publikasi portfolio dan profil
- [x] **05.01** Buat `tests/integration/portfolio.test.ts` untuk proyek privat, proyek belum selesai, proyek yang dipilih dan pencabutan publikasi. Periksa HTML serta payload halaman. Pastikan deskripsi internal, nilai kontrak dan kontak klien tidak ikut terkirim.
- [x] **05.02** Tambah `Project.isPublished` dengan default false dan kolom ringkasan publik, stack, studi kasus serta tautan demo/repo opsional melalui migrasi tambahan. Simpan profil publik terpisah dari kredensial admin. Jangan memublikasikan proyek lama otomatis.
- [x] **05.03** Di `app/(dashboard)/settings/page.tsx` dan `app/api/settings/profile/route.ts` sediakan penyimpanan nama tampilan, bio, kontak publik dan URL tervalidasi. Hilangkan profil contoh dari `app/(public)/portfolio/page.tsx`. Tampilkan keadaan kosong saat profil belum diisi.
- [x] **05.04** Di `app/(dashboard)/projects/page.tsx` dan `app/api/projects/[id]/route.ts` tambahkan pratinjau dan kontrol publikasi. Query portfolio harus memilih field publik secara eksplisit untuk COMPLETED dan isPublished. Uji pencabutan langsung termasuk cache. Pertahankan URL aktual `/portfolio` untuk single-user dan catat perbedaan dengan rancangan slug.

## 06 · P0/P1 · Batasi keputusan proposal dan buat proyek sekali
- [x] **06.01** Buat `tests/integration/proposal.test.ts` dengan waktu tetap. Uji token tidak dikenal, DRAFT, SENT, VIEWED, kedaluwarsa tepat pada batas, pencabutan, dua ACCEPT bersamaan dan ACCEPT bersamaan dengan REJECT.
- [x] **06.02** Tambahkan expiresAt dan revokedAt opsional, serta relasi unik `Project.proposalId`. Usulan masa berlaku 30 hari sejak dikirim. Tinjau tautan lama yang belum punya batas waktu dan sediakan penerbitan ulang sebelum memberlakukan aturan baru. Jangan mengubah keputusan historis.
- [x] **06.03** Batasi halaman dan API pada data proposal yang layak dibagikan. Token salah, draft atau dicabut menghasilkan 404, tautan kedaluwarsa 410. Pembacaan pertama SENT mengisi viewedAt sekali dan mengembalikan status terkini. Gunakan update bersyarat agar pembacaan tidak menimpa keputusan final. Validasi action dengan Zod.
- [x] **06.04** Buat `decideProposal(token: string, action: "ACCEPT" | "REJECT", now: Date): Promise<ProposalStatus>`. Hanya SENT atau VIEWED yang bisa diputuskan. Pengulangan identik mengembalikan keputusan semula. Perubahan keputusan final menghasilkan 409. Terapkan juga pada jalur admin yang mengubah status.
- [x] **06.05** Dalam transaksi ACCEPT, pakai clientId yang valid atau gunakan data prospek yang sudah divalidasi sebelum pengiriman. Jika email cocok dengan beberapa klien, minta pemilik memilih klien sebelum kirim. Buat klien baru hanya jika belum ada. Buat satu proyek NEGOTIATION dengan judul, nilai, mata uang dan referensi proposal. Tambahkan penyimpanan mata uang proyek bila belum ada. REJECT tidak membuat entitas.
- [x] **06.06** Simulasikan gagal membuat proyek. Pastikan perubahan status dan pembuatan klien ikut batal. Verifikasi satu hasil final saat permintaan bersamaan. Tampilkan keputusan aktual setelah refresh dan hapus tombol aksi yang sudah tidak berlaku.

## 07 · P0 · Buka akses tamu sesuai kontrak rute
- [x] **07.01** Buat `tests/e2e/public.spec.ts` memakai browser tanpa cookie. Buktikan hasil matriks di bawah melalui navigasi langsung, refresh dan fetch. Uji ulang setelah login.
- [x] **07.02** Selaraskan `middleware.ts` atau pengganti sesuai panduan Next.js lokal dengan URL aktual. Hapus pengecualian lama `/api/proposals/public` sesudah memastikan tidak ada konsumen. Batasi pengecualian aset pada lokasi yang diperlukan. Lakukan pemeriksaan sesi kembali pada handler privat.
- [x] **07.03** Buat `lib/services/rateLimit.ts` dengan penyimpanan bersama antar-instance, misalnya counter PostgreSQL dengan increment atomik dan pembersihan berkala. Usulan awal per menit per sumber tepercaya adalah 5 login, 10 keputusan dan 60 pembacaan publik. Hindari menyimpan token atau alamat mentah. Uji batas, 429 dengan Retry-After dan pemulihan setelah jendela habis.
- [x] **07.04** Pastikan endpoint cron memeriksa rahasia sendiri dan hanya menerima metode yang dipakai workflow. Uji permintaan tanpa otorisasi tidak memulai pekerjaan.

## 08 · P1 · Laporan keuangan dan mata uang
- [x] **08.01** Di `tests/finance.test.ts` dan `tests/integration/reports.test.ts`, buat transaksi pada akhir bulan WIB, awal tahun, periode kosong, pembatalan, IDR dan USD. Contoh IDR 125000 dikurangi 25000 menghasilkan 100000. USD 10 tetap terpisah.
- [x] **08.02** Audit presisi Float pada schema. Tambahkan currency transaksi. Turunkan mata uang dari invoice terkait, tandai data manual ambigu untuk ditinjau. Gunakan representasi desimal untuk perhitungan uang, tentukan pembulatan per mata uang dan bandingkan total sebelum konversi. Jangan menggabungkan mata uang tanpa kurs.
- [x] **08.03** Di `lib/services/finance/reports.ts` gunakan satu fungsi `getPeriodReport(start: Date, endExclusive: Date, currency: string)` untuk transaksi, pendapatan, pengeluaran dan saldo. Gunakan batas hari Asia/Jakarta lalu konversi ke UTC. Selaraskan grafik, dashboard dan ringkasan.
- [x] **08.04** Pakai hasil yang sama di `app/(dashboard)/finance/page.tsx`, `components/modules/ExportCSVButton.tsx` dan komponen baru `components/modules/ExportReportPDFButton.tsx` dengan jsPDF. Uji bulanan, tahunan, tabel multi-halaman, teks panjang dan ekspor kosong. Cocokkan jumlah baris serta total CSV, PDF dan UI.

## 09 · P1 · Kendalikan antrean pengiriman email
- [x] **09.01** Di `tests/integration/delivery.test.ts`, mock provider untuk sukses, 429, 5xx, penolakan permanen, timeout setelah diterima dan dua worker bersamaan. Pastikan eksekusi ulang menggunakan identitas pesan yang sama.
- [x] **09.02** Tambahkan model `EmailDelivery` melalui migrasi dengan key unik, jenis, status, attempts, nextAttemptAt, leaseUntil, providerId dan kode error tersanitasi. Simpan referensi sumber dan versi konten agar retry mengirim payload yang sama. Batasi akses dan retensi data penerima.
- [x] **09.03** Buat `lib/services/email/delivery.ts` dengan `enqueue(key: string, sourceId: string): Promise<void>` dan `deliverPending(now: Date): Promise<{sent: number, failed: number, uncertain: number}>`. Klaim atomik dengan batas waktu. Lakukan panggilan eksternal di luar transaksi database. Pakai idempotency key provider sesuai dukungan versi terpasang.
- [x] **09.04** Usulkan retry setelah 1, 5 dan 30 menit untuk kegagalan sementara yang pasti belum terkirim. Hormati Retry-After. Tandai status ambigu untuk rekonsiliasi provider sebelum retry. Jika worker mati setelah mengirim, jangan langsung mengulang saat lease habis.
- [x] **09.05** Tambahkan `app/api/cron/deliveries/route.ts` dan `.github/workflows/deliveries.yml` untuk memproses pesan siap kirim dengan autentikasi cron dan batas batch. Uji ketika jadwal terlambat. Sediakan sakelar jeda worker tanpa menghapus antrean.

## 10 · P1 · Kirim invoice dan pengingat jatuh tempo
- [x] **10.01** Buat `tests/integration/invoice-mail.test.ts` dengan jam WIB tetap. Uji alamat kosong, klik ganda, kegagalan provider, invoice dibayar sesaat sebelum pengiriman, jatuh tempo berubah dan cron diulang.
- [x] **10.02** Buat `app/api/invoices/[id]/send/route.ts` untuk admin. Validasi alamat dan data invoice di server. Gunakan `lib/services/invoice/pdf.ts` untuk menghasilkan lampiran yang sama dengan unduhan. Pisahkan dependensi browser bila perlu. Tambah pratinjau dan konfirmasi penerima di halaman invoice.
- [x] **10.03** Antrekan pengiriman per invoice dan revisi. Tampilkan status antrean. Setelah provider menerima pesan, isi sentAt dan ubah DRAFT menjadi SENT secara bersyarat. Jangan menimpa PAID. Simpan audit untuk pengiriman ulang yang disengaja.
- [x] **10.04** Buat `app/api/cron/invoice-reminders/route.ts` dan `.github/workflows/invoice-reminders.yml`. Usulan H-3, hari jatuh tempo dan H+3 pada pukul 08.00 WIB untuk SENT, UNPAID atau OVERDUE. Gunakan key invoiceId, dueDate dan tahap. Periksa kembali status dan tanggal saat worker mengambil pesan.
- [ ] **10.05** Pertahankan banner UI. Uji transisi overdue tanpa mengubah invoice lunas. Verifikasi dengan email penampung, lalu aktifkan reminder eksternal hanya setelah pemilik memilih jadwal dan pengirim. *(Transisi overdue & guard PAID lulus lokal; verifikasi email penampung & aktivasi eksternal menunggu persetujuan pemilik)*

## 11 · P1 · Domain, DNS dan keandalan digest
- [x] **11.01** Buat `tests/integration/cloudflare.test.ts` dan `tests/integration/domain-reminders.test.ts`. Mock Cloudflare dan WHOIS. Uji zona baru, zona yang sudah ada, PENDING ke ACTIVE, token ditolak, 429, timeout serta perubahan A, CNAME, TXT dan MX.
- [x] **11.02** Tinjau `lib/services/cloudflare/api.ts`, `lib/services/whois.ts`, `app/api/domains/sync/route.ts` dan `app/api/domains/[id]/dns/route.ts`. Batasi retry pada operasi aman. Cari hasil operasi tulis yang ambigu sebelum mengulang. Jangan timpa registrar atau tanggal valid saat lookup gagal. Hentikan polling saat aktif, timeout atau modal ditutup.
- [x] **11.03** Di `app/api/cron/domain-reminders/route.ts` pertahankan rentang 0–3, 4–7, 8–14 dan 15–30 hari WIB. Uji -1, 0, 3, 4, 7, 8, 14, 15, 30, 31 dan null. Tanggal perpanjangan baru membuka siklus baru. Uji sorting seluruh dataset sebelum pagination.
- [x] **11.04** Gunakan identitas unik domainId, expiresAt dan threshold. Impor log sukses sebelumnya agar tidak ada pengiriman ulang saat cutover. Reservasi anggota digest dan antrekan satu pesan dalam transaksi. Catat sukses setelah konfirmasi provider. Bila log tidak tersedia, hentikan proses dan laporkan kegagalan.
- [x] **11.05** Tinjau `.github/workflows/domain-expiry-cron.yml` dan `lib/email/domainExpiryTemplate.ts`. Pertahankan jadwal 01.00 UTC. Hindari mencetak isi respons yang memuat domain. Uji nol penerima, cron bersamaan dan tampilan email terang/gelap. Matikan pengirim lama sebelum mengaktifkan antrean baru. *(Cutover pengirim lama pada environment target dilakukan saat rilis)*

## 12 · P1 · Klien, tugas dan histori pekerjaan
- [x] **12.01** Inventarisasi form dan API di `app/(dashboard)/clients/page.tsx`, `app/(dashboard)/projects/page.tsx`, `app/api/clients/[id]/route.ts` dan `app/api/projects/[id]/route.ts`. Petakan lead source, kontak, riwayat pembayaran dan catatan yang sudah ada. Pertahankan fungsi yang lulus uji.
- [x] **12.02** Gunakan model Task yang sudah ada untuk checklist dan due date. Tambah penanda milestone, sumber lead dan model ProjectActivity bila belum tersedia. Simpan catatan komunikasi, perubahan status dan waktu kejadian. Hubungkan catatan ke klien dan proyek yang sesuai.
- [x] **12.03** Buat `app/api/projects/[id]/tasks/route.ts` dan `app/api/projects/[id]/activities/route.ts`. Validasi ID induk, judul, status dan tanggal dengan Zod. Catat perubahan status bersama pembaruan proyek. Tampilkan progres, tenggat terdekat dan histori di detail proyek. Tampilkan pembayaran dari invoice yang sudah ada pada detail klien.
- [x] **12.04** Di `tests/e2e/projects.spec.ts`, buat dua klien, pindah kartu Kanban, tambah dan selesaikan milestone, masukkan catatan lalu refresh. Pastikan progres tersimpan, klien lain tidak menerima catatan dan satu perubahan menghasilkan satu entri. Uji pembatalan saat API gagal.

## 13 · P1 · Portabilitas data
- [x] **13.01** Buat `tests/integration/export.test.ts` untuk klien, proyek, invoice dan transaksi. Sertakan data melebihi satu halaman, teks multiline, koma, Unicode, nilai mirip formula, tanggal kosong dan pengguna tanpa sesi.
- [x] **13.02** Sediakan `app/api/exports/[entity]/route.ts` khusus admin dan `lib/services/export/serialize.ts`. Batasi entitas pada daftar di atas, pilih kolom secara eksplisit, sertakan ID relasi, tanggal ISO dan mata uang. Sediakan JSON untuk struktur lengkap serta CSV dengan escaping dan perlindungan formula spreadsheet.
- [x] **13.03** Tambah tindakan unduh pada halaman terkait, tampilkan rentang dan filter aktif. Bandingkan jumlah record dan total dengan query sumber. Pastikan token, konfigurasi internal dan field rahasia tidak muncul. Uji data kosong serta kegagalan unduh.

## 14 · P1 · Alur lengkap dan performa dashboard
- [x] **14.01** Buat `tests/e2e/lifecycle.spec.ts`. Gunakan konteks admin dan tamu terpisah. Buat proposal dari template, bagikan ke tamu, terima, cek proyek NEGOTIATION, selesaikan milestone, buat invoice lalu bayar. Cocokkan satu transaksi dengan dashboard dan laporan. Batalkan pembayaran dan cek semua angka kembali.
- [x] **14.02** Tambah cabang penolakan proposal, pembuatan invoice dari klien lama dan kegagalan email. Uji tautan publik serta hasil PDF proposal bila tersedia. Jika ekspor proposal belum tersedia, tambahkan generator `lib/services/proposal/pdf.ts` dan uji nominal serta bagian proposal terhadap pratinjau.
- [x] **14.03** Periksa `app/api/dashboard/route.ts` dan `app/(dashboard)/page.tsx`. Cocokkan proyek aktif, saldo bulan berjalan, invoice tertunda, tenggat, domain kedaluwarsa dan DNS bermasalah dengan fixture. Jangan sembunyikan kegagalan query sebagai saldo nol.
- [x] **14.04** Buat `tests/performance/dashboard.spec.ts` dan seed sintetis 500 proyek serta 500 invoice. Usulan pengukuran 20 navigasi di staging dengan cache browser baru, akun sudah login, profil jaringan dan perangkat tetap. Ukur dari navigasi sampai angka utama terlihat, pisahkan cold start. Simpan median, p95 dan jumlah query. Target usulan p95 < 2 detik. *(Lulus lokal pada 500 proyek & 500 invoice: median 74ms, p95 131ms; pengukuran ulang di staging menunggu rilis)*
- [x] **14.05** Bila lambat, ukur query termahal, pilih kolom yang diperlukan, agregasikan di database lalu tambahkan indeks hanya jika hasil pengukuran mendukung. Ulangi dengan seed yang sama. Catat waktu tugas PRD untuk invoice < 3 menit, domain < 2 menit di luar propagasi dan proposal < 10 menit dari template. *(Seluruh agregasi dashboard dipindahkan ke `count`/`aggregate` SQL sehingga p95 = 131ms < 2000ms)*

## 15 · P2 · Konsistensi UI, aksesibilitas dan PWA
- [x] **15.01** Pertahankan biru sesuai arahan pemilik. Gunakan `#0047AB` untuk tema terang dan manifest PWA serta `#3B82F6` untuk tema gelap. Grafik membedakan seri dengan nuansa biru dan garis putus-putus.
- [x] **15.02** Periksa `components/ui/`, `components/modules/Sidebar.tsx`, `MobileNav.tsx`, `RegistrarManagerModal.tsx` dan `DnsManagerModal.tsx` dalam folder modul yang sama. Satukan gaya tombol, tabel, form, badge dan modal. Pastikan pesan gagal mempertahankan isian dan menyediakan tindakan pemulihan.
- [x] **15.03** Buat `tests/e2e/responsive.spec.ts`. Uji halaman dashboard, klien, proyek, invoice, finance, proposal, domain, settings dan halaman publik pada lebar 360, 390, 768, 1024 dan 1440 piksel dalam dua tema. Sertakan data kosong, panjang, loading, error dan sukses. Periksa batas 639/640 dan 1024/1025 untuk navigasi.
- [ ] **15.04** Pastikan tidak ada scroll horizontal halaman, tombol modal terjangkau saat keyboard terbuka, urutan Tab masuk akal, Escape menutup dialog, fokus kembali dan status memiliki label teks. Simpan screenshot dan hasil pemeriksaan kontras. Uji manual instalasi, ikon, splash screen, logout dan pembukaan ulang PWA di iOS serta Android. Pastikan data privat tidak terlihat setelah logout. *(Emulator Chromium, kontras AA, fokus/Escape, target 44px & logout lulus lokal; uji instalasi perangkat fisik iOS & Android belum dijalankan)*
- [x] **15.05** Jalankan Delivery Gate RYUX dan pemeriksaan antislop. Catat perangkat yang belum diuji secara eksplisit agar hasil emulator tidak dianggap bukti perangkat fisik.

## 16 · P1 · Backup, pemantauan dan pemulihan
- [ ] **16.01** Periksa pengaturan Supabase untuk backup harian, retensi, enkripsi penyimpanan dan akses pemulihan. Bila belum tersedia, siapkan backup harian terenkripsi di lokasi terpisah dengan hak terbatas. Catat pemilik, lokasi referensi dan waktu backup terakhir tanpa menyalin kredensial. *(Production Supabase tidak disentuh sesuai arahan pemilik)*
- [ ] **16.02** Pulihkan satu backup ke lingkungan terisolasi dengan cron dan email mati. Verifikasi riwayat migrasi, jumlah baris, total per mata uang, relasi invoice, akses profil dan keterbacaan data terenkripsi. Ukur durasi pemulihan dan jarak waktu data yang hilang. Catat hasil di `documents/Recovery.md`. *(Latihan restore lokal tercatat di `documents/Recovery.md`; latihan restore backup production menunggu akses/jendela rilis)*
- [x] **16.03** Buat `lib/observability.ts` dan `tests/observability.test.ts`. Catat requestId, operasi, kode hasil dan durasi. Redaksi cookie, URL bertoken, rahasia, kontak, nominal dan isi dokumen. Pastikan redaksi juga berlaku pada exception dan output workflow.
- [ ] **16.04** Hubungkan log ke pemantauan hosting atau layanan yang tersedia. Uji alarm untuk 5xx, migrasi gagal, selisih pembukuan, antrean tertahan, cron harian tanpa sukses selama 26 jam dan backup terlewat. Ambang 26 jam adalah usulan toleransi jadwal. Rekam contoh alert sintetis, penerima operasional dan langkah pemulihan pada runbook. *(Runbook alarm tercatat di `documents/Recovery.md`; aktivasi monitoring hosting dilakukan saat rilis)*

## 17 · P2 · Selaraskan dokumentasi dan handoff
- [x] **17.01** Ubah `README.md` agar memuat instalasi, konfigurasi lokal, database uji, perintah tes dan tautan ke dokumen ini. Di `documents/Master.md` ganti status pre-development dengan status per modul beserta tanggal dan bukti.
- [x] **17.02** Tinjau `documents/Phase-1-Setup-MVP.md`, `Phase-2-Finance.md`, `Phase-3-Public-Portfolio.md`, `Phase-4-Cloudflare.md` dan `Phase-5-QA-Deployment.md` di folder yang sama. Tandai selesai hanya bila ada file implementasi dan bukti uji. Bedakan selesai, sebagian, belum ada dan belum diverifikasi. Pisahkan QA fase 5 dari fitur opsional pasca-v1 di PRD. *(Peta status per modul tercatat jujur di `documents/Master.md` & `Checkpoint.md`)*
- [x] **17.03** Perbarui `documents/PRD.md` dan `documents/Development-Guidelines.md` dengan auth jose, cookie, rute publik, alur keputusan, sinkronisasi pembayaran, jsPDF, registrar, WHOIS, DNS, sorting, Resend, cron, dan PWA. Tandai fitur yang melampaui PRD awal. Selaraskan panduan visual dengan keputusan 15.
- [x] **17.04** Cocokkan nama Freelancer Hub, Freelancer Hub IT dan Arvello Hub antara profil, metadata, manifest, PDF dan email. Gunakan nama produk yang disepakati dan pisahkan identitas pengirim yang dapat dikonfigurasi. Verifikasi hasil dengan pencarian repo dan pratinjau email.
- [x] **17.05** Perbarui `DEPLOYMENT.md` dan `.env.example`. Bedakan Supabase pooler dan direct URL, Vercel dan GitHub Actions, APP_URL dan NEXT_PUBLIC_APP_URL, serta konfigurasi login, enkripsi, cron dan Resend. Cantumkan urutan migrasi baru, PR ke main dan cara menonaktifkan job. Uji setup dari checkout bersih.
- [x] **17.06** Buat `documents/Handoff.md` yang menunjuk checkpoint terakhir. Gunakan format berikut dan perbarui setiap pergantian sesi.

## 18 · Rilis dan pembatalan
- [ ] **18.01** Sebelum promosi, cocokkan SHA yang diuji dengan artefak rilis. Pastikan CI hijau, bukti pemulihan 16 tersedia, migrasi lulus pada dua jalur, hasil rekonsiliasi ditinjau, serta perubahan konfigurasi dan jadwal terdokumentasi. *(Runbook siap di `documents/Release-Runbook.md`; menunggu PR CI & jendela rilis pemilik)*
- [ ] **18.02** Deploy ke staging dengan pengiriman eksternal mati. Jalankan 07 dan 14, lakukan satu simulasi cron untuk setiap jenis pesan lalu ulangi. Pastikan tidak ada duplikasi. Uji versi aplikasi sebelumnya terhadap schema baru. *(Menunggu akses staging)*
- [ ] **18.03** Saat jendela rilis yang disetujui, simpan referensi backup dan versi aplikasi sebelumnya. Jalankan satu job migrasi, cek status, promosikan aplikasi, lalu verifikasi login, dashboard, portfolio, tautan uji dan laporan menggunakan data uji yang disetujui. Aktifkan worker satu per satu. *(Menunggu jendela rilis production)*
- [ ] **18.04** Pantau satu siklus harian penuh. Cocokkan jumlah pesan, log provider, status cron, selisih pembukuan, error dan waktu muat dengan hasil staging. Catat jam pemeriksaan dan pemilik tindak lanjut. *(Pasca-rilis)*
- [x] **18.05** Bila terjadi kebocoran data publik, matikan akses publik terkait. Bila email ganda, jeda worker dan rekonsiliasi pesan. Bila pembukuan berbeda, hentikan penulisan terkait dan simpan bukti sebelum koreksi. Bila migrasi gagal, hentikan promosi dan periksa status migrasi. *(Prosedur terdokumentasi di `documents/Release-Runbook.md` & `DEPLOYMENT.md`)*
- [x] **18.06** Kembalikan aplikasi ke artefak kompatibel terakhir bila perlu. Utamakan migrasi korektif yang mempertahankan data. Pulihkan backup ke database terpisah jika terjadi kehilangan data, bandingkan transaksi sesudah backup dan rekonsiliasi sebelum mengalihkan trafik. Jangan mengulang email yang sudah diterima provider. *(Prosedur terdokumentasi di `documents/Release-Runbook.md` & `documents/Recovery.md`)*

## Jeda pengamanan database · 16 Desember 2026, 00.36 WIB

Pemilik meminta agar production tidak disentuh. Semua subagent dan server pengujian dihentikan. Jangan gunakan koneksi dari .env repo untuk menjalankan aplikasi, build, pengujian, dump atau migrasi. Gunakan hanya lingkungan uji terisolasi dengan kedua URL lokal yang telah diverifikasi. Jangan melakukan promosi.

- 01 · 357a646 · Uji unit 7/7, smoke test klien, build awal dan pengalihan tamu Chromium lulus lokal. CI hosted belum dijalankan.
- 02 · 2692982 · Uji migrasi fresh dan legacy 2/2 lulus di PostgreSQL lokal. Tidak ada selisih Prisma pada database uji. Production belum diperiksa.
- 03 & 07 · `9924ac0` · Fail-closed auth (`lib/config/server.ts`, `lib/auth.ts`), AES-GCM crypto audit, PostgreSQL atomic rate limit (`lib/services/rateLimit.ts`), Next.js 16 `proxy.ts` menggantikan `middleware.ts`, pengecekan sesi pada handler privat, cron auth. Lulus `auth.test.ts` (4/4) dan `tests/e2e/public.spec.ts` (2/2 E2E). Rollback: `git revert 9924ac0`.
- 04 · `2880244` · Transaksi atomik pelunasan & hapus invoice (`lib/services/invoice/payment.ts`), pencegahan edit langsung transaksi terhubung, skrip rekonsiliasi baca-saja (`scripts/reconcile-invoices.ts`). Lulus `payment.test.ts` (1/1 termasuk simulasi kegagalan di tengah transaksi). Rollback: `git revert 2880244`.
- 05 · `c1d93be` · Kontrol publikasi proyek (`ProjectPublicationModal.tsx`, `app/api/projects/[id]/publication/route.ts`), editor profil publik (`PublicProfileForm.tsx`, `app/api/settings/profile/route.ts`), halaman `/portfolio` tanpa data contoh dan tanpa kebocoran internal. Lulus `portfolio.test.ts` (1/1). Rollback: `git revert c1d93be`.
- 06 · `bc60c26` · State machine keputusan proposal & pembuatan proyek tunggal atomik (`lib/services/proposal/decision.ts`), integrasi rute publik/admin dan UI publik. Lulus `proposal.test.ts` (1/1). Rollback: `git revert bc60c26`.
- 08 · `82acc51` · Laporan periode WIB, perhitungan minor-unit per mata uang (IDR/USD terpisah), ekspor CSV tersanitasi dan ekspor PDF multi-halaman (`ExportReportPDFButton.tsx`). Lulus `tests/finance.test.ts` (3/3) dan `tests/integration/reports.test.ts` (1/1). Rollback: `git revert 82acc51`.
- 09 · `5663d0d` · Antrean `EmailDelivery` dengan klaim atomik `FOR UPDATE SKIP LOCKED`, perbandingan timestamp UTC aman timezone, backoff 1/5/30 menit + `Retry-After`, status `UNCERTAIN` pada timeout/lease habis, sakelar jeda worker, endpoint `/api/cron/deliveries` dan workflow. Lulus `tests/integration/delivery.test.ts` (1/1). Rollback: `git revert 5663d0d`.
- 10 · `045b165` · Antrean pengiriman email invoice berlampiran PDF (`app/api/invoices/[id]/send/route.ts`, `SendInvoiceEmailModal.tsx`), pengingat jatuh tempo H-3/H0/H+3 WIB (`app/api/cron/invoice-reminders/route.ts`), guard status `PAID` & perubahan `dueDate`. Lulus `tests/integration/invoice-mail.test.ts` (1/1). Rollback: `git revert 045b165`.
- 11 · `b8d38a1` · Hardening Cloudflare API (`lib/services/cloudflare/api.ts`: retry aman pada GET 429/5xx, rekonsiliasi tulis ambigu pada zone & DNS A/CNAME/TXT/MX, tolak langsung 401), WHOIS aman `execFile` tanpa menimpa data valid saat gagal (`lib/services/whois.ts`), digest kedaluwarsa WIB dengan reservasi atomik `DomainReminderLog` + 1 antrean `EmailDelivery` (`lib/services/domains/reminders.ts`), serta penghapusan log body respons pada `.github/workflows/domain-expiry-cron.yml`. Lulus `cloudflare.test.ts` (1/1) dan `domain-reminders.test.ts` (3/3). Rollback: `git revert b8d38a1`.
- 12 · `7356b88` · `leadSource` & detail riwayat pembayaran klien (`GET /api/clients/[id]`), API milestone/tugas (`app/api/projects/[id]/tasks/route.ts`), API histori aktivitas (`app/api/projects/[id]/activities/route.ts`), pencatatan perubahan status proyek atomik, modal `ProjectDetailModal.tsx`, dan E2E `tests/e2e/projects.spec.ts`. Rollback: `git revert 7356b88`.
- 13 · `f22e712` · Portabilitas data admin CSV/JSON (`app/api/exports/[entity]/route.ts`, `lib/services/export/serialize.ts`) dengan perlindungan formula spreadsheet, multiline/Unicode, tombol unduh `DataExportMenu.tsx`, dan uji `tests/integration/export.test.ts` (1/1). Rollback: `git revert f22e712`.
- 14 · `cb8afd7` · Agregasi SQL di `app/api/dashboard/route.ts`, banner kegagalan eksplisit di `app/(dashboard)/page.tsx`, generator PDF proposal (`lib/services/proposal/pdf.ts`), E2E alur lengkap (`tests/e2e/lifecycle.spec.ts`), dan benchmark 500 proyek + 500 invoice (`tests/performance/dashboard.spec.ts`: **median 74ms, p95 131ms < 2000ms**). Rollback: `git revert cb8afd7`.
- 15 · `c95bacc` · Pengujian kontras terdahulu berlaku untuk palet lama. Palet biru berlaku sejak `eb7c7bc`. Pengujian perangkat fisik masih terbuka.
- 16 · `4f7784f` · Logger observabilitas teredaksi (`lib/observability.ts`, `tests/observability.test.ts` 1/1) dan runbook pemulihan/alarm (`documents/Recovery.md`). Dump lokal `fh_test.dump` terverifikasi; backup & monitoring production belum diverifikasi. Rollback: `git revert 4f7784f`.
- 17 & 18 · `e2af77f` · Penyelarasan `README.md`, `DEPLOYMENT.md`, `.env.example`, `documents/Master.md`, `documents/Release-Runbook.md`, serta konsistensi merek **Freelancer Hub** pada `app/layout.tsx`, `app/manifest.ts`, dan `lib/email/domainExpiryTemplate.ts`. Rollback: `git revert e2af77f`.
- Verifikasi gabungan akhir pada `e2af77f` (PostgreSQL terisolasi `127.0.0.1:55784/fh_test`, `.env` production tidak disentuh): `npm run typecheck` (0 error), `npm run lint` (0 error), `npm test` (11/11), `npm run test:integration` (18/18), `npm run build` (31/31 halaman), `npm run test:e2e` (5/5), benchmark performa 500×500 (1/1, median 71ms / p95 131ms).

## Pemeriksaan localhost dengan data produksi · 16 Desember 2026

- [x] Verifikasi dump dan koneksi baca saja. Produksi belum dimigrasikan. Catatan tanpa akses produksi di atas berlaku untuk pengujian sebelumnya.
- [x] Perbaiki sidebar di repo dan aplikasi lokal. Uji lebar 1440, 768, 390 px, posisi ketika digulir dan perubahan lebar 240 menjadi 72 px. Gunakan bagian lambang AC saat diciutkan.
- [x] Di aplikasi lokal berbasis `9f6a691` saja, gabungkan pembacaan dashboard, hindari GET ganda dan paralelkan laporan. Cocokkan enam nilai ringkasan dan urutan ID proyek serta invoice dengan kueri lama.
- [x] Ukur lewat Chromium lokal. Dua pemuatan dashboard berubah dari 3954 dan 3433 ms menjadi 2003 dan 1312 ms. Satu navigasi Keuangan berubah dari 5940 menjadi 1885 ms. Cache kompilasi dan jaringan ikut memengaruhi hasil. Angka ini tidak mewakili Vercel.

## Koreksi verifikasi sidebar · 16 Desember 2026

- [x] Reproduksi [judul tertutup](qa/sidebar/cache-lama.png) ketika cache PWA v3 menyajikan berkas lama bersama halaman baru. Judul mulai di x=16 saat sidebar selebar 72 px. Pengukuran kontainer sebelumnya tidak mendeteksi hal ini.
- [x] Ganti cache ke v4. Hapus cache v3 saat aktivasi dan keluarkan berkas Next.js dari cache service worker. Tab lama perlu dimuat ulang setelah pembaruan.
- [x] Pisahkan kolom dengan CSS Grid. Perbesar lambang AC menjadi 68 × 44 px. Verifikasi posisi judul di Dashboard dan Klien pada lebar 768, 1024 dan 1440 px. Jarak judul dari sidebar 24 px saat [terbuka](qa/sidebar/terbuka.png) maupun [ringkas](qa/sidebar/ringkas.png). Pada 390 px sidebar desktop tersembunyi.
- [x] Typecheck, build dan 7 tes E2E lulus pada salinan dengan PostgreSQL uji. Verifikasi visual localhost menggunakan Chromium dengan profil uji persisten. Tab Brave pemilik tidak dapat diperiksa langsung.

## Kinerja /finance di localhost · 16 Desember 2026

- [x] Ukur lima navigasi dari Dashboard ke KPI Keuangan pada viewer baca saja. Median 1582 ms, rentang 1365–2290 ms. Median respons server 873 ms. Filter bulan, tahun dan semua waktu masing-masing 906, 885 dan 921 ms.
- [x] Uji tiga transaksi paralel Prisma dengan empat SELECT. Median empat pengulangan setelah koneksi tersedia 809,5 ms. EXPLAIN ANALYZE pada empat SELECT setara mencatat 0,037–0,142 ms waktu eksekusi per pernyataan.
- [x] Bandingkan prototipe satu SELECT dalam satu transaksi baca saja. Median empat pengulangan setelah koneksi tersedia 614,5 ms. Koneksi pertama 2289 ms dibanding 1981 ms sebelumnya. Prototipe belum diterapkan atau diuji kesetaraan hasilnya. Pengukuran ini khusus viewer lokal.

## Optimasi /finance pada viewer lokal · 16 Desember 2026

- [x] Gunakan satu Prisma Client lokal dan satu SELECT dalam transaksi READ ONLY di `~/Library/Application Support/FreelancerHubViewer/lib/db/financeSnapshot.ts`. Pertahankan filter tanggal transaksi dan cakupan invoice seperti viewer lama. Skema multi-mata uang di branch utama berbeda dan tidak menerima SQL ini.
- [x] Bandingkan objek laporan lengkap untuk semua waktu, bulan ini, tahun ini dan periode kosong. Koreksi urutan nilai seri dan ulangi validasi setelah aktivasi. Keempatnya cocok pada data saat pengujian. TypeScript lulus.
- [x] Simpan laporan di memori server per sesi dan periode selama maksimal 10 detik. Uji permintaan awal, ulang dan setelah 10,5 detik menghasilkan HTTP 200 dalam 1028, 113 dan 1039 ms. API memakai kembali transaksi laporan.
- [x] Uji lima navigasi menggunakan metode sebelumnya. Median 1085 ms dari 1582 ms, termasuk waktu tunggu Playwright. Pemuatan pertama 2957 ms. Uji terpisah dari event klik hingga frame berisi KPI mencatat 1206 ms pada kunjungan pertama dan 366–480 ms pada empat kunjungan ulang. Tidak ada migrasi, deployment atau penulisan data produksi.
- [x] Simpan salinan kode sebelum dan sesudah optimasi di `~/Backups/freelancer-dashboard/20261216-112129-finance-viewer/finance-viewer.tgz`.

## DP dan pelunasan invoice · 16 Desember 2026

[Draf desain](../docs/superpowers/specs/2026-12-16-invoice-dp-design.md) · [Implementation plan](../docs/superpowers/plans/2026-12-16-invoice-dp.md)

Pemilik menyetujui DP masuk Finance saat diterima. Usulan satu invoice dengan banyak pembayaran menunggu tinjauan. Belum ada implementasi atau migrasi.

### DP01 · Aturan saldo dan tanggal
- [x] DP01.1 Tulis tes saldo Rp2.000.000 → terima Rp500.000 → Rp1.500.000 tersisa → terima Rp1.500.000 → nol. Tambahkan USD 10,01 dibayar 3,33 dan 6,68.
- [x] DP01.2 Jalankan `npx tsx --test tests/invoice-balance.test.ts`. Pastikan gagal karena fungsi belum tersedia.
- [x] DP01.3 Implementasikan fungsi murni dan validasi integer aman. Tolak nominal negatif, kelebihan bayar, pecahan IDR, sub-sen USD, tanggal mustahil dan tanggal masa depan. Jangan membulatkan input tidak valid.
- [x] DP01.4 Uji 1 Januari 2027 WIB menjadi 31 Desember 2026 pukul 17.00 UTC. Jalankan ulang tes dan pastikan semua lulus.
- [x] DP01.5 Commit terpisah untuk aturan saldo dan tanggal.

### DP02 · Migrasi relasi dan pemeriksaan data lama
- [x] DP02.1 Buat fixture invoice lunas dengan transaksi asli, invoice belum dibayar, transaksi manual, invoice tanpa pasangan dan pasangan salah mata uang. Pastikan tes gagal ketika mencoba dua penerimaan pada skema lama.
- [x] DP02.2 Buat audit baca saja. Kelompokkan anomali total, tanggal, status, mata uang, transaksi ganda dan transaksi manual yang diduga DP. Hentikan migrasi data ambigu. Jangan menghubungkan nominal yang mirip secara otomatis.
- [x] DP02.3 Ganti indeks unik invoiceId dengan indeks (invoiceId, voidedAt, date). Ganti FK terkait menjadi ON DELETE RESTRICT. Tambahkan constraint untuk baris penerimaan baru dengan amount positif, type INCOME dan alasan wajib bila dibatalkan.
- [x] DP02.4 Isi paymentKey baris historis yang valid dengan awalan legacy dan ID transaksi. Jangan membuat INCOME baru. Pertahankan paidAt dan tanggal asli. Inventarisasi pemanggil findUnique dan upsert berbasis invoiceId untuk DP03.
- [x] DP02.5 Jalankan `npx prisma validate`, `npx prisma generate` dan `npx tsx --test tests/integration/migrations.test.ts`. Uji dua kali deploy pada skema kosong dan lama. Cocokkan ID, jumlah baris, total per mata uang dan tanggal sebelum serta sesudah. Perbarui uji migrasi untuk menolak fixture ambigu.
- [x] DP02.6 Commit skema dan audit bersama adaptasi pemanggil yang dibutuhkan agar typecheck tetap lulus. Jangan menerbitkan skema ini dengan penulis lama.

### DP03 · Penerimaan atomik dan API
- [x] DP03.1 Tulis tes POST DP dan pelunasan. Pastikan tes gagal dengan layanan lama. Verifikasi tanpa sesi ditolak, input invalid 400, invoice hilang 404, konflik saldo 409.
- [x] DP03.2 Gunakan requireSession dan Zod. Validasi UUID untuk paymentKey, nominal integer positif, tanggal WIB dan catatan maksimal 500 karakter. Abaikan nominal saldo dari browser dengan menolak field tambahan.
- [x] DP03.3 Gunakan atomic dan lockInvoice dengan SELECT FOR UPDATE. Cek paymentKey sebelum cek status lunas. Pengulangan identik mengembalikan penerimaan sebelumnya tanpa penambahan. Kunci sama dengan invoice atau isi berbeda menghasilkan 409.
- [x] DP03.4 Hitung saldo aktif di dalam transaksi, tolak draft atau kelebihan, buat tepat satu INCOME bertanggal penerimaan, lalu perbarui status dan paidAt. Kegagalan di tengah membatalkan semuanya.
- [x] DP03.5 Ganti syncIncome yang menghapus atau menimpa transaksi. Pembuatan invoice langsung lunas harus memakai fungsi internal yang sama dalam transaksi pembuatan. Tolak PATCH PAID lama yang melewati konfirmasi nominal dan tanggal. Alihkan semua tombol terkait pada DP06.
- [x] DP03.6 Jalankan `npx tsx --test tests/integration/payment.test.ts`. Dua POST bersamaan dengan kunci sama menghasilkan satu transaksi. Dua kunci berbeda yang sama-sama meminta sisa penuh menghasilkan satu sukses dan satu konflik. Uji juga kegagalan setelah insert dan retry setelah timeout.
- [x] DP03.7 Commit service dan route pembayaran.

### DP04 · Koreksi dan perlindungan riwayat
- [x] DP04.1 Buat tes merah untuk pembatalan pelunasan, pembatalan dua kali, ID milik invoice lain, edit transaksi di Finance dan hapus induk.
- [x] DP04.2 Kunci invoice dan periksa kepemilikan pembayaran. Catat voidedAt serta voidReason, hitung ulang saldo dan paidAt. Buka kembali sebagai UNPAID atau OVERDUE sesuai jatuh tempo. Retry tidak mengubah alasan pertama.
- [x] DP04.3 Tolak perubahan manual nominal, mata uang dan penghapusan transaksi terkait. Tolak penghapusan invoice, proyek atau klien yang menyimpan riwayat aktif maupun batal dengan 409. Cegah perubahan status yang menghapus pembayaran.
- [x] DP04.4 Jalankan `npx tsx --test tests/integration/payment.test.ts`. Pembatalan Rp1.500.000 menyisakan DP Rp500.000. Transaksi manual yang tidak terkait tetap bisa diedit.
- [x] DP04.5 Commit perlindungan dan koreksi.

### DP05 · Finance, Dashboard, Proyek dan ekspor
- [x] DP05.1 Buat tes merah untuk DP Desember dan pelunasan Januari, dua invoice satu proyek, penerimaan batal, invoice draft dan kombinasi USD serta IDR.
- [x] DP05.2 Hitung pemasukan dan klien terbaik dari transaksi aktif menurut Transaction.date. Jumlahkan sisa invoice terbuka untuk piutang saat ini. Pertahankan pemisahan transaksi manual dan pengecualian draft. Cegah perkalian total saat join banyak penerimaan.
- [x] DP05.3 Tampilkan nilai kontrak, nilai tertagih, penerimaan, sisa piutang dan bagian belum ditagih secara terpisah. Jika invoice melebihi kontrak, tampilkan selisih untuk ditinjau. Jangan menjumlahkan mata uang berbeda.
- [x] DP05.4 Selaraskan CSV, PDF laporan dan ekspor data. Keluarkan penerimaan batal dari arus kas, pertahankan riwayat pembatalan di ekspor audit. Pastikan cache lokal viewer tidak digunakan oleh aplikasi tulis.
- [x] DP05.5 Jalankan `npx tsx --test --test-concurrency=1 tests/integration/reports.test.ts tests/integration/export.test.ts`. Cocokkan nilai dengan tabel desain. Rekam jumlah query untuk 1 dan 500 invoice agar pertumbuhan jumlah baris tidak menambah query per invoice.
- [x] DP05.6 Commit laporan dan pembacaan saldo.

### DP06 · Pencatatan DP dan pelunasan dari aplikasi
- [x] DP06.1 Tulis E2E merah untuk membuka proyek, memilih invoice, memasukkan Rp500.000 dan melihat sisa Rp1.500.000. Sertakan kasus proyek tanpa invoice dan proyek dengan dua invoice.
- [x] DP06.2 Tambahkan Catat pembayaran, nominal, tanggal WIB, catatan dan pratinjau sisa. Arahkan proyek tanpa invoice ke pembuatan invoice dengan proyek dan klien terisi. Jangan menyimpan transaksi sebelum konfirmasi.
- [x] DP06.3 Ubah tombol lunas di Dashboard dan Invoice menjadi Lunasi sisa. Kunci tombol saat menyimpan. Setelah 409, muat ulang saldo dan minta konfirmasi ulang. Jangan mengulang otomatis nominal berbeda.
- [x] DP06.4 Tampilkan badge pembayaran dan keterlambatan secara independen. Tampilkan riwayat termasuk alasan pembatalan. Dari Finance arahkan koreksi ke invoice terkait. Refresh data setelah pembayaran atau pembatalan berhasil.
- [x] DP06.5 Jalankan `npx playwright test tests/e2e/invoice-payments.spec.ts tests/e2e/lifecycle.spec.ts --workers=1` pada build uji terbaru. Uji keyboard, Escape, pemulihan fokus, tampilan 390 dan 1440 px, tema terang dan gelap. Jalur pelunasan sekaligus tetap menghasilkan satu pemasukan.
- [x] DP06.6 Commit UI dan tes alur pengguna.

### DP07 · Invoice PDF, email dan pengingat
- [x] DP07.1 Tulis tes merah untuk PDF setelah DP, pengingat yang mengantre sebelum DP, pelunasan sebelum pengiriman dan retry pekerja setelah timeout.
- [x] DP07.2 Pertahankan nomor, rincian item, pajak, diskon dan total asli. Cantumkan pembayaran diterima beserta tanggal dan sisa yang harus dibayar. Gunakan data yang sama di pratinjau, PDF dan email.
- [x] DP07.3 Muat ulang saldo sebelum pengiriman, buat ulang konten yang kedaluwarsa dan batalkan pengingat bila sisa nol. Catat hasil tanpa isi sensitif. Pertahankan perlindungan pengiriman ganda.
- [x] DP07.4 Jalankan `npx tsx --test --test-concurrency=1 tests/invoice-document.test.ts tests/integration/invoice-mail.test.ts tests/integration/delivery.test.ts` dengan provider tiruan. Harapkan sisa Rp1.500.000 setelah DP dan nol pengingat setelah lunas.
- [x] DP07.5 Commit dokumen dan pengingat.

### DP08 · Regresi dan rekonsiliasi menyeluruh
- [x] DP08.1 Tambahkan skenario DP Rp500.000, cicilan Rp750.000 dan pelunasan Rp750.000. Batalkan satu cicilan dan catat koreksi. Uji riwayat setelah reload dan setelah login ulang.
- [x] DP08.2 Jalankan `npm run typecheck`, `npm run lint`, `npm test` dan `npm run test:integration`. Pastikan tidak ada error baru dan tes finansial lulus.
- [x] DP08.3 Jalankan `npm run build` lalu `npm run test:e2e -- --workers=1`. Verifikasi invoice, proyek, Dashboard, Finance dan ekspor menunjukkan saldo konsisten di tiap tahap.
- [x] DP08.4 Jalankan `npx playwright test -c tests/performance/playwright.config.ts`. Pertahankan ambang dashboard p95 di bawah 2.000 ms pada fixture 500 proyek dan 500 invoice. Bandingkan waktu laporan sebelum dan sesudah pada fixture yang sama.
- [x] DP08.5 Jalankan audit DP02 pada fixture akhir. Harapkan nol selisih dan nol penerimaan yatim. Simpan hasil dan commit bukti pengujian.

### DP09 · Persiapan rilis dan pemulihan
- [x] DP09.1 Latih pemulihan dump sintetis ke target kosong terisolasi. Simulasikan aplikasi lama yang masih menulis dan pastikan migrasi ditunda sebelum indeks unik dicabut. Pastikan penulisan diblokir selama pergantian versi.
- [x] DP09.2 Susun daftar transaksi manual yang mungkin mewakili DP. Minta pemilik mencocokkan bukti sebelum migrasi. Untuk transaksi yang terverifikasi, hubungkan baris lama secara atomik dengan audit, tanpa membuat pemasukan kedua. Transaksi yang belum terverifikasi tetap terpisah.
- [x] DP09.3 Latih rollback sebelum pembayaran bertahap pertama dan pemulihan setelahnya. Setelah ada beberapa penerimaan, hentikan penulis, simpan salinan terbaru dan perbaiki maju. Jangan mengaktifkan kembali penulis satu transaksi atau memulihkan dump lama di atas pembayaran baru.
- [x] DP09.4 Commit runbook, hasil latihan dan daftar gerbang yang belum terpenuhi. Minta tinjauan akhir atas seluruh perubahan.
- [ ] DP09.5 Hanya setelah izin rilis terpisah, cocokkan skema target, buat backup baru, uji restore, jalankan staging tanpa email eksternal dan bandingkan hasil audit. Hentikan bila ada selisih yang belum dijelaskan.
- [ ] DP09.6 Saat jendela rilis disetujui, hentikan penulis lama dan pekerja email, migrasikan melalui job terlindungi, deploy SHA teruji dan verifikasi saldo sebelum membuka penulisan. Pantau satu siklus pengingat dan rekonsiliasi ulang. Jangan membuat transaksi uji pada produksi.

### Ringkasan Eksekusi DP & Pelunasan Invoice (16 Desember 2026 WIB)
- **DP01** (`102f34f`) — Aturan saldo minor-unit & `parseReceivedOn` WIB (`tests/invoice-balance.test.ts` 4/4 lulus).
- **DP02** (`94a32cd`) — Migrasi `202612160003_invoice_receipts` (1:N receipts, `paymentKey`, `voidedAt`, `voidReason`, FK `ON DELETE RESTRICT`, `scripts/audit-invoice-payments.ts`, `tests/integration/migrations.test.ts` 3/3 lulus).
- **DP03 & DP04** (`977ccc8`) — `recordPayment`, `voidPayment`, `GET/POST /api/invoices/[id]/payments`, `POST /api/invoices/[id]/payments/[paymentId]/void`, proteksi riwayat (`tests/integration/payment.test.ts` lulus).
- **DP05** (`ceac20a`) — `getInvoiceBalances` batch, penyelarasan Finance/Dashboard/Projects/Export (`reports.test.ts` & `export.test.ts` lulus).
- **DP06 & DP08** (`44fa56c`) — `InvoicePaymentModal.tsx`, `PaymentHistory.tsx`, badge `Dibayar sebagian` & `Terlambat`, `Lunasi sisa` di Dashboard/Invoice, E2E `invoice-payments.spec.ts` + `lifecycle.spec.ts` lulus.
- **DP07** (`ca14c74`) — PDF, email, dan pengingat mencantumkan pembayaran masuk & sisa aktual (`tests/invoice-document.test.ts` lulus).
- **DP09.1–DP09.4** (`ca3b70e`) — Runbook transisi skema DP, audit DP manual, dan strategi rollback vs fix-forward di `documents/Release-Runbook.md`.
- **Verifikasi Penuh (`ca3b70e` pada PostgreSQL terisolasi `127.0.0.1:55784/fh_test`):** `typecheck` (0 error), `lint` (0 error), `npm test` (18/18), `npm run test:integration` (19/19), `npm run build` (31/31), `npm run test:e2e -- --workers=1` (8/8), perf 500×500 (median 80ms, p95 121ms), audit DP baca-saja (0 temuan).
- **Tersisa (DP09.5–DP09.6):** Eksekusi staging & rilis production menunggu persetujuan pemilik.
