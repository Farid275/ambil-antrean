# Ambil Antrean

Antrean online untuk klinik, barbershop, atau bazar. Pengunjung scan QR, mengambil nomor tanpa akun, lalu memantau gilirannya dari HP. Pemilik memanggil dari laptop, dan layar TV di ruang tunggu ikut menampilkan serta menyuarakan nomornya.

![Layar TV menampilkan nomor yang sedang dipanggil](docs/tv.png)

| Pemilik | Pengunjung |
| --- | --- |
| ![Panel panggil dengan dua loket dan daftar yang menunggu](docs/panel.png) | ![Layar HP saat menunggu dan saat dipanggil](docs/hp.png) |

**Status:** masih dikerjakan dan belum tayang. Yang sudah jalan: ambil nomor, panel panggil, pembaruan langsung, dan layar TV. Berikutnya: login Google, pengaturan, poster QR, dan halaman depan.

## Menjalankan

Butuh Node 24 atau lebih baru dan Google Chrome (untuk uji alur). Tidak perlu akun Supabase: di laptop, aplikasi memakai PostgreSQL sementara dan tiruan kecil Supabase. Datanya hilang saat dimatikan.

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
