import { test, before, after } from 'node:test'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir, readFile } from 'node:fs/promises'
import { openApp, assertClean, route, assertNoHorizontalScroll } from './helpers.mjs'

const args = ['--enable-gpu', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])]
async function launch(extra = []) {
  return chromium.launch({
    channel: process.env.CHANNEL || 'chrome',
    headless: true,
    args: [...args, ...extra],
  })
}
let browser
before(async () => {
  browser = await launch()
  await mkdir('output/playwright', { recursive: true })
})
after(async () => browser?.close())
const b = (p, name) => p.getByRole('button', { name, exact: true })
const click = (p, name) => b(p, name).click()
const phase = (p, state) => p.locator('.rg-root[data-phase="' + state + '"]').waitFor()
const snap = async (p, file) => {
  if (process.env.SHOTS) await p.screenshot({ path: 'output/playwright/desktop-range-' + file + '.png' })
}
async function scenario(fn, fallback = false, storage) {
  const use = fallback ? await launch(['--disable-webgl']) : browser
  const s = await openApp(use, { hash: 'map/VES-001', storage })
  const p = s.page
  p.setDefaultTimeout(12000)
  try {
    await click(p, 'Range')
    await p
      .locator('.rg-display[data-renderer="' + (fallback ? 'board' : '3d') + '"]')
      .waitFor({ timeout: 26000 })
    await phase(p, 'find')
    await fn(p)
    assertClean(s)
  } catch (e) {
    console.error(s.errors)
    await snap(p, 'failure')
    throw e
  } finally {
    await s.close()
    if (fallback) await use.close()
  }
}
async function arm(p) {
  assert.equal(await b(p, 'Fire').count(), 0)
  await click(p, 'Find marker')
  await phase(p, 'fix')
  await click(p, 'Confirm marker')
  await phase(p, 'track')
  assert.equal(await b(p, 'Fire').count(), 0)
  await click(p, 'Start track')
  await phase(p, 'target')
  await click(p, 'Arm simulator')
  await phase(p, 'engage')
}
test('range plays all six phases, scrubs the same shot across cameras and reopens a stored assessment', () =>
  scenario(async (p) => {
    await snap(p, 'start')
    await p.locator('.rg-props button').nth(1).click()
    await arm(p)
    assert.equal(await p.locator('.rg-root').getAttribute('data-marker'), 'R-02')
    await snap(p, 'armed')
    await click(p, 'Fire')
    await phase(p, 'pulse')
    await p.waitForTimeout(900)
    await snap(p, 'pulse')
    await phase(p, 'assess')
    await p.waitForTimeout(175)
    await snap(p, 'hit')
    await click(p, 'Replay shot')
    await phase(p, 'replay')
    const bar = p.getByRole('slider', { name: 'Replay time' })
    const last = Number(await bar.getAttribute('max'))
    const seek = async (num) =>
      bar.evaluate((node, v) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(node, '' + v)
        node.dispatchEvent(new Event('input', { bubbles: true }))
      }, num)
    await seek(last - 5.6 + 1.09)
    await b(p, 'Play range').waitFor()
    assert.equal(await b(p, 'Fire').count(), 0)
    const t = await p.locator('.rg-controls time').innerText()
    for (const angle of ['Drone', 'Satellite', 'External 3D']) {
      await click(p, angle)
      await p.waitForTimeout(230)
      await snap(p, 'replay-' + angle.split(' ')[0].toLowerCase())
      assert.equal(await p.locator('.rg-controls time').innerText(), t)
    }
    await seek(last - 5.6 + 2.16)
    await p.waitForTimeout(260)
    await snap(p, 'replay-hit')
    await click(p, 'Return to assessment')
    await click(p, 'Save assessment')
    await phase(p, 'complete')
    const download = p.waitForEvent('download')
    await click(p, 'Export JSON')
    const result = JSON.parse(await readFile(await (await download).path(), 'utf8'))
    assert.match(result.marker, /R-02/)
    assert.equal(result.result, 'Marker lit')
    assert.equal(result.events.filter((e) => e.label === 'Pulse fired').length, 1)
    await p.reload()
    await b(p, 'Find marker').waitFor()
    await p.locator('.rg-archive-btn').click()
    await p.getByRole('dialog', { name: 'Saved assessments' }).waitFor()
    await click(p, 'Replay')
    await phase(p, 'replay')
    assert.equal(await p.locator('.rg-root').getAttribute('data-marker'), 'R-02')
    await click(p, 'Exit replay')
    await phase(p, 'complete')
    await click(p, 'Next marker')
    assert.equal(await p.locator('.rg-root').getAttribute('data-marker'), 'R-03')
    await click(p, 'Map')
    assert.deepEqual((await route(p)).slice(0, 2), ['map', 'VES-001'])
    assert.equal(await p.locator('.rg-root,[data-id^="R-0"]').count(), 0)
  }))
