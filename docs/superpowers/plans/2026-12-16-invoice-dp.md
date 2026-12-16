# DP, cicilan dan pelunasan invoice — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal** — Setiap pembayaran masuk Finance satu kali pada tanggal penerimaan dan langsung mengurangi sisa invoice.

**Architecture** — Usulan satu invoice dengan beberapa Transaction INCOME. Service pembayaran mengunci invoice, memeriksa saldo, mencatat transaksi dan memperbarui status secara atomik. Dashboard, laporan, PDF dan pengingat memakai perhitungan saldo yang sama.

**Tech Stack** — Next.js 16.3.7 App Router, TypeScript, Prisma 6, PostgreSQL, Zod, node:test, Playwright.

**Spec** — [Desain dan contoh penerimaan](../specs/2026-12-16-invoice-dp-design.md). Draf 16 Desember 2026, basis kode `076922e`. Pemilik menyetujui waktu pencatatan DP. Tinjau usulan satu invoice sebelum eksekusi.

## Global Constraints

- Gunakan branch aplikasi utama. Viewer localhost baca saja memakai skema berbeda. Jangan menjalankan kode baru pada koneksi viewer.
- Baca AGENTS.md dan panduan Next.js lokal yang relevan. Pertahankan warna biru dan perilaku sidebar. Pisahkan perubahan kerja yang sudah ada.
- Gunakan checkout terisolasi tanpa kredensial produksi. Pastikan DATABASE_URL dan DIRECT_URL identik serta menuju 127.0.0.1:55784/fh_test. Jalankan penjaga tests/helpers/database.ts sebelum operasi DB uji. Gunakan data sintetis dan penyedia email tiruan.
- Satu penerimaan aktif menghasilkan satu baris INCOME. Hitung dalam satuan terkecil, IDR 0 desimal dan USD 2 desimal. Pisahkan mata uang dan gunakan Asia/Jakarta untuk tanggal laporan.
- Setiap langkah yang lulus mendapat bukti perintah, hasil dan SHA pada [Checkpoint](../../../documents/Checkpoint.md) serta [Handoff](../../../documents/Handoff.md). Tinjau tiap tugas sebelum lanjut. Jangan mencatat rahasia atau data klien.
- Semua perubahan skema diuji lokal dahulu. Migrasi produksi, pengiriman email nyata dan deployment berada di luar otorisasi dokumen ini.

## Review Focus

1. Dua permintaan pelunasan bersamaan tidak boleh melampaui saldo. Uji DP03.
2. DP Desember dan pelunasan Januari harus masuk periode WIB masing-masing. Uji DP05.
3. Pembatalan penerimaan dan penghapusan induk tidak boleh menghilangkan riwayat. Uji DP04.
4. Email dalam antrean dapat memuat nominal lama saat DP masuk. Uji DP07.
5. Invoice lama yang sudah lunas dan pemasukan manual tidak boleh dicatat dua kali saat upgrade. Uji DP02 dan DP09.

## Kontrak data dan cakupan

| Nama | Definisi |
|---|---|
| totalMinor | Total final invoice setelah pajak dan diskon dalam satuan terkecil |
| paidMinor | Jumlah INCOME yang terkait invoice dan tidak dibatalkan |
| remainingMinor | totalMinor dikurangi paidMinor. Saldo negatif menggagalkan operasi |
| paymentState | UNPAID, PARTIAL atau PAID, dihitung dari saldo. DRAFT tidak menerima pembayaran |
| overdue | Sisa positif dan tanggal jatuh tempo sudah lewat menurut WIB untuk invoice aktif |
| paidAt | Tanggal penerimaan aktif terakhir saat sisa nol. Selain itu null |
| receivedOn | YYYY-MM-DD menurut WIB, disimpan di Transaction.date sebagai instan UTC yang mewakili awal hari WIB |

