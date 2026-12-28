import { expect, test } from 'vitest'
import { estimateWait, formatNumber, formatWait } from '../../lib/format'
import { createToken, isToken } from '../../lib/token'

test('nomor selalu minimal tiga angka', () => {
  expect(formatNumber('A', 7)).toBe('A-007')
  expect(formatNumber('BC', 1234)).toBe('BC-1234')
})

test('perkiraan tunggu berupa rentang', () => {
  expect(estimateWait(0, 5, 1)).toBeNull()
  expect(estimateWait(2, 5, 1)).toEqual({ low: 8, high: 13 })
  expect(estimateWait(2, 5, 2)).toEqual({ low: 4, high: 7 })
  expect(estimateWait(1, 0.2, 0)).toEqual({ low: 1, high: 2 })
  expect(formatWait({ low: 8, high: 13 })).toBe('sekitar 8–13 menit')
  expect(formatWait({ low: 80, high: 130 })).toBe('sekitar 1,5–2 jam')
})

test('token acak 128 bit dan hanya bentuk itu yang diterima', () => {
  const tokens = Array.from({ length: 200 }, createToken)
  expect(tokens.every(isToken)).toBe(true)
  expect(new Set(tokens).size).toBe(200)
  for (const bad of ['', 'a'.repeat(21), 'a'.repeat(23), `${'a'.repeat(21)}.`, `${'a'.repeat(22)}\n`, null, 5]) expect(isToken(bad)).toBe(false)
})
