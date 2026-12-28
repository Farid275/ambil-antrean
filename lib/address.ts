import 'server-only'
import { headers } from 'next/headers'

/** Alamat IP pengunjung. Hanya dipercaya di Vercel, yang selalu menimpa header ini. */
export const clientAddress = async () => (process.env.VERCEL ? (await headers()).get('x-real-ip') : null)
