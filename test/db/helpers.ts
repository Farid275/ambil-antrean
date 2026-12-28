import { createHash, randomBytes, randomUUID } from 'node:crypto'
import pg from 'pg'
import { inject } from 'vitest'

export type Role = 'anon' | 'authenticated' | 'service_role'
export interface User {
  id: string
  anonymous?: boolean
}
interface Row {
  [key: string]: any
}

const config = (database: string): pg.PoolConfig => ({
  host: '127.0.0.1',
  port: inject('pgPort'),
  user: 'postgres',
  password: 'postgres',
  database,
})

/** Setiap berkas uji memakai database sendiri, jadi aman dijalankan bersamaan. */
export async function createTestDb(connections = 10) {
  const name = `test_${randomUUID().replaceAll('-', '')}`
  const root = new pg.Client(config('postgres'))
  await root.connect()
  await root.query(`create database ${name} template template_app`)
  await root.end()

  const pool = new pg.Pool({ ...config(name), max: connections })

  /** Menjalankan satu query sebagai peran tertentu, seperti lewat Data API. */
  async function as(role: Role, user: User | null, sql: string, params: unknown[] = []): Promise<Row[]> {
    const client = await pool.connect()
    try {
      await client.query('begin')
      const claims = user ? { sub: user.id, role, is_anonymous: user.anonymous ?? false } : { role }
      await client.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)])
      await client.query(`set local role ${role}`)
      const { rows } = await client.query(sql, params)
      await client.query('commit')
      return rows
    } catch (error) {
      await client.query('rollback')
      throw error
    } finally {
      client.release()
    }
  }

  const call = async (role: Role, user: User | null, fn: string, args: unknown[]) => {
    const list = args.map((_, i) => `$${i + 1}`).join(', ')
    return (await as(role, user, `select public.${fn}(${list}) as result`, args))[0]!.result
  }

  return {
    pool,
    as,
    /** Akses penuh, untuk menyiapkan dan memeriksa data. */
    admin: async (sql: string, params: unknown[] = []): Promise<Row[]> => (await pool.query(sql, params)).rows,
    owner: (user: User, fn: string, ...args: unknown[]) => call('authenticated', user, fn, args),
    server: (fn: string, ...args: unknown[]) => call('service_role', null, fn, args),
    async createUser(anonymous = false): Promise<User> {
      const { rows } = await pool.query('insert into auth.users (is_anonymous) values ($1) returning id', [anonymous])
      return { id: rows[0].id, anonymous }
    },
    /** Antrean yang sudah dibuka, lengkap dengan loketnya. */
    async openQueue(user: User, counters = 1) {
      const queue = await call('authenticated', user, 'create_queue', ['Klinik Sehat', 'A', counters, 5])
      const session = await call('authenticated', user, 'open_queue', [queue.id, false])
      const { rows } = await pool.query('select id from public.counters where queue_id = $1 order by name', [queue.id])
      return { id: queue.id as string, slug: queue.slug as string, session: session as string, counters: rows.map((r) => r.id as string) }
    },
    take: (slug: string, token = newToken(), name: string | null = null, network = newToken()) =>
      call('service_role', null, 'visitor_take', [slug, token, name, network]),
    close: () => pool.end(),
  }
}

export type TestDb = Awaited<ReturnType<typeof createTestDb>>

/** Hash token, seperti yang dikirim server ke database. */
export const newToken = () => createHash('sha256').update(randomBytes(16)).digest('hex')
