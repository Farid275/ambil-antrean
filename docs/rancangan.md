# Rancangan Ambil Antrean

Status: database, halaman ambil nomor, panel panggil, siaran langsung, layar TV, pengaturan, poster QR, dan halaman depan selesai dan diuji di laptop dengan tiruan Supabase. Juga sudah diuji di Supabase asli. Sudah tayang di https://ambil-antrean.vercel.app. Diperbarui 29 Desember 2026.

Ambil Antrean membuat tempat usaha apa pun bisa membuka antrean sendiri. Pengunjung scan QR, mengambil nomor tanpa akun, lalu memantau gilirannya dari HP.

## Pengguna

| Siapa | Perangkat | Perlu akun? | Yang dilakukan |
|---|---|---|---|
| Pemilik | Laptop, tablet, atau HP | Ya, masuk dengan Google | Membuat antrean, memanggil nomor |
| Pengunjung | HP | Tidak | Mengambil nomor, memantau giliran |
| Layar TV | TV atau monitor | Tidak | Menampilkan dan menyuarakan panggilan |

## Halaman

| Alamat | Isi |
|---|---|
| `/` | Penjelasan singkat dan contoh antrean yang bergerak di HP, panel, dan TV. Tombol panelnya bisa ditekan. Tombol utama: **Coba buat antrean**. Tombol masuk ditambahkan bersama login Google |
| `/masuk` | Masuk dengan Google |
| `/antrean` | Daftar antrean milik pemilik |
| `/antrean/baru` | Nama tempat, awalan nomor, jumlah loket, perkiraan menit per orang |
| `/antrean/[id]` | Panel panggil |
| `/antrean/[id]/atur` | Ubah data antrean dan loket, hapus antrean |
| `/antrean/[id]/poster` | Poster QR A4 siap cetak |
| `/a/[slug]` | Tujuan QR: jumlah orang yang menunggu dan tombol **Ambil nomor** |
| `/nomor/[token]` | Nomor milik pengunjung, sisa antrean, perkiraan tunggu, tombol batal |
| `/tv/[slug]` | Nomor yang dipanggil, loketnya, dan beberapa nomor berikutnya |

### Tiga layar utama

```
 HP: /nomor/[token]        Panel: /antrean/[id]                TV: /tv/[slug]
+--------------------+    +------------------------------+    +---------------------------+
| Klinik Sehat       |    | Klinik Sehat      Loket 1 v  |    | Klinik Sehat              |
|                    |    |------------------------------|    |                           |
| Nomor kamu         |    | Sedang dipanggil             |    |   A-012        A-011      |
|      A-015         |    | A-012  Budi                  |    |   Loket 1      Loket 2    |
|                    |    | [Selesai & panggil lanjut]   |    |                           |
| 2 orang lagi       |    | [Panggil ulang]  [Lewati]    |    |---------------------------|
| sekitar 8-14 menit |    |------------------------------|    | Berikutnya                |
|                    |    | Menunggu (6)    [+ Tambah]   |    | A-013   A-014   A-015     |
| Dipanggil: A-012   |    | A-013  Sari                  |    |                           |
|                    |    | A-014  -                     |    | Scan untuk ambil nomor    |
| [Batalkan nomor]   |    | Dilewati (1)  [Kembalikan]   |    | [QR]                      |
+--------------------+    +------------------------------+    +---------------------------+
```

### Keadaan yang harus dirancang

- **`/a/[slug]`**: antrean buka, dijeda, penuh, atau tutup. Kalau HP ini masih punya nomor aktif, tampilkan nomor itu.
- **`/nomor/[token]`**: menunggu, tinggal 2 orang, dipanggil, dilewati, selesai, batal, atau antrean ditutup.
- **Panel**: belum ada yang menunggu, atau antrean belum dibuka.
- **Semua layar langsung**: kalau sambungan putus, tulis kapan data terakhir diterima.

## Arah desain

Dibuat senada dengan proyek sebelumnya. Setiap bagian diambil dari proyek yang paling cocok.