Pertahankan InvoiceStatus lama untuk alur dokumen. Jangan menyimpan PARTIAL sebagai enum kedua. Untuk nilai nol, pertahankan invoice lama dalam laporan audit dan tolak penerimaan baru. Pembayaran pertama yang kurang dari total diberi label DP, pembayaran berikutnya cicilan, pembayaran yang menutup saldo pelunasan. Gunakan urutan tanggal lalu waktu pencatatan dan ID untuk seri. Satu invoice tetap boleh dilunasi sekaligus.

Urutan kerja DP01 → DP02 → DP03 → DP04 → DP05 → DP06 → DP07 → DP08 → DP09. Semua jalur tulis baru harus tetap nonaktif sampai seluruh pembaca dan perlindungan data siap. Perubahan parsial hanya boleh dijalankan di lingkungan uji.

### DP01 · Aturan saldo dan tanggal

**Berkas** — Buat `lib/services/invoice/balance.ts` dan `tests/invoice-balance.test.ts`. Gunakan konversi di `lib/services/finance/reportExport.ts`.

**Kontrak** — `calculateBalance(totalMinor: number, paidMinor: number): Balance` menghasilkan tiga nominal dan paymentState di atas. `parseReceivedOn(day: string, now: Date): Date` memvalidasi tanggal WIB.

- [ ] DP01.1 Tulis tes saldo Rp2.000.000 → terima Rp500.000 → Rp1.500.000 tersisa → terima Rp1.500.000 → nol. Tambahkan USD 10,01 dibayar 3,33 dan 6,68.
- [ ] DP01.2 Jalankan `npx tsx --test tests/invoice-balance.test.ts`. Pastikan gagal karena fungsi belum tersedia.
- [ ] DP01.3 Implementasikan fungsi murni dan validasi integer aman. Tolak nominal negatif, kelebihan bayar, pecahan IDR, sub-sen USD, tanggal mustahil dan tanggal masa depan. Jangan membulatkan input tidak valid.
- [ ] DP01.4 Uji 1 Januari 2027 WIB menjadi 31 Desember 2026 pukul 17.00 UTC. Jalankan ulang tes dan pastikan semua lulus.
- [ ] DP01.5 Commit terpisah untuk aturan saldo dan tanggal.

### DP02 · Migrasi relasi dan pemeriksaan data lama

**Berkas** — Ubah `prisma/schema.prisma`, `tests/integration/migrations.test.ts`. Buat `prisma/migrations/202612160001_invoice_receipts/migration.sql` dan `scripts/audit-invoice-payments.ts`.

**Kontrak** — Invoice.transactions menjadi Transaction[]. Transaction.invoiceId tetap nullable untuk transaksi manual. Tambahkan paymentKey unik nullable, voidedAt, voidReason dan paymentNote nullable. Pertahankan ID, currency, date, amount dan invoiceId.

- [ ] DP02.1 Buat fixture invoice lunas dengan transaksi asli, invoice belum dibayar, transaksi manual, invoice tanpa pasangan dan pasangan salah mata uang. Pastikan tes gagal ketika mencoba dua penerimaan pada skema lama.
- [ ] DP02.2 Buat audit baca saja. Kelompokkan anomali total, tanggal, status, mata uang, transaksi ganda dan transaksi manual yang diduga DP. Hentikan migrasi data ambigu. Jangan menghubungkan nominal yang mirip secara otomatis.
- [ ] DP02.3 Ganti indeks unik invoiceId dengan indeks (invoiceId, voidedAt, date). Ganti FK terkait menjadi ON DELETE RESTRICT. Tambahkan constraint untuk baris penerimaan baru dengan amount positif, type INCOME dan alasan wajib bila dibatalkan.
- [ ] DP02.4 Isi paymentKey baris historis yang valid dengan awalan legacy dan ID transaksi. Jangan membuat INCOME baru. Pertahankan paidAt dan tanggal asli. Inventarisasi pemanggil findUnique dan upsert berbasis invoiceId untuk DP03.
- [ ] DP02.5 Jalankan `npx prisma validate`, `npx prisma generate` dan `npx tsx --test tests/integration/migrations.test.ts`. Uji dua kali deploy pada skema kosong dan lama. Cocokkan ID, jumlah baris, total per mata uang dan tanggal sebelum serta sesudah. Perbarui uji migrasi untuk menolak fixture ambigu.
- [ ] DP02.6 Commit skema dan audit bersama adaptasi pemanggil yang dibutuhkan agar typecheck tetap lulus. Jangan menerbitkan skema ini dengan penulis lama.

