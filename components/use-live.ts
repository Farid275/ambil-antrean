'use client'
import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import { compareStates, type LiveConfig } from '@/lib/live'
import type { QueueState } from '@/lib/types'

/** Tetap diperiksa sesekali walau tersambung, untuk siaran yang hilang di jalan. */
const SAFETY_CHECK = 30_000

interface Options<T> {
  /** Menerapkan siaran ke data. Null berarti harus bertanya ke server. */
  apply: (data: T, state: QueueState) => T | null
  /** Keadaan antrean di dalam data, untuk dibandingkan. Kosong kalau datanya selalu dari server. */
  stateOf?: (data: T) => QueueState | null
  onEvent?: (event: string, payload: QueueState & { recalled?: number }) => void
  active?: boolean
  /** Jarak pengecekan (milidetik) selama siaran tidak tersambung. */
  fallback?: number
}

/**
 * Data yang selalu terbaru: dari siaran kalau tersambung, dari server kalau tidak.
 * Jawaban lama yang datang terlambat tidak pernah menimpa keadaan yang lebih baru.
 */
export function useLive<T>(api: string, initial: T, live: LiveConfig, { apply, stateOf, onEvent, active = true, fallback = 15_000 }: Options<T>) {
  const [data, setData] = useState(initial)
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null)
  const [problem, setProblem] = useState<'offline' | 'gone' | null>(null)
  const known = useRef(initial)
  const events = useRef(0)
  const cuts = useRef(0)
  const running = useRef<Promise<void> | null>(null)
  const queued = useRef<Promise<void> | null>(null)
  const alive = useRef(true)

  const show = useCallback((next: T, online: boolean) => {
    known.current = next
    setData(next)
    setUpdatedAt(new Date())
    if (online) setProblem(null)
  }, [])

  /** Selesai setelah ada jawaban yang dimintanya sesudah dipanggil. Panggilan beruntun digabung. */
  const refresh = useCallback((): Promise<void> => {
    if (running.current) {
      queued.current ??= running.current.then(() => {
        queued.current = null
        return refresh()
      })
      return queued.current
    }
    const load = async () => {
      const before = events.current
      // Jawaban yang diminta sebelum sambungan putus tidak membuktikan apa-apa tentang sekarang.
      const cutsBefore = cuts.current
      const online = () => cuts.current === cutsBefore
      try {
        const response = await fetch(api, { cache: 'no-store', signal: AbortSignal.timeout(8_000) })
        if (response.status === 404) return setProblem('gone')
        if (!response.ok) throw new Error(String(response.status))
        const next = (await response.json()) as T
        if (stateOf) {
          const order = compareStates(stateOf(next), stateOf(known.current))
          if (order === 'older') return online() ? setProblem(null) : undefined
          // Ada siaran selagi menunggu, dan urutannya tidak bisa dipastikan: tanya sekali lagi.
          if (order === 'unknown' && events.current !== before) return void refresh()
        }
        show(next, online())
      } catch {
        if (alive.current) setProblem('offline')
      }
    }
    running.current = load().finally(() => { running.current = null })
    return running.current
  }, [api, stateOf, show])

  const receive = useEffectEvent((event: string, state: QueueState & { recalled?: number }) => {
    events.current++
    const order = stateOf ? compareStates(state, stateOf(known.current)) : 'newer'
    if (order === 'older') return
    if (order !== 'same') {
      const next = apply(known.current, state)
      if (next) show(next, navigator.onLine)
      else void refresh()
    }
    onEvent?.(event, state)
  })

  useEffect(() => {
    alive.current = true
    return () => { alive.current = false }
  }, [])

  const { url, key, topic } = live
  useEffect(() => {
    if (!active) return
    let stopped = false
    let connected = false
    let timer: ReturnType<typeof setTimeout>
    let disconnect = () => {}

    const check = async () => {
      clearTimeout(timer)
      if (!document.hidden) await refresh()
      clearTimeout(timer)
      if (!stopped) timer = setTimeout(check, connected ? SAFETY_CHECK : fallback)
    }
    const wake = () => { if (!document.hidden) void check() }
    const offline = () => {
      cuts.current++
      setProblem('offline')
      void check()
    }

    // Dimuat terpisah, supaya nomor tampil dulu di HP yang lambat.
    import('@supabase/realtime-js').then(({ RealtimeClient }) => {
      if (stopped) return
      const client = new RealtimeClient(url, { params: { apikey: key }, accessToken: async () => key })
      disconnect = () => { void client.disconnect() }
      const channel = client.channel(topic, { config: { private: true } })
      channel.on('broadcast', { event: '*' }, ({ event, payload }) => { if (!stopped) receive(event, payload) })
      channel.subscribe((status) => {
        if (stopped) return
        const now = status === 'SUBSCRIBED'
        // Yang terjadi selagi belum tersambung tidak disiarkan ulang, jadi ditanyakan.
        if (now || connected) {
          connected = now
          void check()
        }
      })
    }).catch(() => { /* tetap jalan dengan pengecekan berkala */ })

    timer = setTimeout(check, fallback)
    document.addEventListener('visibilitychange', wake)
    window.addEventListener('online', wake)
    window.addEventListener('offline', offline)
    return () => {
      stopped = true
      clearTimeout(timer)
      disconnect()
      document.removeEventListener('visibilitychange', wake)
      window.removeEventListener('online', wake)
      window.removeEventListener('offline', offline)
    }
  }, [url, key, topic, refresh, active, fallback])

  return { data, updatedAt, problem, refresh }
}

export function offlineText(updatedAt: Date | null) {
  const time = updatedAt?.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })
  return time ? `Sambungan terputus. Ini keadaan pukul ${time}.` : 'Sambungan terputus. Data ini mungkin sudah berubah.'
}
