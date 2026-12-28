import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { createTestDb, newToken, type TestDb, type User } from './helpers'

let db: TestDb
let owner: User

beforeAll(async () => {
  db = await createTestDb()
  owner = await db.createUser()
})
afterAll(() => db.close())

const state = async (slug: string) => (await db.server('visitor_queue', slug)).state

describe('alur antrean', () => {
  test('ambil, panggil, selesai', async () => {
    const queue = await db.openQueue(owner)
    const token = newToken()
    expect(await db.take(queue.slug, token, 'Budi')).toMatchObject({ number: 1, status: 'waiting', name: 'Budi', queue: { prefix: 'A' } })
    await db.take(queue.slug)

    const first = await db.owner(owner, 'call_next', queue.id, queue.counters[0], null)
    expect(first).toMatchObject({ number: 1, name: 'Budi' })
    expect(await db.server('visitor_ticket', token)).toMatchObject({ status: 'called', counter: 'Loket 1' })
    expect(await state(queue.slug)).toMatchObject({ called: [{ number: 1, counter: 'Loket 1' }], waiting: [2] })

    const second = await db.owner(owner, 'call_next', queue.id, queue.counters[0], first.id)
    expect(await db.server('visitor_ticket', token)).toMatchObject({ status: 'done' })
    expect(await db.owner(owner, 'call_next', queue.id, queue.counters[0], second.id)).toBeNull()
    expect(await state(queue.slug)).toMatchObject({ called: [], waiting: [] })
  })

  test('yang dilewati kembali setelah dua orang terdepan', async () => {
    const queue = await db.openQueue(owner)
    for (let i = 0; i < 5; i++) await db.take(queue.slug)
    const first = await db.owner(owner, 'call_next', queue.id, queue.counters[0], null)
    await db.owner(owner, 'skip_ticket', first.id)
    await db.owner(owner, 'return_ticket', first.id)
    expect((await state(queue.slug)).waiting).toEqual([2, 3, 1, 4, 5])
  })

  test.each([0, 1, 2])('yang dilewati kembali saat %i orang menunggu, tetap di depan nomor baru', async (others) => {
    const queue = await db.openQueue(owner)
    for (let i = 0; i <= others; i++) await db.take(queue.slug)
    const first = await db.owner(owner, 'call_next', queue.id, queue.counters[0], null)
    await db.owner(owner, 'skip_ticket', first.id)
    await db.owner(owner, 'return_ticket', first.id)
    const last = (await db.take(queue.slug)).number
    expect((await state(queue.slug)).waiting).toEqual([...Array.from({ length: others }, (_, i) => i + 2), 1, last])
  })

  test('dijeda: nomor baru ditolak, panggilan tetap jalan', async () => {
    const queue = await db.openQueue(owner)
    await db.take(queue.slug)
    await db.owner(owner, 'pause_queue', queue.id, true)
    await expect(db.take(queue.slug)).rejects.toThrow('queue_paused')
    expect(await db.owner(owner, 'call_next', queue.id, queue.counters[0], null)).toMatchObject({ number: 1 })
    await db.owner(owner, 'pause_queue', queue.id, false)
    expect(await db.take(queue.slug)).toMatchObject({ number: 2 })
  })

  test('tutup lalu lanjutkan: urutan tetap; buka baru: mulai dari 1', async () => {
    const queue = await db.openQueue(owner)
    const token = newToken()
    for (const t of [newToken(), token, newToken()]) await db.take(queue.slug, t)
    await db.owner(owner, 'call_next', queue.id, queue.counters[0], null)
    await db.owner(owner, 'close_queue', queue.id)
    await expect(db.take(queue.slug)).rejects.toThrow('queue_closed')
    expect((await db.take(queue.slug, token)).number).toBe(2)
    expect(await db.server('visitor_ticket', token)).toMatchObject({ state: { status: 'closed' } })

    await db.owner(owner, 'open_queue', queue.id, true)
    expect(await state(queue.slug)).toMatchObject({ status: 'open', called: [], waiting: [1, 2, 3] })
    expect(await db.owner(owner, 'call_next', queue.id, queue.counters[0], null)).toMatchObject({ number: 1 })
    await db.owner(owner, 'close_queue', queue.id)
    await db.owner(owner, 'open_queue', queue.id, false)
    expect(await db.take(queue.slug)).toMatchObject({ number: 1 })
    expect(await db.owner(owner, 'call_next', queue.id, queue.counters[0], null)).toMatchObject({ number: 1 })
  })

  test('pengunjung hanya bisa membatalkan selama menunggu', async () => {
    const queue = await db.openQueue(owner)
    const [a, b] = [newToken(), newToken()]
    await db.take(queue.slug, a)
    await db.take(queue.slug, b)
    await db.server('visitor_cancel', b)
    await expect(db.server('visitor_cancel', b)).rejects.toThrow('stale')
    await db.owner(owner, 'call_next', queue.id, queue.counters[0], null)
    await expect(db.server('visitor_cancel', a)).rejects.toThrow('stale')
    expect(await state(queue.slug)).toMatchObject({ waiting: [] })
  })

  test('loket: yang sedang dipakai dan yang terakhir tidak bisa dimatikan', async () => {
    const queue = await db.openQueue(owner, 2)
    await db.take(queue.slug)
    const ticket = await db.owner(owner, 'call_next', queue.id, queue.counters[0], null)
    await expect(db.owner(owner, 'update_counter', queue.counters[0], 'Loket 1', false)).rejects.toThrow('counter_busy')
    await expect(db.owner(owner, 'update_counter', queue.counters[0], 'Loket 2', true)).rejects.toThrow('name_taken')
    await expect(db.owner(owner, 'add_counter', queue.id, 'Loket 2')).rejects.toThrow('name_taken')
    await db.owner(owner, 'finish_ticket', ticket.id)
    await db.owner(owner, 'update_counter', queue.counters[0], 'Loket 1', false)
    await expect(db.owner(owner, 'update_counter', queue.counters[1], 'Loket 2', false)).rejects.toThrow('last_counter')
    await expect(db.owner(owner, 'call_next', queue.id, queue.counters[0], null)).rejects.toThrow('not_found')
  })

  test('pengaturan memuat loket nonaktif, dan yang aktif lebih dulu', async () => {
    const queue = await db.openQueue(owner, 2)
    await db.owner(owner, 'update_counter', queue.counters[0], 'Loket 1', false)
    await db.owner(owner, 'update_queue', queue.id, 'Klinik', 'B', 7, 30)
    const settings = await db.owner(owner, 'owner_settings', queue.id)
    expect(settings).toMatchObject({ name: 'Klinik', prefix: 'B', est_minutes: 7, max_waiting: 30, in_line: 0 })
    expect(settings.counters.map((c: { name: string; is_active: boolean }) => [c.name, c.is_active])).toEqual([['Loket 2', true], ['Loket 1', false]])
  })

  test('awalan, nama, dan loket yang diganti langsung disiarkan', async () => {
    const queue = await db.openQueue(owner)
    await db.take(queue.slug)
    await db.owner(owner, 'call_next', queue.id, queue.counters[0], null)
    const last = async () => (await db.admin('select payload from realtime.messages where topic = $1 order by id desc limit 1', [`queue:${queue.id}`]))[0]!.payload
    await db.owner(owner, 'update_queue', queue.id, 'Klinik Baru', 'B', 5, 100)
    expect(await last()).toMatchObject({ name: 'Klinik Baru', prefix: 'B', version: 4 })
    await db.owner(owner, 'update_counter', queue.counters[0], 'Poli Gigi', true)
    expect(await last()).toMatchObject({ called: [{ number: 1, counter: 'Poli Gigi' }], version: 5 })
  })

  test('hapus antrean: layar diberi tahu, lalu semua datanya hilang', async () => {
    const queue = await db.openQueue(owner)
    const token = newToken()
    await db.take(queue.slug, token, 'Budi')
    await db.owner(owner, 'delete_queue', queue.id)
    const [message] = await db.admin('select payload from realtime.messages where topic = $1 order by id desc limit 1', [`queue:${queue.id}`])
    expect(message!.payload.status).toBe('closed')
    await expect(db.server('visitor_ticket', token)).rejects.toThrow('not_found')
    expect(await db.admin('select 1 from public.tickets where session_id = $1', [queue.session])).toEqual([])
  })

  test('antrean percobaan yang kedaluwarsa tidak menghalangi yang baru', async () => {
    const guest = await db.createUser(true)
    const { id } = await db.owner(guest, 'create_queue', 'Coba', 'C', 1, 5)
    await expect(db.owner(guest, 'create_queue', 'Coba', 'C', 1, 5)).rejects.toThrow('too_many_queues')
    await db.admin('update public.queues set expires_at = now() where id = $1', [id])
    await db.owner(guest, 'create_queue', 'Coba lagi', 'C', 1, 5)
    await db.admin('delete from auth.users where id = $1', [guest.id])
  })

  test('perkiraan memakai median setelah 3 layanan', async () => {
    const queue = await db.openQueue(owner)
    expect(await state(queue.slug)).toMatchObject({ minutes_per_person: 5, active_counters: 1 })
    for (const minutes of [2, 3, 60]) {
      const { id } = await db.owner(owner, 'add_ticket', queue.id, 'Tanpa HP')
      await db.owner(owner, 'call_next', queue.id, queue.counters[0], null)
      await db.owner(owner, 'finish_ticket', id)
      await db.admin(`update public.tickets set called_at = finished_at - $2 * interval '1 minute' where id = $1`, [id, minutes])
    }
    expect((await state(queue.slug)).minutes_per_person).toBe(3)
  })
})

