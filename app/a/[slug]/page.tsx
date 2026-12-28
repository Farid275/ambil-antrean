import type { Metadata } from 'next'
import { notFound } from 'next/navigation'
import { messages } from '@/lib/errors'
import { getQueue } from '@/lib/visitor'
import { TakeForm } from './take-form'

type Props = { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const result = await getQueue((await params).slug)
  return { title: result.ok ? result.data.name : 'Antrean', robots: { index: false } }
}

export default async function Page({ params }: Props) {
  const result = await getQueue((await params).slug)
  if (!result.ok) {
    if (result.error === 'not_found') notFound()
    return <main className="visitor"><p className="notice">{messages[result.error]}</p></main>
  }
  return <main className="visitor"><TakeForm queue={result.data} /></main>
}
