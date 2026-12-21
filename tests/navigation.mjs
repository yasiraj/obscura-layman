// Desktop map and mission timeline regressions: camera, drawing, labels, rail, event return.
// Run: node --test tests/navigation.mjs   (needs dist/, like tests/browser.mjs)
import { describe, test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import {
  launch,
  withApp,
  route,
  stored,
  clockText,
  pause,
  scene,
  drag,
  assertNoHorizontalScroll,
  dialog,
  until,
} from './helpers.mjs'

let browser
const app = (options, body) => withApp(() => browser, options, body)
before(async () => {
  browser = await launch()
})
after(async () => {
  await browser?.close()
})

const inspector = (page) => page.getByRole('complementary', { name: 'Selection' })
const info = (page) => page.locator('.drawing-info')
const slider = (page) => page.getByRole('slider', { name: 'Exercise time' })
const position = (page) => page.locator('.geo-status .copy').innerText()
const seconds = (text) => text.split(':').reduce((sum, v) => sum * 60 + Number(v), 0)
/** Map translation and scale. */
const view = async (page) =>
  (await page.locator('.map-base').getAttribute('style'))
    .match(/translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([\d.]+)\)/)
    .slice(1)
    .map(Number)
/** Marker centres in scene coordinates. */
const spots = (page) =>
  page.locator('svg.scene g[data-id][transform]').evaluateAll((els) =>
    els.map((el) => {
      const [x, y] = el
        .getAttribute('transform')
        .match(/-?[\d.]+/g)
        .map(Number)
      return { id: el.dataset.id, x, y }
    }),
  )
const spot = async (page, id) => (await spots(page)).find((s) => s.id === id)
/** An empty stretch of map on the left side, clear of symbols and controls. */
async function gap(page) {
  const box = await scene(page).boundingBox()
  for (let y = 180; y < box.height - 90; y += 12)
    for (let x = 60; x < 240; x += 12) {
      const [px, py] = [box.x + x, box.y + y]
      const free = await page.evaluate(
        ([a, b]) => document.elementFromPoint(a, b)?.matches('svg.scene') ?? false,
        [px, py],
      )
      if (free) return [px, py]
    }
  assert.fail('no empty map area found')
}
const settle = (page) =>
  page.evaluate(() => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))))

