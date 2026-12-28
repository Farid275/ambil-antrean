'use client'
import Link from 'next/link'
import { QrCode, useVisitorUrl } from '@/components/qr-code'

const LOCAL = /^https?:\/\/(localhost|127\.|\[::1\])/

export function Poster({ id, name, slug, origin, temporary }: { id: string; name: string; slug: string; origin: string | null; temporary: boolean }) {
  const url = useVisitorUrl(slug, origin)
  return (
    <main className="poster-page">
      <div className="poster-tools">
        <h1>Poster QR</h1>
        <p className="lead">Ukuran A4. Tempel di pintu masuk atau di meja depan. Di jendela cetak, kamu juga bisa menyimpannya sebagai PDF.</p>
        {temporary && <p className="notice">Ini antrean percobaan. QR-nya berhenti berfungsi setelah antreannya dihapus otomatis.</p>}
        {LOCAL.test(url) && <p className="notice">Aplikasi sedang berjalan di laptop, jadi QR ini belum bisa dibuka dari HP.</p>}
        <div className="actions">
          <button className="button" type="button" disabled={!url} onClick={() => window.print()}>Cetak poster</button>
          <Link className="button is-quiet" href={`/antrean/${id}`}>Kembali ke panel</Link>
        </div>
      </div>

      <article className={`poster ${name.length > 28 ? 'has-long-name' : ''}`} aria-label="Pratinjau poster">
        <header>
          <p className="poster-name">{name}</p>
          <p className="poster-lead">Scan untuk ambil nomor antrean</p>
        </header>
        <div className="poster-code">{url && <QrCode url={url} print />}</div>
        <ol>
          <li>Buka kamera HP, lalu arahkan ke kode di atas.</li>
          <li>Ketuk <strong>Ambil nomor</strong>. Tidak perlu akun atau aplikasi.</li>
          <li>Tunggu di mana saja. HP-mu menampilkan sisa antrean dan giliranmu.</li>
        </ol>
        <p className="poster-url">Atau buka {url.replace(/^https?:\/\//, '')}</p>
      </article>
    </main>
  )
}
