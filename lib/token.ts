const PATTERN = /^[A-Za-z0-9_-]{22}$/

export const isToken = (value: unknown): value is string => typeof value === 'string' && PATTERN.test(value)

/** Token rahasia 128 bit, dibuat di browser pengunjung. */
export function createToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}
