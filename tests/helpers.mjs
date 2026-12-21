// Shared helpers for the browser regression suite (tests/browser.mjs).
// Everything runs against the built single-file app in dist/ over file://,
// with the network disabled. No servers, no screenshots unless requested.
import { chromium } from 'playwright'
import { pathToFileURL, fileURLToPath } from 'node:url'
import { resolve, dirname } from 'node:path'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const distFile = resolve(root, 'dist/index.html')
export const appUrl = pathToFileURL(distFile).href

export const DESKTOP = { width: 1440, height: 900 }
export const PHONE = { width: 390, height: 844 }

/** Launch one shared headless browser. */
export async function launch() {
  if (!existsSync(distFile))
    throw new Error('dist/index.html is missing. Build the app before running browser tests.')
  return chromium.launch({ headless: true })
}

/**
 * Open the app in a fresh, isolated context (fresh localStorage).
 * Returns the page plus collectors for runtime errors and any non-local request.
 */
export async function openApp(
  browser,
  { hash = 'map/VES-001', viewport = DESKTOP, mobile = false, storage } = {},
) {
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: 1,
    hasTouch: mobile,
    isMobile: mobile,
    offline: true,
    acceptDownloads: true,
    reducedMotion: 'reduce',
  })
  if (storage) {
    await context.addInitScript((entries) => {
      if (sessionStorage.getItem('__seeded')) return
      sessionStorage.setItem('__seeded', '1')
      for (const [k, v] of Object.entries(entries)) localStorage.setItem(k, JSON.stringify(v))
    }, storage)
  }
  context.setDefaultTimeout(Number(process.env.PW_TIMEOUT) || 7000)
  const page = await context.newPage()
  const errors = []
  const external = []
  page.on('pageerror', (err) => errors.push('pageerror: ' + err.message))
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push('console: ' + msg.text().slice(0, 300))
  })
  page.on('request', (req) => {
    const url = req.url()
    if (!/^(file|data|blob|about):/.test(url)) external.push(url)
  })
  await page.goto(appUrl + (hash ? '#' + hash : ''))
  await page.locator('#root > .shell').waitFor()
  await page.evaluate(() => document.fonts.ready)
  return { page, context, errors, external, close: () => context.close() }
}

/** Assert that a session had no runtime errors and made no external requests. */
export function assertClean(session) {
  assert.deepEqual(session.errors, [], 'runtime errors were logged')
  assert.deepEqual(session.external, [], 'the app attempted network requests')
}

/** Wrap a test body: open a session, run, always close. */
export function withApp(browser, options, body) {
  return async () => {
    const session = await openApp(typeof browser === 'function' ? browser() : browser, options)
    try {
      await body(session)
      assertClean(session)
    } catch (err) {
      if (process.env.SHOTS) {
        const dir = resolve(root, 'output/playwright/failures')
        mkdirSync(dir, { recursive: true })
        await session.page
          .screenshot({ path: resolve(dir, (options?.name || 'failure') + '.png') })
          .catch(() => {})
      }
      throw err
    } finally {
      await session.close()
    }
  }
}

/** Current hash route split into [view, id]. */
export async function route(page) {
  const hash = await page.evaluate(() => location.hash.slice(1))
  return hash.split('/')
}

/** Parse the persisted state for a key under the app's storage namespace. */
export async function stored(page, key) {
  return page.evaluate((k) => {
    const raw = localStorage.getItem('asteria.v1.' + k)
    return raw === null ? null : JSON.parse(raw)
  }, key)
}

/** Read a downloaded file's text from a Playwright download (temp file, removed with the context). */
export async function downloadText(download) {
  const path = await download.path()
  return readFileSync(path, 'utf8')
}

/** Trigger an action that should produce a download and return [download, text]. */
export async function captureDownload(page, action) {
  const [download] = await Promise.all([page.waitForEvent('download'), action()])
  return [download, await downloadText(download)]
}

/** The transport clock (HH:MM:SS) shown in the playback bar. */
export const clockText = (page) => page.locator('.transport-clock strong').innerText()

/** Pause the simulated live clock so that time-dependent text is stable. */
export async function pause(page) {
  const play = page.getByRole('button', { name: 'Pause playback' })
  if (await play.count()) await play.click()
  await page.getByRole('button', { name: 'Play', exact: true }).waitFor()
}

/** Map scene helpers. */
export const scene = (page) => page.locator('svg.scene')
export const marker = (page, id) => page.locator(`svg.scene [data-id="${id}"]`)
export async function markerIds(page) {
  return page.locator('svg.scene [data-id]').evaluateAll((els) => els.map((e) => e.getAttribute('data-id')))
}

/** Click at a fraction of an element's box (defaults to the centre). */
export async function clickAt(page, locator, fx = 0.5, fy = 0.5, options = {}) {
  const box = await locator.boundingBox()
  assert.ok(box, 'element has no box')
  await page.mouse.click(box.x + box.width * fx, box.y + box.height * fy, options)
  return [box.x + box.width * fx, box.y + box.height * fy]
}

/** Drag with the mouse in a few steps. */
export async function drag(page, from, to, steps = 8) {
  await page.mouse.move(from[0], from[1])
  await page.mouse.down()
  await page.mouse.move(to[0], to[1], { steps })
  await page.mouse.up()
}

/** Centre of a locator's bounding box. */
export async function centre(locator) {
  const b = await locator.boundingBox()
  assert.ok(b, 'element has no box')
  return [b.x + b.width / 2, b.y + b.height / 2]
}

/** Document has no horizontal overflow at the current viewport. */
export async function assertNoHorizontalScroll(page, label = '') {
  const { scroll, client } = await page.evaluate(() => ({
    scroll: document.documentElement.scrollWidth,
    client: document.documentElement.clientWidth,
  }))
  assert.ok(scroll <= client + 1, `${label} page scrolls horizontally (${scroll} > ${client})`)
}

/** Assert that an element lies fully inside the viewport. */
export async function assertInViewport(page, locator, label = '') {
  const box = await locator.boundingBox()
  assert.ok(box, label + ' is not rendered')
  const vp = page.viewportSize()
  assert.ok(
    box.x >= -1 && box.y >= -1 && box.x + box.width <= vp.width + 1 && box.y + box.height <= vp.height + 1,
    `${label} is outside the viewport: ${JSON.stringify(box)}`,
  )
}

/** Open the modal dialog and return its locator. */
export const dialog = (page, name) => page.getByRole('dialog', name ? { name } : undefined)

/** Poll until fn() resolves truthy. */
export async function until(fn, message = 'condition', timeout = 4000) {
  const end = Date.now() + timeout
  let last
  while (Date.now() < end) {
    last = await fn()
    if (last) return last
    await new Promise((r) => setTimeout(r, 50))
  }
  assert.fail(
    'Timed out waiting for ' + message + (last !== undefined ? ' (last: ' + JSON.stringify(last) + ')' : ''),
  )
}
