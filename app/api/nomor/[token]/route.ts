import { getTicket } from '@/lib/visitor'

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const result = await getTicket((await params).token)
  const status = result.ok ? 200 : result.error === 'unavailable' ? 503 : 404
  return Response.json(result.ok ? result.data : { error: result.error }, { status, headers: { 'cache-control': 'private, no-store' } })
}