const savedRun = (id, prop, fired) => ({
  id,
  prop,
  fired,
  elapsed: fired + 8,
  log: [
    ['Marker located', 1],
    ['Marker confirmed', 2],
    ['Tracking started', 2.5],
    ['Track complete', 3.85],
    ['Simulator armed', 5],
    ['Pulse fired', fired],
    ['Marker activated', fired + 1.9],
    ['Assessment saved', fired + 8],
  ].map(([label, at]) => ({ label, at })),
})
const history = 'asteria.range.v1.results'
test('event chronology seeks precisely, slows down, switches runs and returns to the unsaved result', () =>
  scenario(
    async (p) => {
      const root = p.locator('.rg-root')
      const time = () => p.locator('.rg-controls time').innerText()
      const event = (label) => p.locator('.rg-chronology button', { hasText: label })
      const ids = () => p.evaluate((k) => JSON.parse(localStorage.getItem(k)).map((r) => r?.id), history)
      const before = await ids()
      // Malformed entries were seeded beside two valid runs. Only the valid ones are listed.
      assert.equal(await p.locator('.rg-archive-btn span').innerText(), '2')
      await p.locator('.rg-props button').nth(2).click()
      await arm(p)
      await click(p, 'Fire')
      await phase(p, 'assess')
      await click(p, 'Pause range')
      const original = await time()
      await click(p, 'Replay shot')
      await phase(p, 'replay')
      assert.equal(await p.locator('.rg-chronology button').count(), 7)

      const open = async (row) => {
        await p.locator('.rg-archive-btn').click()
        await p
          .locator('.rg-review article')
          .nth(row)
          .getByRole('button', { name: 'Replay', exact: true })
          .click()
        await phase(p, 'replay')
      }
      await open(0)
      assert.equal(await root.getAttribute('data-marker'), 'R-01')
      await open(1)
      assert.equal(await root.getAttribute('data-marker'), 'R-02')
      assert.equal(await p.locator('.rg-chronology button').count(), 8)
      for (const [label, at] of [
        ['Marker located', '00:01.0'],
        ['Track complete', '00:03.8'],
        ['Pulse fired', '00:07.0'],
        ['Marker activated', '00:08.9'],
        ['Assessment saved', '00:15.0'],
      ]) {
        await event(label).click()
        await b(p, 'Play range').waitFor()
        assert.equal(await time(), at)
        assert.equal(await event(label).getAttribute('aria-current'), 'step')
        assert.equal(await p.locator('.rg-chronology [aria-current]').count(), 1)
      }
      assert.equal(await b(p, 'Next event').isDisabled(), true)
      await click(p, 'Previous event')
      assert.equal(await time(), '00:08.9')
      await p.keyboard.press('ArrowLeft')
      assert.equal(await time(), '00:07.0')
      await snap(p, 'chronology')

      await click(p, 'Replay speed 0.25×')
      assert.equal(await b(p, 'Replay speed 0.25×').getAttribute('aria-pressed'), 'true')
      const slider = p.getByRole('slider', { name: 'Replay time' })
      const from = Number(await slider.inputValue())
      const start = Date.now()
      await click(p, 'Play range')
      await p.waitForTimeout(1200)
      await click(p, 'Pause range')
      const moved = Number(await slider.inputValue()) - from
      const wall = (Date.now() - start) / 1000
      assert.ok(moved > 0.15 && moved < wall * 0.25 + 0.03, moved + ' s in ' + wall + ' s')
      await slider.focus()
      await p.keyboard.press('Space')
      await b(p, 'Pause range').waitFor()
      await p.keyboard.press('Space')
      await b(p, 'Play range').waitFor()

      assert.equal(await b(p, 'Abort run').count(), 0)
      assert.equal(await b(p, 'Save assessment').count(), 0)
      assert.equal(await b(p, 'Fire').count(), 0)
      for (const [width, height] of [
        [1024, 720],
        [1440, 900],
        [1920, 1080],
      ]) {
        await p.setViewportSize({ width, height })
        await p.waitForTimeout(210)
        await event('Assessment saved').click()
        const bad = await p.evaluate(() =>
          [...document.querySelectorAll('.rg-main,.rg-controls,.rg-panel,.rg-body,.rg-actions,.rg-chronology')]
            .filter((e) => e.scrollWidth > e.clientWidth + 1)
            .map((e) => e.className),
        )
        assert.deepEqual(bad, [], 'replay overflow ' + width)
        await snap(p, 'chronology-' + width)
      }
      assert.deepEqual(await ids(), before)

      await p.locator('.rg-chronology button').first().focus()
      await p.keyboard.press('Escape')
      await phase(p, 'assess')
      assert.equal(await root.getAttribute('data-marker'), 'R-03')
      assert.equal(await time(), original)
      await click(p, 'Save assessment')
      await phase(p, 'complete')
      const after = await ids()
      assert.equal(after.length, 3)
      assert.deepEqual(after.slice(1), ['older-a', 'older-b'])
    },
    false,
    {
      [history]: [
        null,
        { id: 'broken', prop: 9 },
        savedRun('older-a', 0, 6),
        { ...savedRun('no-log', 1, 6), log: 'x' },
        savedRun('older-b', 1, 7),
      ],
    },
  ))
