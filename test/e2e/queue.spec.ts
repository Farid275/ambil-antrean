import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Browser, type Page } from '@playwright/test'

declare global {
  interface Window { BarcodeDetector?: unknown }
}

/** Mencatat kesalahan di browser, termasuk pelanggaran CSP. */
function watch(page: Page) {
  const problems: string[] = []
  page.on('pageerror', (error) => problems.push(error.message))
  page.on('console', (message) => {
    if (message.type() === 'error' && !message.text().includes('404')) problems.push(message.text())
  })
  return problems
}

async function createQueue(page: Page, name: string, { counters = 1, open = true, prefix = 'A' } = {}) {
  await page.goto('/')
  await page.getByRole('button', { name: 'Coba buat antrean' }).click()
  await page.getByLabel('Nama tempat').fill(name)
  await page.getByLabel('Huruf awal nomor').fill(prefix)
  await page.getByLabel('Jumlah loket').fill(String(counters))
  await page.getByRole('button', { name: 'Buat antrean' }).click()
  await expect(page.getByRole('heading', { name, level: 1 })).toBeVisible()
  if (open) {
    await page.getByRole('button', { name: 'Buka antrean' }).click()
    await expect(page.getByRole('heading', { name: 'Loket kosong' })).toBeVisible()
  }
  return (await page.getByRole('link', { name: 'Halaman pengunjung' }).getAttribute('href'))!
}

async function visit(browser: Browser, path: string) {
  const context = await browser.newContext({ viewport: { width: 375, height: 740 }, locale: 'id-ID', baseURL: 'http://localhost:5179' })
  const page = await context.newPage()
  await page.goto(path)
  return page
}

