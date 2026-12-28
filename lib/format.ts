export const formatNumber = (prefix: string, number: number) => `${prefix}-${String(number).padStart(3, '0')}`

const DIGITS = ['nol', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan']

/** Dieja satu per satu, seperti pengeras suara di loket: "A, nol satu dua". */
export function spokenNumber(prefix: string, number: number) {
  const digits = [...String(number).padStart(3, '0')].map((digit) => DIGITS[Number(digit)])
  return `${[...prefix].join(' ')}, ${digits.join(' ')}`
}

/**
 * Rentang menit sampai dipanggil. `ahead` adalah jumlah orang yang menunggu di depan.
 * Null kalau tidak ada siapa-siapa di depan.
 */
export function estimateWait(ahead: number, minutesPerPerson: number, counters: number) {
  if (ahead <= 0) return null
  const middle = (ahead * minutesPerPerson) / Math.max(1, counters)
  const low = Math.max(1, Math.round(middle * 0.8))
  return { low, high: Math.max(low + 1, Math.ceil(middle * 1.3)) }
}

export function formatWait({ low, high }: { low: number; high: number }) {
  if (high < 90) return `sekitar ${low}–${high} menit`
  const hours = (minutes: number) => (Math.round(minutes / 30) / 2).toLocaleString('id-ID')
  const [from, to] = [hours(low), hours(high)]
  return from === to ? `sekitar ${from} jam` : `sekitar ${from}–${to} jam`
}
