import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { createTestDb, newToken, type Role, type TestDb, type User } from './helpers'

const OWNER_FUNCTIONS = [
  'add_counter', 'add_ticket', 'call_next', 'cancel_ticket', 'close_queue', 'create_queue', 'delete_queue', 'finish_ticket',
  'open_queue', 'pause_queue', 'recall_ticket', 'return_ticket', 'skip_ticket', 'update_counter', 'update_queue',
]
/** Bacaan pemilik: berjalan dengan haknya sendiri, jadi tidak punya pasangan di skema private. */
const OWNER_READS = ['owner_queue', 'owner_queues', 'owner_settings']
const SERVER_FUNCTIONS = ['run_cleanup', 'visitor_cancel', 'visitor_queue', 'visitor_take', 'visitor_ticket']
const TABLES = ['queues', 'counters', 'sessions', 'tickets']
const DENIED = /permission denied/

let db: TestDb
let alice: User
let mallory: User
let queue: Awaited<ReturnType<TestDb['openQueue']>>
let called: { id: string }
let waiting: { id: string }
let skipped: { id: string }

beforeAll(async () => {
  db = await createTestDb()
  alice = await db.createUser()
  mallory = await db.createUser()
  queue = await db.openQueue(alice, 2)
  await db.take(queue.slug, newToken(), 'Budi Rahasia')
  await db.take(queue.slug, newToken(), 'Sari Rahasia')
  await db.take(queue.slug, newToken(), 'Tono Rahasia')
  skipped = await db.owner(alice, 'call_next', queue.id, queue.counters[0], null)
  await db.owner(alice, 'skip_ticket', skipped.id)
  called = await db.owner(alice, 'call_next', queue.id, queue.counters[0], null)
  waiting = (await db.admin(`select id from public.tickets where status = 'waiting'`))[0] as { id: string }
})
afterAll(() => db.close())

const executable = async (role: Role, schema: string) =>
  (await db.admin(
    `select p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = $2 and has_function_privilege($1, p.oid, 'execute') order by 1`,
    [role, schema],
  )).map((r) => r.proname)

describe('daftar izin', () => {
  test('RLS aktif di semua tabel public', async () => {
    const rows = await db.admin(`select relname, relrowsecurity from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r' order by 1`)
    expect(rows).toEqual([...TABLES].sort().map((relname) => ({ relname, relrowsecurity: true })))
  })

  test('setiap peran hanya bisa menjalankan fungsi yang terdaftar', async () => {
    for (const schema of ['public', 'private']) {
      expect(await executable('anon', schema)).toEqual([])
      expect(await executable('authenticated', schema)).toEqual(schema === 'public' ? [...OWNER_FUNCTIONS, ...OWNER_READS].sort() : OWNER_FUNCTIONS)
      expect(await executable('service_role', schema)).toEqual(SERVER_FUNCTIONS)
    }
  })

  test('fungsi dan tabel yang dibuat nanti tidak otomatis terbuka', async () => {
    const client = await db.pool.connect()
    try {
      await client.query('begin')
      await client.query(`create function public.nanti() returns int language sql as 'select 1'; create table public.nanti_t (id int)`)
      const { rows } = await client.query(
        `select r, has_function_privilege(r, 'public.nanti()', 'execute') as f, has_table_privilege(r, 'public.nanti_t', 'select,insert,update,delete') as t
         from unnest(array['anon', 'authenticated', 'service_role']) r`,
      )
      expect(rows.every((r) => !r.f && !r.t)).toBe(true)
    } finally {
      await client.query('rollback')
      client.release()
    }
  })

  test('semua fungsi mengunci search_path', async () => {
    const rows = await db.admin(
      `select p.proname from pg_proc p where p.pronamespace in ('public'::regnamespace, 'private'::regnamespace)
       and not coalesce(p.proconfig, '{}') @> array['search_path=""']`,
    )
    expect(rows).toEqual([])
  })

  test('security definer hanya ada di skema private', async () => {
    expect(await db.admin(`select proname from pg_proc where pronamespace = 'public'::regnamespace and prosecdef`)).toEqual([])
  })
})

describe('tabel tidak bisa disentuh langsung', () => {
  test.each(TABLES)('%s: pengunjung dan server tidak bisa membaca', async (table) => {
    await expect(db.as('anon', null, `select 1 from public.${table}`)).rejects.toThrow(DENIED)
    await expect(db.as('service_role', null, `select 1 from public.${table}`)).rejects.toThrow(DENIED)
  })

  test.each(TABLES)('%s: pemilik sendiri pun tidak bisa menulis langsung', async (table) => {
    await expect(db.as('authenticated', alice, `delete from public.${table}`)).rejects.toThrow(DENIED)
    await expect(db.as('authenticated', alice, `update public.${table} set id = gen_random_uuid()`)).rejects.toThrow(DENIED)
    await expect(db.as('authenticated', alice, `insert into public.${table} default values`)).rejects.toThrow(DENIED)
    await expect(db.as('authenticated', alice, `truncate public.${table} cascade`)).rejects.toThrow(DENIED)
  })

  test.each(['token_hash', 'network_hash', '*'])('kolom rahasia nomor (%s) tidak bisa dibaca pemilik', async (column) => {
    await expect(db.as('authenticated', alice, `select ${column} from public.tickets`)).rejects.toThrow(DENIED)
  })
})

