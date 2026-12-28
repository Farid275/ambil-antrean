import { getQueue } from '@/lib/visitor'

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const result = await getQueue((await params).slug)
  const status = result.ok ? 200 : result.error === 'unavailable' ? 503 : 404
  return Response.json(result.ok ? result.data : { error: result.error }, { status, headers: { 'cache-control': 'no-store' } })
}
