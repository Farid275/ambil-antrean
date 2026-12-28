'use client'
import { useEffect, useRef, useState } from 'react'
import { encode } from 'uqr'
import { offlineText, useLive } from '@/components/use-live'
import { formatNumber } from '@/lib/format'
import { applyToQueue, type LiveConfig } from '@/lib/live'
import type { QueueState, VisitorQueue } from '@/lib/types'
import { Announcer } from './announcer'

const stateOf = (queue: VisitorQueue) => queue.state
const keysOf = (state: QueueState | null) => new Set(state?.called.map((c) => `${state.session}:${c.number}:${c.counter}`))
/** Berapa lama nomor yang baru dipanggil memenuhi layar dengan warna lime. */
const HIGHLIGHT = 8_000

export function Screen({ initial, live }: { initial: VisitorQueue; live: LiveConfig }) {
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

  // Nomor yang belum pernah terlihat di loket itu berarti baru dipanggil. Yang paling lama disebut dulu.
  useEffect(() => {
    const before = seen.current
    seen.current = keysOf(state)
    for (const call of state?.called.toReversed() ?? []) {
      if (!before.has(`${state!.session}:${call.number}:${call.counter}`)) announce(state!.prefix, call)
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
        {state?.status === 'open' && <JoinCode slug={queue.slug} />}
        {state?.status === 'paused' && <p className="tv-label">Pengambilan nomor sedang dijeda</p>}
      </footer>
    </main>
  )
}

/** Alamatnya diambil dari browser, supaya selalu sama dengan situs yang sedang dibuka. */
function JoinCode({ slug }: { slug: string }) {
  const [url, setUrl] = useState('')
  useEffect(() => setUrl(new URL(`/a/${slug}`, location.href).href), [slug])
  if (!url) return null
  const { size, data } = encode(url, { ecc: 'M', border: 3 })
  const path = data.flatMap((row, y) => row.flatMap((on, x) => (on ? `M${x} ${y}h1v1h-1z` : []))).join('')
  return (
    <div className="tv-join">
      <p>Scan untuk ambil nomor</p>
      <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`Kode QR ke ${url}`} shapeRendering="crispEdges">
        <path fill="#fff" d={`M0 0h${size}v${size}H0z`} />
        <path fill="#0c2a22" d={path} />
      </svg>
    </div>
  )
}