| Bagian | Diambil dari | Penerapan |
|---|---|---|
| Warna dan font | Cek Aksesibilitas | Hijau tua, lime, dan Atkinson Hyperlegible Next, yang dibuat supaya huruf dan angka mudah dibedakan |
| Kaca dan tombol bulat | Portfolio | Komponen `Glass` dan sudut `999px` untuk navbar dan tombol |
| Satu angka besar sebagai pusat | Dompetku, Pesisir | Nomor antrean menjadi elemen terbesar |
| Garis tipis antarbaris | Dompetku, Cek Aksesibilitas | Daftar orang yang menunggu, tanpa kartu di setiap baris |
| Gerakan | Portfolio, Cek Aksesibilitas, Pesisir | `cubic-bezier(0.16, 1, 0.3, 1)` |

### Warna

| Peran | Warna |
|---|---|
| Latar | `#F1F4EF` |
| Permukaan | `#FFFFFF` |
| Teks | `#0C2A22` |
| Teks pendamping | `#4C625A` |
| Tombol utama dan tautan | `#0B5D48` |
| Sedang dipanggil | Latar `#C9F26B`, teks `#0C2A22` |
| Layar TV | Latar `#0C2A22`, teks `#FFFFFF`, nomor baru `#C9F26B` |

Lime hanya dipakai untuk nomor yang sedang dipanggil, supaya artinya selalu sama di HP, panel, dan TV.

### Liquid glass

| Tempat | Permukaan | Alasan |
|---|---|---|
| Navbar dan tombol kedua di halaman depan | Kaca | Memberi kesan yang sama dengan portfolio |
| Nomor pengunjung dan panel panggil | Solid | Harus cepat terbaca dan ringan di HP murah |
| Layar TV | Solid gelap | Dibaca dari jauh dan menyala berjam-jam |

- Di belakang kaca ada bidang hijau dan lime yang lembut dan diam. Tanpa itu, kaca hanya terlihat seperti kotak putih.
- Kaca tidak ditumpuk di atas kaca.
- Kaca berubah menjadi putih solid kalau browser tidak mendukung `backdrop-filter`, atau kalau pengguna meminta transparansi dikurangi atau kontras lebih tinggi.

### Aturan tampilan

- Ukuran judul sedang. Hanya nomor antrean yang sangat besar.
- Halaman depan langsung memperlihatkan HP, panel, dan TV yang bergerak bersama.
- Status selalu memakai teks, tidak hanya warna.
- Animasi mati kalau perangkat meminta gerakan dikurangi. Contoh di halaman depan bisa dijeda, dan berhenti sendiri saat tidak terlihat.
- Panel bisa dipakai dengan keyboard, dan panggilan baru dibacakan pembaca layar.

## Database

Empat tabel di PostgreSQL. Akun pemilik memakai `auth.users` bawaan Supabase.

```mermaid
erDiagram
  USERS ||--o{ QUEUES : memiliki
  QUEUES ||--|{ COUNTERS : punya
  QUEUES ||--o{ SESSIONS : dibuka
  SESSIONS ||--o{ TICKETS : berisi
  COUNTERS |o--o{ TICKETS : memanggil
```

### `queues`: tempat yang punya antrean

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | uuid, PK | |
| `owner_id` | uuid, FK `auth.users` | Pemilik |
| `name` | text | 1-60 karakter |
| `slug` | text, unik | Dipakai di QR, dengan akhiran acak |
| `prefix` | text | 1-2 huruf, misalnya `A` |
| `est_minutes` | smallint | Perkiraan awal per orang |
| `max_waiting` | smallint | Batas orang menunggu, bawaan 100 |
| `expires_at` | timestamptz, boleh kosong | Hanya terisi untuk antrean percobaan |
| `created_at` | timestamptz | |

### `counters`: loket

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | uuid, PK | |
| `queue_id` | uuid, FK `queues` | |
| `name` | text | Unik per antrean, misalnya "Loket 1" |
| `is_active` | boolean | Loket lama dinonaktifkan, tidak dihapus |