### DP03 · Penerimaan atomik dan API

**Berkas** — Ubah `lib/services/invoice/payment.ts`, `lib/services/invoice/response.ts`, `app/api/invoices/route.ts`, `app/api/invoices/[id]/route.ts`, `tests/integration/payment.test.ts`. Buat `app/api/invoices/[id]/payments/route.ts`.

**Kontrak** — `recordPayment(invoiceId: string, input: { amountMinor: number, receivedOn: string, paymentKey: string, note?: string }): Promise<PaymentResult>`. POST menerima badan yang sama. Hasil berisi paymentId, currency, balance, paidAt dan replayed. GET mengembalikan riwayat dan saldo. Mata uang berasal dari invoice terkunci.

- [ ] DP03.1 Tulis tes POST DP dan pelunasan. Pastikan tes gagal dengan layanan lama. Verifikasi tanpa sesi ditolak, input invalid 400, invoice hilang 404, konflik saldo 409.
- [ ] DP03.2 Gunakan requireSession dan Zod. Validasi UUID untuk paymentKey, nominal integer positif, tanggal WIB dan catatan maksimal 500 karakter. Abaikan nominal saldo dari browser dengan menolak field tambahan.
- [ ] DP03.3 Gunakan atomic dan lockInvoice dengan SELECT FOR UPDATE. Cek paymentKey sebelum cek status lunas. Pengulangan identik mengembalikan penerimaan sebelumnya tanpa penambahan. Kunci sama dengan invoice atau isi berbeda menghasilkan 409.
- [ ] DP03.4 Hitung saldo aktif di dalam transaksi, tolak draft atau kelebihan, buat tepat satu INCOME bertanggal penerimaan, lalu perbarui status dan paidAt. Kegagalan di tengah membatalkan semuanya.
- [ ] DP03.5 Ganti syncIncome yang menghapus atau menimpa transaksi. Pembuatan invoice langsung lunas harus memakai fungsi internal yang sama dalam transaksi pembuatan. Tolak PATCH PAID lama yang melewati konfirmasi nominal dan tanggal. Alihkan semua tombol terkait pada DP06.
- [ ] DP03.6 Jalankan `npx tsx --test tests/integration/payment.test.ts`. Dua POST bersamaan dengan kunci sama menghasilkan satu transaksi. Dua kunci berbeda yang sama-sama meminta sisa penuh menghasilkan satu sukses dan satu konflik. Uji juga kegagalan setelah insert dan retry setelah timeout.
- [ ] DP03.7 Commit service dan route pembayaran.

### DP04 · Koreksi dan perlindungan riwayat

**Berkas** — Buat `app/api/invoices/[id]/payments/[paymentId]/void/route.ts`. Ubah `lib/services/invoice/payment.ts`, `lib/services/finance/transactions.ts`, `app/api/finance/transactions/route.ts`, `app/api/projects/[id]/route.ts`, `app/api/clients/[id]/route.ts`, `tests/integration/payment.test.ts`.

**Kontrak** — `voidPayment(invoiceId: string, paymentId: string, reason: string): Promise<PaymentResult>`. POST membutuhkan sesi dan alasan nonkosong. Koreksi membatalkan catatan salah input. Refund uang nyata memerlukan alur terpisah.

