import 'server-only'
import { Agent, fetch as undiciFetch } from 'undici'

/**
 * Untuk semua permintaan server ke Supabase. Mulai Node 26, fetch bawaan memakai HTTP/2
 * dan mengantrekan POST satu per satu di sambungan yang sama. Semua fungsi database
 * dipanggil dengan POST, jadi satu permintaan yang lambat menahan semua orang.
 * Dengan HTTP/1.1, setiap permintaan mendapat sambungannya sendiri.
 */
const dispatcher = new Agent({ allowH2: false, connections: 50 })

export const supabaseFetch = ((input: string, init?: object) =>
  undiciFetch(input, { ...init, dispatcher })) as unknown as typeof fetch
