'use client'
import { useEffect, useState } from 'react'
import { encode } from 'uqr'

/** Alamat halaman ambil nomor. Kosong sampai alamat situsnya diketahui di browser. */
export function useVisitorUrl(slug: string, origin: string | null) {
  const [url, setUrl] = useState(origin ? `${origin}/a/${slug}` : '')
  useEffect(() => { if (!origin) setUrl(`${location.origin}/a/${slug}`) }, [slug, origin])
  return url
}

/**
 * Di kertas (`print`), koreksinya lebih kuat karena poster bisa kotor atau terlipat. Tepi
 * putih yang wajib ada di sekeliling kode disediakan oleh kertasnya, minimal 4 kotak.
 */
export function QrCode({ url, print = false }: { url: string; print?: boolean }) {
  const { size, data } = encode(url, print ? { ecc: 'Q', border: 0 } : { ecc: 'M', border: 4 })
  const path = data.flatMap((row, y) => row.flatMap((on, x) => (on ? `M${x} ${y}h1v1h-1z` : []))).join('')
  return (
    <svg className="qr" viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`Kode QR ke ${url}`} shapeRendering="crispEdges">
      <path fill="#fff" d={`M0 0h${size}v${size}H0z`} />
      <path fill="#0c2a22" d={path} />
    </svg>
  )
}
