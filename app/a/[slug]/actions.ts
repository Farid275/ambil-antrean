'use server'
import type { Result } from '@/lib/errors'
import { cancelTicket, takeTicket } from '@/lib/visitor'

// Argumen aksi server datang dari luar, jadi jenisnya tetap diperiksa.
export async function take(slug: string, token: string, name: string): Promise<Result> {
  if (typeof slug !== 'string' || typeof name !== 'string') return { ok: false, error: 'invalid_input' }
  const result = await takeTicket(slug, token, name)
  return result.ok ? { ok: true, data: null } : result
}

export async function cancel(token: string): Promise<Result> {
  return cancelTicket(token)
}
