import type { Metadata } from 'next'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Brand } from '@/components/ticket'
import { messages } from '@/lib/errors'
import { getOwnerQueues, isSignedIn } from '@/lib/owner'

export const metadata: Metadata = { title: 'Antreanku' }
const status = { open: 'Buka', paused: 'Dijeda', closed: 'Tutup' }

export default async function Page() {
  if (!(await isSignedIn())) redirect('/')
  const result = await getOwnerQueues()
  return (
    <div className="page">
      <header className="bar"><Link href="/"><Brand /></Link></header>
      <main className="narrow stack">
        <h1>Antreanku</h1>
        {!result.ok ? <p className="notice">{messages[result.error]}</p> : result.data.length === 0 ? (
          <p className="lead">Belum ada antrean. Buat satu, lalu bagikan alamatnya ke pengunjung.</p>
        ) : (
          <ul className="rows">
            {result.data.map((queue) => (
              <li key={queue.id}>
                <Link className="row-link" href={`/antrean/${queue.id}`}>
                  <strong>{queue.name}</strong>
                  <span>{queue.status === 'closed' ? status.closed : `${status[queue.status]}, ${queue.waiting} menunggu`}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
        <Link className="button" href="/antrean/baru">Buat antrean</Link>
      </main>
    </div>
  )
}
