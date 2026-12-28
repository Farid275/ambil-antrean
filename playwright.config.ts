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
    command: 'node scripts/local.ts start 5179', url: 'http://localhost:5179', timeout: 60_000,
    // Memberi waktu untuk mematikan database sementara dan menghapus foldernya.
    gracefulShutdown: { signal: 'SIGINT', timeout: 8_000 },
  },
})
