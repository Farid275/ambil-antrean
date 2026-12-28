'use client'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useState, useTransition, type FormEvent } from 'react'
import { messages, type ErrorCode } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import { createToken, isToken } from '@/lib/token'
import type { VisitorQueue, VisitorTicket } from '@/lib/types'
import { take } from './actions'

const storageKey = (slug: string) => `antrean:${slug}`
function readToken(slug: string) {
  try {
    const value = localStorage.getItem(storageKey(slug))
    return isToken(value) ? value : null
  } catch {
    return null
  }
}
function saveToken(slug: string, token: string | null) {
  try {
    if (token) localStorage.setItem(storageKey(slug), token)
    else localStorage.removeItem(storageKey(slug))
  } catch {
    // Mode privat bisa menolak penyimpanan. Nomornya tetap bisa dipakai.
  }
}

export function TakeForm({ queue }: { queue: VisitorQueue }) {
  const router = useRouter()
  const [mine, setMine] = useState<{ token: string; number: string } | null>(null)
  const [token, setToken] = useState<string | null>(null)
  const [error, setError] = useState<ErrorCode | null>(null)
  const [pending, startTransition] = useTransition()
  const waiting = queue.state?.waiting.length ?? 0
  const called = queue.state?.called[0]

  // HP ini mungkin masih punya nomor aktif di antrean yang sama.
  useEffect(() => {
    const saved = readToken(queue.slug)
    if (!saved) return
    let ignore = false
    // Hanya hapus token yang diperiksa ini. Nomor baru bisa saja sudah diambil selagi menunggu jawaban.
    const forget = () => { if (readToken(queue.slug) === saved) saveToken(queue.slug, null) }
    fetch(`/api/nomor/${saved}`, { cache: 'no-store' })
      .then(async (response) => {
        if (ignore) return
        if (response.status === 404) return forget()
        if (!response.ok) return
        const ticket = (await response.json()) as VisitorTicket
        const active = ['waiting', 'called', 'skipped'].includes(ticket.status) && ticket.state.status !== 'closed'
        if (ignore) return
        if (active) setMine({ token: saved, number: formatNumber(ticket.queue.prefix, ticket.number) })
        else forget()
      })
      .catch(() => {})
    return () => { ignore = true }
  }, [queue.slug])

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const name = String(new FormData(event.currentTarget).get('name') ?? '')
    // Token disimpan sebelum dikirim. Kalau sinyal putus dan tombol ditekan lagi,
    // token yang sama menghasilkan nomor yang sama.
    const current = token ?? createToken()
    setToken(current)
    saveToken(queue.slug, current)
    setError(null)
    startTransition(async () => {
      const result = await take(queue.slug, current, name).catch(() => ({ ok: false, error: 'unavailable' }) as const)
      if (result.ok) router.push(`/nomor/${current}`)
      else setError(result.error)
    })
  }

  const blocked: ErrorCode | null = !queue.state ? 'queue_closed'
    : queue.state.status === 'paused' ? 'queue_paused'
    : waiting >= queue.max_waiting ? 'queue_full' : null

  return (
    <>
      <h1>{queue.name}</h1>
      {mine ? (
        <section className="stack">
          <p className="lead">Kamu sudah punya nomor <strong>{mine.number}</strong> di antrean ini.</p>
          <Link className="button is-large" href={`/nomor/${mine.token}`}>Lihat nomorku</Link>
        </section>
      ) : (
        <>
          {queue.state && (
            <dl className="facts">
              <div><dt>Menunggu</dt><dd>{waiting} orang</dd></div>
              <div><dt>Sedang dipanggil</dt><dd>{called ? formatNumber(queue.prefix, called.number) : 'Belum ada'}</dd></div>
            </dl>
          )}
          {blocked ? (
            <section className="stack">
              <p className="notice" role="status">{messages[blocked]}</p>
              <button className="button is-quiet" type="button" onClick={() => router.refresh()}>Cek lagi</button>
            </section>
          ) : (
            <form className="stack" onSubmit={submit}>
              <div className="field">
                <label htmlFor="name">Nama, boleh kosong</label>
                <input id="name" name="name" maxLength={40} autoComplete="given-name" aria-describedby="name-hint" />
                <p id="name-hint" className="hint">Hanya terlihat oleh petugas, dan dihapus sekitar seminggu kemudian.</p>
              </div>
              <button className="button is-large" disabled={pending}>{pending ? 'Mengambil nomor' : 'Ambil nomor'}</button>
              <p className="error" role="alert">{error && messages[error]}</p>
            </form>
          )}
        </>
      )}
    </>
  )
}
