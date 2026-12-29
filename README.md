# Ambil Antrean

**[Coba di ambil-antrean.vercel.app](https://ambil-antrean.vercel.app)**

Antrean online untuk klinik, barbershop, atau bazar. Pengunjung scan QR, mengambil nomor tanpa akun, lalu memantau gilirannya dari HP. Pemilik memanggil dari laptop, dan layar TV di ruang tunggu ikut menampilkan serta menyuarakan nomornya.

![Layar TV menampilkan nomor yang sedang dipanggil](docs/tv.png)

| Pemilik | Pengunjung |
| --- | --- |
| ![Panel panggil dengan dua loket dan daftar yang menunggu](docs/panel.png) | ![Layar HP saat menunggu dan saat dipanggil](docs/hp.png) |

![Halaman depan dengan contoh antrean di HP, panel, dan TV](docs/depan.png)

**Status:** sudah tayang dan bisa dicoba tanpa akun. Antrean percobaan dihapus setelah 24 jam. Berikutnya: login Google, supaya pemilik bisa menyimpan antreannya.

## Menjalankan

Butuh Node 26 dan Google Chrome (untuk uji alur). Tidak perlu akun Supabase: di laptop, aplikasi memakai PostgreSQL sementara dan tiruan kecil Supabase. Datanya hilang saat dimatikan.

```bash
npm install
npm run dev
```

Buka http://localhost:5178.

| Perintah | Kegunaan |
| --- | --- |
| `npm test` | uji database, siaran, dan logika di PostgreSQL sungguhan |
| `npm run build && npm run test:e2e` | uji seluruh alur di Chrome, termasuk aksesibilitas |
| `npm run typecheck` | cek tipe |

### Dengan Supabase asli

Salin `.env.example` ke `.env.supabase` dan isi kuncinya. Berkas itu tidak ikut ke Git.

| Perintah | Kegunaan |
| --- | --- |
| `npm run -s supabase:sql` | menulis semua migrasi jadi satu, untuk ditempel di SQL Editor |
| `npm run supabase:check` | memeriksa kunci, hak akses, dan pengaturan proyek |
| `npm run supabase:dev` | menjalankan aplikasi dengan data asli |
| `BASE_URL=https://ambil-antrean.vercel.app npm run test:e2e` | uji seluruh alur di situs yang sudah tayang, dengan batas akun yang sama |
| `TARGET=supabase npm run test:e2e` | uji seluruh alur di sana (membuat sekitar 20 akun percobaan, batasnya 30 per jam) |

## Cara kerjanya

```
HP pengunjung ──┐                          ┌── fungsi PostgreSQL (satu transaksi per perubahan)
Panel pemilik ──┼── server Next.js ────────┤
Layar TV ───────┘                          └── siaran Realtime ──> semua layar
```

- **Tidak ada nomor ganda.** Setiap perubahan mengunci baris sesi antrean lebih dulu. Diuji dengan 50 orang yang mengambil nomor bersamaan.
- **Sinyal putus tidak membuat nomor hilang.** Browser membuat token sebelum mengirim, jadi permintaan yang diulang mendapat nomor yang sama.
- **Layar tidak pernah mundur.** Setiap siaran membawa nomor versi, dan data lama yang datang terlambat diabaikan. Kalau siaran putus, layar mengecek berkala.

## Keamanan

- Tabel tidak bisa ditulis langsung oleh siapa pun. Semua perubahan lewat fungsi database yang memeriksa kepemilikan.
- Database hanya menyimpan hash token pengunjung. Siaran tidak memuat nama atau token.
- Browser hanya boleh menerima siaran, tidak boleh mengirim.
- Sesi pemilik memakai cookie `httpOnly`, dan halaman memakai Content Security Policy dengan nonce.

Alasan di balik keputusannya ada di [docs/rancangan.md](docs/rancangan.md).

## Teknologi

Next.js, TypeScript, PostgreSQL dan Realtime (Supabase), Vitest, serta Playwright.
