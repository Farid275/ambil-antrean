import { expect, test } from 'vitest'
import { applyToQueue, applyToTicket, compareStates } from '../../lib/live'
import { spokenNumber } from '../../lib/format'
import type { QueueState, VisitorTicket } from '../../lib/types'

const state = (extra: Partial<QueueState> = {}): QueueState => ({
  session: 's1', version: 5, status: 'open', name: 'Klinik', prefix: 'A', called: [], waiting: [2, 3], minutes_per_person: 5, active_counters: 1, ...extra,
})
const ticket = (extra: Partial<VisitorTicket> = {}): VisitorTicket => ({
  number: 2, status: 'waiting', name: 'Budi', counter: null, queue: { id: 'q', name: 'Klinik', slug: 'k', prefix: 'A' }, state: state(), ...extra,
})

test('urutan keadaan memakai sesi dan versi', () => {
  expect(compareStates(state({ version: 6 }), state())).toBe('newer')
  expect(compareStates(state(), state())).toBe('same')
  expect(compareStates(state({ version: 4 }), state())).toBe('older')
  expect(compareStates(state({ session: 's2', version: 1 }), state())).toBe('unknown')
  expect(compareStates(null, state())).toBe('unknown')
  expect(compareStates(null, null)).toBe('same')
})

test('nomor pengunjung dihitung dari siaran', () => {
  expect(applyToTicket(ticket(), state({ called: [{ number: 2, counter: 'Loket 1' }], waiting: [3] }))).toMatchObject({ status: 'called', counter: 'Loket 1', name: 'Budi' })
  expect(applyToTicket(ticket({ status: 'called', counter: 'Loket 1' }), state())).toMatchObject({ status: 'waiting', counter: null })
  expect(applyToTicket(ticket({ status: 'skipped' }), state({ waiting: [3] }))).toMatchObject({ status: 'skipped' })
  // Hilang dari daftar: bisa selesai, dilewati, atau batal. Harus ditanyakan.
  expect(applyToTicket(ticket({ status: 'called' }), state({ waiting: [3] }))).toBeNull()
  // Nomor yang sama di sesi lain adalah milik orang lain.
  const mine = ticket()
  expect(applyToTicket(mine, state({ session: 's2', called: [{ number: 2, counter: 'Loket 1' }] }))).toBe(mine)
})

test('layar TV kosong saat antrean ditutup', () => {
  const queue = { id: 'q', name: 'Klinik', slug: 'k', prefix: 'A', max_waiting: 100, state: state() }
  expect(applyToQueue(queue, state({ status: 'closed' })).state).toBeNull()
  expect(applyToQueue(queue, state({ name: 'Klinik Baru' })).name).toBe('Klinik Baru')
})

test('nomor dieja untuk pengeras suara', () => {
  expect(spokenNumber('A', 12)).toBe('A, nol satu dua')
  expect(spokenNumber('KS', 1050)).toBe('K S, satu nol lima nol')
})