describe('map navigation', { concurrency: 4 }, () => {
  test(
    'following survives wheel zoom, and stopping leaves the map where it is',
    app({}, async ({ page }) => {
      await pause(page)
      await inspector(page).getByRole('button', { name: 'Follow' }).click()
      const chip = page.locator('.following')
      await chip.waitFor()
      const before = await view(page)
      const box = await scene(page).boundingBox()
      await page.mouse.move(box.x + 200, box.y + 250)
      await page.mouse.wheel(0, -250)
      await until(async () => (await view(page))[2] > before[2] * 1.2, 'wheel zoomed in')
      assert.equal(await chip.count(), 1, 'zooming keeps the followed object')
      const at = await spot(page, 'VES-001')
      assert.ok(Math.abs(at.x - box.width / 2) < 2 && Math.abs(at.y - box.height / 2) < 2, 'object is centred')

      // Move far along the track while following, then stop.
      const plot = await page.locator('.time-inner').boundingBox()
      await page.mouse.click(plot.x + plot.width * 0.3, plot.y + 20)
      await settle(page)
      const followed = await view(page)
      await chip.click()
      await chip.waitFor({ state: 'detached' })
      await settle(page)
      const after = await view(page)
      after.forEach((v, i) =>
        assert.ok(Math.abs(v - followed[i]) < 1, 'map did not jump: ' + followed + ' → ' + after),
      )
    }),
  )

  for (const width of [1024, 1280])
    test(
      `selecting near the right edge keeps the object visible at ${width}px`,
      app({ hash: 'map/none', viewport: { width, height: 800 } }, async ({ page }) => {
        await pause(page)
        const box = await scene(page).boundingBox()
        const far = (await spots(page))
          .filter((s) => s.y > 80 && s.y < box.height - 320 && s.x < box.width - 12)
          .sort((a, b) => b.x - a.x)[0]
        await page.mouse.click(box.x + far.x, box.y + far.y)
        await inspector(page).waitFor()
        await until(async () => (await scene(page).boundingBox()).width < box.width, 'map narrowed')
        await settle(page)
        const now = await scene(page).boundingBox()
        const at = await spot(page, far.id)
        assert.ok(at && at.x > 20 && at.x < now.width - 60, far.id + ' is in view: ' + JSON.stringify(at))
        await assertNoHorizontalScroll(page)
      }),
    )

  test(
    'double-click zooms on the clicked place and keeps the selection',
    app({}, async ({ page }) => {
      await pause(page)
      const [x, y] = await gap(page)
      const readAt = async () => {
        await page.mouse.move(x + 3, y)
        await page.mouse.move(x, y)
        await settle(page)
        return (await position(page)).match(/[\d.]+/g).map(Number)
      }
      const place = await readAt()
      const scale = (await view(page))[2]
      await page.mouse.dblclick(x, y)
      await until(async () => (await view(page))[2] > scale * 1.4, 'zoomed in')
      await settle(page)
      const now = await readAt()
      assert.deepEqual(await route(page), ['map', 'VES-001'])
      now.forEach((v, i) =>
        assert.ok(Math.abs(v - place[i]) < 0.004, place + ' stays under the pointer: ' + now),
      )
    }),
  )

  test(
    'tool shortcuts work after a button press; Enter finishes a measurement that ends on an object',
    app({}, async ({ page }) => {
      await pause(page) // leaves focus on the play button
      await page.keyboard.press('m')
      await info(page).waitFor()
      const [x, y] = await gap(page)
      const box = await scene(page).boundingBox()

      await page.mouse.dblclick(x, y)
      assert.equal(
        await info(page).getByRole('button', { name: 'Save' }).count(),
        0,
        'one point is no distance',
      )

      const at = await spot(page, 'VES-001')
      await page.mouse.move(box.x + at.x, box.y + at.y)
      const draft = page.locator('.draft-label')
      await draft.waitFor()
      const total = await draft.innerHTML()
      assert.match(total, /^\d+\.\d km$/)
      assert.equal(
        await info(page).locator('span').first().innerText(),
        total,
        'toolbar shows the running total',
      )
      const label = await draft.boundingBox()
      assert.ok(Math.abs(label.x - box.x - at.x) < 130, 'the total is next to the pointer')

      await page.mouse.click(box.x + at.x, box.y + at.y)
      await page.keyboard.press('Enter')
      await info(page).getByRole('button', { name: 'Save' }).waitFor()
      assert.equal(await info(page).locator('span').first().innerText(), total)
    }),
  )

  test(
    'keyboard focus names an object, and annotations open from the keyboard',
    app(
      {
        storage: {
          'asteria.v1.marks': [
            {
              id: 'nav-1',
              type: 'line',
              name: 'Survey leg',
              color: '#ffc35b',
              points: [
                [1000, 700],
                [1150, 760],
              ],
            },
          ],
        },
      },
      async ({ page }) => {
        await pause(page)
        await page.keyboard.press('Tab') // focus is only shown once the keyboard is in use
        const target = page.locator('svg.scene g.feature-station').first()
        const name = await target.getAttribute('aria-label')
        await target.focus()
        await target.locator('.map-tag', { hasText: name }).waitFor()

        const mark = page.locator('svg.scene [data-mark="nav-1"]')
        await mark.focus()
        await page.keyboard.press('Enter')
        await dialog(page, 'Edit line').waitFor()
        assert.equal((await stored(page, 'marks')).length, 1)
      },
    ),
  )

  test(
    'object labels stay clear of annotation labels',
    app({}, async ({ page }) => {
      await pause(page)
      const label = page.locator('svg.scene .feature-port .map-name').first()
      await label.waitFor()
      const box = await label.boundingBox()
      const origin = await scene(page).boundingBox()
      const [tx, ty, scale] = await view(page)
      // Put an annotation label exactly on top of an existing port label.
      const point = [(box.x - origin.x - 9 - tx) / scale, (box.y - origin.y + 24 - ty) / scale]
      await page.evaluate(
        (p) =>
          localStorage.setItem(
            'asteria.v1.marks',
            JSON.stringify([{ id: 'nav-2', type: 'pin', name: 'Harbor check', color: '#ffc35b', points: [p] }]),
          ),
        point,
      )
      await page.reload()
      const mark = page.locator('svg.scene [data-mark="nav-2"] text')
      await mark.waitFor()
      await pause(page)
      const m = await mark.boundingBox()
      const names = await page
        .locator('svg.scene .map-name')
        .evaluateAll((els) => els.map((el) => el.getBoundingClientRect().toJSON()))
      const clash = names.filter(
        (r) =>
          r.x < m.x + m.width && r.x + r.width > m.x && r.y + 3 < m.y + m.height && r.y + r.height - 3 > m.y,
      )
      assert.deepEqual(clash, [])
    }),
  )
})

