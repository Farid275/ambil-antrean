import '@fontsource-variable/atkinson-hyperlegible-next/index.css'
import './globals.css'
import type { Metadata, Viewport } from 'next'
import type { ReactNode } from 'react'

export const metadata: Metadata = {
  title: { default: 'Ambil Antrean', template: '%s | Ambil Antrean' },
  description: 'Antrean online (antrian online): ambil nomor dari HP, lalu pantau giliranmu.',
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
