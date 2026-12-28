'use client'
import { useEffect, useRef, useState } from 'react'
import { QrCode, useVisitorUrl } from '@/components/qr-code'
import { offlineText, useLive } from '@/components/use-live'
import { formatNumber } from '@/lib/format'
import { applyToQueue, type LiveConfig } from '@/lib/live'
import type { QueueState, VisitorQueue } from '@/lib/types'
import { Announcer } from './announcer'

const stateOf = (queue: VisitorQueue) => queue.state
const keysOf = (state: QueueState | null) => new Set(state?.called.map((c) => `${state.session}:${c.number}`))
/** Berapa lama nomor yang baru dipanggil memenuhi layar dengan warna lime. */
const HIGHLIGHT = 8_000

export function Screen({ initial, live, origin }: { initial: VisitorQueue; live: LiveConfig; origin: string | null }) {
  const [fresh, setFresh] = useState<{ number: number } | null>(null)
  const [started, setStarted] = useState(false)
  const announcer = useRef<Announcer | null>(null)
  const seen = useRef(keysOf(initial.state))

  const { data: queue, updatedAt, problem } = useLive(`/api/tv/${initial.slug}`, initial, live, {
    apply: applyToQueue,
    stateOf,
    fallback: 5_000,
    onEvent(event, state) {
      const call = event === 'recall' && state.called.find((c) => c.number === state.recalled)
      if (call) announce(state.prefix, call)
    },
  })
  const { state, prefix } = queue

  function announce(prefix: string, call: QueueState['called'][number]) {
    setFresh({ number: call.number })
    announcer.current?.say({ prefix, ...call })
  }

  // Nomor yang tadinya tidak dipanggil berarti baru dipanggil. Yang paling lama disebut dulu.
  // Nama loket tidak ikut dibandingkan, karena bisa diganti di pengaturan.
  useEffect(() => {
    const before = seen.current
    seen.current = keysOf(state)
    for (const call of state?.called.toReversed() ?? []) {
      if (!before.has(`${state!.session}:${call.number}`)) announce(state!.prefix, call)
    }
  }, [state])

  useEffect(() => {
    if (!fresh) return
    const timer = setTimeout(() => setFresh(null), HIGHLIGHT)
    return () => clearTimeout(timer)
  }, [fresh])

  // Layar tidak boleh mati sendiri. Izinnya hilang setiap kali tab disembunyikan.
  useEffect(() => {
    if (!started) return
    const stayAwake = () => { if (!document.hidden) navigator.wakeLock?.request('screen').catch(() => {}) }
    stayAwake()
    document.addEventListener('visibilitychange', stayAwake)
    return () => document.removeEventListener('visibilitychange', stayAwake)
  }, [started])
  useEffect(() => () => announcer.current?.close(), [])

  function start() {
    try { announcer.current = new Announcer() } catch { /* perangkat tanpa suara */ }
    document.documentElement.requestFullscreen?.().catch(() => {})
    setStarted(true)
  }

  const main = state?.called.find((c) => c.number === fresh?.number) ?? state?.called[0]
  const others = state?.called.filter((c) => c !== main) ?? []
  const highlighted = Boolean(fresh && main?.number === fresh.number)
  const label = (number: number) => formatNumber(prefix, number)

  return (
    <main className="tv">
      <header className="tv-head">
        <h1>{queue.name}</h1>
        {problem && <p className="tv-problem" role="alert">{problem === 'gone' ? 'Antrean ini sudah tidak ada.' : offlineText(updatedAt)}</p>}
        {!started && (
          <div className="tv-start">
            <p>Suara belum aktif</p>
            <button className="button" type="button" onClick={start}>Mulai layar</button>
          </div>
        )}
      </header>

      <div className={`tv-body ${others.length ? 'has-others' : ''}`}>
        <section className={`tv-now ${highlighted ? 'is-fresh' : ''}`} role="status">
          {main ? (
            <>
              <p className="tv-label">Sedang dipanggil</p>
              <p className="tv-number" data-length={label(main.number).length}>{label(main.number)}</p>
              <p className="tv-counter">Silakan ke {main.counter}</p>
            </>
          ) : (
            <p className="tv-empty">{state ? 'Belum ada yang dipanggil' : 'Antrean sedang tutup'}</p>
          )}
        </section>
        {others.length > 0 && (
          <ul className="tv-others" aria-label="Loket lain">
            {others.slice(0, 5).map((c) => <li key={c.number}><strong>{label(c.number)}</strong><span>{c.counter}</span></li>)}
          </ul>
        )}
      </div>

      <footer className="tv-foot">
        {state && (
          <div className="tv-next">
            <h2>{state.waiting.length ? `Berikutnya (${state.waiting.length} menunggu)` : 'Belum ada yang menunggu'}</h2>
            <ol>{state.waiting.slice(0, 5).map((number) => <li key={number}>{label(number)}</li>)}</ol>
          </div>
        )}
        {state?.status === 'open' && <JoinCode slug={queue.slug} origin={origin} />}
        {state?.status === 'paused' && <p className="tv-label">Pengambilan nomor sedang dijeda</p>}
      </footer>
    </main>
  )
}

function JoinCode({ slug, origin }: { slug: string; origin: string | null }) {
  const url = useVisitorUrl(slug, origin)
  if (!url) return null
  return <div className="tv-join"><p>Scan untuk ambil nomor</p><QrCode url={url} /></div>
}