- [ ] DP04.1 Buat tes merah untuk pembatalan pelunasan, pembatalan dua kali, ID milik invoice lain, edit transaksi di Finance dan hapus induk.
- [ ] DP04.2 Kunci invoice dan periksa kepemilikan pembayaran. Catat voidedAt serta voidReason, hitung ulang saldo dan paidAt. Buka kembali sebagai UNPAID atau OVERDUE sesuai jatuh tempo. Retry tidak mengubah alasan pertama.
- [ ] DP04.3 Tolak perubahan manual nominal, mata uang dan penghapusan transaksi terkait. Tolak penghapusan invoice, proyek atau klien yang menyimpan riwayat aktif maupun batal dengan 409. Cegah perubahan status yang menghapus pembayaran.
- [ ] DP04.4 Jalankan `npx tsx --test tests/integration/payment.test.ts`. Pembatalan Rp1.500.000 menyisakan DP Rp500.000. Transaksi manual yang tidak terkait tetap bisa diedit.
- [ ] DP04.5 Commit perlindungan dan koreksi.

### DP05 · Finance, Dashboard, Proyek dan ekspor

**Berkas** — Ubah `lib/services/finance/reports.ts`, `lib/services/finance/transactions.ts`, `lib/services/export/serialize.ts`, `app/api/dashboard/route.ts`, `app/api/projects/route.ts`, `app/api/finance/route.ts`, `tests/integration/reports.test.ts`, `tests/integration/export.test.ts`.

**Kontrak** — `getInvoiceBalances(ids: string[]): Promise<Map<string, Balance>>` di adapter DB `lib/services/invoice/balanceQuery.ts`. Agregasikan per invoice dan mata uang tanpa query per baris. Konversi ke nominal tampilan hanya di tepi API.

- [ ] DP05.1 Buat tes merah untuk DP Desember dan pelunasan Januari, dua invoice satu proyek, penerimaan batal, invoice draft dan kombinasi USD serta IDR.
- [ ] DP05.2 Hitung pemasukan dan klien terbaik dari transaksi aktif menurut Transaction.date. Jumlahkan sisa invoice terbuka untuk piutang saat ini. Pertahankan pemisahan transaksi manual dan pengecualian draft. Cegah perkalian total saat join banyak penerimaan.
- [ ] DP05.3 Tampilkan nilai kontrak, nilai tertagih, penerimaan, sisa piutang dan bagian belum ditagih secara terpisah. Jika invoice melebihi kontrak, tampilkan selisih untuk ditinjau. Jangan menjumlahkan mata uang berbeda.
- [ ] DP05.4 Selaraskan CSV, PDF laporan dan ekspor data. Keluarkan penerimaan batal dari arus kas, pertahankan riwayat pembatalan di ekspor audit. Pastikan cache lokal viewer tidak digunakan oleh aplikasi tulis.
- [ ] DP05.5 Jalankan `npx tsx --test --test-concurrency=1 tests/integration/reports.test.ts tests/integration/export.test.ts`. Cocokkan nilai dengan tabel desain. Rekam jumlah query untuk 1 dan 500 invoice agar pertumbuhan jumlah baris tidak menambah query per invoice.
- [ ] DP05.6 Commit laporan dan pembacaan saldo.

### DP06 · Pencatatan DP dan pelunasan dari aplikasi

**Berkas** — Buat `components/modules/InvoicePaymentModal.tsx`, `components/modules/PaymentHistory.tsx`, `tests/e2e/invoice-payments.spec.ts`. Ubah `app/(dashboard)/invoices/page.tsx`, `app/(dashboard)/projects/page.tsx`, `app/(dashboard)/page.tsx`, `components/modules/TransactionList.tsx`, `types/status.ts`, `lib/db/store.ts` dan `tests/e2e/lifecycle.spec.ts`.

**Kontrak** — Modal menerima invoiceId, currency, balance dan onSaved. Kirim input DP03. Gunakan paymentKey yang sama selama retry satu aksi. Setelah sukses muat ulang saldo, riwayat dan halaman terkait.

