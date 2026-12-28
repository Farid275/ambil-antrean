import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { createTestDb, newToken, type TestDb, type User } from './helpers'

let db: TestDb
let owner: User

beforeAll(async () => {
  db = await createTestDb(50)
  owner = await db.createUser()
})
afterAll(() => db.close())

const range = (n: number) => Array.from({ length: n }, (_, i) => i + 1)
const settle = async (jobs: Promise<unknown>[]) => {
  const results = await Promise.allSettled(jobs)
  return {
    ok: results.flatMap((r) => (r.status === 'fulfilled' ? [r.value as any] : [])),
    errors: results.flatMap((r) => (r.status === 'rejected' ? [(r.reason as Error).message] : [])),
  }
}

describe('permintaan yang datang bersamaan', () => {
  test('50 orang mengambil nomor: 50 nomor berbeda tanpa lompatan', async () => {
    const queue = await db.openQueue(owner)
    const { ok, errors } = await settle(range(50).map(() => db.take(queue.slug)))
    expect(errors).toEqual([])
    expect(ok.map((t) => t.number).sort((a, b) => a - b)).toEqual(range(50))
  })

  test('token yang sama dikirim 20 kali: tetap satu nomor', async () => {
    const queue = await db.openQueue(owner)
    const token = newToken()
    const { ok, errors } = await settle(range(20).map(() => db.take(queue.slug, token)))
    expect(errors).toEqual([])
    expect(new Set(ok.map((t) => t.number))).toEqual(new Set([1]))
    expect(await db.admin('select count(*)::int as n from public.tickets where session_id = $1', [queue.session])).toEqual([{ n: 1 }])
  })

  test('10 loket memanggil bersamaan: tidak ada yang mendapat orang yang sama', async () => {
    const queue = await db.openQueue(owner, 10)
    for (const _ of range(10)) await db.take(queue.slug)
    const { ok, errors } = await settle(queue.counters.map((c) => db.owner(owner, 'call_next', queue.id, c, null)))
    expect(errors).toEqual([])
    expect(ok.map((t) => t.number).sort((a, b) => a - b)).toEqual(range(10))
  })

  test('tombol panggil diketuk 10 kali: hanya satu orang yang maju', async () => {
    const queue = await db.openQueue(owner)
    for (const _ of range(5)) await db.take(queue.slug)
    const first = await db.owner(owner, 'call_next', queue.id, queue.counters[0], null)
    const { ok, errors } = await settle(range(10).map(() => db.owner(owner, 'call_next', queue.id, queue.counters[0], first.id)))
    expect(ok.map((t) => t.number)).toEqual([2])
    expect(new Set(errors)).toEqual(new Set(['stale']))
    expect(errors).toHaveLength(9)
  })

  test('batas orang menunggu tidak bisa ditembus dengan permintaan serentak', async () => {
    const queue = await db.openQueue(owner)
    await db.owner(owner, 'update_queue', queue.id, 'Klinik Sehat', 'A', 5, 7)
    const { ok, errors } = await settle(range(30).map(() => db.take(queue.slug)))
    expect(ok).toHaveLength(7)
    expect(new Set(errors)).toEqual(new Set(['queue_full']))
  })

  test('antrean dibuka 5 kali bersamaan: hanya satu sesi', async () => {
    const { id } = await db.owner(owner, 'create_queue', 'Bazar', 'B', 1, 5)
    const { ok, errors } = await settle(range(5).map(() => db.owner(owner, 'open_queue', id, false)))
    expect(ok).toHaveLength(1)
    expect(new Set(errors)).toEqual(new Set(['already_open']))
  })

  test('batas satu antrean untuk akun percobaan tidak bisa ditembus', async () => {
    const guest = await db.createUser(true)
    const { ok, errors } = await settle(range(8).map(() => db.owner(guest, 'create_queue', 'Coba', 'C', 1, 5)))
    expect(ok).toHaveLength(1)
    expect(new Set(errors)).toEqual(new Set(['too_many_queues']))
  })

  test('ambil, panggil, dan batal bercampur: version selalu berurutan', async () => {
    const queue = await db.openQueue(owner, 3)
    const tokens = range(20).map(() => newToken())
    await settle(tokens.slice(0, 10).map((t) => db.take(queue.slug, t)))
    const { errors } = await settle([
      ...tokens.slice(10).map((t) => db.take(queue.slug, t)),
      ...queue.counters.map((c) => db.owner(owner, 'call_next', queue.id, c, null)),
      ...tokens.slice(0, 5).map((t) => db.server('visitor_cancel', t)),
    ])
    // Pembatalan boleh ditolak kalau orangnya keburu dipanggil. Selain itu tidak boleh ada kesalahan.
    expect(errors.every((e) => e === 'stale')).toBe(true)
    const sent = await db.admin(`select (payload->>'version')::int as v from realtime.messages where topic = $1 order by id`, [`queue:${queue.id}`])
    expect(sent.map((r) => r.v)).toEqual(range(sent.length))
  })

  test('ditutup sambil memanggil: waktu selesai tidak pernah mendahului waktu panggil', async () => {
    for (const _ of range(5)) {
      const queue = await db.openQueue(owner, 5)
      for (const _ of range(5)) await db.take(queue.slug)
      await settle([
        ...queue.counters.map((c) => db.owner(owner, 'call_next', queue.id, c, null)),
        db.owner(owner, 'close_queue', queue.id),
      ])
      expect(await db.admin('select number from public.tickets where session_id = $1 and finished_at < called_at', [queue.session])).toEqual([])
    }
  })
})
