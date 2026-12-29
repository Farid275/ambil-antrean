import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: 'test/e2e',
  timeout: 90_000,
  fullyParallel: true,
  workers: 3,
  reporter: 'list',
  use: { baseURL: 'http://localhost:5179', channel: 'chrome', locale: 'id-ID', trace: 'retain-on-failure' },
  // Versi produksi, supaya CSP dan cookie diuji seperti yang dipakai pengunjung.
  webServer: {
    // TARGET=supabase menguji di proyek asli. Setiap uji membuat akun percobaan, dan jatahnya 30 per jam.
    command: `node scripts/${process.env.TARGET === 'supabase' ? 'cloud' : 'local'}.ts start 5179`, url: 'http://localhost:5179', timeout: 60_000,
    // Memberi waktu untuk mematikan database sementara dan menghapus foldernya.
    gracefulShutdown: { signal: 'SIGINT', timeout: 8_000 },
  },
})
