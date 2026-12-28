import 'server-only'
import { cache } from 'react'
import { isOutage } from './outage'
import { ownerClient, rpc } from './supabase'
import type { OwnerQueue, OwnerQueueSummary, OwnerSettings } from './types'

/**
 * Memeriksa tanda tangan sesi, bukan hanya isi cookie. Kalau layanannya terganggu,
 * hasilnya kesalahan, bukan "belum masuk". Tanpa itu, pemilik percobaan bisa
 * dibuatkan akun baru dan kehilangan antrean lamanya.
 */
export const isSignedIn = cache(async () => {
  const { data, error } = await (await ownerClient()).auth.getClaims()
  if (isOutage(error)) throw new Error('Layanan masuk tidak bisa dihubungi')
  return Boolean(data?.claims)
})

export const getOwnerQueues = async () => rpc<OwnerQueueSummary[]>(await ownerClient(), 'owner_queues')

export const getOwnerQueue = async (id: string) => rpc<OwnerQueue | null>(await ownerClient(), 'owner_queue', { p_queue: id })

export const getOwnerSettings = async (id: string) => rpc<OwnerSettings | null>(await ownerClient(), 'owner_settings', { p_queue: id })