async function take(browser: Browser, path: string, name = '') {
  const page = await visit(browser, path)
  if (name) await page.getByLabel('Nama, boleh kosong').fill(name)
  await page.getByRole('button', { name: 'Ambil nomor' }).click()
  await page.waitForURL(/\/nomor\//)
  return page
}

const accessible = async (page: Page) => {
  const { violations } = await new AxeBuilder({ page }).analyze()
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(' ')}`)).toEqual([])
}

const noSideScroll = async (page: Page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0)

test('alur lengkap: buat, ambil, panggil, selesai', async ({ page, browser }) => {
  const problems = watch(page)
  await page.goto('/')
  await accessible(page)
  const path = await createQueue(page, 'Klinik Sehat')

  const budi = await take(browser, path, 'Budi')
  const budiProblems = watch(budi)
  await expect(budi.getByText('A-001', { exact: true })).toBeVisible()
  await expect(budi.getByText('Kamu berikutnya', { exact: true })).toBeVisible()
  const sari = await take(browser, path)
  await expect(sari.getByText('1 orang lagi', { exact: true })).toBeVisible()
  await expect(sari.getByText(/sekitar \d+–\d+ menit/)).toBeVisible()
  await accessible(sari)
  await noSideScroll(sari)

  await page.getByRole('button', { name: 'Panggil A-001' }).click()
  await expect(page.getByRole('heading', { name: 'Sedang dipanggil' })).toBeVisible()
  await expect(page.getByText('Budi')).toBeVisible()
  await accessible(page)
  await expect(budi.getByText('Giliran kamu', { exact: true })).toBeVisible()
  await expect(budi.getByText('Silakan ke Loket 1.')).toBeVisible()
  await expect(budi).toHaveTitle('Giliran kamu: A-001')
  await expect.poll(() => budi.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(201, 242, 107)')
  await accessible(budi)
  await expect(sari.getByText('Kamu berikutnya', { exact: true })).toBeVisible()

  await page.getByRole('button', { name: 'Selesai, panggil A-002' }).click()
  await expect(budi.getByText('Sudah selesai', { exact: true })).toBeVisible()
  await expect(sari.getByText('Giliran kamu', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Selesai', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Loket kosong' })).toBeVisible()
  expect([...problems, ...budiProblems]).toEqual([])
})

test('dilewati, dikembalikan, tambah orang, dan dibatalkan', async ({ page, browser }) => {
  const path = await createQueue(page, 'Barbershop')
  const guest = await take(browser, path, 'Tono')
  await page.getByLabel('Tambah orang tanpa HP').fill('Pak Darmo')
  await page.getByRole('button', { name: 'Tambah', exact: true }).click()
  await expect(page.getByText('Nomor A-002 ditambahkan.')).toBeVisible()

  await page.getByRole('button', { name: 'Panggil A-001' }).click()
  await page.getByRole('button', { name: 'Panggil ulang' }).click()
  await expect(page.getByText('A-001 dipanggil ulang.')).toBeVisible()
  await page.getByRole('button', { name: 'Lewati' }).click()
  await expect(guest.getByText('Nomormu dilewati', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Kembalikan A-001' }).click()
  await expect(guest.getByText('1 orang lagi', { exact: true })).toBeVisible()

  await guest.getByRole('button', { name: 'Batalkan nomor' }).click()
  await accessible(guest)
  await guest.getByRole('dialog').getByRole('button', { name: 'Batalkan nomor' }).click()
  await expect(guest.getByText('Nomor dibatalkan', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Batalkan A-001' })).toBeHidden()
  await guest.getByRole('link', { name: 'Kembali ke Barbershop' }).click()
  await expect(guest.getByRole('button', { name: 'Ambil nomor' })).toBeVisible()
})

test('halaman depan: contoh tiga layar bergerak bersama', async ({ page }) => {
  const problems = watch(page)
  await page.goto('/')
  const demo = page.getByRole('group', { name: 'Contoh antrean di tiga layar' })
  const [tv, phone] = [demo.locator('.demo-tv'), demo.locator('.demo-phone')]
  // Berjalan sendiri, lalu berhenti saat dijeda.
  await expect(tv.getByText('A-013', { exact: true }).and(tv.locator('.tv-number *'))).toBeVisible()
  await page.getByRole('button', { name: 'Jeda contoh' }).click()
  const requests: string[] = []
  page.on('request', (request) => requests.push(request.url()))
  await expect(phone.getByText('1 orang lagi')).toBeVisible()
  await page.waitForTimeout(4_000)
  await expect(tv.locator('.tv-number')).toHaveText('A-013')

  await demo.getByRole('button', { name: 'Panggil A-014' }).click()
  await expect(phone.getByText('Kamu berikutnya')).toBeVisible()
  await demo.getByRole('button', { name: 'Panggil A-015' }).click()
  await expect(phone.getByText('Giliran kamu')).toBeVisible()
  await expect(tv.locator('.tv-number')).toHaveText('A-015')
  // HP yang sudah dipanggil diganti pengunjung berikutnya.
  await demo.getByRole('button', { name: 'Panggil A-016' }).click()
  await expect(phone.getByText('A-019')).toBeVisible()
  await expect(phone.getByText('2 orang lagi')).toBeVisible()
  await page.waitForTimeout(2_800)
  await accessible(page)

  for (const width of [768, 375, 320]) {
    await page.setViewportSize({ width, height: 700 })
    await noSideScroll(page)
    const [button, box] = [await demo.getByRole('button', { name: /^Panggil/ }).boundingBox(), await demo.locator('.now').boundingBox()]
    expect(button!.x + button!.width, `tombol di ${width}`).toBeLessThanOrEqual(box!.x + box!.width - 4)
    const cut = await demo.getByRole('button', { name: /^Panggil/ }).evaluate((el) => el.scrollWidth - el.clientWidth)
    expect(cut, `teks tombol di ${width}`).toBeLessThanOrEqual(0)
  }
  // Contohnya tidak menyentuh server.
  expect(requests).toEqual([])
  expect(problems).toEqual([])
})

test('gambar tautan tersedia, dan tugas harian terkunci', async ({ page, request }) => {
  await page.goto('/')
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute('content', 'Ambil Antrean')
  await expect(page.locator('meta[name="twitter:card"]')).toHaveAttribute('content', 'summary_large_image')
  const image = await request.get(new URL((await page.locator('meta[property="og:image"]').getAttribute('content'))!).pathname)
  expect([image.status(), image.headers()['content-type']]).toEqual([200, 'image/png'])

  for (const authorization of ['', 'Bearer ', 'Bearer undefined', 'Bearer salah']) {
    expect((await request.get('/api/cron/cleanup', { headers: { authorization } })).status()).toBe(401)
  }
  expect((await request.post('/api/cron/cleanup')).status()).toBe(405)
})

test('halaman depan: diam kalau perangkat meminta gerakan dikurangi', async ({ browser }) => {
  const page = await (await browser.newContext({ reducedMotion: 'reduce', baseURL: 'http://localhost:5179' })).newPage()
  await page.goto('/')
  await expect(page.getByRole('button', { name: 'Jalankan contoh' })).toBeVisible()
  await page.waitForTimeout(4_500)
  await expect(page.locator('.tv-number')).toHaveText('A-012')
  await page.getByRole('button', { name: 'Panggil A-013' }).click()
  await expect(page.locator('.tv-number')).toHaveText('A-013')
})

test('petugas membatalkan nomor hanya setelah konfirmasi', async ({ page, browser }) => {
  const path = await createQueue(page, 'Salon')
  const guest = await take(browser, path, 'Rina')
  await page.getByRole('button', { name: 'Batalkan A-001' }).click()
  await accessible(page)
  await page.getByRole('button', { name: 'Biarkan' }).click()
  await expect(page.getByRole('heading', { name: 'Menunggu (1)' })).toBeVisible()
  await page.getByRole('button', { name: 'Batalkan A-001' }).click()
  await page.getByRole('button', { name: 'Batalkan nomor' }).click()
  await expect(page.getByText('A-001 dibatalkan.')).toBeVisible()
  await expect(guest.getByText('Nomor dibatalkan', { exact: true })).toBeVisible()
})

test('nomor baru tetap diingat walau pemeriksaan nomor lama datang terlambat', async ({ page, browser }) => {
  const path = await createQueue(page, 'Apotek')
  const guest = await visit(browser, path)
  const key = `antrean:${path.split('/').at(-1)}`
  const old = 'a'.repeat(22)
  await guest.evaluate(([k, v]) => localStorage.setItem(k!, v!), [key, old])
  let release = () => {}
  const held = new Promise<void>((resolve) => { release = resolve })
  await guest.route(`**/api/nomor/${old}`, async (route) => { await held; await route.continue() })
  await guest.reload()
  await guest.route('**/a/**', async (route) => {
    if (route.request().method() === 'POST') {
      const answered = guest.waitForResponse(`**/api/nomor/${old}`)
      release()
      await answered
      await guest.waitForTimeout(200)
    }
    await route.continue()
  })
  await guest.getByRole('button', { name: 'Ambil nomor' }).click()
  await guest.waitForURL(/\/nomor\//)
  expect(await guest.evaluate((k) => localStorage.getItem(k), key)).toBe(guest.url().split('/').at(-1))
})

test('nomor panjang tetap muat di layar terkecil', async ({ page, browser }) => {
  const path = await createQueue(page, 'Kantor Kecamatan', { prefix: 'WM' })
  const guest = await take(browser, path)
  await expect(guest.getByText('WM-001', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Panggil WM-001' }).click()
  await expect(page.getByRole('heading', { name: 'Sedang dipanggil' })).toBeVisible()
  for (const [target, selector] of [[guest, '.ticket-number'], [page, '.now-number']] as const) {
    for (const [text, width] of [['WM-001', 320], ['WM-9999', 320], ['WM-9999', 1280]] as const) {
      await target.setViewportSize({ width, height: 640 })
      const spare = await target.locator(selector).evaluate((el, value) => {
        el.textContent = value
        el.setAttribute('data-length', String(value.length))
        const range = document.createRange()
        range.selectNodeContents(el)
        const box = el.parentElement!
        return box.getBoundingClientRect().right - parseFloat(getComputedStyle(box).paddingRight) - range.getBoundingClientRect().right
      }, text)
      expect(spare, `${selector} ${text} di ${width}px`).toBeGreaterThanOrEqual(0)
      await noSideScroll(target)
    }
  }
})

test('layar TV yang ramai tetap muat dalam satu layar', async ({ page, browser }) => {
  const path = await createQueue(page, 'Puskesmas Kecamatan Menteng', { prefix: 'WM' })
  for (let i = 1; i <= 7; i++) {
    await page.getByRole('button', { name: 'Tambah', exact: true }).click()
    await expect(page.getByRole('heading', { name: `Menunggu (${i})` })).toBeVisible()
  }
  await page.getByRole('button', { name: 'Panggil WM-001' }).click()
  const tv = await visit(browser, path.replace('/a/', '/tv/'))
  await expect(tv.getByText('Silakan ke Loket 1')).toBeVisible()
  await tv.evaluate(() => { document.querySelector('.tv-now')!.classList.add('is-fresh') })
  await tv.context().setOffline(true)
  await expect(tv.getByText(/Sambungan terputus/)).toBeVisible()
  for (const [width, height] of [[1920, 1080], [1280, 720], [1366, 768], [1024, 768]] as const) {
    await tv.setViewportSize({ width, height })
    const over = await tv.evaluate(() => [document.documentElement.scrollHeight - innerHeight, document.documentElement.scrollWidth - innerWidth])
    expect(over, `${width}x${height}`).toEqual([0, 0])
    const [message, code] = [await tv.locator('.tv-problem').boundingBox(), await tv.locator('.tv-join').boundingBox()]
    expect(message!.y + message!.height).toBeLessThan(code!.y)
  }
})

test('jam kedaluwarsa memakai zona waktu pemilik', async ({ browser }) => {
  const context = await browser.newContext({ timezoneId: 'Pacific/Kiritimati', locale: 'id-ID', baseURL: 'http://localhost:5179' })
  const page = await context.newPage()
  await createQueue(page, 'Zona')
  const hour = new Date().toLocaleString('id-ID', { timeZone: 'Pacific/Kiritimati', hour: '2-digit' })
  await expect(page.getByText(new RegExp(`Dihapus otomatis .+ pukul ${hour}\\.`))).toBeVisible()
})

test('jeda, tutup, lanjutkan', async ({ page, browser }) => {
  const path = await createQueue(page, 'Bazar', { open: false })
  const closed = await visit(browser, path)
  await expect(closed.getByText('Antrean sedang tutup.')).toBeVisible()
  await page.getByRole('button', { name: 'Buka antrean' }).click()
  await expect(page.getByRole('heading', { name: 'Loket kosong' })).toBeVisible()
  const guest = await take(browser, path)

  await page.getByRole('button', { name: 'Jeda nomor baru' }).click()
  await expect(page.getByRole('button', { name: 'Terima nomor baru' })).toBeVisible()
  await closed.reload()
  await expect(closed.getByText('Pengambilan nomor sedang dijeda.')).toBeVisible()

  await page.getByRole('button', { name: 'Tutup antrean' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Tutup antrean' }).click()
  await expect(guest.getByText('Antrean sudah ditutup', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Lanjutkan yang terakhir' }).click()
  await expect(guest.getByText('Kamu berikutnya', { exact: true })).toBeVisible()
})

test('HP yang sama diarahkan ke nomornya, dan tombol ditekan ulang setelah sinyal putus', async ({ page, browser }) => {
  const path = await createQueue(page, 'Puskesmas')
  const guest = await visit(browser, path)
  // Permintaan sampai ke server, tetapi jawabannya hilang di jalan.
  let dropped = false
  await guest.route('**/a/**', async (route) => {
    if (route.request().method() !== 'POST' || dropped) return route.continue()
    dropped = true
    await route.fetch()
    await route.abort()
  })
  await guest.getByRole('button', { name: 'Ambil nomor' }).click()
  await expect(guest.getByText('Tidak bisa terhubung ke server. Coba lagi.')).toBeVisible()
  await guest.getByRole('button', { name: 'Ambil nomor' }).click()
  await expect(guest.getByText('A-001', { exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Menunggu (1)' })).toBeVisible()

  await guest.goto(path)
  await expect(guest.getByText('Kamu sudah punya nomor')).toBeVisible()
  await guest.getByRole('link', { name: 'Lihat nomorku' }).click()
  await expect(guest.getByText('A-001', { exact: true })).toBeVisible()
})

test('sambungan putus: layar bilang begitu, lalu pulih sendiri', async ({ page, browser }) => {
  const path = await createQueue(page, 'Klinik Putus')
  const guest = await take(browser, path)
  await guest.context().setOffline(true)
  await expect(guest.getByText(/Sambungan terputus/)).toBeVisible({ timeout: 10_000 })
  await page.getByRole('button', { name: 'Panggil A-001' }).click()
  await guest.context().setOffline(false)
  await expect(guest.getByText('Giliran kamu', { exact: true })).toBeVisible()
  await expect(guest.getByText(/Sambungan terputus/)).toBeHidden()
})

/** Menunggu sampai saluran siaran halaman ini tersambung. */
const live = (page: Page) => page.waitForEvent('websocket').then((socket) =>
  socket.waitForEvent('framereceived', (frame) => String(frame.payload).includes('postgres_changes')))

test('jawaban yang terlambat tidak menghapus tulisan sambungan terputus', async ({ page, browser }) => {
  const path = await createQueue(page, 'Terlambat')
  const guest = await take(browser, path)
  let release = () => {}
  const held = new Promise<void>((resolve) => { release = resolve })
  let first = true
  await guest.route('**/api/nomor/**', async (route) => {
    if (!first) return route.abort()
    first = false
    const response = await route.fetch()
    await held
    await route.fulfill({ response })
  })
  const asked = guest.waitForRequest('**/api/nomor/**')
  await guest.evaluate(() => window.dispatchEvent(new Event('online')))
  await asked
  await guest.evaluate(() => window.dispatchEvent(new Event('offline')))
  await expect(guest.getByText(/Sambungan terputus/)).toBeVisible()
  const answered = guest.waitForResponse('**/api/nomor/**')
  release()
  await answered
  // Diperiksa berulang selama satu detik, karena tulisannya dulu sempat hilang lalu muncul lagi.
  for (let i = 0; i < 10; i++) {
    expect(await guest.getByText(/Sambungan terputus/).isVisible()).toBe(true)
    await guest.waitForTimeout(100)
  }
})

test('siaran sampai tanpa bertanya ke server, dan tersambung lagi setelah putus', async ({ page, browser }) => {
  const path = await createQueue(page, 'Siaran', { counters: 2 })
  const context = await browser.newContext({ viewport: { width: 375, height: 740 }, locale: 'id-ID', baseURL: 'http://localhost:5179' })
  const guest = await context.newPage()
  let cut = () => {}
  await guest.routeWebSocket(/realtime/, (socket) => { socket.connectToServer(); cut = () => socket.close({ code: 1012 }) })
  await guest.goto(path)
  await guest.getByRole('button', { name: 'Ambil nomor' }).click()
  await guest.waitForURL(/\/nomor\//)
  // Panel langsung menampilkan nomor baru.
  await expect(page.getByRole('heading', { name: 'Menunggu (1)' })).toBeVisible({ timeout: 2_000 })
  await guest.waitForResponse('**/api/nomor/**')

  let asked = 0
  await guest.route('**/api/nomor/**', (route) => { asked++; return route.abort() })
  await page.getByRole('button', { name: 'Panggil A-001' }).click()
  await expect(guest.getByText('Giliran kamu', { exact: true })).toBeVisible({ timeout: 2_000 })
  await page.getByRole('button', { name: 'Panggil ulang' }).click()
  await expect(guest.getByText('Kamu dipanggil lagi.')).toBeVisible({ timeout: 2_000 })
  expect(asked).toBe(0)

  // Selama putus, nomornya dilewati. Setelah tersambung lagi, layar mengejar sendiri.
  await guest.unroute('**/api/nomor/**')
  cut()
  await page.getByRole('button', { name: 'Lewati' }).click()
  await expect(guest.getByText('Nomormu dilewati', { exact: true })).toBeVisible({ timeout: 6_000 })
  await page.getByRole('button', { name: 'Kembalikan A-001' }).click()
  await expect(guest.getByText('Kamu berikutnya', { exact: true })).toBeVisible({ timeout: 6_000 })
})

test('jaringan yang memblokir siaran: tetap jalan dengan pengecekan berkala', async ({ page }) => {
  const problems = watch(page)
  await page.routeWebSocket(/realtime/, (socket) => { void socket.close() })
  const path = await createQueue(page, 'Terblokir')
  const other = await page.context().newPage()
  await other.goto(path)
  await other.getByRole('button', { name: 'Ambil nomor' }).click()
  await other.waitForURL(/\/nomor\//)
  await page.bringToFront()
  await expect(page.getByRole('heading', { name: 'Menunggu (1)' })).toBeVisible({ timeout: 8_000 })
  expect(problems).toEqual([])
})

test('layar TV mengikuti panggilan dan menyuarakannya', async ({ page, browser, request }) => {
  const path = await createQueue(page, 'Klinik TV', { counters: 2 })
  const slug = path.split('/').at(-1)!
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'id-ID', baseURL: 'http://localhost:5179' })
  const tv = await context.newPage()
  const problems = watch(tv)
  await tv.addInitScript(() => {
    const spoken: string[] = []
    Object.assign(window, { spoken })
    speechSynthesis.getVoices = () => [{ lang: 'id-ID', name: 'Uji' }] as SpeechSynthesisVoice[]
    Object.defineProperty(window, 'SpeechSynthesisUtterance', { value: class { constructor(public text: string) {} } })
    speechSynthesis.speak = (speech) => { spoken.push(speech.text); setTimeout(() => speech.onend?.({} as SpeechSynthesisEvent), 50) }
  })
  const spoken = () => tv.evaluate(() => (window as unknown as { spoken: string[] }).spoken)
  const connected = live(tv)
  await tv.goto(`/tv/${slug}`)
  await connected
  await expect(tv.getByText('Belum ada yang dipanggil')).toBeVisible()
  await expect(tv.getByRole('img', { name: `Kode QR ke http://localhost:5179${path}` })).toBeVisible()
  await accessible(tv)

  await take(browser, path, 'Nama Rahasia')
  await take(browser, path)
  await expect(tv.getByRole('heading', { name: 'Berikutnya (2 menunggu)' })).toBeVisible({ timeout: 2_000 })
  await tv.getByRole('button', { name: 'Mulai layar' }).click()
  await expect(tv.getByRole('button', { name: 'Mulai layar' })).toBeHidden()

  await page.getByRole('button', { name: 'Panggil A-001' }).click()
  await expect(tv.getByText('Silakan ke Loket 1')).toBeVisible({ timeout: 2_000 })
  await accessible(tv)
  await page.getByLabel('Loket').selectOption('Loket 2')
  await page.getByRole('button', { name: 'Panggil A-002' }).click()
  await expect(tv.getByText('Silakan ke Loket 2')).toBeVisible({ timeout: 2_000 })
  await expect(tv.getByRole('list', { name: 'Loket lain' })).toContainText('A-001')
  await expect.poll(spoken).toEqual([
    'Nomor antrean A, nol nol satu. Silakan ke Loket 1.',
    'Nomor antrean A, nol nol dua. Silakan ke Loket 2.',
  ])

  // Mengganti nama loket mengubah tulisannya, tetapi tidak memanggil ulang.
  const settings = await page.context().newPage()
  await settings.goto(`${page.url()}/atur`)
  await settings.getByLabel('Nama Loket 2').fill('Poli Gigi')
  await settings.getByRole('button', { name: 'Simpan nama' }).click()
  await expect(tv.getByText('Silakan ke Poli Gigi')).toBeVisible({ timeout: 2_000 })
  await tv.waitForTimeout(1_800)
  expect(await spoken()).toHaveLength(2)

  // Panggil ulang dari loket lain menampilkan nomor itu lagi sebagai yang utama.
  await page.getByLabel('Loket').selectOption('Loket 1')
  await page.getByRole('button', { name: 'Panggil ulang' }).click()
  await expect(tv.getByText('Silakan ke Loket 1')).toBeVisible({ timeout: 2_000 })
  await expect.poll(spoken).toHaveLength(3)

  expect(await tv.content()).not.toContain('Nama Rahasia')
  expect(await (await request.get(`/api/tv/${slug}`)).text()).not.toContain('Nama Rahasia')
  await page.getByRole('button', { name: 'Tutup antrean' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Tutup antrean' }).click()
  await expect(tv.getByText('Antrean sedang tutup')).toBeVisible({ timeout: 2_000 })
  expect((await request.get('/api/tv/tidak-ada')).status()).toBe(404)
  expect(problems).toEqual([])
})

test('pengaturan: ubah data, atur loket, lalu hapus', async ({ page, browser }) => {
  const problems = watch(page)
  const path = await createQueue(page, 'Klinik Lama', { counters: 2 })
  const guest = await take(browser, path)
  await page.getByRole('link', { name: 'Pengaturan' }).click()
  await expect(page.getByRole('heading', { name: 'Data antrean' })).toBeVisible()
  await accessible(page)

  await page.getByLabel('Nama tempat').fill('Klinik Baru')
  await page.getByLabel('Huruf awal nomor').fill('b')
  await expect(page.getByText(/Huruf awal nomor mereka ikut berubah/)).toBeVisible()
  await page.getByLabel('Maksimal menunggu').fill('1')
  await page.getByRole('button', { name: 'Simpan', exact: true }).click()
  await expect(page.getByText('Tersimpan.')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Klinik Baru', level: 1 })).toBeVisible()
  await expect(page.getByLabel('Huruf awal nomor')).toHaveValue('B')
  await expect(guest.getByText('B-001', { exact: true })).toBeVisible({ timeout: 2_000 })
  await expect((await visit(browser, path)).getByText('Antrean sedang penuh.')).toBeVisible()

  await page.getByLabel('Tambah loket').fill('Poli Gigi')
  await page.getByRole('button', { name: 'Tambah', exact: true }).click()
  await expect(page.getByText('Poli Gigi ditambahkan.')).toBeVisible()
  await page.getByLabel('Tambah loket').fill('Poli Gigi')
  await page.getByRole('button', { name: 'Tambah', exact: true }).click()
  await expect(page.getByText('Nama itu sudah dipakai.')).toBeVisible()
  for (const name of ['Loket 1', 'Loket 2']) {
    await page.getByRole('button', { name: `Nonaktifkan ${name}` }).click()
    await expect(page.getByRole('button', { name: `Aktifkan ${name}`, exact: true })).toBeVisible()
  }
  await page.getByRole('button', { name: 'Nonaktifkan Poli Gigi' }).click()
  await expect(page.getByText('Harus ada minimal satu loket yang aktif.')).toBeVisible()
  await page.setViewportSize({ width: 320, height: 640 })
  await noSideScroll(page)

  await page.getByRole('button', { name: 'Hapus antrean' }).click()
  await expect(page.getByText(/Masih ada 1 orang di antrean. Antrean yang dihapus/)).toBeVisible()
  await accessible(page)
  await page.getByRole('button', { name: 'Jangan hapus' }).click()
  await page.getByRole('button', { name: 'Hapus antrean' }).click()
  await page.getByRole('button', { name: 'Ya, hapus' }).click()
  await expect(page.getByText('Belum ada antrean.')).toBeVisible()
  await expect(guest.getByText('Antrean sudah ditutup', { exact: true })).toBeVisible({ timeout: 2_000 })
  expect((await page.request.get(path)).status()).toBe(404)
  expect(problems).toEqual([])
})

test('poster: satu halaman A4, dan QR-nya terbaca', async ({ page }) => {
  const name = 'Pusat Kesehatan Masyarakat Kecamatan Kebayoran Baru Selatan'
  const path = await createQueue(page, name)
  await page.getByRole('link', { name: 'Poster QR' }).click()
  const poster = page.getByRole('article', { name: 'Pratinjau poster' })
  await expect(poster.getByText(name)).toBeVisible()
  await accessible(page)

  // Semua isi harus ada di dalam kertas. Sisanya cukup untuk satu baris lagi, karena alamat situsnya nanti lebih panjang.
  for (const width of [1280, 375]) {
    await page.setViewportSize({ width, height: 800 })
    await noSideScroll(page)
    const spare = await poster.evaluate((el) => (el.getBoundingClientRect().bottom - el.lastElementChild!.getBoundingClientRect().bottom) / el.clientWidth)
    expect(spare).toBeGreaterThan(0.06)
  }

  const read = await poster.locator('svg').evaluate(async (svg) => {
    if (!('BarcodeDetector' in window)) return null
    const image = new Image()
    const copy = svg.cloneNode(true) as SVGElement
    copy.setAttribute('width', '600')
    copy.setAttribute('height', '600')
    image.src = `data:image/svg+xml,${encodeURIComponent(new XMLSerializer().serializeToString(copy))}`
    await image.decode()
    const canvas = Object.assign(document.createElement('canvas'), { width: 800, height: 800 })
    const paper = canvas.getContext('2d')!
    paper.fillStyle = '#fff'
    paper.fillRect(0, 0, 800, 800)
    paper.drawImage(image, 100, 100)
    const Detector = window.BarcodeDetector as new (o: object) => { detect(c: HTMLCanvasElement): Promise<{ rawValue: string }[]> }
    return (await new Detector({ formats: ['qr_code'] }).detect(canvas))[0]?.rawValue ?? 'tidak terbaca'
  })
  test.info().annotations.push({ type: 'QR', description: String(read) })
  if (read !== null) expect(read).toBe(`http://localhost:5179${path}`)

  const pdf = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1')
  expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1)
  expect(pdf).toMatch(/MediaBox\s*\[0 0 59[45][\d.]* 84[12][\d.]*\]/)
})

test('orang lain tidak bisa membuka panel, dan cookie serta header terkunci', async ({ page, browser, request }) => {
  const path = await createQueue(page, '<img src=x onerror=alert(1)>', { counters: 2 })
  const panel = page.url()
  const id = panel.split('/').at(-1)
  const guest = await take(browser, path, '<script>alert(1)</script>')
  await expect(page.getByText('<script>alert(1)</script>')).toBeVisible()

  // Tanpa sesi, dan dengan sesi orang lain.
  await guest.goto(panel)
  await expect(guest).toHaveURL('http://localhost:5179/')
  expect((await request.get(`/api/antrean/${id}`)).status()).toBe(404)
  await guest.getByRole('button', { name: 'Coba buat antrean' }).click()
  await guest.waitForURL('**/antrean/baru')
  expect((await guest.goto(panel))!.status()).toBe(404)
  expect((await guest.request.get(`/api/antrean/${id}`)).status()).toBe(404)
  for (const part of ['atur', 'poster']) expect((await guest.request.get(`${panel}/${part}`)).status()).toBe(404)
  expect((await page.request.get(`/api/antrean/${id}`)).status()).toBe(200)

  for (const cookie of (await page.context().cookies()).filter((c) => c.name.startsWith('sb-'))) {
    expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax' })
  }
  // Sesi yang ditempel dengan isi palsu tidak diterima.
  const forged = Buffer.from(JSON.stringify({
    access_token: `${Buffer.from('{"alg":"none"}').toString('base64url')}.${Buffer.from(JSON.stringify({ sub: id, role: 'authenticated', exp: 9999999999 })).toString('base64url')}.x`,
    refresh_token: 'x', expires_at: 9999999999, token_type: 'bearer', user: {},
  })).toString('base64url')
  const name = (await page.context().cookies()).find((c) => c.name.startsWith('sb-'))!.name.replace(/\.\d+$/, '')
  expect((await request.get(`/api/antrean/${id}`, { headers: { cookie: `${name}=base64-${forged}` } })).status()).toBe(404)

  const response = await request.get(path)
  const headers = response.headers()
  expect(headers['content-security-policy']).toMatch(/script-src 'self' 'nonce-[^']+' 'strict-dynamic';/)
  expect(headers['content-security-policy']).toContain(`frame-ancestors 'none'`)
  expect(headers['referrer-policy']).toBe('same-origin')
  expect(headers['x-powered-by']).toBeUndefined()
  expect((await request.get('/api/nomor/bukan-token')).status()).toBe(404)
  expect(await (await request.get('/')).text()).not.toMatch(/sb_secret|sb_publishable/)
})

test('dua loket di satu antrean', async ({ page, browser }) => {
  const path = await createQueue(page, 'Kantor Pos', { counters: 2 })
  await take(browser, path)
  await take(browser, path)
  await expect(page.getByRole('heading', { name: 'Menunggu (2)' })).toBeVisible()
  await page.getByRole('button', { name: 'Panggil A-001' }).click()
  await expect(page.getByRole('heading', { name: 'Sedang dipanggil' })).toBeVisible()
  await page.getByLabel('Loket').selectOption('Loket 2')
  await expect(page.getByText('Loket 1: A-001')).toBeVisible()
  await page.getByRole('button', { name: 'Panggil A-002' }).click()
  await expect(page.getByRole('button', { name: 'Selesai', exact: true })).toBeVisible()
  await page.setViewportSize({ width: 375, height: 740 })
  await noSideScroll(page)
  await accessible(page)
})
