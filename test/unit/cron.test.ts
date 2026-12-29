import { expect, test } from 'vitest'
import { isScheduler } from '../../lib/cron.ts'

const secret = 'k'.repeat(32)

test('tugas harian hanya menerima kunci yang tepat', () => {
  expect(isScheduler(`Bearer ${secret}`, secret)).toBe(true)
  for (const wrong of [null, '', secret, 'Bearer ', `Bearer ${secret}x`, `bearer ${secret}`]) expect(isScheduler(wrong, secret)).toBe(false)
})

test('kunci yang belum diisi atau terlalu pendek tidak membuka apa pun', () => {
  expect(isScheduler('Bearer undefined', undefined)).toBe(false)
  expect(isScheduler('Bearer ', '')).toBe(false)
  expect(isScheduler('Bearer pendek', 'pendek')).toBe(false)
})
