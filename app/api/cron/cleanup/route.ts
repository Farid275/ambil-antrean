import { isScheduler } from '@/lib/cron'
import { rpc, serviceClient } from '@/lib/supabase'

/**
 * Tugas harian dari vercel.json: menghapus antrean dan akun percobaan yang lewat waktunya,
 * serta nama dan sidik jaringan lama. Aman kalau dijalankan dua kali.
 */
export async function GET(request: Request) {
  const headers = { 'cache-control': 'no-store' }
  if (!isScheduler(request.headers.get('authorization'), process.env.CRON_SECRET)) {
    return Response.json({ error: 'unauthorized' }, { status: 401, headers })
  }
  const result = await rpc<Record<string, number>>(serviceClient(), 'run_cleanup')
  if (!result.ok) return Response.json({ error: result.error }, { status: 503, headers })
  console.log('pembersihan harian', result.data)
  return Response.json(result.data, { headers })
}
