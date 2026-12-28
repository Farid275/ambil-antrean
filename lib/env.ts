import 'server-only'

/** Gagal dengan jelas kalau ada yang belum diisi, bukan diam-diam memakai nilai bawaan. */
function required(name: string, minLength = 1) {
  const value = process.env[name]
  if (!value || value.length < minLength) throw new Error(`Variabel lingkungan ${name} belum diisi atau terlalu pendek`)
  return value
}

export const env = {
  get supabaseUrl() { return required('SUPABASE_URL') },
  get publishableKey() { return required('SUPABASE_PUBLISHABLE_KEY') },
  get secretKey() { return required('SUPABASE_SECRET_KEY') },
  /** Kunci publik memang boleh dilihat browser. Yang menjaga data adalah aturan di database. */
  get realtimeUrl() { return `${required('SUPABASE_URL').replace(/^http/, 'ws')}/realtime/v1` },
  get networkHashSecret() { return required('NETWORK_HASH_SECRET', 32) },
}
