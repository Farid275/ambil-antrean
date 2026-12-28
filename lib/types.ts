export type SessionStatus = 'open' | 'paused' | 'closed'
export type TicketStatus = 'waiting' | 'called' | 'done' | 'skipped' | 'cancelled'

/** Keadaan antrean yang boleh dilihat siapa pun. */
export interface QueueState {
  session: string
  version: number
  status: SessionStatus
  name: string
  prefix: string
  called: { number: number; counter: string }[]
  waiting: number[]
  minutes_per_person: number
  active_counters: number
}

export interface VisitorQueue {
  id: string
  name: string
  slug: string
  prefix: string
  max_waiting: number
  state: QueueState | null
}

export interface VisitorTicket {
  number: number
  status: TicketStatus
  name: string | null
  counter: string | null
  queue: { id: string; name: string; slug: string; prefix: string }
  state: QueueState
}

export interface OwnerTicket {
  id: string
  number: number
  name: string | null
  status: 'waiting' | 'called' | 'skipped'
  counter_id: string | null
}

export interface OwnerQueue {
  id: string
  name: string
  slug: string
  prefix: string
  expires_at: string | null
  status: SessionStatus
  counters: { id: string; name: string }[]
  tickets: OwnerTicket[]
  can_resume: boolean
}

export interface OwnerSettings {
  id: string
  name: string
  slug: string
  prefix: string
  est_minutes: number
  max_waiting: number
  expires_at: string | null
  /** Orang yang menunggu atau sedang dipanggil. */
  in_line: number
  counters: { id: string; name: string; is_active: boolean }[]
}

export interface OwnerQueueSummary {
  id: string
  name: string
  prefix: string
  expires_at: string | null
  status: SessionStatus
  waiting: number
}