describe('mission timeline', { concurrency: 4 }, () => {
  for (const width of [1024, 1920])
    test(
      `the playhead lands under the pointer at ${width}px`,
      app({ viewport: { width, height: 900 } }, async ({ page }) => {
        await pause(page)
        const plot = await page.locator('.time-inner').boundingBox()
        for (const f of [0.04, 0.35, 0.965]) {
          const x = plot.x + plot.width * f
          await page.mouse.click(x, plot.y + 12)
          await settle(page)
          const needle = await page.locator('.time-needle').boundingBox()
          assert.ok(Math.abs(needle.x - x) <= 6, `needle at ${needle.x}, pointer at ${x}`)
        }
        await drag(page, [plot.x + 100, plot.y + 12], [plot.x + plot.width * 0.6, plot.y + 12])
        const needle = await page.locator('.time-needle').boundingBox()
        assert.ok(Math.abs(needle.x - plot.x - plot.width * 0.6) <= 6, 'dragging tracks the pointer')
        await assertNoHorizontalScroll(page)
      }),
    )

  test(
    'event diamonds name themselves and seek to the exact event time',
    app({}, async ({ page }) => {
      await pause(page)
      const mark = page.locator('.time-event').nth(3)
      const b = await mark.boundingBox()
      await page.mouse.move(b.x + b.width / 2 + 2, b.y + b.height / 2)
      const hint = page.locator('.time-hover')
      await hint.filter({ hasNotText: 'reports' }).waitFor()
      const [time, title] = (await hint.innerText()).split(' · ')
      await page.mouse.down()
      await page.mouse.up()
      assert.equal(await clockText(page), time.replace(' UTC', ''))
      await page
        .getByRole('navigation', { name: 'Workspaces' })
        .getByRole('button', { name: 'Timeline' })
        .click()
      const row = page.locator('.an-item', {
        has: page.locator('.an-item-time', { hasText: time.replace(' UTC', 'Z') }),
      })
      assert.equal(await row.locator('.an-item-title').innerText(), title)
    }),
  )

  test(
    'the rail has useful key steps and Space still plays after scrubbing',
    app({}, async ({ page }) => {
      await pause(page)
      await slider(page).focus()
      const t = seconds(await clockText(page))
      await page.keyboard.press('ArrowRight')
      assert.equal(seconds(await clockText(page)), t + 60)
      await page.keyboard.press('Shift+ArrowLeft')
      assert.equal(seconds(await clockText(page)), t + 50)
      await page.keyboard.press('PageDown')
      assert.equal(seconds(await clockText(page)), t - 550)
      await page.keyboard.press('Home')
      assert.equal(await clockText(page), '08:00:00')
      await page.keyboard.press('End')
      assert.equal(await clockText(page), '14:00:00')
      const plot = await page.locator('.time-inner').boundingBox()
      await page.mouse.click(plot.x + plot.width / 2, plot.y + 12)
      await page.keyboard.press('Space')
      await page.getByRole('button', { name: 'Pause playback' }).waitFor()
    }),
  )

  test(
    'locating an event shows its own time and place, and Timeline resumes where it was left',
    app({ hash: 'timeline/VES-001' }, async ({ page }) => {
      await pause(page)
      const nav = page.getByRole('navigation', { name: 'Workspaces' })
      const zoom = page.getByRole('group', { name: 'Visible window' }).getByRole('button', { name: '1h' })
      const only = page.getByRole('button', { name: 'Only MV Meridian' })
      await zoom.click()
      await only.click()
      const row = page.locator('.an-item').first()
      const time = await row.locator('.an-item-time').innerText()
      const title = await row.locator('.an-item-title').innerText()
      await row.hover()
      await row.getByRole('button', { name: /^Locate .* on map$/ }).click()

      await scene(page).waitFor()
      assert.equal(await clockText(page), time.replace('Z', ''))
      const box = await scene(page).boundingBox()
      const at = await spot(page, 'VES-001')
      assert.ok(
        at && at.x > 0 && at.x < box.width && at.y > 0 && at.y < box.height,
        'object in view at that time',
      )

      await nav.getByRole('button', { name: 'Timeline' }).click()
      const active = page.locator('.an-item.is-active')
      await active.waitFor()
      assert.equal(await active.locator('.an-item-title').innerText(), title)
      assert.equal(await zoom.getAttribute('aria-pressed'), 'true')
      assert.equal(await only.getAttribute('aria-pressed'), 'true')
      const pane = await page.locator('.an-scroll').boundingBox()
      const head = await page.locator('.an-playhead').boundingBox()
      assert.ok(head.x > pane.x && head.x < pane.x + pane.width, 'playhead is inside the restored window')
    }),
  )

  test(
    'arrow keys step between events in the chart',
    app({ hash: 'timeline/VES-001' }, async ({ page }) => {
      await pause(page)
      await page.locator('.an-row.is-selected .an-mk').first().click()
      const first = await clockText(page)
      await page.keyboard.press('ArrowRight')
      await until(async () => seconds(await clockText(page)) > seconds(first), 'next event')
      await until(
        () => page.evaluate(() => document.activeElement?.matches('.an-mk.is-active') ?? false),
        'focus follows the event',
      )
      await page.keyboard.press('ArrowLeft')
      await until(async () => (await clockText(page)) === first, 'previous event')
    }),
  )
})
