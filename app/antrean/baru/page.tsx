import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Brand } from '@/components/ticket'
import { isSignedIn } from '@/lib/owner'
import { CreateForm } from './create-form'

export const metadata: Metadata = { title: 'Buat antrean' }

export default async function Page() {
  if (!(await isSignedIn())) redirect('/')
  return (
    <div className="page">
      <header className="bar"><Link href="/antrean"><Brand /></Link></header>
      <main className="narrow stack">
        <h1>Buat antrean</h1>
        <CreateForm />
      </main>
    </div>
  )
}