describe('pemilik lain', () => {
  test.each(TABLES)('%s: Alice melihat datanya, Mallory tidak', async (table) => {
    expect((await db.as('authenticated', alice, `select id from public.${table}`)).length).toBeGreaterThan(0)
    expect(await db.as('authenticated', mallory, `select id from public.${table}`)).toEqual([])
  })

  test('Mallory tidak bisa menjalankan satu pun fungsi pemilik pada antrean Alice', async () => {
    const attacks: [string, ...unknown[]][] = [
      ['update_queue', queue.id, 'Diretas', 'X', 5, 10],
      ['delete_queue', queue.id],
      ['add_counter', queue.id, 'Palsu'],
      ['update_counter', queue.counters[1], 'Palsu', false],
      ['open_queue', queue.id, true],
      ['pause_queue', queue.id, true],
      ['close_queue', queue.id],
      ['call_next', queue.id, queue.counters[1], null],
      ['finish_ticket', called.id],
      ['skip_ticket', called.id],
      ['recall_ticket', called.id],
      ['return_ticket', skipped.id],
      ['cancel_ticket', waiting.id],
      ['add_ticket', queue.id, 'Palsu'],
    ]
    expect([...attacks.map(([fn]) => fn), 'create_queue'].sort()).toEqual(OWNER_FUNCTIONS)
    const state = () => db.admin(`select (select jsonb_agg(q) from public.queues q) q, (select jsonb_agg(c order by id) from public.counters c) c,
      (select jsonb_agg(s) from public.sessions s) s, (select jsonb_agg(t order by id) from public.tickets t) t`)
    const before = await state()
    for (const [fn, ...args] of attacks) {
      await expect(db.owner(mallory, fn, ...args), fn).rejects.toThrow('not_found')
    }
    expect(await state()).toEqual(before)
  })

  test('halaman pemilik hanya memuat antrean sendiri, tanpa token', async () => {
    const own = await db.owner(alice, 'owner_queue', queue.id)
    expect(own).toMatchObject({ id: queue.id, status: 'open', can_resume: false })
    expect(own.tickets.map((t: { status: string }) => t.status).sort()).toEqual(['called', 'skipped', 'waiting'])
    expect(Object.keys(own.tickets[0]).sort()).toEqual(['counter_id', 'id', 'name', 'number', 'status'])
    expect(await db.owner(mallory, 'owner_queue', queue.id)).toBeNull()
    expect(await db.owner(alice, 'owner_queues')).toMatchObject([{ id: queue.id, waiting: 1 }])
    expect(await db.owner(mallory, 'owner_queues')).toEqual([])
    expect(await db.owner(alice, 'owner_settings', queue.id)).toMatchObject({ id: queue.id, in_line: 2 })
    expect(await db.owner(mallory, 'owner_settings', queue.id)).toBeNull()
  })

  test('Mallory tidak bisa memanggil antrean Alice ke loketnya, atau antreannya ke loket Alice', async () => {
    const own = await db.openQueue(mallory)
    await expect(db.owner(mallory, 'call_next', queue.id, own.counters[0], null)).rejects.toThrow('not_found')
    await expect(db.owner(mallory, 'call_next', own.id, queue.counters[1], null)).rejects.toThrow('not_found')
  })

  test('tanpa identitas, fungsi pemilik menolak', async () => {
    await expect(db.as('authenticated', null, `select public.create_queue('X', 'A', 1, 5)`)).rejects.toThrow('not_signed_in')
    await expect(db.as('authenticated', null, 'select public.close_queue($1)', [queue.id])).rejects.toThrow('not_found')
  })
})

