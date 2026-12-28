import type { CookieOptions } from '@supabase/ssr'

/** Sesi pemilik tidak pernah dibaca dari JavaScript di browser, jadi selalu httpOnly. */
export const cookieOptions: CookieOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax',
  path: '/',
}