test('tugas harian membersihkan yang lama dan membiarkan yang baru', async () => {
  const [old, fresh, lateOwner] = [await db.openQueue(owner), await db.openQueue(owner), await db.createUser()]
  const forgotten = await db.openQueue(lateOwner)
  const guest = await db.createUser(true)
  const demo = await db.openQueue(guest)
  const oldGuest = await db.createUser(true)
  for (const q of [old, fresh]) await db.take(q.slug, newToken(), 'Budi')
  await db.owner(owner, 'close_queue', old.id)
  await db.admin(`update public.sessions set closed_at = now() - interval '8 days' where id = $1`, [old.session])
  await db.admin(`update public.tickets set created_at = now() - interval '8 days' where session_id = $1`, [old.session])
  await db.admin(`update public.sessions set opened_at = now() - interval '25 hours' where id = $1`, [forgotten.session])
  const busy = await db.openQueue(lateOwner)
  await db.admin(`update public.sessions set opened_at = now() - interval '25 hours' where id = $1`, [busy.session])
  await db.take(busy.slug)
  await db.admin(`update public.queues set expires_at = now() where id = $1`, [demo.id])
  await db.admin(`update auth.users set created_at = now() - interval '3 days' where id = $1`, [oldGuest.id])

  await expect(db.server('visitor_queue', demo.slug)).rejects.toThrow('not_found')
  expect(await db.server('run_cleanup')).toEqual({ demo_queues: 1, anonymous_users: 1, sessions_closed: 1, names_removed: 1 })

  expect((await state(busy.slug)).status).toBe('open')
  expect((await db.server('visitor_queue', forgotten.slug)).state).toBeNull()

  const names = await db.admin('select session_id, name, network_hash is null as clean from public.tickets where session_id = any($1)', [[old.session, fresh.session]])
  expect(names).toEqual(expect.arrayContaining([
    { session_id: old.session, name: null, clean: true },
    { session_id: fresh.session, name: 'Budi', clean: false },
  ]))
})
