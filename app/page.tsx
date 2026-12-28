import Link from 'next/link'
import { Brand, PeopleAhead, Ticket } from '@/components/ticket'
import { isSignedIn } from '@/lib/owner'
import { tryDemo } from './antrean/actions'

export default async function Home() {
  const signedIn = await isSignedIn().catch(() => false)
  return (
    <div className="page">
      <header className="bar"><Brand /></header>
      <main className="home">
        <div className="stack">
          <h1>Ambil nomor antrean dari HP, tunggu di mana saja</h1>
          <p className="lead">Buat antrean untuk klinik, barbershop, atau bazar. Pengunjung mengambil nomor tanpa akun dan melihat gilirannya sendiri.</p>
          {signedIn ? (
            <Link className="button is-large" href="/antrean">Buka antreanku</Link>
          ) : (
            <form action={tryDemo}>
              <button className="button is-large">Coba buat antrean</button>
              <p className="hint">Tanpa akun. Antrean percobaan dihapus setelah 24 jam.</p>
            </form>
          )}
        </div>
        <figure>
          <Ticket label="Contoh nomor" number="A-015">
            <p className="ticket-title">2 orang lagi</p>
            <p>sekitar 8–13 menit</p>
            <PeopleAhead count={2} />
          </Ticket>
        </figure>
      </main>
    </div>
  )
}
