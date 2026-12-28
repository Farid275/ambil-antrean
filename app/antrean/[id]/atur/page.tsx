import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, redirect } from 'next/navigation'
import { Brand } from '@/components/ticket'
import { messages } from '@/lib/errors'
import { getOwnerSettings, isSignedIn } from '@/lib/owner'
import { Settings } from './settings'

export const metadata: Metadata = { title: 'Pengaturan' }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  if (!(await isSignedIn())) redirect('/')
  const result = await getOwnerSettings((await params).id)
  if (result.ok ? !result.data : result.error !== 'unavailable') notFound()
  return (
    <div className="page">
      <header className="bar"><Link href="/antrean"><Brand /></Link></header>
      <main className="narrow">
        {result.ok ? <Settings queue={result.data!} /> : <p className="notice">{messages[result.error]}</p>}
      </main>
    </div>
  )
}
