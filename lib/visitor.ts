import 'server-only'
import { createHash, createHmac } from 'node:crypto'
import { cache } from 'react'
import { clientAddress } from './address'
import { env } from './env'
import type { Result } from './errors'
import { rpc, serviceClient } from './supabase'
import { isToken } from './token'
import type { VisitorQueue, VisitorTicket } from './types'

/** Database hanya menerima dan menyimpan hash, tidak pernah tokennya. */
const hash = (token: string) => createHash('sha256').update(token).digest('hex')

/** Sidik jaringan untuk membatasi kecepatan. Kalau alamatnya tidak diketahui, semua berbagi satu jatah. */
const networkHash = async () =>
  createHmac('sha256', env.networkHashSecret).update((await clientAddress()) ?? 'tidak diketahui').digest('hex')

export const getQueue = cache((slug: string) => rpc<VisitorQueue>(serviceClient(), 'visitor_queue', { p_slug: slug }))

export const getTicket = cache(async (token: string): Promise<Result<VisitorTicket>> =>
  isToken(token) ? rpc<VisitorTicket>(serviceClient(), 'visitor_ticket', { p_token_hash: hash(token) }) : { ok: false, error: 'invalid_token' })

export async function takeTicket(slug: string, token: string, name: string): Promise<Result<VisitorTicket>> {
  if (!isToken(token)) return { ok: false, error: 'invalid_token' }
  return rpc(serviceClient(), 'visitor_take', { p_slug: slug, p_token_hash: hash(token), p_name: name, p_network_hash: await networkHash() })
}

export async function cancelTicket(token: string): Promise<Result> {
  if (!isToken(token)) return { ok: false, error: 'invalid_token' }
  return rpc(serviceClient(), 'visitor_cancel', { p_token_hash: hash(token) })
}
