'use server'
import { redirect } from 'next/navigation'
import type { ErrorCode, Result } from '@/lib/errors'
import { isSignedIn } from '@/lib/owner'
import { ownerClient, rpc, signInAnonymously } from '@/lib/supabase'

// Kepemilikan diperiksa oleh database di setiap fungsi, bukan di berkas ini.
// Di sini hanya dipastikan ada sesi yang tanda tangannya sah.
async function run<T = null>(fn: string, args: Record<string, unknown>): Promise<Result<T>> {
  const signedIn = await isSignedIn().catch(() => null)
  if (!signedIn) return { ok: false, error: signedIn === null ? 'unavailable' : 'not_signed_in' }
  return rpc<T>(await ownerClient(), fn, args)
}

export async function tryDemo() {
  if (!(await isSignedIn())) {
    const error = await signInAnonymously()
    if (error) {
      console.error('masuk anonim gagal', error.code)
      throw new Error('Tidak bisa memulai percobaan')
    }
  }
  redirect('/antrean/baru')
}

export interface CreateState {
  error: ErrorCode | null
  values: { name: string; prefix: string; counters: string; minutes: string }
}

export async function createQueue(_previous: CreateState, form: FormData): Promise<CreateState> {
  const text = (key: string) => String(form.get(key) ?? '')
  const values = { name: text('name'), prefix: text('prefix').trim().toUpperCase(), counters: text('counters'), minutes: text('minutes') }
  const [counters, minutes] = [Number(values.counters), Number(values.minutes)]
  if (!Number.isInteger(counters) || !Number.isInteger(minutes)) return { error: 'invalid_input', values }
  const result = await run<{ id: string }>('create_queue', { p_name: values.name, p_prefix: values.prefix, p_counters: counters, p_est_minutes: minutes })
  if (!result.ok) return { error: result.error, values }
  redirect(`/antrean/${result.data.id}`)
}

export const openQueue = async (queue: string, resume: boolean) => run<string>('open_queue', { p_queue: queue, p_resume: resume })
export const pauseQueue = async (queue: string, paused: boolean) => run('pause_queue', { p_queue: queue, p_paused: paused })
export const closeQueue = async (queue: string) => run('close_queue', { p_queue: queue })
export const callNext = async (queue: string, counter: string, current: string | null) =>
  run('call_next', { p_queue: queue, p_counter: counter, p_current: current })
export const skipTicket = async (ticket: string) => run('skip_ticket', { p_ticket: ticket })
export const recallTicket = async (ticket: string) => run('recall_ticket', { p_ticket: ticket })
export const returnTicket = async (ticket: string) => run('return_ticket', { p_ticket: ticket })
export const cancelTicket = async (ticket: string) => run('cancel_ticket', { p_ticket: ticket })
export const addTicket = async (queue: string, name: string) => run<{ number: number }>('add_ticket', { p_queue: queue, p_name: name })
