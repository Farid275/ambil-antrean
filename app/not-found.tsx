import Link from 'next/link'

export default function NotFound() {
  return (
    <main className="visitor">
      <h1>Halaman ini tidak ditemukan</h1>
      <p className="lead">Antreannya mungkin sudah dihapus, atau alamatnya salah ketik. Coba scan ulang QR di tempatnya.</p>
      <Link className="button is-quiet" href="/">Ke halaman depan</Link>
    </main>
  )
}
