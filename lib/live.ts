import type { QueueState, VisitorQueue, VisitorTicket } from './types'

/** Yang dibutuhkan browser untuk mendengarkan satu antrean. */
export interface LiveConfig {
  url: string
  key: string
  topic: string
}

/**
 * Membandingkan dua keadaan. `version` mulai lagi dari awal di setiap sesi, jadi
 * dua sesi yang berbeda tidak bisa diurutkan dari angkanya saja.
 */
export function compareStates(next: QueueState | null, known: QueueState | null): 'newer' | 'same' | 'older' | 'unknown' {
  if (!next || !known || next.session !== known.session) return next === known ? 'same' : 'unknown'
  if (next.version === known.version) return 'same'
  return next.version > known.version ? 'newer' : 'older'
}

/**
 * Menghitung keadaan nomor pengunjung dari siaran, tanpa bertanya ke server. Null kalau
 * siarannya tidak cukup: nomor yang hilang dari daftar bisa selesai, dilewati, atau batal.
 */
export function applyToTicket(ticket: VisitorTicket, state: QueueState): VisitorTicket | null {
  if (state.session !== ticket.state.session) return ticket
  const next = { ...ticket, state, queue: { ...ticket.queue, name: state.name, prefix: state.prefix } }
  const call = state.called.find((c) => c.number === ticket.number)
  if (call) return { ...next, status: 'called', counter: call.counter }
  if (state.waiting.includes(ticket.number)) return { ...next, status: 'waiting', counter: null }
  return ticket.status === 'skipped' ? next : null
}

export const applyToQueue = (queue: VisitorQueue, state: QueueState): VisitorQueue => ({
  ...queue, name: state.name, prefix: state.prefix, state: state.status === 'closed' ? null : state,
})
