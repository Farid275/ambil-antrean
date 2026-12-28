import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { messages } from '@/lib/errors'
import { liveConfig } from '@/lib/live-config'
import { getTicket } from '@/lib/visitor'
import { TicketView } from './ticket-view'

export const metadata: Metadata = { title: 'Nomor kamu', robots: { index: false, follow: false } }

export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  const result = await getTicket(token)
  if (!result.ok) {
    if (result.error !== 'unavailable') notFound()
    return <main className="visitor"><p className="notice">{messages[result.error]}</p></main>
  }
  return <TicketView token={token} initial={result.data} live={liveConfig(result.data.queue.id)} />
}
