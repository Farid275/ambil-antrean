import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { createServer, type IncomingMessage } from 'node:http'
import type { AddressInfo } from 'node:net'
import pg from 'pg'
import { WebSocketServer, type WebSocket } from 'ws'
import { startPostgres } from '../test/db/postgres.ts'

/**
 * Tiruan kecil Supabase untuk pengembangan dan uji di laptop, di atas PostgreSQL
 * sungguhan: hanya rpc, akun anonim, dan siaran Realtime dari database. Tidak pernah dipakai di produksi.
 * Kuncinya acak setiap kali dijalankan dan hanya mendengarkan di 127.0.0.1.
 */
export async function startSupabaseLocal(port = 0) {
  const postgres = await startPostgres()
  const pool = new pg.Pool({ host: '127.0.0.1', port: postgres.port, user: 'postgres', password: 'postgres', database: 'template_app' })
  let stopping = false
  pool.on('error', (error) => { if (!stopping) console.error('sambungan database lokal putus', error.message) })
  const jwtSecret = randomBytes(32)
  const publishableKey = `sb_publishable_${randomBytes(16).toString('hex')}`
  const secretKey = `sb_secret_${randomBytes(16).toString('hex')}`
  const refreshTokens = new Map<string, string>()

  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const sign = (data: string) => createHmac('sha256', jwtSecret).update(data).digest()

  function verify(token: string): Record<string, unknown> | null {
    const [header, payload, signature] = token.split('.')
    if (!header || !payload || !signature) return null
    const expected = sign(`${header}.${payload}`)
    const actual = Buffer.from(signature, 'base64url')
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null
    const claims = JSON.parse(Buffer.from(payload, 'base64url').toString())
    return claims.exp > Date.now() / 1000 ? claims : null
  }

  const publicUser = (id: string) => ({
    id, aud: 'authenticated', role: 'authenticated', is_anonymous: true, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString(),
  })

  function session(id: string) {
    const now = Math.floor(Date.now() / 1000)
    const body = `${encode({ alg: 'HS256', typ: 'JWT' })}.${encode({ sub: id, role: 'authenticated', aud: 'authenticated', is_anonymous: true, iat: now, exp: now + 3600 })}`
    const refresh = randomBytes(12).toString('hex')
    refreshTokens.set(refresh, id)
    return {
      access_token: `${body}.${sign(body).toString('base64url')}`,
      token_type: 'bearer', expires_in: 3600, expires_at: now + 3600, refresh_token: refresh, user: publicUser(id),
    }
  }

  async function rpc(fn: string, args: Record<string, unknown>, role: string, claims: object) {
    if (![fn, ...Object.keys(args)].every((name) => /^[a-z_]+$/.test(name))) return { status: 404, body: { message: 'nama tidak sah' } }
    const client = await pool.connect()
    try {
      await client.query('begin')
      await client.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify(claims)])
      await client.query(`set local role ${role}`)
      const list = Object.keys(args).map((name, i) => `${name} => $${i + 1}`).join(', ')
      const { rows } = await client.query(`select public.${fn}(${list}) as result`, Object.values(args))
      await client.query('commit')
      return { status: 200, body: rows[0].result === '' ? null : rows[0].result }
    } catch (error) {
      await client.query('rollback')
      const { code, message } = error as pg.DatabaseError
      return { status: code === '42501' ? 403 : 400, body: { code, message, details: null, hint: null } }
    } finally {
      client.release()
    }
  }

  async function readBody(request: IncomingMessage) {
    let text = ''
    for await (const chunk of request) text += chunk
    return text ? JSON.parse(text) : {}
  }

  async function handle(request: IncomingMessage): Promise<{ status: number; body: unknown }> {
    const url = new URL(request.url!, 'http://localhost')
    const bearer = request.headers.authorization?.replace(/^Bearer /, '') ?? ''
    const claims = verify(bearer)
    const body = request.method === 'POST' ? await readBody(request) : {}

    if (url.pathname.startsWith('/rest/v1/rpc/')) {
      const fn = url.pathname.slice('/rest/v1/rpc/'.length)
      if (claims) return rpc(fn, body, 'authenticated', claims)
      if (request.headers.apikey === secretKey) return rpc(fn, body, 'service_role', { role: 'service_role' })
      if (request.headers.apikey === publishableKey) return rpc(fn, body, 'anon', { role: 'anon' })
      return { status: 401, body: { message: 'kunci tidak sah' } }
    }
    if (url.pathname === '/auth/v1/signup') {
      const id = randomUUID()
      await pool.query('insert into auth.users (id, is_anonymous) values ($1, true)', [id])
      return { status: 200, body: session(id) }
    }
    if (url.pathname === '/auth/v1/token') {
      const id = refreshTokens.get(body.refresh_token)
      if (!id) return { status: 400, body: { error_code: 'refresh_token_not_found', msg: 'Invalid Refresh Token' } }
      refreshTokens.delete(body.refresh_token)
      return { status: 200, body: session(id) }
    }
    if (url.pathname === '/auth/v1/user') {
      return claims ? { status: 200, body: publicUser(claims.sub as string) } : { status: 403, body: { error_code: 'bad_jwt', msg: 'invalid JWT' } }
    }
    return { status: 404, body: { message: 'tidak ada di tiruan lokal' } }
  }

  const server = createServer((request, response) => {
    handle(request)
      .catch((error: Error) => ({ status: 500, body: { message: error.message } }))
      .then(({ status, body }) => {
        response.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body))
      })
  })

  // ------------------------------------------------------------ Realtime
  // Setiap baris baru di realtime.messages dikirim ke yang bergabung di salurannya.
  await pool.query(`
    create schema local_realtime;
    create function local_realtime.notify() returns trigger language plpgsql as $$
      begin perform pg_notify('local_realtime', new.id::text); return null; end $$;
    create trigger notify after insert on realtime.messages for each row execute function local_realtime.notify();
  `)
  const channels = new Map<string, Map<WebSocket, string>>()
  const listener = await pool.connect()
  await listener.query('listen local_realtime')
  let sending = Promise.resolve()
  listener.on('notification', ({ payload: id }) => {
    sending = sending.then(async () => {
      const { rows: [row] } = await pool.query('select topic, event, payload from realtime.messages where id = $1', [id])
      const topic = `realtime:${row.topic}`
      const text = JSON.stringify([null, null, topic, 'broadcast', { type: 'broadcast', event: row.event, payload: row.payload }])
      for (const socket of channels.get(topic)?.keys() ?? []) socket.send(text)
    }).catch((error: Error) => { if (!stopping) console.error('siaran lokal gagal', error.message) })
  })

  /** Seperti Supabase: mencoba membaca satu pesan di saluran itu dengan hak si pengunjung, lalu dibatalkan. */
  async function mayReceive(topic: string, token: unknown) {
    const claims = typeof token === 'string' ? verify(token) : null
    const client = await pool.connect()
    try {
      await client.query('begin')
      // Tanpa pemicu, supaya pesan percobaan ini tidak ikut disiarkan.
      await client.query(`set local session_replication_role = replica`)
      await client.query(`insert into realtime.messages (topic, extension) values ($1, 'broadcast')`, [topic])
      await client.query(`select set_config('realtime.topic', $1, true), set_config('request.jwt.claims', $2, true)`, [topic, JSON.stringify(claims ?? { role: 'anon' })])
      await client.query(`set local role ${claims ? 'authenticated' : 'anon'}`)
      const { rows } = await client.query('select count(*)::int as n from realtime.messages')
      return rows[0].n > 0
    } finally {
      await client.query('rollback')
      client.release()
    }
  }

  const sockets = new WebSocketServer({ noServer: true, maxPayload: 64 * 1024 })
  sockets.on('connection', (socket) => {
    socket.on('error', () => {})
    socket.on('close', () => { for (const members of channels.values()) members.delete(socket) })
    socket.on('message', async (data, binary) => {
      // Pesan biner adalah siaran dari klien. Tidak ada aturan yang mengizinkannya.
      if (binary) return
      const [joinRef, ref, topic, event, payload] = JSON.parse(String(data))
      const reply = (status: 'ok' | 'error', response = {}) => socket.send(JSON.stringify([joinRef, ref, topic, 'phx_reply', { status, response }]))
      if (event === 'heartbeat') return reply('ok')
      if (event === 'phx_leave') { channels.get(topic)?.delete(socket); return reply('ok') }
      if (event !== 'phx_join') return
      if (!payload.config?.private) return reply('error', { reason: 'PrivateOnly: hanya saluran privat' })
      if (!(await mayReceive(String(topic).replace(/^realtime:/, ''), payload.access_token))) return reply('error', { reason: 'Unauthorized' })
      if (!channels.has(topic)) channels.set(topic, new Map())
      channels.get(topic)!.set(socket, joinRef)
      reply('ok', { postgres_changes: [] })
    })
  })
  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url!, 'http://localhost')
    if (url.pathname !== '/realtime/v1/websocket' || url.searchParams.get('apikey') !== publishableKey) return socket.destroy()
    sockets.handleUpgrade(request, socket, head, (ws) => sockets.emit('connection', ws))
  })

  await new Promise<void>((resolve) => server.listen(port, '127.0.0.1', resolve))

  return {
    env: {
      SUPABASE_URL: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
      SUPABASE_PUBLISHABLE_KEY: publishableKey,
      SUPABASE_SECRET_KEY: secretKey,
      NETWORK_HASH_SECRET: randomBytes(32).toString('hex'),
      CRON_SECRET: randomBytes(32).toString('hex'),
    },
    async stop() {
      stopping = true
      for (const socket of sockets.clients) socket.terminate()
      server.closeAllConnections()
      server.close()
      listener.release(true)
      await pool.end()
      await postgres.stop()
    },
  }
}