### `sessions`: satu kali buka sampai tutup

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | uuid, PK | |
| `queue_id` | uuid, FK `queues` | |
| `status` | `open`, `paused`, `closed` | `paused`: nomor baru berhenti, panggilan tetap jalan |
| `last_number` | integer | Nomor terakhir yang diberikan |
| `version` | bigint | Naik setiap ada perubahan |
| `opened_at`, `closed_at` | timestamptz | |

Nomor kembali ke 1 saat sesi baru dibuka, bukan tepat tengah malam. Jadi usaha yang buka sampai dini hari tidak terganggu. Kalau pemilik tidak sengaja menutup antrean, sesi terakhir bisa dilanjutkan.

### `tickets`: nomor antrean

| Kolom | Tipe | Keterangan |
|---|---|---|
| `id` | uuid, PK | |
| `session_id` | uuid, FK `sessions` | |
| `number` | integer | Ditampilkan sebagai `A-015` |
| `position` | numeric | Urutan panggil, awalnya sama dengan `number` |
| `token_hash` | bytea, unik | Hash token rahasia milik pengunjung |
| `network_hash` | bytea, boleh kosong | Sidik alamat IP yang sudah diacak, hanya untuk membatasi kecepatan |
| `name` | text, boleh kosong | Maksimal 40 karakter, hanya terlihat oleh pemilik dan pemegang nomornya |
| `status` | lihat diagram | |
| `counter_id` | uuid, FK `counters`, boleh kosong | Loket yang memanggil |
| `created_at`, `called_at`, `finished_at` | timestamptz | |

```mermaid
stateDiagram-v2
  [*] --> waiting
  waiting --> called: dipanggil
  waiting --> cancelled: dibatalkan
  called --> done: selesai
  called --> skipped: tidak datang
  skipped --> waiting: dikembalikan
  done --> [*]
  cancelled --> [*]
```

### Aturan yang dijaga database

| Aturan | Penjaganya |
|---|---|
| Tidak ada nomor kembar | Unik (`session_id`, `number`) |
| Hanya satu sesi berjalan per antrean | Indeks unik parsial `queue_id` untuk status selain `closed` |
| Satu loket hanya memanggil satu nomor | Indeks unik parsial `counter_id` untuk status `called` |
| Ketukan ganda tidak membuat dua nomor | `token_hash` unik |
| Perubahan dalam satu antrean bergiliran | Setiap fungsi mengunci baris sesi lebih dulu |

## Operasi penting

Semua perubahan antrean berjalan lewat fungsi PostgreSQL, masing-masing dalam satu transaksi.

- **Ambil nomor.** Browser membuat token acak 128 bit dan mengirimnya. Database mengunci baris sesi, memeriksa status dan batas, menaikkan `last_number`, lalu menyimpan nomor. Kiriman ulang dengan token yang sama mengembalikan nomor yang sama. Satu jaringan dibatasi 10 nomor per menit.
- **Selesai dan panggil berikutnya.** Nomor di loket itu diselesaikan, lalu `position` terkecil yang menunggu dipanggil. Panel mengirim nomor yang sedang tampil. Kalau sudah berubah, permintaan ditolak, jadi ketukan ganda tidak melewatkan orang.
- **Kembalikan yang dilewati.** Nomor masuk lagi setelah dua orang terdepan.
- **Batalkan.** Hanya bisa dengan token pengunjung atau oleh pemilik.
- **Tutup lalu lanjutkan.** Nomor yang sedang dipanggil kembali menunggu di urutannya semula.

**Perkiraan tunggu** = orang di depan × median lama layanan ÷ loket yang aktif, ditampilkan sebagai rentang. Median memakai 10 layanan terakhir. Sebelum ada 3 layanan selesai, dipakai `est_minutes`.

## Pembaruan langsung

