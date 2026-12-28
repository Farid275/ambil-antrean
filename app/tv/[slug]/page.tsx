import type { Metadata, Viewport } from 'next'
import { notFound } from 'next/navigation'
import { liveConfig } from '@/lib/live-config'
import { siteOrigin } from '@/lib/site'
import { getQueue } from '@/lib/visitor'
import { Screen } from './screen'

export const metadata: Metadata = { title: 'Layar TV', robots: { index: false } }
export const viewport: Viewport = { themeColor: '#0c2a22' }

export default async function Page({ params }: { params: Promise<{ slug: string }> }) {
  const result = await getQueue((await params).slug)
  if (!result.ok) {
    if (result.error === 'not_found') notFound()
    // error.tsx menawarkan "Coba lagi".
    throw new Error('Antrean tidak bisa dimuat')
  }
  return <Screen initial={result.data} live={liveConfig(result.data.id)} origin={siteOrigin()} />
}