test('example plays locally, opens Skipper, and automatic camera cuts respect manual control', () =>
  scenario(async (p) => {
    const camera = async (label) => assert.equal(await b(p, label).getAttribute('aria-pressed'), 'true', label)
    await camera('External 3D')
    await click(p, 'Pause range')
    await p.locator('.rg-example').click()
    const video = p.locator('video[aria-label="Range example"]')
    await video.waitFor()
    await p.waitForFunction(() => document.querySelector('video')?.currentTime > 0.04)
    assert.equal(await video.evaluate((v) => v.duration), 20)
    await snap(p, 'example')
    await click(p, 'Close example')
    await b(p, 'Play range').waitFor()
    await p.locator('.rg-example').click()
    await click(p, 'Try this marker')
    assert.equal(await p.locator('.rg-root').getAttribute('data-marker'), 'R-02')
    await click(p, 'Find marker')
    await camera('Satellite')
    await click(p, 'Confirm marker')
    await camera('Drone')
    await click(p, 'Satellite')
    assert.equal(await b(p, 'Auto').getAttribute('aria-pressed'), 'false')
    await click(p, 'Start track')
    await phase(p, 'target')
    await camera('Satellite')
    await click(p, 'Auto')
    await camera('Drone')
    await click(p, 'Arm simulator')
    await camera('External 3D')
    await click(p, 'Abort run')
  }))
test('abort clears an active pulse and range never inherits an object from search', () =>
  scenario(async (p) => {
    await arm(p)
    await click(p, 'Fire')
    await click(p, 'Abort run')
    await phase(p, 'find')
    await p.waitForTimeout(2020)
    assert.equal(await b(p, 'Save assessment').count(), 0)
    assert.equal(await b(p, 'Fire').count(), 0)
    await p.keyboard.press('Control+k')
    await p.locator('.global-search input').fill('Orion Dawn')
    await p.keyboard.press('Enter')
    await p.locator('.scene').first().waitFor()
    assert.equal((await route(p))[0], 'map')
    await click(p, 'Range')
    await phase(p, 'find')
    assert.equal(await p.locator('.rg-props button').count(), 3)
    assert.equal(await p.locator('.rg-root').getAttribute('data-marker'), 'R-01')
    assert.equal(await p.locator('.rg-root').getByText('Orion Dawn').count(), 0)
  }))
test('range controls, marker cards and navigation fit common desktop sizes', () =>
  scenario(async (p) => {
    await click(p, 'Pause range')
    for (const [width, height] of [
      [1024, 720],
      [1280, 720],
      [1366, 768],
      [1440, 900],
      [1920, 1080],
      [2560, 1080],
    ]) {
      await p.setViewportSize({ width, height })
      await p.waitForTimeout(210)
      await assertNoHorizontalScroll(p, 'range ' + width)
      const bad = await p.evaluate(() =>
        [
          ...document.querySelectorAll(
            '.topbar,.im-top,.rg-main,.rg-controls,.rg-panel,.rg-actions,.rg-props,.rg-props button,.top-nav',
          ),
        ]
          .filter((e) => e.scrollWidth > e.clientWidth + 1)
          .map((e) => e.className),
      )
      assert.deepEqual(bad, [], 'overflow ' + width)
      if (width === 1280 || width === 1920) await snap(p, width)
    }
    await p.keyboard.press('f')
    await p.locator('.focus-shell').waitFor()
    await p.keyboard.press('Escape')
    await p.locator('.topbar').waitFor()
  }))
test('without WebGL, the range remains playable in an explicitly labeled schematic', () =>
  scenario(async (p) => {
    assert.equal(await p.getByText('2D SCHEMATIC').count(), 1)
    await arm(p)
    await click(p, 'Fire')
    await phase(p, 'assess')
    await click(p, 'Save assessment')
    await phase(p, 'complete')
  }, true))
