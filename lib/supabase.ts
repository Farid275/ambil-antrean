import 'server-only'
import { createServerClient } from '@supabase/ssr'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { clientAddress } from './address'
import { cookieOptions } from './cookies'
import { env } from './env'
import { isErrorCode, type Result } from './errors'
import { supabaseFetch } from './supabase-fetch'

async function cookieClient(key: string, headers: Record<string, string> = {}) {
  const store = await cookies()
  return createServerClient(env.supabaseUrl, key, {
    cookieOptions,
    global: { headers, fetch: supabaseFetch },
    cookies: {
      getAll: () => store.getAll(),
      setAll(list) {
        try {
          for (const { name, value, options } of list) store.set(name, value, options)
        } catch {
          // Halaman server tidak bisa menulis cookie. proxy.ts yang memperbaruinya.
        }
      },
    },
  })
}

/** Berjalan sebagai pemilik yang sedang masuk. Database yang memeriksa kepemilikannya. */
export const ownerClient = () => cookieClient(env.publishableKey)

/**
 * Membuat akun percobaan. Supabase membatasi jumlahnya per alamat IP, dan tanpa
 * header ini yang terhitung adalah alamat server kita, jadi satu orang bisa
 * menghabiskan jatah semua orang. Header ini hanya diterima bersama kunci rahasia,
 * karena itu kliennya tidak dikembalikan ke pemanggil.
 */
export async function signInAnonymously() {
  const address = await clientAddress()
  const client = await cookieClient(env.secretKey, address ? { 'sb-forwarded-for': address } : {})
  const { error } = await client.auth.signInAnonymously()
  return error
}

/** Untuk permintaan pengunjung. Di database, kunci ini hanya bisa menjalankan fungsi visitor_*. */
export const serviceClient = () =>
  createClient(env.supabaseUrl, env.secretKey, {
    auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: supabaseFetch },
  })

export async function rpc<T = null>(client: SupabaseClient, fn: string, args: Record<string, unknown> = {}): Promise<Result<T>> {
  const { data, error } = await client.rpc(fn, args)
  if (!error) return { ok: true, data: data as T }
  if (error.code === 'P0001' && isErrorCode(error.message)) return { ok: false, error: error.message }
  // Id yang bentuknya salah sama saja dengan tidak ada.
  if (error.code === '22P02') return { ok: false, error: 'not_found' }
  console.error(`rpc ${fn} gagal`, error.code, error.message)
  return { ok: false, error: 'unavailable' }
}
