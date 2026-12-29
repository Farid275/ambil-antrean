import { createHash, timingSafeEqual } from 'node:crypto'

/** Vercel mengirim `Authorization: Bearer <CRON_SECRET>`. Kunci yang kosong atau pendek selalu ditolak. */
export function isScheduler(authorization: string | null, secret: string | undefined) {
  if (!authorization || !secret || secret.length < 32) return false
  const digest = (text: string) => createHash('sha256').update(text).digest()
  return timingSafeEqual(digest(authorization), digest(`Bearer ${secret}`))
}
