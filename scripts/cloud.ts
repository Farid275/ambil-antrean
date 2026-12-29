import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { parseEnv } from 'node:util'
import { RealtimeClient } from '@supabase/realtime-js'

/**
 * Memakai proyek Supabase asli dari laptop. Kuncinya dibaca dari .env.supabase, terpisah
 * dari .env.local, supaya `npm run dev` tidak pernah menyentuh data asli tanpa sengaja.
 *
 *   sql              semua migrasi jadi satu, untuk ditempel di SQL Editor
 *   check            memeriksa kunci, hak akses, dan pengaturan proyek
 *   dev | start      menjalankan aplikasinya
 */
const FILE = '.env.supabase'
const root = join(import.meta.dirname, '..')
type Env = Record<string, string | undefined>

/** Semua atau tidak sama sekali: kalau satu baris gagal, tidak ada yang terpasang. */
export function installSql() {
  const folder = join(root, 'supabase/migrations')
  const files = readdirSync(folder).sort().map((name) => `-- ${name}\n${readFileSync(join(folder, name), 'utf8')}`)
  return `begin;\n\n${files.join('\n')}\ncommit;\n`
}

function readEnv(): Env {
  if (!existsSync(join(root, FILE))) throw new Error(`${FILE} belum ada. Salin dari .env.example, lalu isi.`)
  const env = parseEnv(readFileSync(join(root, FILE), 'utf8'))
  const problems = [
    !/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(env.SUPABASE_URL ?? '') && 'SUPABASE_URL harus berbentuk https://xxxx.supabase.co, tanpa garis miring di belakang',
    !env.SUPABASE_PUBLISHABLE_KEY?.startsWith('sb_publishable_') && 'SUPABASE_PUBLISHABLE_KEY harus berawalan sb_publishable_',
    !env.SUPABASE_SECRET_KEY?.startsWith('sb_secret_') && 'SUPABASE_SECRET_KEY harus berawalan sb_secret_',
    (env.NETWORK_HASH_SECRET ?? '').length < 32 && 'NETWORK_HASH_SECRET minimal 32 karakter',
    (env.CRON_SECRET ?? '').length < 32 && 'CRON_SECRET minimal 32 karakter',
  ].filter(Boolean)
  // Isinya tidak pernah ditulis ke layar, hanya nama yang salah.
  if (problems.length) throw new Error(`${FILE} belum benar:\n- ${problems.join('\n- ')}`)
  return env
}

/** Mencoba masuk ke satu saluran, lalu mengembalikan jawabannya. */
function tryJoin(env: Env, topic: string, isPrivate: boolean): Promise<string> {
  const key = env.SUPABASE_PUBLISHABLE_KEY!
  const client = new RealtimeClient(`${env.SUPABASE_URL!.replace(/^http/, 'ws')}/realtime/v1`, { params: { apikey: key }, accessToken: async () => key })
  return new Promise<string>((resolve) => {
    const timer = setTimeout(() => resolve('tidak ada jawaban'), 12_000)
    client.channel(topic, { config: { private: isPrivate } }).subscribe((status, error) => {
      if (status === 'CLOSED') return
      clearTimeout(timer)
      resolve(status === 'SUBSCRIBED' ? 'masuk' : `ditolak: ${error?.message ?? status}`)
    })
  }).finally(() => client.disconnect())
}

export async function check(env: Env) {
  const results: { ok: boolean; name: string; detail: string }[] = []
  const add = (ok: boolean, name: string, detail = '') => results.push({ ok, name, detail })

  const request = async (path: string, key: string, body?: object) => {
    const response = await fetch(env.SUPABASE_URL + path, {
      method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(15_000),
      headers: { apikey: key, 'content-type': 'application/json' }, body: body && JSON.stringify(body),
    })
    return { status: response.status, body: await response.json().catch(() => null) }
  }
  const open = env.SUPABASE_PUBLISHABLE_KEY!
  const secret = env.SUPABASE_SECRET_KEY!

  const visitor = await request('/rest/v1/rpc/visitor_queue', secret, { p_slug: 'tidak-ada-0000' })
  const missing = visitor.body?.code === 'PGRST202'
  add(!missing && (visitor.status === 200 || visitor.body?.code === 'P0001'), 'Database terpasang dan kunci rahasia diterima',
    missing ? 'fungsinya belum ada, SQL belum dijalankan' : `status ${visitor.status} ${visitor.body?.code ?? ''}`)

  // 42501 berarti tabel atau fungsinya ada, tetapi pemegang kunci ini tidak diizinkan.
  const blocked = async (who: string, key: string, path: string, body?: object) => {
    const answer = await request(path, key, body)
    add(answer.body?.code === '42501', `${who} ditolak di ${path.split('?')[0]!.replace('/rest/v1/', '')}`, `status ${answer.status} ${answer.body?.code ?? ''}`)
  }
  await Promise.all([
    ...['queues', 'counters', 'sessions', 'tickets'].flatMap((table) => [
      blocked('Kunci publik', open, `/rest/v1/${table}?select=id&limit=1`),
      blocked('Kunci rahasia', secret, `/rest/v1/${table}?select=id&limit=1`),
    ]),
    blocked('Kunci publik', open, '/rest/v1/rpc/owner_queues', {}),
    blocked('Kunci publik', open, '/rest/v1/rpc/visitor_queue', { p_slug: 'tidak-ada-0000' }),
    blocked('Kunci publik', open, '/rest/v1/rpc/run_cleanup', {}),
    blocked('Kunci rahasia', secret, '/rest/v1/rpc/owner_queues', {}),
  ])

  const settings = await request('/auth/v1/settings', open)
  add(settings.body?.external?.anonymous_users === true, 'Akun percobaan (anonymous sign-ins) menyala', `status ${settings.status}`)
  add(settings.body?.external?.email === false, 'Pendaftaran lewat email mati', 'aplikasi ini tidak memakainya')

  const [queue, other, shared] = await Promise.all([
    tryJoin(env, `queue:${randomUUID()}`, true), tryJoin(env, 'saluran-lain', true), tryJoin(env, `queue:${randomUUID()}`, false),
  ])
  add(queue === 'masuk', 'Saluran antrean bisa diikuti dengan kunci publik', queue)
  add(other.startsWith('ditolak'), 'Saluran privat lain ditolak', other)
  add(shared.startsWith('ditolak'), 'Saluran umum ditolak (Allow public access mati)', shared)
  return results
}

async function main([command, port = '5178']: string[]) {
  if (command === 'sql') return void process.stdout.write(installSql())
  const env = readEnv()
  if (command === 'check') {
    const results = await check(env)
    for (const { ok, name, detail } of results) console.log(`${ok ? 'OK   ' : 'GAGAL'} ${name}${ok || !detail ? '' : ` (${detail})`}`)
    console.log('\nPeriksa sendiri di dasbor: Authentication > Rate Limits > Enable IP address forwarding harus menyala.')
    process.exit(results.every((r) => r.ok) ? 0 : 1)
  }
  if (command !== 'dev' && command !== 'start') throw new Error('Pilih salah satu: sql, check, dev, start')
  const next = spawn(process.execPath, ['node_modules/next/dist/bin/next', command, '-p', port, '-H', '127.0.0.1'], {
    cwd: root, stdio: 'inherit', env: { ...process.env, ...env },
  })
  for (const signal of ['SIGINT', 'SIGTERM'] as const) process.on(signal, () => next.kill())
  next.on('exit', (code) => process.exit(code ?? 0))
}

if (import.meta.main) {
  main(process.argv.slice(2)).catch((error: Error) => {
    console.error(error.message)
    process.exit(1)
  })
}
