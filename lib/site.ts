import 'server-only'

/**
 * Alamat tetap situs ini, untuk QR yang dicetak. Tanpa ini, poster yang dibuat dari
 * alamat sementara Vercel akan berhenti berfungsi. Di laptop, dipakai alamat di browser.
 */
export const siteOrigin = () =>
  process.env.VERCEL_ENV === 'production' && process.env.VERCEL_PROJECT_PRODUCTION_URL
    ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
    : null
