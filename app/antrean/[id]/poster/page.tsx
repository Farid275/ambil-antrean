import type { Metadata } from 'next'
import { notFound, redirect } from 'next/navigation'
import { getOwnerSettings, isSignedIn } from '@/lib/owner'
import { siteOrigin } from '@/lib/site'
import { Poster } from './poster'

export const metadata: Metadata = { title: 'Poster QR' }

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  if (!(await isSignedIn())) redirect('/')
  const result = await getOwnerSettings((await params).id)
  if (!result.ok && result.error === 'unavailable') throw new Error('Poster tidak bisa dimuat')
  if (!result.ok || !result.data) notFound()
  const { id, name, slug, expires_at } = result.data
  return <Poster id={id} name={name} slug={slug} origin={siteOrigin()} temporary={expires_at !== null} />
}