1. Setiap perubahan menaikkan `version` dan mengirim siaran lewat Supabase Realtime.
2. Isinya keadaan antrean, nomor yang dipanggil beserta loketnya, urutan nomor yang menunggu, dan bahan perkiraan tunggu. Tidak ada nama pengunjung atau token.
3. HP menghitung sisa antreannya sendiri dari siaran itu. Siaran dengan `version` lama diabaikan. `version` mulai lagi dari awal di setiap sesi, jadi `session` ikut dibandingkan.
4. Kalau Realtime putus atau penuh, HP mengambil data setiap 15 detik, panel dan TV setiap 5 detik. Selama tersambung pun data tetap dicek setiap 30 detik, untuk siaran yang hilang.
5. Setelah tersambung lagi, layar langsung bertanya ke server, karena siaran yang terlewat tidak dikirim ulang.
6. Panel tidak memakai isi siaran, karena siaran tidak memuat nama. Siaran hanya menjadi tanda untuk mengambil daftar terbaru.

## Keamanan dan privasi

- Semua akses ditutup dulu, lalu dibuka satu per satu. Tabel dan fungsi baru tidak otomatis terbuka.
- Row Level Security aktif di semua tabel. Pemilik hanya bisa membaca antreannya sendiri, dan tidak bisa menulis langsung ke tabel.
- Fungsi inti ada di skema `private`, yang tidak dibuka lewat Data API.
- Pengunjung tidak bisa membaca tabel. Permintaannya lewat server Next.js.
- Saluran Realtime dibuat privat: pengunjung boleh menerima siaran, tidak boleh mengirim.
- Database hanya menyimpan hash token. Halaman `/nomor` tidak mengirim alamatnya ke situs lain.
- Nama pengunjung dihapus paling lambat 8 hari setelah sesi ditutup.

## Batas layanan gratis dan dampaknya

Diperiksa 28 Desember 2026.

| Batas | Keputusan |
|---|---|
| Email login bawaan Supabase: 2 per jam, hanya ke anggota tim ([batas][auth], [perubahan][email]) | Masuk dengan Google, bukan tautan email |
| Akun anonim: 30 per jam per IP ([batas][auth]) | Pengunjung memakai token sendiri, karena satu tempat bisa berbagi satu Wi-Fi. Akun anonim hanya untuk **Coba tanpa masuk**. Akunnya dibuat dari server, jadi alamat IP pengunjung diteruskan lewat `sb-forwarded-for` |
| Realtime: 200 koneksi, 100 pesan per detik ([kuota][realtime]) | Ada cadangan tiap 15 detik. Perlu uji beban |
| Database 500 MB, 2 proyek aktif, dijeda setelah 1 minggu tidak aktif ([harga][harga]) | Tugas harian ikut mengakses database. Ini mengurangi risiko dijeda, tidak menjaminnya |
| Tugas terjadwal Vercel Hobby: sekali sehari per jadwal ([cron][cron]) | Cukup untuk pembersihan harian |

Tugas harian: hapus antrean percobaan yang berumur lebih dari 24 jam, tutup sesi yang terbuka lebih dari 24 jam dan sudah 6 jam tanpa kegiatan, hapus sidik jaringan yang berumur lebih dari sehari, dan hapus nama dari sesi yang sudah ditutup 7 hari.

**Belum pasti:** halaman harga Supabase tidak menyebut soal kartu. Beberapa sumber lain mengatakan tidak perlu. Pastikan saat mendaftar, sebelum menulis kode.

**Sudah dipasang dan diuji di Supabase asli (Tokyo, paket gratis, 29 Desember 2026):**

- Akun anonim menyala, login email mati, *Enable IP address forwarding* menyala, dan akses publik Realtime mati. `npm run supabase:check` memeriksa semuanya kecuali penerusan alamat IP, yang dicek lewat `auth.sessions`.
- 50 orang mengambil nomor bersamaan mendapat 50 nomor berbeda. 100 layar menerima semua siaran. Siaran dari kunci publik ditolak.
- Permintaan server ke Supabase memakai HTTP/1.1 (`lib/supabase-fetch.ts`). `fetch` bawaan Node 26 mengantrekan POST di satu sambungan HTTP/2: 10 permintaan bersamaan butuh 2 detik, bukan 0,2 detik.
- Di proyek yang baru dibuat, sambungan siaran pertama ditolak dengan `MissingPartition` sampai Realtime menyiapkan tabelnya. Layar tetap jalan dengan pengecekan berkala.

