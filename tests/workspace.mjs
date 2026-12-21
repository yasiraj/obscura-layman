// Offline workspace exchange in isolated, real browser contexts.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import {
  launch,
  withApp,
  dialog,
  pause,
  captureDownload,
  clockText,
  route,
  stored,
  assertInViewport,
  until,
} from './helpers.mjs'

let browser
before(async () => {
  browser = await launch()
})
after(async () => browser?.close())
const app = (options, body) => withApp(() => browser, options, body)
const btn = (scope, name) => scope.getByRole('button', { name, exact: true })
const note = { id: 'N-AC', body: 'Check the buoy log · Åland', entityId: 'VES-001', at: 120.5 }
const seed = {
  'asteria.v1.notes': [note],
  'asteria.v1.historyRange': 900,
  'asteria.v1.units': 'nmi',
  'asteria.v1.bookmarks': ['PRT-002'],
}
async function open(p) {
  await btn(p, 'Operation views').click()
  await btn(p, 'Workspace backup').click()
  const modal = dialog(p, 'Workspace backup')
  await modal.waitFor()
  return modal
}
async function snapshot(p, d) {
  const [download, body] = await captureDownload(p, () => btn(d, 'Save backup').click())
  assert.match(download.suggestedFilename(), /^Obscura-Layman-.*\.json$/)
  return JSON.parse(body)
}
async function load(d, data) {
  await d.locator('input[type=file]').setInputFiles({
    name: 'Breakwater.json',
    mimeType: 'application/json',
    buffer: Buffer.from(typeof data === 'string' ? data : JSON.stringify(data)),
  })
}
const restore = async (d, data) => {
  await load(d, data)
  await btn(d, 'Restore backup').click()
  await d.waitFor({ state: 'hidden' })
}
test('save in one browser, review, cancel, restore and undo in another', async () => {
  let backup, stamp
  await app({ name: 'backup-save', storage: seed, hash: 'map/PRT-002' }, async ({ page: p }) => {
    await pause(p)
    stamp = await clockText(p)
    const d = await open(p)
    backup = await snapshot(p, d)
    assert.deepEqual(backup.data.notes, [note])
    assert.equal(backup.selectedId, 'PRT-002')
    assert.equal(backup.data.historyRange, 900)
    assert.equal(backup.data.units, 'nmi')
  })()
  await app(
    { name: 'backup-restore', hash: 'graph/VES-001', storage: { 'asteria.range.v1.results': ['separate'] } },
    async ({ page: p }) => {
      await pause(p)
      const d = await open(p)
      await load(d, backup)
      await d.getByText('After restore').waitFor()
      assert.equal(await d.locator('tbody tr:first-child .changed').innerText(), '1')
      if (process.env.SHOTS) await p.screenshot({ path: 'output/playwright/desktop-workspace-preview.png' })
      await btn(d, 'Cancel').click()
      assert.deepEqual(await stored(p, 'notes'), [])
      await restore(d, backup)
      await btn(p, 'Play').waitFor()
      assert.equal(await clockText(p), stamp)
      assert.deepEqual(await route(p), ['map', 'PRT-002'])
      assert.deepEqual(await stored(p, 'notes'), [note])
      assert.equal(await stored(p, 'units'), 'nmi')
      assert.equal(await p.evaluate(() => localStorage.getItem('asteria.range.v1.results')), '["separate"]')
      await open(p)
      const again = await snapshot(p, d)
      assert.deepEqual({ ...again, savedAt: null }, { ...backup, savedAt: null })
      await btn(d, 'Review previous workspace').click()
      await btn(d, 'Undo restore').click()
      await d.waitFor({ state: 'hidden' })
      assert.deepEqual(await stored(p, 'notes'), [])
      assert.equal(await stored(p, 'units'), 'km')
      assert.deepEqual(await route(p), ['map', 'VES-001'])
      await open(p)
      assert.equal(await btn(d, 'Review previous workspace').count(), 0)
    },
  )()
})
test(
  'restored data persists through reload and the one-step undo expires',
  app({ name: 'backup-persist', viewport: { width: 1024, height: 640 } }, async ({ page: p }) => {
    const d = await open(p)
    const w = await snapshot(p, d)
    w.time = 21600
    w.selectedId = null
    w.data.notes = [note]
    w.data.basemap = 'daylight'
    w.data.historyRange = 1800
    w.data.marks = [{ id: 'S3', name: 'Last survey', type: 'pin', points: [[1190, 860]], color: '#d3efff' }]
    await load(d, w)
    await btn(d, 'Restore backup').waitFor()
    await assertInViewport(p, btn(d, 'Restore backup'))
    await btn(d, 'Restore backup').click()
    await d.waitFor({ state: 'hidden' })
    assert.equal(await clockText(p), '14:00:00')
    assert.deepEqual(await route(p), ['map', 'none'])
    await p.reload()
    await open(p)
    const next = await snapshot(p, d)
    assert.deepEqual(next.data, w.data)
    assert.equal(await btn(d, 'Review previous workspace').count(), 0)
  }),
)
test(
  'invalid files and quota failures leave the current state intact',
  app({ name: 'backup-errors', storage: seed }, async ({ page: p }) => {
    await pause(p)
    const d = await open(p)
    const w = await snapshot(p, d)
    for (const [file, error] of [
      ['{', /JSON/],
      [{ format: 'report' }, /workspace backup/],
      [{ ...w, selectedId: 'bad' }, /map or time/],
    ]) {
      await load(d, file)
      await until(async () => error.test((await d.getByRole('alert').allTextContents()).join('')))
      assert.equal(await btn(d, 'Restore backup').count(), 0)
    }
    await p.evaluate(() => {
      const write = Storage.prototype.setItem
      Storage.prototype.setItem = function (k, v) {
        if (k === 'asteria.v1.bookmarks') throw new DOMException('Out of space', 'QuotaExceededError')
        return write.call(this, k, v)
      }
    })
    await load(d, { ...w, data: { ...w.data, notes: [], bookmarks: ['VES-001', 'VES-002'] } })
    await btn(d, 'Restore backup').click()
    await d.getByRole('alert').filter({ hasText: 'available storage' }).waitFor()
    assert.deepEqual(await stored(p, 'notes'), [note])
    assert.deepEqual(await stored(p, 'bookmarks'), ['PRT-002'])
    await btn(d, 'Cancel').click()
    assert.deepEqual((await snapshot(p, d)).data, w.data)
  }),
)
test(
  'with browser storage blocked, a workspace can still be loaded and exported for this tab',
  app({ name: 'backup-volatile' }, async ({ page: p }) => {
    await p.addInitScript(() =>
      Object.defineProperty(window, 'localStorage', {
        get() {
          throw new DOMException('Disabled', 'SecurityError')
        },
      }),
    )
    await p.reload()
    const d = await open(p)
    await d.getByText(/current tab only/).waitFor()
    const w = await snapshot(p, d)
    w.data.notes = [note]
    await restore(d, w)
    await open(p)
    assert.deepEqual((await snapshot(p, d)).data.notes, [note])
  }),
)