- [ ] DP06.1 Tulis E2E merah untuk membuka proyek, memilih invoice, memasukkan Rp500.000 dan melihat sisa Rp1.500.000. Sertakan kasus proyek tanpa invoice dan proyek dengan dua invoice.
- [ ] DP06.2 Tambahkan Catat pembayaran, nominal, tanggal WIB, catatan dan pratinjau sisa. Arahkan proyek tanpa invoice ke pembuatan invoice dengan proyek dan klien terisi. Jangan menyimpan transaksi sebelum konfirmasi.
- [ ] DP06.3 Ubah tombol lunas di Dashboard dan Invoice menjadi Lunasi sisa. Kunci tombol saat menyimpan. Setelah 409, muat ulang saldo dan minta konfirmasi ulang. Jangan mengulang otomatis nominal berbeda.
- [ ] DP06.4 Tampilkan badge pembayaran dan keterlambatan secara independen. Tampilkan riwayat termasuk alasan pembatalan. Dari Finance arahkan koreksi ke invoice terkait. Refresh data setelah pembayaran atau pembatalan berhasil.
- [ ] DP06.5 Jalankan `npx playwright test tests/e2e/invoice-payments.spec.ts tests/e2e/lifecycle.spec.ts --workers=1` pada build uji terbaru. Uji keyboard, Escape, pemulihan fokus, tampilan 390 dan 1440 px, tema terang dan gelap. Jalur pelunasan sekaligus tetap menghasilkan satu pemasukan.
- [ ] DP06.6 Commit UI dan tes alur pengguna.

### DP07 · Invoice PDF, email dan pengingat

**Berkas** — Ubah `lib/services/invoice/pdf.ts`, `lib/services/invoice/mail.ts`, `lib/services/email/delivery.ts`, `components/modules/SendInvoiceEmailModal.tsx`, `tests/integration/invoice-mail.test.ts`, `tests/integration/delivery.test.ts`. Buat `tests/invoice-document.test.ts`.

**Kontrak** — `invoicePaymentSummary(balance: Balance, currency: string)` menghasilkan total, diterima dan sisa terformat. Pekerja pengiriman membaca saldo aktif lagi sebelum mengirim. Kunci deduplikasi pengingat mempertahankan identitas invoice, periode dan jenis pengingat.

- [ ] DP07.1 Tulis tes merah untuk PDF setelah DP, pengingat yang mengantre sebelum DP, pelunasan sebelum pengiriman dan retry pekerja setelah timeout.
- [ ] DP07.2 Pertahankan nomor, rincian item, pajak, diskon dan total asli. Cantumkan pembayaran diterima beserta tanggal dan sisa yang harus dibayar. Gunakan data yang sama di pratinjau, PDF dan email.
- [ ] DP07.3 Muat ulang saldo sebelum pengiriman, buat ulang konten yang kedaluwarsa dan batalkan pengingat bila sisa nol. Catat hasil tanpa isi sensitif. Pertahankan perlindungan pengiriman ganda.
- [ ] DP07.4 Jalankan `npx tsx --test --test-concurrency=1 tests/invoice-document.test.ts tests/integration/invoice-mail.test.ts tests/integration/delivery.test.ts` dengan provider tiruan. Harapkan sisa Rp1.500.000 setelah DP dan nol pengingat setelah lunas.
- [ ] DP07.5 Commit dokumen dan pengingat.

### DP08 · Regresi dan rekonsiliasi menyeluruh

**Berkas** — Ubah `tests/e2e/invoice-payments.spec.ts`, `tests/e2e/responsive.spec.ts`, `tests/performance/dashboard.spec.ts`. Catat bukti di `documents/Checkpoint.md` dan `documents/Handoff.md`.