**Sudah disiapkan untuk Vercel (`vercel.json`):**

- Server berjalan di Tokyo (`hnd1`), sewilayah dengan database.
- Tugas harian `/api/cron/cleanup` antara pukul 02.00 dan 03.00 WIB. Hanya menerima `CRON_SECRET` dari Vercel, dan aman kalau terpanggil dua kali.

**Diuji di situs yang sudah tayang (29 Desember 2026):**

- Ke-21 alur lolos, termasuk QR poster yang memakai alamat tetap situs.
- Tugas harian berjalan dengan `CRON_SECRET` yang benar dan menolak permintaan tanpa kunci.
- Batas 10 nomor per menit per jaringan tidak bisa diakali dengan header IP palsu, dan akun percobaan tercatat dengan IP pengunjung, bukan IP server.

**Masih tersisa:**

- Empat variabel Supabase di Vercel masih berlaku juga untuk Preview. Sebaiknya hanya Production.
- Uji beban sampai batas 200 koneksi, dan uji ulang setelah login Google dipasang.

## Batas versi pertama

Yang tidak dibuat dulu: akun staf, laporan, pembayaran, booking jam, WhatsApp, dan notifikasi saat halaman tertutup.

Kekurangan yang diterima:

- Pengunjung harus membuka halaman untuk melihat panggilan. Halamannya menuliskan ini dengan jelas.
- Orang yang sengaja iseng masih bisa mengambil banyak nomor. `max_waiting`, tombol jeda, dan pembatalan oleh pemilik hanya membatasi dampaknya.
- Suara Bahasa Indonesia di TV bergantung pada perangkat. Cadangannya bunyi bel. Suara baru aktif setelah tombol **Mulai layar** ditekan.
- Kalau siaran sedang putus, tombol **Panggil ulang** tidak terdengar di TV. Panggilan baru tetap terdengar, paling lambat 5 detik kemudian.

## Yang wajib diuji

1. 50 orang mengambil nomor bersamaan: 50 nomor berbeda, tanpa lompatan.
2. Dua loket memanggil bersamaan: tidak mendapat orang yang sama.
3. Token yang sama dikirim dua kali: tetap satu nomor.
4. Pemilik A tidak bisa membaca atau memanggil antrean pemilik B.
5. Siaran tidak pernah berisi nama atau token.
6. Pengunjung, pemilik lain, dan pemilik sendiri tidak bisa menulis langsung ke tabel.
7. Koneksi HP diputus lalu disambung: posisinya kembali benar.

## Urutan pengerjaan

1. Database, fungsi, dan uji 1-6. **Selesai.**
2. Pengunjung mengambil nomor dan pemilik memanggil. **Selesai.** Uji 7 lolos.
3. Pembaruan langsung dan layar TV. **Selesai.** 100 layar dan 50 pengambil nomor bersamaan lolos di laptop. Di Supabase asli juga lolos.
4. Pengaturan dan poster QR. **Selesai.** Login Google menyusul, karena butuh proyek Google Cloud.
5. Halaman depan, mode coba, uji aksesibilitas, dan README. **Selesai dan sudah tayang.**

## Teknologi

Next.js, TypeScript, PostgreSQL dan Realtime di Supabase, Vercel, Vitest, serta Playwright.

[auth]: https://supabase.com/docs/guides/auth/rate-limits
[email]: https://supabase.com/changelog/29370-supabase-auth-changes-to-default-email-provider
[realtime]: https://supabase.com/docs/guides/realtime/quotas
[harga]: https://supabase.com/pricing
[cron]: https://vercel.com/docs/cron-jobs/usage-and-pricing
