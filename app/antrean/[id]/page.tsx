import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { Brand } from '@/components/ticket'
import { messages } from '@/lib/errors'
import { liveConfig } from '@/lib/live-config'
import { getOwnerQueue, isSignedIn } from '@/lib/owner'
import { Panel } from './panel'

export const metadata: Metadata = { title: 'Panel panggil' }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  if (!(await isSignedIn())) redirect('/')
  const result = await getOwnerQueue((await params).id)
  if (result.ok && !result.data) notFound()
  if (!result.ok && result.error !== 'unavailable') notFound()
  return (
    <div className="page">
      <header className="bar"><Link href="/antrean"><Brand /></Link></header>
      {result.ok ? <Panel initial={result.data!} live={liveConfig(result.data!.id)} /> : <main className="narrow"><p className="notice">{messages.unavailable}</p></main>}
    </div>
  )
}
