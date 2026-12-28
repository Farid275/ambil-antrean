import { isAuthRetryableFetchError } from '@supabase/supabase-js'

/** Benar kalau layanan masuk sedang terganggu, bukan karena sesinya memang tidak sah. */
export function isOutage(error: { status?: number } | null | undefined) {
  return Boolean(error) && (isAuthRetryableFetchError(error) || error!.status === 429 || (error!.status ?? 0) >= 500)
}
