import { getOwnerQueue, isSignedIn } from '@/lib/owner'

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const headers = { 'cache-control': 'private, no-store' }
  const signedIn = await isSignedIn().catch(() => null)
  if (signedIn === null) return Response.json({ error: 'unavailable' }, { status: 503, headers })
  if (!signedIn) return Response.json({ error: 'not_signed_in' }, { status: 404, headers })
  const result = await getOwnerQueue((await params).id)
  if (!result.ok && result.error === 'unavailable') return Response.json({ error: result.error }, { status: 503, headers })
  if (!result.ok || !result.data) return Response.json({ error: 'not_found' }, { status: 404, headers })
  return Response.json(result.data, { headers })
}
