import '@fontsource-variable/atkinson-hyperlegible-next/index.css'
import './globals.css'
import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'
import { siteOrigin } from '@/lib/site'

const description = 'Antrean online (antrian online): ambil nomor dari HP, lalu pantau giliranmu.'

export const metadata: Metadata = {
  metadataBase: new URL(siteOrigin() ?? 'http://localhost:5178'),
  title: { default: 'Ambil Antrean', template: '%s | Ambil Antrean' },
  description,
  openGraph: { type: 'website', locale: 'id_ID', siteName: 'Ambil Antrean' },
  twitter: { card: 'summary_large_image' },
}
export const viewport: Viewport = { themeColor: '#f1f4ef' }
// Setiap halaman dirender per permintaan, supaya nonce CSP selalu baru.
export const dynamic = 'force-dynamic'

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  )
}
