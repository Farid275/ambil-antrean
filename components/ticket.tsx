import type { ReactNode } from 'react'

/** Tiket kertas dengan sobekan di sisi kiri dan kanan. */
export function Ticket({ label, number, children, className = '' }: { label: ReactNode; number: string; children?: ReactNode; className?: string }) {
  return (
    <div className={`ticket ${className}`}>
      <div className="ticket-top">
        <p>{label}</p>
        <p className="ticket-number" data-length={number.length}>{number}</p>
      </div>
      {children && <div className="ticket-stub">{children}</div>}
    </div>
  )
}

/** Satu garis untuk setiap orang di depan. */
export function PeopleAhead({ count }: { count: number }) {
  return (
    <div className="people" aria-hidden="true">
      {Array.from({ length: Math.min(count, 30) }, (_, i) => <span key={i} />)}
      <span className="is-you" />
    </div>
  )
}

export function Brand() {
  return (
    <span className="brand">
      <svg viewBox="0 0 32 32" width="24" height="24" aria-hidden="true">
        <path fill="var(--brand)" d="M6 4h20a3 3 0 0 1 3 3v5.500a3.500 3.500 0 0 0 0 7V25a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3v-5.500a3.500 3.500 0 0 0 0-7V7a3 3 0 0 1 3-3Z" />
        <path fill="var(--lime)" d="M10 10h2.500v12H10zm5 0h2.500v12H15zm5 0h2.500v12H20z" />
      </svg>
      Ambil Antrean
    </span>
  )
}
