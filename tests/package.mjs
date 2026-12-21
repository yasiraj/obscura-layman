// Exercise a packaged folder with the network disabled, or an explicit HTTPS production URL.
import { chromium, webkit } from 'playwright'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import { readFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const target = process.argv[2] || 'dist'
const hosted = target.startsWith('https://')
const entry = hosted ? new URL(target) : pathToFileURL(resolve(target, 'index.html'))
const engine = process.env.ENGINE || 'chromium'
const browser = await { chromium, webkit }[engine].launch({
  headless: true,
  executablePath: process.env.BROWSER_BIN,
  ...(engine === 'chromium'
    ? {
        channel: process.env.CHANNEL || 'chrome',
        args: ['--enable-gpu', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])],
      }
    : {}),
})
const failures = []
try {
  const page = await browser.newPage({ offline: !hosted, viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(hosted ? 45000 : 18000)
  page.on('pageerror', (err) => failures.push(err.message))
  page.on('request', (r) => {
    if (hosted && new URL(r.url()).origin === entry.origin) return
    if (!/^(file|data|blob|about):/.test(r.url())) failures.push('unexpected request ' + r.url())
  })
  page.on('console', (m) => {
    if (m.type() === 'error') failures.push(m.text().slice(0, 160))
  })
  const press = (name, where = page) => where.getByRole('button', { name, exact: true }).click()
  const checkVideo = async (label, width, duration) => {
    await page.waitForFunction(() => document.querySelector('video')?.readyState >= 2)
    const video = page.locator('video')
    const info = await video.evaluate(async (v) => {
      if (v.paused) await v.play()
      return [v.videoWidth, v.videoHeight, v.duration]
    })
    assert.deepEqual(info, [width, 1080, duration])
    await page.waitForFunction(() => document.querySelector('video')?.currentTime > 0.04)
    if (hosted) {
      await video.evaluate((v) => {
        v.pause()
        v.currentTime = v.duration - 0.45
      })
      await page.waitForFunction(() => {
        const v = document.querySelector('video')
        return v && !v.seeking && v.readyState >= 2 && v.currentTime > v.duration - 0.65
      })
      await video.evaluate(async (v) => {
        v.currentTime = 0
        await v.play()
      })
      await page.waitForFunction(() => document.querySelector('video')?.currentTime > 0.04)
    }
    console.log(engine, label, info.join(' / '))
  }
  await page.goto(entry.href)
  await page.locator('.scene').first().waitFor()
  await press('View footage')
  await page.locator('.im-top').waitFor()
  await page.locator('.im-stage .im-spinner').waitFor({ state: 'hidden' })
  console.log(engine, 'Imagery', (await page.locator('.im-stage .im-message').count()) ? 'fallback' : 'WebGL')
  if (!(await page.locator('.im-stage .im-message').count())) {
    await page.waitForFunction(() => {
      const all = [...document.querySelectorAll('.im-scene,.im-angle-stack canvas')]
      return (
        all.length === 3 && all.every((c) => c.dataset.seconds && c.dataset.seconds === all[0].dataset.seconds)
      )
    })
  }
  await press('Recordings')
  const dialog = page.getByRole('dialog', { name: 'Exercise recordings' })
  await checkVideo('Drone', 1920, 30)
  for (const name of ['Satellite', 'External 3D', 'Compare']) {
    await press(name, dialog)
    await dialog.locator('button[aria-pressed="true"]').filter({ hasText: name }).waitFor()
    await checkVideo(name, name === 'Compare' ? 2880 : 1920, 30)
  }
  await press('Close recordings')
  await press('Range')
  await page
    .locator('.rg-display[data-renderer="3d"],.rg-display[data-renderer="board"]')
    .waitFor({ timeout: 26000 })
  console.log(engine, 'Range', await page.locator('.rg-display').getAttribute('data-renderer'))
  await page.locator('.rg-example').click()
  await checkVideo('Range demo', 1920, 20)
  await press('Try this marker')
  await page.locator('.rg-root[data-marker="R-02"]').waitFor()
  await press('Find marker')
  await press('Abort run')
  await press('Map')
  await page.locator('.scene').first().waitFor()
  // Cross-engine checks exercise the shipped file picker, hash routing,
  // registered relationships and map redraw on the extracted build.
  await press('Graph')
  await press('Find path')
  const path = page.getByRole('region', { name: 'Find path' })
  const destination = path.getByRole('combobox', { name: 'Path destination' })
  await destination.fill('ZON-004')
  await destination.press('Enter')
  const chain = path.getByRole('list', { name: 'Relationship sequence' })
  await chain.waitFor()
  assert.equal(await chain.locator('.gx-path-name').count(), 7)
  await press('Undo', path)
  await press('Operation views')
  await press('Workspace backup')
  const backup = page.getByRole('dialog', { name: 'Workspace backup' })
  const [download] = await Promise.all([page.waitForEvent('download'), press('Save backup', backup)])
  assert.match(download.suggestedFilename(), /^Obscura-Layman-.*\.json$/)
  const data = JSON.parse(await readFile(await download.path(), 'utf8'))
  assert.equal(data.format, 'asteria.breakwater')
  data.time = 512.125
  data.selectedId = 'PRT-002'
  await backup.locator('input[type=file]').setInputFiles({
    name: 'Recovered.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data)),
  })
  await press('Restore backup', backup)
  await page.locator('svg.scene').waitFor()
  assert.equal(await page.locator('.transport-clock strong').innerText(), '08:08:32')
  assert.equal(new URL(page.url()).hash, '#map/PRT-002')
  await press('Operation views')
  await press('Workspace backup')
  await press('Review previous workspace', backup)
  await press('Undo restore', backup)
  await backup.waitFor({ state: 'hidden' })
  assert.equal(new URL(page.url()).hash, '#map/VES-001')
  assert.deepEqual(failures, [])
  console.log(
    engine,
    hosted ? 'Hosted' : 'Offline',
    'launch, five videos, exercise, graph path, backup and undo passed.',
  )
} catch (e) {
  console.error(failures)
  throw e
} finally {
  await browser.close()
}
