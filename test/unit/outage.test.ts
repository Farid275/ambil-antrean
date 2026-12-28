import { AuthApiError, AuthRetryableFetchError, AuthSessionMissingError } from '@supabase/supabase-js'
import { expect, test } from 'vitest'
import { isOutage } from '../../lib/outage'

test('gangguan layanan dibedakan dari sesi yang tidak sah', () => {
  expect(isOutage(null)).toBe(false)
  expect(isOutage(new AuthSessionMissingError())).toBe(false)
  expect(isOutage(new AuthApiError('bad jwt', 403, 'bad_jwt'))).toBe(false)
  expect(isOutage(new AuthRetryableFetchError('fetch failed', 0))).toBe(true)
  expect(isOutage(new AuthApiError('too many', 429, 'over_request_rate_limit'))).toBe(true)
  expect(isOutage(new AuthApiError('oops', 500, 'unexpected_failure'))).toBe(true)
})
