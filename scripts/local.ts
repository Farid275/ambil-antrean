import { spawn } from 'node:child_process'
import { startSupabaseLocal } from './supabase-local.ts'

/** Menjalankan `next dev` atau `next start` dengan Supabase tiruan. Data hilang saat dimatikan. */
const [mode = 'dev', port = '5178'] = process.argv.slice(2)
const supabase = await startSupabaseLocal()
const next = spawn(process.execPath, ['node_modules/next/dist/bin/next', mode, '-p', port, '-H', '127.0.0.1'], {
  stdio: 'inherit',
  env: { ...process.env, ...supabase.env },
})

let stopping = false
async function stop(code = 0) {
  if (stopping) return
  stopping = true
  next.kill()
  await supabase.stop()
  process.exit(code)
}
process.on('SIGINT', () => stop())
process.on('SIGTERM', () => stop())
next.on('exit', (code) => stop(code ?? 0))
