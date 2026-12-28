import { rmSync } from 'node:fs'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { createServer, type AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import EmbeddedPostgres from 'embedded-postgres'

const root = join(import.meta.dirname, '../..')

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo
      server.close(() => resolve(port))
    })
  })
}

/** Menyalakan PostgreSQL sementara berisi database `template_app` dengan semua migrasi. */
export async function startPostgres() {
  const dir = await mkdtemp(join(tmpdir(), 'ambil-antrean-pg-'))
  // Pustakanya bisa menutup proses sebelum stop() selesai, jadi foldernya juga dihapus di sini.
  process.once('exit', () => rmSync(dir, { recursive: true, force: true }))
  const port = await freePort()
  const server = new EmbeddedPostgres({
    databaseDir: join(dir, 'data'),
    port,
    user: 'postgres',
    password: 'postgres',
    persistent: false,
    initdbFlags: ['--encoding=UTF8', '--locale=C'],
    postgresFlags: ['-c', 'max_connections=200', '-c', 'fsync=off', '-c', 'listen_addresses=127.0.0.1'],
    onLog: () => {},
    onError: () => {},
  })
  await server.initialise()
  await server.start()

  await server.createDatabase('template_app')
  const client = server.getPgClient('template_app')
  await client.connect()
  try {
    await client.query(await readFile(join(root, 'test/db/supabase-shim.sql'), 'utf8'))
    const migrations = join(root, 'supabase/migrations')
    for (const file of (await readdir(migrations)).sort()) {
      await client.query(await readFile(join(migrations, file), 'utf8'))
    }
  } finally {
    await client.end()
  }

  return {
    port,
    async stop() {
      await server.stop()
      await rm(dir, { recursive: true, force: true })
    },
  }
}
