'use client'
import Link from 'next/link'
import { useEffect, useRef, useState, useTransition } from 'react'
import { cancel } from '@/app/a/[slug]/actions'
import { PeopleAhead, Ticket } from '@/components/ticket'
import { offlineText, useLive } from '@/components/use-live'
import { messages, type ErrorCode } from '@/lib/errors'
import { estimateWait, formatNumber, formatWait } from '@/lib/format'
import { applyToTicket, type LiveConfig } from '@/lib/live'
import type { VisitorTicket } from '@/lib/types'

const stateOf = (ticket: VisitorTicket) => ticket.state
const buzz = () => navigator.vibrate?.([300, 150, 300])

function describe(ticket: VisitorTicket) {
  const { status, state, number, counter } = ticket
  if (status === 'called') return { kind: 'called', title: 'Giliran kamu', text: `Silakan ke ${counter}.` } as const
  if (status === 'done') return { kind: 'over', title: 'Sudah selesai', text: 'Terima kasih sudah mengantre.' } as const
  if (status === 'cancelled') return { kind: 'over', title: 'Nomor dibatalkan', text: 'Kamu bisa mengambil nomor baru kapan saja.' } as const
  if (state.status === 'closed') return { kind: 'over', title: 'Antrean sudah ditutup', text: 'Tanyakan ke petugas kalau kamu belum dilayani.' } as const
  if (status === 'skipped') return { kind: 'skipped', title: 'Nomormu dilewati', text: 'Temui petugas supaya nomormu dimasukkan lagi.' } as const
  const ahead = Math.max(0, state.waiting.indexOf(number))
  const wait = estimateWait(ahead, state.minutes_per_person, state.active_counters)
  return wait
    ? { kind: 'waiting', ahead, title: `${ahead} orang lagi`, text: formatWait(wait) } as const
    : { kind: 'waiting', ahead, title: 'Kamu berikutnya', text: 'Bersiaplah di dekat loket.' } as const
}

export function TicketView({ token, initial, live }: { token: string; initial: VisitorTicket; live: LiveConfig }) {
  const [over, setOver] = useState(false)
  const [again, setAgain] = useState(false)
  const { data: ticket, updatedAt, problem, refresh } = useLive(`/api/nomor/${token}`, initial, live, {
    apply: applyToTicket,
    stateOf,
    active: !over,
    onEvent(event, { recalled }) {
      if (event !== 'recall' || recalled !== ticket.number) return
      setAgain(true)
      buzz()
    },
  })
  const view = describe(ticket)
  const number = formatNumber(ticket.queue.prefix, ticket.number)
  const others = ticket.state.called.filter((c) => c.number !== ticket.number)

  // Yang sudah selesai atau batal tidak akan berubah lagi. Antrean yang ditutup masih bisa dilanjutkan.
  useEffect(() => setOver(ticket.status === 'done' || ticket.status === 'cancelled'), [ticket.status])

  useEffect(() => {
    document.title = `${view.title}: ${number}`
    document.documentElement.dataset.called = String(view.kind === 'called')
    if (view.kind === 'called') buzz()
    else setAgain(false)
    return () => { delete document.documentElement.dataset.called }
  }, [view.title, view.kind, number])

  return (
    <main className="visitor">
      <h1 className="visitor-place">{ticket.queue.name}</h1>
      <Ticket label={ticket.name ? `Nomor ${ticket.name}` : 'Nomor kamu'} number={number} className={`is-${view.kind}`}>
        <div role="status">
          <p className="ticket-title">{view.title}</p>
          <p>{again && view.kind === 'called' ? `Kamu dipanggil lagi. ${view.text}` : view.text}</p>
        </div>
        {view.kind === 'waiting' && <PeopleAhead count={view.ahead} />}
      </Ticket>

      {problem && <p className="notice" role="status">{problem === 'gone' ? messages.not_found : offlineText(updatedAt)}</p>}

      {(view.kind === 'waiting' || view.kind === 'skipped') && (
        <>
          <dl className="facts">
            <div>
              <dt>Sedang dipanggil</dt>
              <dd>{others.length ? others.map((c) => `${formatNumber(ticket.queue.prefix, c.number)} di ${c.counter}`).join(', ') : 'Belum ada'}</dd>
            </div>
          </dl>
          <p className="hint">Biarkan halaman ini terbuka supaya panggilanmu terlihat.</p>
        </>
      )}
      {view.kind === 'waiting' && <CancelButton token={token} onDone={refresh} />}
      {view.kind === 'over' && <Link className="button is-quiet" href={`/a/${ticket.queue.slug}`}>Kembali ke {ticket.queue.name}</Link>}
    </main>
  )
}

function CancelButton({ token, onDone }: { token: string; onDone: () => Promise<void> }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [error, setError] = useState<ErrorCode | null>(null)
  const [pending, startTransition] = useTransition()

  const confirm = () => startTransition(async () => {
    const result = await cancel(token).catch(() => ({ ok: false, error: 'unavailable' }) as const)
    setError(result.ok ? null : result.error)
    if (result.ok || result.error === 'stale') await onDone()
    if (result.ok) dialog.current?.close()
  })

  return (
    <>
      <button className="link" type="button" onClick={() => { setError(null); dialog.current?.showModal() }}>Batalkan nomor</button>
      <dialog ref={dialog} aria-labelledby="cancel-title">
        <h2 id="cancel-title">Batalkan nomormu?</h2>
        <p>Giliranmu hilang dan nomor ini tidak bisa dipakai lagi.</p>
        <p className="error" role="alert">{error && messages[error]}</p>
        <div className="actions">
          <button className="button" type="button" autoFocus onClick={() => dialog.current?.close()}>Tetap antre</button>
          <button className="button is-quiet" type="button" disabled={pending} onClick={confirm}>Batalkan nomor</button>
        </div>
      </dialog>
    </>
  )
}
