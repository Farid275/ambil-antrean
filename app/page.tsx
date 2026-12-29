import Link from 'next/link'
import { Demo } from '@/components/demo'
import { Brand } from '@/components/ticket'
import { isSignedIn } from '@/lib/owner'
import { tryDemo } from './antrean/actions'

const SOURCE = 'https://github.com/Farid275/ambil-antrean'

export default async function Home() {
  const signedIn = await isSignedIn().catch(() => false)
  return (
    <div className="home-page">
      <header className="nav glass">
        <Brand />
        <nav aria-label="Utama">
          <a href="#cara-pakai">Cara pakai</a>
          <a href={SOURCE}>Kode sumber</a>
        </nav>
      </header>

      <main>
        <section className="home">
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
          <Demo />
        </section>

        <section className="home-section" id="cara-pakai">
          <h2>Cara pakai</h2>
          <ol className="steps">
            <li><h3>Buat antrean</h3><p>Isi nama tempat dan jumlah loket, lalu tekan Buka antrean.</p></li>
            <li><h3>Tempel QR-nya</h3><p>Cetak poster A4 yang sudah jadi, atau tampilkan QR di layar TV.</p></li>
            <li><h3>Panggil dari panel</h3><p>Satu tombol untuk memanggil orang berikutnya. HP dan TV langsung ikut berubah.</p></li>
          </ol>
        </section>

        <section className="home-section">
          <h2>Kalau keadaannya tidak ideal</h2>
          <dl className="cases">
            <div><dt>Sinyal putus</dt><dd>Nomor tidak hilang. Layar memberi tahu kalau datanya belum terbaru, lalu menyusul sendiri setelah tersambung.</dd></div>
            <div><dt>Banyak yang mengambil bersamaan</dt><dd>Setiap orang tetap mendapat nomor berbeda. Sudah diuji dengan 50 orang sekaligus.</dd></div>
            <div><dt>Pengunjung tidak membawa HP</dt><dd>Petugas bisa menambahkannya dari panel.</dd></div>
            <div><dt>Orangnya belum datang saat dipanggil</dt><dd>Lewati dulu, lalu kembalikan ke antrean setelah orangnya datang.</dd></div>
          </dl>
        </section>
      </main>

      <footer className="home-foot">
        <p>Ambil Antrean dibuat oleh Farid Akbar.</p>
        <a className="button glass" href={SOURCE}>Lihat kode di GitHub</a>
      </footer>
    </div>
  )
}
