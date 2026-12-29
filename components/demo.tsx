'use client'
import { useEffect, useRef, useState } from 'react'
import { Ticket } from '@/components/ticket'
import { estimateWait, formatNumber, formatWait } from '@/lib/format'

const NAMES = ['Rina', 'Dedi', 'Sari', 'Bayu', 'Wulan', 'Hasan', 'Maya', 'Yoga']
const COUNTER = 'Loket 1'
const label = (number: number) => formatNumber('A', number)
const nameOf = (number: number) => NAMES[number % NAMES.length]!

/** HP di contoh memegang satu nomor sampai dipanggil, lalu menjadi orang keempat berikutnya. */
const phoneNumber = (called: number) => 15 + 4 * Math.ceil((called - 15) / 4)

const FIRST = 12
const NEXT_CALL = 3_400
/** Lebih lama saat HP-nya yang dipanggil, dan setelah pengunjung menekan sendiri. */
const LONG = 6_000
/** Tombol di panel turun sebentar sebelum memanggil. */
const PRESS = 180
/** Jeda kecil sampai TV dan HP ikut, supaya terlihat panel yang menyebabkannya. */
const TRAVEL = 220
/** TV menyala lime sebentar untuk panggilan baru, seperti layar aslinya. */
const HIGHLIGHT = 1_900

/** Satu antrean contoh di tiga layar. Semuanya di browser, tidak menyentuh server. */
export function Demo() {
  const [panel, setPanel] = useState(FIRST)
  const [screens, setScreens] = useState(FIRST)
  const [settled, setSettled] = useState(FIRST)
  const [playing, setPlaying] = useState(false)
  const [pressed, setPressed] = useState(false)
  const [visible, setVisible] = useState(false)
  const byHand = useRef(false)
  const stage = useRef<HTMLDivElement>(null)

  // Tidak bergerak sendiri kalau perangkat meminta gerakan dikurangi.
  useEffect(() => setPlaying(!matchMedia('(prefers-reduced-motion: reduce)').matches), [])

  useEffect(() => {
    let onScreen = false
    const update = () => setVisible(onScreen && !document.hidden)
    const observer = new IntersectionObserver(([entry]) => { onScreen = entry!.isIntersecting; update() }, { threshold: 0.3 })
    observer.observe(stage.current!)
    document.addEventListener('visibilitychange', update)
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', update) }
  }, [])

  useEffect(() => {
    if (!playing || !visible) return
    const wait = byHand.current || panel === phoneNumber(panel) ? LONG : NEXT_CALL
    const press = setTimeout(() => setPressed(true), wait - PRESS)
    const call = setTimeout(() => { byHand.current = false; setPressed(false); setPanel(panel + 1) }, wait)
    return () => { clearTimeout(press); clearTimeout(call); setPressed(false) }
  }, [playing, visible, panel])

  useEffect(() => {
    const timer = setTimeout(() => setScreens(panel), TRAVEL)
    return () => clearTimeout(timer)
  }, [panel])

  useEffect(() => {
    const timer = setTimeout(() => setSettled(screens), HIGHLIGHT)
    return () => clearTimeout(timer)
  }, [screens])

  const mine = phoneNumber(screens)
  const ahead = mine - screens - 1
  const wait = estimateWait(ahead, 5, 1)
  const called = mine === screens

  return (
    <div className="demo" ref={stage} role="group" aria-label="Contoh antrean di tiga layar">
      <div className="demo-tv" aria-hidden="true">
        <p className="demo-label">Layar TV</p>
        <div className="tv">
          <p className="demo-place">Klinik Sehat</p>
          <div className={`tv-now ${settled === screens ? '' : 'is-fresh'}`}>
            <p className="tv-label">Sedang dipanggil</p>
            <p className="tv-number"><span key={screens}>{label(screens)}</span></p>
            <p className="tv-counter">Silakan ke {COUNTER}</p>
          </div>
          <div className="tv-next">
            <p>Berikutnya</p>
            <p className="demo-next">{[1, 2, 3].map((i) => <span key={i}>{label(screens + i)}</span>)}</p>
          </div>
        </div>
      </div>

      <div className="demo-phone" aria-hidden="true">
        <p className="demo-label">HP pengunjung</p>
        <div className={`phone ${called ? 'is-called' : ''}`}>
          <p className="demo-place">Klinik Sehat</p>
          <Ticket label={`Nomor ${nameOf(mine)}`} number={label(mine)}>
            <p className="ticket-title">{called ? 'Giliran kamu' : wait ? `${ahead} orang lagi` : 'Kamu berikutnya'}</p>
            <p className="phone-text">{called ? `Silakan ke ${COUNTER}.` : wait ? formatWait(wait) : 'Bersiaplah di dekat loket.'}</p>
            <div className="people">
              {[3, 2, 1].map((place) => <span key={place} className={place > ahead ? 'is-gone' : ''} />)}
              <span className="is-you" />
            </div>
          </Ticket>
        </div>
      </div>

      <div className="demo-panel">
        <p className="demo-label">Panel petugas</p>
        <div className="demo-desk">
          <div className="now is-called">
            <p>Sedang dipanggil</p>
            <p className="now-number"><span key={panel}>{label(panel)}</span></p>
            <p className="demo-name">{nameOf(panel)}</p>
            <button className={`button ${pressed ? 'is-pressed' : ''}`} type="button" onClick={() => { byHand.current = true; setPanel(panel + 1) }}>
              Panggil {label(panel + 1)}
            </button>
          </div>
          <div className="demo-list" aria-hidden="true">
            <p>Menunggu</p>
            <ol className="rows">
              {[1, 2, 3, 4].map((i) => <li key={panel + i}><strong>{label(panel + i)}</strong><span>{nameOf(panel + i)}</span></li>)}
            </ol>
          </div>
        </div>
      </div>

      <div className="demo-controls">
        <p className="hint">Tekan tombol di panel, lalu lihat TV dan HP ikut berubah.</p>
        <button className="button glass" type="button" onClick={() => setPlaying(!playing)}>{playing ? 'Jeda contoh' : 'Jalankan contoh'}</button>
      </div>
    </div>
  )
}
