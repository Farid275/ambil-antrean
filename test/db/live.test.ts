import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { RealtimeClient } from '@supabase/realtime-js'
import { createClient } from '@supabase/supabase-js'
import { afterAll, beforeAll, expect, test } from 'vitest'
import type { QueueState } from '../../lib/types'
import { startSupabaseLocal } from '../../scripts/supabase-local.ts'

let local: Awaited<ReturnType<typeof startSupabaseLocal>>
const clients: RealtimeClient[] = []
beforeAll(async () => { local = await startSupabaseLocal() }, 60_000)
afterAll(async () => {
  await Promise.all(clients.map((client) => client.disconnect()))
  await local.stop()
})

const options = { auth: { persistSession: false, autoRefreshToken: false } }

async function openQueue() {
  const owner = createClient(local.env.SUPABASE_URL, local.env.SUPABASE_PUBLISHABLE_KEY, options)
  await owner.auth.signInAnonymously()
  const { data: queue } = await owner.rpc('create_queue', { p_name: 'Uji', p_prefix: 'A', p_counters: 1, p_est_minutes: 5 })
  await owner.rpc('open_queue', { p_queue: queue.id, p_resume: false })
  return { owner, id: queue.id as string, slug: queue.slug as string }
}

function join(topic: string, isPrivate = true) {
  const key = local.env.SUPABASE_PUBLISHABLE_KEY
  const client = new RealtimeClient(`${local.env.SUPABASE_URL.replace('http', 'ws')}/realtime/v1`, { params: { apikey: key }, accessToken: async () => key })
  clients.push(client)
  const received: { event: string; payload: QueueState }[] = []
  const channel = client.channel(topic, { config: { private: isPrivate } })
  channel.on('broadcast', { event: '*' }, ({ event, payload }) => received.push({ event, payload }))
  const status = new Promise<string>((resolve) => { channel.subscribe((value) => resolve(value)) })
  return { status, received, channel }
}

const hash = () => createHash('sha256').update(randomBytes(16)).digest('hex')

test('100 layar menerima semua perubahan, berurutan, saat 50 orang mengambil nomor bersamaan', async () => {
  const { id, slug } = await openQueue()
  const screens = Array.from({ length: 100 }, () => join(`queue:${id}`))
  expect(new Set(await Promise.all(screens.map((s) => s.status)))).toEqual(new Set(['SUBSCRIBED']))

  const server = createClient(local.env.SUPABASE_URL, local.env.SUPABASE_SECRET_KEY, options)
  const results = await Promise.all(Array.from({ length: 50 }, () =>
    server.rpc('visitor_take', { p_slug: slug, p_token_hash: hash(), p_name: 'Rahasia', p_network_hash: hash() })))
  expect(results.filter((r) => r.error)).toEqual([])

  await expect.poll(() => screens.every((s) => s.received.length === 50), { timeout: 15_000 }).toBe(true)
  for (const { received } of screens) {
    expect(received.map((r) => r.payload.version)).toEqual(received.map((_, i) => received[0]!.payload.version + i))
    expect(received.at(-1)!.payload.waiting).toHaveLength(50)
  }
  expect(JSON.stringify(screens[0]!.received)).not.toContain('Rahasia')
}, 60_000)

test('saluran lain dan saluran publik ditolak', async () => {
  const { id } = await openQueue()
  expect(await join('semua').status).toBe('CHANNEL_ERROR')
  expect(await join('queue:bukan-uuid').status).toBe('CHANNEL_ERROR')
  expect(await join(`queue:${id}`, false).status).toBe('CHANNEL_ERROR')
})

test('siaran dari browser tidak sampai ke siapa pun, dan antrean lain tidak ikut terdengar', async () => {
  const mine = await openQueue()
  const other = await openQueue()
  const [listener, attacker] = [join(`queue:${mine.id}`), join(`queue:${mine.id}`)]
  await Promise.all([listener.status, attacker.status])
  await attacker.channel.send({ type: 'broadcast', event: 'change', payload: { session: randomUUID(), version: 999 } })
  await other.owner.rpc('pause_queue', { p_queue: other.id, p_paused: true })
  await mine.owner.rpc('pause_queue', { p_queue: mine.id, p_paused: true })
  await expect.poll(() => listener.received.length).toBe(1)
  expect(listener.received[0]!.payload).toMatchObject({ status: 'paused' })
})
