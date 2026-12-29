# Pengingat Telegram dan filter periode Keuangan

Disetujui pemilik pada 29 Desember 2026.

## Tujuan

- Kuota GitHub Actions pemilik habis, jadi tidak ada lagi yang bergantung padanya.
- Pemilik mendapat pengingat di grup Telegram OPS Monitor, lalu menghubungi klien sendiri lewat WhatsApp.
- Laporan bulan lalu dan tahun lalu bisa dibuka. Mulai 1 Januari 2027, laporan 2026 tidak bisa dipilih dengan filter lama.

Bukan tujuan: bot dua arah, tombol di Telegram, dan perubahan kode di `cf_dashboard-26`.

## Keputusan pemilik

- Nama di Telegram: **Arvello Hub**. Nama klien dan nominal ditampilkan, karena hanya pemilik yang ada di grup.
- Opsi A: pengingat hanya ke Telegram, tidak lagi ke email klien.
- Semua workflow GitHub dihapus.
- Filter: Bulan lalu, 3 bulan terakhir, Tahun lalu, tanggal sendiri, dan perbandingan dengan periode sebelumnya.

## Pilihan cara

| Cara | Untung dan rugi |
|---|---|
| **Lewat `ops_notify` milik OPS Monitor (dipilih)** | Topik, antrean, dan kirim ulang sudah ada. Hub hanya memegang token pelapor, bukan token bot. Bergantung pada pengawas OPS Monitor. |
| Hub mengirim langsung ke Telegram | Tidak bergantung pada proyek lain, tetapi token bot harus disalin ke hub dan topik diurus sendiri. |

| Penjadwal | Untung dan rugi |
|---|---|
| **`pg_cron` di Supabase hub (dipilih)** | Sudah tersedia dan polanya sama dengan OPS Monitor. |
| Vercel Cron | Paket gratis hanya sekali sehari, jadi pengiriman yang gagal menunggu besok. |

## Telegram

- Jadwal tiap jam pukul 08.05 sampai 21.05 WIB. Setiap peristiwa punya id tetap, dan OPS Monitor menolak id yang sama, jadi pesan tidak dobel dan kegagalan dicoba lagi satu jam kemudian.
- **Invoice:** H-3, hari H, H+3, lalu setiap 7 hari selama belum lunas (keputusan pembuat: tanpa ini, invoice yang lewat 3 hari tidak pernah diingatkan lagi).
- **Domain:** satu pesan ringkas, dengan ambang 30, 14, 7, dan 3 hari seperti sekarang. Email ringkasan domain dihapus.
- Isi: judul, klien, pekerjaan, sisa tagihan, jatuh tempo, dan tautan ke invoice di hub, tempat tombol WhatsApp berada.
- Kalau env belum dipasang, job tetap menandai invoice lewat tempo dan melaporkan bahwa Telegram belum terhubung. Domain tidak ditandai sudah diingatkan.

## Email invoice

- Email dikirim saat tombol ditekan, dan hasilnya langsung tampil.
- Kalau penyedia email sedang gagal, pesan tetap di antrean. `pg_cron` memeriksa antrean tiap 5 menit dan hanya memanggil aplikasi kalau ada yang menunggu.

## Filter Keuangan

- Pilihan: Bulan ini, Bulan lalu, 3 bulan terakhir, Tahun ini, Tahun lalu, Semua waktu, Pilih tanggal.
- Pilih tanggal memakai dua isian tanggal WIB, keduanya ikut dihitung. Rentang yang tidak sah tidak dipakai dan pesannya muncul di samping isian.
- Perbandingan memakai selisih nominal, bukan persen, karena angka bersih bisa nol atau minus. Periode yang masih berjalan dibandingkan dengan jumlah hari yang sama, misalnya 1 sampai 29 Des dengan 1 sampai 29 Nov.
- Grafik menampilkan bulan di dalam periode, minimal 6 bulan sebagai konteks dan maksimal 12.
- PDF dan CSV mengikuti periode.

## Yang ditinggalkan GitHub Actions

- CI, migrasi rilis, dan tiga jadwal dihapus. Tes dan migrasi dijalankan dari komputer pemilik.
- Pengaman `migrate:deploy` tetap menolak database non-lokal. Migrasi production tetap butuh izin pemilik setiap kali.

## Rilis

Urutannya: aplikasi, env `OPS_NOTIFY_*` di Vercel, pelapor "Arvello Hub" di database OPS Monitor (satu baris), jadwal di Supabase hub, lalu satu pesan tes.
