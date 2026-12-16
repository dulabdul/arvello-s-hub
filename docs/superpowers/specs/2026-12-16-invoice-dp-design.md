# DP dan pelunasan invoice

16 Desember 2026 · Draf desain untuk ditinjau · [Rencana implementasi](../plans/2026-12-16-invoice-dp.md)

## Keputusan pemilik

Catat setiap penerimaan di Finance pada tanggal uang diterima. Sebelumnya pemilik baru mencatat seluruh nilai saat klien melunasi proyek. Contoh berikut menggunakan satu invoice senilai kontrak dan dua tanggal ilustratif dalam WIB.

| Kejadian | Masuk Finance | Dibayar kumulatif | Sisa invoice | Status pembayaran |
|---|---:|---:|---:|---|
| Invoice Rp2.000.000 terbit | Rp0 | Rp0 | Rp2.000.000 | Belum dibayar |
| 16 Desember 2026, DP | Rp500.000 | Rp500.000 | Rp1.500.000 | Dibayar sebagian |
| 5 Januari 2027, pelunasan | Rp1.500.000 | Rp2.000.000 | Rp0 | Lunas |

Laporan Desember memuat Rp500.000, Januari Rp1.500.000. Nilai kontrak dan total invoice tetap Rp2.000.000. Pelunasan tidak boleh menambahkan pemasukan Rp2.000.000 lagi.

## Pilihan desain

| Pendekatan | Kelebihan | Konsekuensi |
|---|---|---|
| Satu invoice, banyak penerimaan | Satu nomor tagihan, sisa dan riwayat mudah diperiksa | Perlu mengubah relasi transaksi dan jalur pelunasan |
| Invoice tersendiri untuk setiap termin | Cocok jika setiap tahap punya dokumen dan jatuh tempo berbeda | Perlu mengontrol jumlah seluruh invoice terhadap kontrak |
| Pemasukan manual sebelum invoice | Bisa dicatat ketika belum ada tagihan | Harus ada rekonsiliasi agar pelunasan tidak menghitung DP dua kali |

Usulan untuk versi pertama adalah satu invoice dengan banyak penerimaan. Pemilik baru menyetujui waktu pencatatan pemasukan. Pilihan dokumen ini masih perlu ditinjau, terutama bila klien sering transfer sebelum invoice dibuat.

## Alur yang diusulkan

Dari Proyek, pilih invoice yang benar. Bila belum ada, isi dan simpan invoice dahulu. Jangan membuat tagihan otomatis untuk seluruh nilai proyek yang sudah punya beberapa invoice. Dari Invoice, pilih **Catat pembayaran**, isi nominal dan tanggal aktual, lalu periksa sisa sebelum menyimpan. **Lunasi sisa** mengisi nominal tersisa dan tetap meminta konfirmasi.

    INV-001                       Dibayar sebagian
    Total invoice                     Rp2.000.000
    Sudah diterima                      Rp500.000
    Sisa tagihan                      Rp1.500.000
    16 Des 2026    DP                   Rp500.000
    [Catat pembayaran]            [Lunasi sisa]

Proyek menampilkan nilai kontrak, total ditagih, pembayaran masuk dan sisa invoice per mata uang. Bagian kontrak yang belum ditagih terpisah dari piutang. Label terlambat dapat tampil bersama label dibayar sebagian. PDF, email dan pengingat mencantumkan sisa aktual. Koreksi salah input menyimpan riwayat dan alasan. Pengembalian uang nyata, kredit kelebihan bayar, pembayaran lintas mata uang dan penjadwalan termin otomatis berada di luar versi pertama.

## Batas teknis

Gunakan Transaction sebagai sumber tunggal penerimaan. Satu penerimaan aktif menghasilkan satu baris INCOME. Hitung dalam satuan terkecil, IDR 0 desimal dan USD 2 desimal. Pisahkan mata uang dan gunakan Asia/Jakarta untuk tanggal laporan. Pertahankan data lama beserta ID dan tanggal. Jangan mengarang tanggal DP historis. Transaksi manual yang mungkin mewakili DP perlu ditinjau pemilik sebelum dicocokkan.

Target adalah branch aplikasi utama dengan Prisma 6. Viewer localhost memakai skema lama dan akses baca saja. Pengujian memakai PostgreSQL terisolasi dan data sintetis. Aktivasi produksi memerlukan backup baru yang berhasil dipulihkan, pemeriksaan skema aktual, rekonsiliasi dan persetujuan rilis terpisah.