describe('siaran Realtime', () => {
  const read = async (role: Role, topic: string) => {
    const client = await db.pool.connect()
    try {
      await client.query('begin')
      await client.query(`select set_config('realtime.topic', $1, true)`, [topic])
      await client.query(`set local role ${role}`)
      return (await client.query('select id from realtime.messages')).rowCount
    } finally {
      await client.query('rollback')
      client.release()
    }
  }

  test('pengunjung bisa menerima, hanya di saluran antrean', async () => {
    expect(await read('anon', `queue:${queue.id}`)).toBeGreaterThan(0)
    expect(await read('anon', 'saluran-lain')).toBe(0)
  })

  test.each(['anon', 'authenticated'] as const)('%s tidak bisa mengirim panggilan palsu', async (role) => {
    await expect(
      db.as(role, mallory, `insert into realtime.messages (topic, extension, event, payload, private) values ($1, 'broadcast', 'change', '{}', true)`, [`queue:${queue.id}`]),
    ).rejects.toThrow(/row-level security/)
  })

  test('isi siaran hanya kunci yang diizinkan, tanpa nama, token, atau id nomor', async () => {
    await db.owner(alice, 'recall_ticket', called.id)
    const rows = await db.admin('select payload, private from realtime.messages where topic = $1', [`queue:${queue.id}`])
    const allowed = ['session', 'version', 'status', 'name', 'prefix', 'called', 'waiting', 'minutes_per_person', 'active_counters', 'recalled']
    for (const { payload, private: isPrivate } of rows) {
      expect(isPrivate).toBe(true)
      expect(allowed).toEqual(expect.arrayContaining(Object.keys(payload)))
      for (const c of payload.called) expect(Object.keys(c).sort()).toEqual(['counter', 'number'])
    }
    const text = JSON.stringify(rows)
    expect(text).not.toMatch(/Rahasia/)
    for (const t of await db.admin(`select id, encode(token_hash, 'hex') as h from public.tickets`)) {
      expect(text).not.toContain(t.id)
      expect(text).not.toContain(t.h)
    }
  })
})

describe('masukan jahat', () => {
  test.each(['', 'abc', 'g'.repeat(64), 'A'.repeat(64), `${'a'.repeat(64)}\n`, `' or 1=1 --`, null])('token %j ditolak', async (token) => {
    for (const [fn, ...args] of [['visitor_ticket', token], ['visitor_cancel', token], ['visitor_take', queue.slug, token, null, newToken()]] as const) {
      await expect(db.server(fn, ...args), fn).rejects.toThrow('invalid_token')
    }
  })

  test('nama disimpan apa adanya sebagai teks, karakter kendali dibuang', async () => {
    const name = `<b>x</b>'; drop table--`
    expect((await db.take(queue.slug, newToken(), `  ${name}\n\t `)).name).toBe(name)
    expect((await db.take(queue.slug, newToken(), ' \n ')).name).toBeNull()
    expect((await db.take(queue.slug, newToken(), '\u202Eidu\u2066B\u200F')).name).toBe('iduB')
    expect((await db.take(queue.slug, newToken(), 'Ayu 👩‍👧')).name).toBe('Ayu 👩‍👧')
    await expect(db.take(queue.slug, newToken(), 'x'.repeat(41))).rejects.toThrow('text_too_long')
  })

  test('nilai kosong dan di luar batas ditolak', async () => {
    const bad: unknown[][] = [[null, 'A', 1, 5], [' ', 'A', 1, 5], ['X', 'a', 1, 5], ['X', 'ABC', 1, 5], ['X', null, 1, 5], ['X', 'A', 0, 5], ['X', 'A', 21, 5], ['X', 'A', null, 5], ['X', 'A', 1, 0], ['X', 'A', 1, null]]
    for (const args of bad) await expect(db.owner(alice, 'create_queue', ...args), JSON.stringify(args)).rejects.toThrow('invalid_input')
    for (const max of [0, -1, 501, null]) await expect(db.owner(alice, 'update_queue', queue.id, 'X', 'A', 5, max)).rejects.toThrow('invalid_input')
    await expect(db.owner(alice, 'open_queue', queue.id, null)).rejects.toThrow('invalid_input')
    await expect(db.owner(alice, 'pause_queue', queue.id, null)).rejects.toThrow('invalid_input')
  })

  test('satu jaringan dibatasi 10 nomor per menit, jaringan lain tidak terganggu', async () => {
    const busy = await db.openQueue(alice)
    const network = newToken()
    for (let i = 0; i < 10; i++) await db.take(busy.slug, newToken(), null, network)
    await expect(db.take(busy.slug, newToken(), null, network)).rejects.toThrow('too_fast')
    expect((await db.take(busy.slug)).number).toBe(11)
  })

  test('mengambil lalu membatalkan berulang kali tetap terkena batas', async () => {
    const busy = await db.openQueue(alice)
    const network = newToken()
    for (let i = 0; i < 10; i++) {
      const token = newToken()
      await db.take(busy.slug, token, null, network)
      await db.server('visitor_cancel', token)
    }
    await expect(db.take(busy.slug, newToken(), null, network)).rejects.toThrow('too_fast')
  })

  test('token dari antrean lain tidak membocorkan nomornya', async () => {
    const other = await db.openQueue(alice)
    const token = newToken()
    await db.take(other.slug, token)
    await expect(db.take(queue.slug, token)).rejects.toThrow('invalid_token')
  })
})
