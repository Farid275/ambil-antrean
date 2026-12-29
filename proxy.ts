import { createServerClient } from '@supabase/ssr'
import { NextResponse, type NextRequest } from 'next/server'
import { cookieOptions } from './lib/cookies'
import { supabaseFetch } from './lib/supabase-fetch'

const isDev = process.env.NODE_ENV === 'development'

function contentSecurityPolicy(nonce: string) {
  return [
    `default-src 'self'`,
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${isDev ? ` 'unsafe-eval'` : ''}`,
    `style-src 'self' ${isDev ? `'unsafe-inline'` : `'nonce-${nonce}'`}`,
    `img-src 'self' data:`,
    `font-src 'self'`,
    `connect-src 'self' ${new URL(process.env.SUPABASE_URL!).origin.replace(/^http/, 'ws')}`,
    `object-src 'none'`,
    `base-uri 'none'`,
    `form-action 'self'`,
    `frame-ancestors 'none'`,
  ].join('; ')
}

export async function proxy(request: NextRequest) {
  const policy = contentSecurityPolicy(Buffer.from(crypto.randomUUID()).toString('base64'))
  const next = () => {
    const headers = new Headers(request.headers)
    headers.set('content-security-policy', policy)
    return NextResponse.next({ request: { headers } })
  }
  let response = next()

  // Hanya halaman pemilik yang butuh sesi. Pengunjung tidak memanggil Supabase Auth.
  const path = request.nextUrl.pathname
  if (path === '/' || path.startsWith('/antrean') || path.startsWith('/api/antrean')) {
    const supabase = createServerClient(process.env.SUPABASE_URL!, process.env.SUPABASE_PUBLISHABLE_KEY!, {
      cookieOptions,
      global: { fetch: supabaseFetch },
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll(list, headers) {
          for (const { name, value } of list) request.cookies.set(name, value)
          response = next()
          for (const { name, value, options } of list) response.cookies.set(name, value, options)
          for (const [key, value] of Object.entries(headers)) response.headers.set(key, value)
        },
      },
    })
    // Memperbarui sesi yang hampir habis. Jangan dihapus.
    await supabase.auth.getClaims()
  }

  response.headers.set('content-security-policy', policy)
  return response
}

export const config = {
  // Prefetch juga lewat sini. Kalau tidak, halaman bisa memakai token pembaruan
  // tanpa sempat menyimpan penggantinya, dan pemilik keluar dengan sendirinya.
  matcher: ['/((?!_next/static|_next/image|icon.svg|favicon.ico).*)'],
}
