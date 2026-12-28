'use client'

export default function ErrorPage({ reset }: { reset: () => void }) {
  return (
    <main className="visitor">
      <h1>Halaman ini gagal dimuat</h1>
      <p className="lead">Periksa sambunganmu, lalu coba lagi. Nomor antreanmu tidak hilang.</p>
      <button className="button" type="button" onClick={reset}>Coba lagi</button>
    </main>
  )
}