**Kontrak** — Untuk setiap invoice, jumlah transaksi aktif sama dengan total dikurangi sisa. Penerimaan dan pemasukan Finance harus memiliki identitas yang sama. Seluruh perbandingan dilakukan per mata uang.

- [ ] DP08.1 Tambahkan skenario DP Rp500.000, cicilan Rp750.000 dan pelunasan Rp750.000. Batalkan satu cicilan dan catat koreksi. Uji riwayat setelah reload dan setelah login ulang.
- [ ] DP08.2 Jalankan `npm run typecheck`, `npm run lint`, `npm test` dan `npm run test:integration`. Pastikan tidak ada error baru dan tes finansial lulus.
- [ ] DP08.3 Jalankan `npm run build` lalu `npm run test:e2e -- --workers=1`. Verifikasi invoice, proyek, Dashboard, Finance dan ekspor menunjukkan saldo konsisten di tiap tahap.
- [ ] DP08.4 Jalankan `npx playwright test -c tests/performance/playwright.config.ts`. Pertahankan ambang dashboard p95 di bawah 2.000 ms pada fixture 500 proyek dan 500 invoice. Bandingkan waktu laporan sebelum dan sesudah pada fixture yang sama.
- [ ] DP08.5 Jalankan audit DP02 pada fixture akhir. Harapkan nol selisih dan nol penerimaan yatim. Simpan hasil dan commit bukti pengujian.

### DP09 · Persiapan rilis dan pemulihan

**Berkas** — Ubah `documents/Release-Runbook.md`, `documents/Recovery.md`, `documents/Checkpoint.md`, `documents/Handoff.md`. Gunakan `scripts/audit-invoice-payments.ts` dan alur persetujuan `.github/workflows/release.yml`.

**Kontrak** — Setiap gerbang memiliki bukti, penanggung jawab, SHA dan keputusan lanjut atau berhenti. Pisahkan latihan lokal dari tindakan eksternal.

- [ ] DP09.1 Latih pemulihan dump sintetis ke target kosong terisolasi. Simulasikan aplikasi lama yang masih menulis dan pastikan migrasi ditunda sebelum indeks unik dicabut. Pastikan penulisan diblokir selama pergantian versi.
- [ ] DP09.2 Susun daftar transaksi manual yang mungkin mewakili DP. Minta pemilik mencocokkan bukti sebelum migrasi. Untuk transaksi yang terverifikasi, hubungkan baris lama secara atomik dengan audit, tanpa membuat pemasukan kedua. Transaksi yang belum terverifikasi tetap terpisah.
- [ ] DP09.3 Latih rollback sebelum pembayaran bertahap pertama dan pemulihan setelahnya. Setelah ada beberapa penerimaan, hentikan penulis, simpan salinan terbaru dan perbaiki maju. Jangan mengaktifkan kembali penulis satu transaksi atau memulihkan dump lama di atas pembayaran baru.
- [ ] DP09.4 Commit runbook, hasil latihan dan daftar gerbang yang belum terpenuhi. Minta tinjauan akhir atas seluruh perubahan.
- [ ] DP09.5 Hanya setelah izin rilis terpisah, cocokkan skema target, buat backup baru, uji restore, jalankan staging tanpa email eksternal dan bandingkan hasil audit. Hentikan bila ada selisih yang belum dijelaskan.
- [ ] DP09.6 Saat jendela rilis disetujui, hentikan penulis lama dan pekerja email, migrasikan melalui job terlindungi, deploy SHA teruji dan verifikasi saldo sebelum membuka penulisan. Pantau satu siklus pengingat dan rekonsiliasi ulang. Jangan membuat transaksi uji pada produksi.

## Syarat selesai

Semua bukti DP01–DP08 dan latihan DP09.1–DP09.4 harus tersedia untuk menyatakan implementasi lokal selesai. DP09.5–DP09.6 tetap terbuka sampai rilis nyata terverifikasi. Jangan menandai pekerjaan selesai berdasarkan keberadaan rencana.
