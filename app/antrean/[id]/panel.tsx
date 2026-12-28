'use client'
import Link from 'next/link'
import { useEffect, useRef, useState, useTransition, type FormEvent } from 'react'
import { offlineText, useLive } from '@/components/use-live'
import { messages, type Result } from '@/lib/errors'
import { formatNumber } from '@/lib/format'
import type { LiveConfig } from '@/lib/live'
import type { OwnerQueue, OwnerTicket } from '@/lib/types'
import * as actions from '../actions'

// Siaran tidak memuat nama, jadi panel selalu mengambil daftarnya sendiri.
const askServer = () => null
const counterKey = (id: string) => `loket:${id}`

export function Panel({ initial, live }: { initial: OwnerQueue; live: LiveConfig }) {
  const { data: queue, updatedAt, problem, refresh } = useLive(`/api/antrean/${initial.id}`, initial, live, { apply: askServer, fallback: 5_000 })
  const [chosen, setChosen] = useState<string | null>(null)
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null)
  const [pending, startTransition] = useTransition()
  const closeDialog = useRef<HTMLDialogElement>(null)
  const cancelDialog = useRef<HTMLDialogElement>(null)
  const [cancelling, setCancelling] = useState<OwnerTicket | null>(null)
  const [expiry, setExpiry] = useState('')

  useEffect(() => {
    try { setChosen(localStorage.getItem(counterKey(initial.id))) } catch { /* penyimpanan ditolak: pakai loket pertama */ }
  }, [initial.id])

  // Diisi di browser, supaya jamnya memakai zona waktu pemilik, bukan zona waktu server.
  useEffect(() => {
    if (queue.expires_at) setExpiry(new Date(queue.expires_at).toLocaleString('id-ID', { dateStyle: 'long', timeStyle: 'short' }))
  }, [queue.expires_at])

  const label = (n: number) => formatNumber(queue.prefix, n)
  const counter = queue.counters.find((c) => c.id === chosen) ?? queue.counters[0]!
  const called = queue.tickets.filter((t) => t.status === 'called')
  const current = called.find((t) => t.counter_id === counter.id)
  const elsewhere = called.filter((t) => t !== current)
  const waiting = queue.tickets.filter((t) => t.status === 'waiting')
  const skipped = queue.tickets.filter((t) => t.status === 'skipped')
  const next = waiting[0]

  function act<T>(job: () => Promise<Result<T>>, success?: string | ((data: T) => string)) {
    if (pending) return
    startTransition(async () => {
      const result = await job().catch(() => ({ ok: false, error: 'unavailable' }) as const)
      await refresh()
      if (!result.ok) setMessage({ text: messages[result.error], bad: true })
      else setMessage(success ? { text: typeof success === 'function' ? success(result.data) : success, bad: false } : null)
    })
  }

  function choose(id: string) {
    setChosen(id)
    try { localStorage.setItem(counterKey(queue.id), id) } catch { /* tidak masalah */ }
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const name = String(new FormData(form).get('name') ?? '')
    act(async () => {
      const result = await actions.addTicket(queue.id, name)
      if (result.ok) form.reset()
      return result
    }, ({ number }) => `Nomor ${label(number)} ditambahkan.`)
  }

  const path = `/a/${queue.slug}`
  const copy = () => navigator.clipboard.writeText(new URL(path, location.href).href).then(
    () => setMessage({ text: 'Alamat halaman pengunjung disalin.', bad: false }),
    () => setMessage({ text: 'Alamat tidak bisa disalin. Buka halamannya, lalu salin dari browser.', bad: true }),
  )

  return (
    <main className="panel" aria-busy={pending}>
      <header className="panel-head">
        <div>
          <h1>{queue.name}</h1>
          <p>
            <a href={path} target="_blank" rel="noreferrer">Halaman pengunjung</a>
            <button className="link" type="button" onClick={copy}>Salin alamat</button>
            <a href={`/tv/${queue.slug}`} target="_blank" rel="noreferrer">Layar TV</a>
            <Link href={`/antrean/${queue.id}/poster`}>Poster QR</Link>
            <Link href={`/antrean/${queue.id}/atur`}>Pengaturan</Link>
          </p>
        </div>
        {queue.status !== 'closed' && (
          <div className="actions">
            {queue.counters.length > 1 && (
              <label className="select">Loket{' '}
                <select value={counter.id} onChange={(e) => choose(e.target.value)}>
                  {queue.counters.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </label>
            )}
            <button className="button is-quiet" type="button" disabled={pending} onClick={() => act(() => actions.pauseQueue(queue.id, queue.status === 'open'))}>
              {queue.status === 'open' ? 'Jeda nomor baru' : 'Terima nomor baru'}
            </button>
            <button className="button is-quiet" type="button" onClick={() => closeDialog.current?.showModal()}>Tutup antrean</button>
          </div>
        )}
      </header>

      <div className="panel-message">
        <p role="status" className={message?.bad ? 'error' : ''}>{message?.text}</p>
        {problem && <p className="notice" role="status">{problem === 'gone' ? 'Antrean ini sudah tidak ada, atau sesimu berakhir.' : offlineText(updatedAt)}</p>}
        {queue.status === 'paused' && <p className="notice">Nomor baru sedang dijeda. Kamu tetap bisa memanggil yang menunggu.</p>}
      </div>

      {queue.status === 'closed' ? (
        <section className="closed stack">
          <h2>Antrean belum dibuka</h2>
          <p className="lead">Pengunjung bisa mengambil nomor setelah antrean dibuka.</p>
          <div className="actions">
            {queue.can_resume && <button className="button is-large" type="button" disabled={pending} onClick={() => act(() => actions.openQueue(queue.id, true))}>Lanjutkan yang terakhir</button>}
            <button className={`button is-large ${queue.can_resume ? 'is-quiet' : ''}`} type="button" disabled={pending} onClick={() => act(() => actions.openQueue(queue.id, false))}>
              {queue.can_resume ? 'Mulai dari nomor 1' : 'Buka antrean'}
            </button>
          </div>
        </section>
      ) : (
        <div className="panel-body">
          <section className={`now ${current ? 'is-called' : ''}`} aria-labelledby="now-title">
            <h2 id="now-title">{current ? 'Sedang dipanggil' : 'Loket kosong'}</h2>
            <p className="now-number" data-length={current ? label(current.number).length : 1}>{current ? label(current.number) : '–'}</p>
            <p className="now-name">{current ? current.name ?? 'Tanpa nama' : next ? `${waiting.length} orang menunggu` : 'Belum ada yang menunggu'}</p>
            <button className="button is-large" type="button" disabled={pending || (!current && !next)} onClick={() => act(() => actions.callNext(queue.id, counter.id, current?.id ?? null))}>
              {current ? (next ? `Selesai, panggil ${label(next.number)}` : 'Selesai') : next ? `Panggil ${label(next.number)}` : 'Panggil'}
            </button>
            {current && (
              <div className="actions">
                <button className="button is-quiet" type="button" disabled={pending} onClick={() => act(() => actions.recallTicket(current.id), `${label(current.number)} dipanggil ulang.`)}>Panggil ulang</button>
                <button className="button is-quiet" type="button" disabled={pending} onClick={() => act(() => actions.skipTicket(current.id), `${label(current.number)} dilewati.`)}>Lewati</button>
              </div>
            )}
            {elsewhere.length > 0 && (
              <ul className="elsewhere">
                {elsewhere.map((t) => <li key={t.id}>{queue.counters.find((c) => c.id === t.counter_id)?.name ?? 'Loket lain'}: {label(t.number)}</li>)}
              </ul>
            )}
          </section>

          <section className="lists">
            <h2>Menunggu ({waiting.length})</h2>
            <form className="add" onSubmit={add}>
              <label htmlFor="add-name">Tambah orang tanpa HP</label>
              <input id="add-name" name="name" maxLength={40} placeholder="Nama, boleh kosong" autoComplete="off" />
              <button className="button is-quiet" disabled={pending}>Tambah</button>
            </form>
            {waiting.length ? (
              <ol className="rows">
                {waiting.map((t) => (
                  <li key={t.id}>
                    <strong>{label(t.number)}</strong><span>{t.name}</span>
                    <button className="link" type="button" disabled={pending} aria-label={`Batalkan ${label(t.number)}`} onClick={() => { setCancelling(t); cancelDialog.current?.showModal() }}>Batalkan</button>
                  </li>
                ))}
              </ol>
            ) : <p className="hint">Belum ada yang menunggu.</p>}

            {skipped.length > 0 && (
              <>
                <h2>Dilewati ({skipped.length})</h2>
                <ul className="rows">
                  {skipped.map((t) => (
                    <li key={t.id}>
                      <strong>{label(t.number)}</strong><span>{t.name}</span>
                      <button className="link" type="button" disabled={pending} aria-label={`Kembalikan ${label(t.number)}`} onClick={() => act(() => actions.returnTicket(t.id), `${label(t.number)} kembali menunggu.`)}>Kembalikan</button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
        </div>
      )}

      {queue.expires_at && (
        <p className="hint">Antrean percobaan. Dihapus otomatis {expiry || 'setelah 24 jam'}.</p>
      )}

      <dialog ref={cancelDialog} aria-labelledby="cancel-title">
        <h2 id="cancel-title">Batalkan {cancelling && label(cancelling.number)}?</h2>
        <p>{cancelling?.name ? `${cancelling.name} kehilangan gilirannya.` : 'Orang ini kehilangan gilirannya.'} Nomor yang dibatalkan tidak bisa dikembalikan.</p>
        <div className="actions">
          <button className="button" type="button" autoFocus onClick={() => cancelDialog.current?.close()}>Biarkan</button>
          <button className="button is-quiet" type="button" disabled={pending} onClick={() => {
            cancelDialog.current?.close()
            if (cancelling) act(() => actions.cancelTicket(cancelling.id), `${label(cancelling.number)} dibatalkan.`)
          }}>Batalkan nomor</button>
        </div>
      </dialog>

      <dialog ref={closeDialog} aria-labelledby="close-title">
        <h2 id="close-title">Tutup antrean?</h2>
        <p>{waiting.length + called.length > 0 ? `Masih ada ${waiting.length + called.length} orang di antrean. ` : ''}Kamu masih bisa melanjutkannya dalam 12 jam.</p>
        <div className="actions">
          <button className="button" type="button" autoFocus onClick={() => closeDialog.current?.close()}>Tetap buka</button>
          <button className="button is-quiet" type="button" disabled={pending} onClick={() => { closeDialog.current?.close(); act(() => actions.closeQueue(queue.id)) }}>Tutup antrean</button>
        </div>
      </dialog>
    </main>
  )
}
