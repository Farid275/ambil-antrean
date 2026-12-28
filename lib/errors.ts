/** Kode kesalahan dari database, dan kalimat yang dilihat pengguna. */
export const messages = {
  already_open: 'Antrean ini sudah dibuka.',
  counter_busy: 'Loket ini masih memanggil nomor. Selesaikan dulu.',
  invalid_input: 'Ada isian yang belum benar. Periksa lagi.',
  invalid_token: 'Alamat nomor ini tidak dikenali.',
  last_counter: 'Harus ada minimal satu loket yang aktif.',
  name_taken: 'Nama itu sudah dipakai.',
  not_found: 'Antrean atau nomor ini tidak ditemukan.',
  not_signed_in: 'Sesimu sudah berakhir. Muat ulang halaman ini.',
  nothing_to_resume: 'Tidak ada antrean yang bisa dilanjutkan.',
  queue_closed: 'Antrean sedang tutup.',
  queue_full: 'Antrean sedang penuh. Coba lagi nanti.',
  queue_paused: 'Pengambilan nomor sedang dijeda.',
  stale: 'Antrean baru saja berubah. Daftarnya sudah diperbarui, coba lagi.',
  text_too_long: 'Namanya terlalu panjang.',
  too_fast: 'Terlalu banyak nomor diambil dari jaringan ini. Coba lagi satu menit lagi.',
  too_many_counters: 'Jumlah loket sudah mencapai batas.',
  too_many_queues: 'Jumlah antreanmu sudah mencapai batas.',
  unavailable: 'Tidak bisa terhubung ke server. Coba lagi.',
} as const

export type ErrorCode = keyof typeof messages
export type Result<T = null> = { ok: true; data: T } | { ok: false; error: ErrorCode }

export const isErrorCode = (value: string): value is ErrorCode => Object.hasOwn(messages, value)
