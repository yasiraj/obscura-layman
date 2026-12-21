// End-to-end regression suite for the production build (dist/index.html).
// Run: node tests/browser.mjs   (or npm run test:browser)
// Uses node:test + the installed Playwright module, file:// only, network disabled.
// The hero image / header / imagery surfaces are deliberately not asserted on visually.
import { describe, test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import {
  launch,
  withApp,
  openApp,
  assertClean,
  route,
  stored,
  captureDownload,
  clockText,
  pause,
  scene,
  marker,
  markerIds,
  clickAt,
  drag,
  centre,
  assertNoHorizontalScroll,
  assertInViewport,
  dialog,
  until,
  PHONE,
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
const inspectorTitle = (page) => inspector(page).locator('.obj-name h2')
const sidebar = (page) => page.getByRole('complementary', { name: 'Map sidebar' })
const toast = (page) => page.getByRole('status')
const vesselLayerIds = (ids) => ids.filter((id) => /^VES-0(0\d|1\d|2[0-8])$/.test(id))
const clockToSec = (text) => {
  const [h, m, s] = text.split(':').map(Number)
  return h * 3600 + m * 60 + s
}

describe('boot and routing', () => {
  test(
    'loads the production build offline with map, inspector and hash route',
    app({}, async ({ page }) => {
      await scene(page).waitFor()
      assert.ok((await markerIds(page)).length > 5, 'map shows symbols')
      await assert.doesNotReject(inspectorTitle(page).waitFor())
      assert.equal(await inspectorTitle(page).innerText(), 'MV Meridian')
      assert.deepEqual(await route(page), ['map', 'VES-001'])
      assert.match(await clockText(page), /^\d\d:\d\d:\d\d$/)
    }),
  )

  test(
    'unknown hash falls back to the map and main object',
    app({ hash: 'nowhere/XYZ-999' }, async ({ page }) => {
      await scene(page).waitFor()
      assert.equal(await inspectorTitle(page).innerText(), 'MV Meridian')
    }),
  )

  test(
    'workspace navigation updates the hash and browser history',
    app({}, async ({ page }) => {
      const nav = page.getByRole('navigation', { name: 'Workspaces' })
      await nav.getByRole('button', { name: 'Graph' }).click()
      await page.locator('.gx-root').waitFor()
      assert.equal((await route(page))[0], 'graph')
      await nav.getByRole('button', { name: 'Objects' }).click()
      await page.locator('.objects').waitFor()
      assert.equal((await route(page))[0], 'objects')
      assert.equal(await nav.getByRole('button', { name: 'Objects' }).getAttribute('aria-current'), 'page')
      await page.goBack()
      await until(async () => (await route(page))[0] === 'graph', 'back to graph')
      await until(() => page.locator('.gx-root').isVisible(), 'graph visible after back')
      await page.goForward()
      await until(async () => (await route(page))[0] === 'objects', 'forward to objects')
      await until(() => page.locator('.objects').isVisible(), 'objects visible after forward')
    }),
  )

  test(
    'keyboard shortcuts open help, toggle playback and focus mode',
    app({}, async ({ page }) => {
      await scene(page).waitFor()
      await page.keyboard.press('?')
      await dialog(page, 'Help & shortcuts').waitFor()
      await page.keyboard.press('Escape')
      await dialog(page, 'Help & shortcuts').waitFor({ state: 'detached' })

      await page.getByRole('button', { name: 'Pause playback' }).waitFor()
      await page.keyboard.press('Space')
      await page.getByRole('button', { name: 'Play', exact: true }).waitFor()
      assert.equal(await page.locator('.live-btn').innerText(), 'Go live')
      await page.keyboard.press('Space')
      await page.getByRole('button', { name: 'Pause playback' }).waitFor()

      await page.keyboard.press('f')
      await page.locator('.shell.focus-shell').waitFor()
      assert.equal(
        await page.getByRole('region', { name: 'Playback controls' }).count(),
        0,
        'playback hidden in focus mode',
      )
      await page.keyboard.press('Escape')
      await page.locator('.shell.focus-shell').waitFor({ state: 'detached' })
      await page.getByRole('region', { name: 'Playback controls' }).waitFor()
    }),
  )
})

describe('search', () => {
  test(
    'global search matches properties, filters by kind and opens results',
    app({}, async ({ page }) => {
      await scene(page).waitFor()
      await page.keyboard.press('Control+k')
      const d = dialog(page, 'Search Obscura Layman')
      await d.waitFor()
      const input = d.getByRole('textbox', { name: /Search objects/ })
      assert.ok(await input.evaluate((el) => el === document.activeElement), 'search input focused')

      await input.fill('port selene container ship')
      await assert.doesNotReject(d.locator('.results .entry').first().waitFor())
      assert.match(await d.locator('.results .entry').first().innerText(), /MV Meridian/)

      await input.fill('no-match-exercise-0')
      await d.getByText(/No results for/).waitFor()

      await input.fill('')
      await d.locator('.filter-chips').getByRole('button', { name: 'Organizations' }).click()
      const ids = await d.locator('.results .id-text').allInnerTexts()
      assert.ok(
        ids.length > 0 && ids.every((id) => id.startsWith('ORG-')),
        'kind filter limits results: ' + ids,
      )

      // Keyboard navigation then Enter on an object without a position opens the graph.
      await input.focus()
      await page.keyboard.press('ArrowDown')
      const chosen = await d.locator('.results .entry.selected .id-text').innerText()
      await page.keyboard.press('Enter')
      await d.waitFor({ state: 'detached' })
      assert.deepEqual(await route(page), ['graph', chosen])
      await page.locator('.gx-root').waitFor()
      assert.equal(
        await page.locator(`.gx-node--sel[data-node="${chosen}"]`).count(),
        1,
        'graph selects the result',
      )
    }),
  )

  test(
    'slash opens search and a located result selects it on the map',
    app({}, async ({ page }) => {
      await scene(page).waitFor()
      await page.keyboard.press('/')
      const d = dialog(page, 'Search Obscura Layman')
      await d.getByRole('textbox').fill('Rescue 07')
      await d.locator('.results .entry', { hasText: 'Rescue 07' }).first().click()
      await d.waitFor({ state: 'detached' })
      assert.deepEqual(await route(page), ['map', 'VES-030'])
      await until(
        async () => (await inspectorTitle(page).innerText()) === 'Rescue 07',
        'inspector shows Rescue 07',
      )
      await marker(page, 'VES-030').waitFor()
    }),
  )

  test(
    'search from the briefing opens the object in the table',
    app({ hash: 'briefing/none' }, async ({ page }) => {
      await page.locator('.briefing').waitFor()
      await page.getByRole('button', { name: 'Search Obscura Layman' }).click()
      const d = dialog(page, 'Search Obscura Layman')
      await d.getByRole('textbox').fill('Floating debris')
      await d.getByRole('textbox').press('Enter')
      await d.waitFor({ state: 'detached' })
      assert.deepEqual(await route(page), ['objects', 'REP-001'])
      await until(
        async () => (await inspectorTitle(page).innerText()) === 'Floating debris',
        'inspector shows report',
      )
    }),
  )
})

describe('map selection and layers', () => {
  test(
    'clicking a map symbol selects it; Escape clears selection',
    app({ hash: 'map/none' }, async ({ page }) => {
      await scene(page).waitFor()
      assert.equal(await inspector(page).count(), 0)
      const ids = await markerIds(page)
      const id = ids.find((x) => /^(VES|PRT|STN)-/.test(x))
      assert.ok(id, 'a point symbol is rendered')
      const name = await marker(page, id).getAttribute('aria-label')
      await clickAt(page, marker(page, id).locator('circle').first())
      assert.deepEqual(await route(page), ['map', id])
      await until(
        async () => (await inspector(page).count()) && (await inspectorTitle(page).innerText()) === name,
        'inspector for ' + name,
      )
      await page.keyboard.press('Escape')
      await inspector(page).waitFor({ state: 'detached' })
      assert.deepEqual(await route(page), ['map', 'none'])
    }),
  )

  test(
    'layer visibility hides symbols, clears a hidden selection, persists and resets',
    app({}, async ({ page }) => {
      await scene(page).waitFor()
      assert.ok(vesselLayerIds(await markerIds(page)).length > 0)
      await sidebar(page).getByRole('button', { name: 'Hide Vessels' }).click()
      await sidebar(page).getByRole('button', { name: 'Show Vessels' }).waitFor()
      assert.deepEqual(vesselLayerIds(await markerIds(page)), [], 'vessel symbols removed')
      assert.deepEqual(await route(page), ['map', 'none'], 'selection in a hidden layer is cleared')
      assert.equal((await stored(page, 'layers')).vessels, false)

      await page.reload()
      await scene(page).waitFor()
      await sidebar(page).getByRole('button', { name: 'Show Vessels' }).waitFor()
      assert.deepEqual(vesselLayerIds(await markerIds(page)), [], 'hidden layer persists across reload')

      await sidebar(page).getByRole('button', { name: 'Layer options' }).click()
      await page.getByRole('button', { name: 'Reset visibility' }).click()
      await sidebar(page).getByRole('button', { name: 'Hide Vessels' }).waitFor()
      assert.ok(vesselLayerIds(await markerIds(page)).length > 0, 'vessels return after reset')
    }),
  )

  test(
    'hide all layers empties the map and deselects',
    app({}, async ({ page }) => {
      await scene(page).waitFor()
      await sidebar(page).getByRole('button', { name: 'Layer options' }).click()
      await page.getByRole('button', { name: 'Hide all layers' }).click()
      await until(async () => (await markerIds(page)).length === 0, 'no symbols')
      assert.equal(await inspector(page).count(), 0)
    }),
  )

  test(
    'layer search lists matching objects and locates them',
    app({}, async ({ page }) => {
      await scene(page).waitFor()
      await sidebar(page).getByRole('textbox', { name: 'Search map layers' }).fill('rescue')
      const entry = sidebar(page).locator('.entry', { hasText: 'Rescue 07' })
      await entry.click()
      assert.deepEqual(await route(page), ['map', 'VES-030'])
      await until(async () => (await inspectorTitle(page).innerText()) === 'Rescue 07', 'inspector updates')
      await sidebar(page).getByRole('button', { name: 'Clear search' }).click()
      await sidebar(page).getByText('Live tracks').waitFor()
    }),
  )

  test(
    'individual objects can be hidden and restored from the layer tree',
    app({ hash: 'map/none' }, async ({ page }) => {
      await scene(page).waitFor()
      await sidebar(page)
        .locator('.layer-title', { hasText: /^Vessels/ })
        .click()
      await sidebar(page).getByRole('button', { name: 'Hide Orion Dawn' }).click()
      await sidebar(page).getByRole('button', { name: 'Show Orion Dawn' }).waitFor()
      assert.equal(await marker(page, 'VES-002').count(), 0)
      await sidebar(page).getByRole('button', { name: 'Show Orion Dawn' }).click()
      await sidebar(page).getByRole('button', { name: 'Hide Orion Dawn' }).waitFor()
    }),
  )

  test(
    'sources panel opens a feed and toggles its layer',
    app({}, async ({ page }) => {
      await scene(page).waitFor()
      await sidebar(page).getByRole('button', { name: 'Sources' }).click()
      await sidebar(page).locator('.entry', { hasText: 'Regional ADS-B' }).click()
      const d = dialog(page, 'Regional ADS-B')
      await d.getByRole('button', { name: /Hide on map/ }).click()
      await d.getByRole('button', { name: /Show on map/ }).waitFor()
      assert.equal(await page.locator('svg.scene [data-id^="AIR-"]').count(), 0)
      await d.getByRole('button', { name: 'Done' }).click()
      await d.waitFor({ state: 'detached' })
    }),
  )

  test(
    'map zoom controls and keyboard reset change the scale',
    app({}, async ({ page }) => {
      await scene(page).waitFor()
      const base = page.locator('.map-base')
      const scaleOf = async () => Number((await base.getAttribute('style')).match(/scale\(([\d.]+)\)/)[1])
      const s0 = await scaleOf()
      await page.getByRole('button', { name: 'Zoom in' }).click()
      await until(async () => (await scaleOf()) > s0, 'zoomed in')
      await page.mouse.move(...(await centre(scene(page))))
      await page.mouse.wheel(0, 400)
      await until(async () => (await scaleOf()) < s0 * 1.3, 'wheel zooms out')
      await page.getByRole('button', { name: 'Reset map view (0)' }).click()
      await until(async () => Math.abs((await scaleOf()) - s0) < 1e-6, 'reset restores scale')
    }),
  )
})

describe('saved state', () => {
  test(
    'saved views persist, prevent duplicates, restore basemap and can be deleted',
    app({}, async ({ page }) => {
      await scene(page).waitFor()
      await page.getByRole('button', { name: 'Bookmark map view' }).click()
      let d = dialog(page, 'Save map view')
      await d.getByRole('textbox', { name: 'View name' }).fill('Harbor watch')
      await d.getByRole('button', { name: 'Save view' }).click()
      await d.waitFor({ state: 'detached' })
      await toast(page).filter({ hasText: 'View saved' }).waitFor()

      // Switch basemap; it persists by itself.
      await page.getByRole('button', { name: 'Switch basemap' }).first().click()
      await page.getByRole('button', { name: /Dark terrain/ }).click()
      await page.locator('.op-map.tactical').waitFor()
      await page.reload()
      await page.locator('.op-map.tactical').waitFor()

      // Restore the saved view from the operation menu.
      await page.getByRole('button', { name: 'Operation views' }).click()
      await page.getByRole('button', { name: 'Harbor watch' }).click()
      await page.locator('.op-map.satellite').waitFor()
      assert.deepEqual(await route(page), ['map', 'VES-001'])

      // Duplicate names are refused (case-insensitive).
      await page.getByRole('button', { name: 'Bookmark map view' }).click()
      d = dialog(page, 'Save map view')
      await d.getByRole('textbox', { name: 'View name' }).fill('harbor WATCH')
      await d.getByText('That view name is already in use.').waitFor()
      assert.ok(await d.getByRole('button', { name: 'Save view' }).isDisabled())
      await d.getByRole('button', { name: 'Cancel' }).click()

      // Delete needs a confirmation click.
      await page.getByRole('button', { name: 'Operation views' }).click()
      await page.getByRole('button', { name: 'Manage saved views' }).click()
      d = dialog(page, 'Saved map views')
      await d.getByRole('button', { name: 'Delete Harbor watch' }).click()
      await d.getByRole('button', { name: 'Delete Harbor watch' }).click()
      await d.getByText(/No saved views yet/).waitFor()
      assert.deepEqual(await stored(page, 'views'), [])
    }),
  )

  test(
    'workspace settings change units and restore defaults',
    app({}, async ({ page }) => {
      await scene(page).waitFor()
      await sidebar(page).getByRole('button', { name: 'Map settings' }).click()
      const d = dialog(page, 'Workspace settings')
      await d.getByRole('combobox', { name: 'Distance units' }).selectOption('nmi')
      const grid = d.getByRole('switch', { name: 'Coordinate grid' })
      const was = await grid.getAttribute('aria-checked')
      await grid.click()
      assert.notEqual(await grid.getAttribute('aria-checked'), was)
      await d.getByRole('button', { name: 'Done' }).click()
      assert.match(await page.locator('.scale-bar').innerText(), /nmi/)
      assert.equal(await stored(page, 'units'), 'nmi')

      await sidebar(page).getByRole('button', { name: 'Map settings' }).click()
      await dialog(page, 'Workspace settings').getByRole('button', { name: 'Restore defaults' }).click()
      await toast(page).filter({ hasText: 'Map defaults restored' }).waitFor()
      assert.match(await page.locator('.scale-bar').innerText(), /km/)
    }),
  )
})

describe('drawing and measuring', () => {
  test(
    'measure tool reports distance in the chosen unit and Escape cancels',
    app({}, async ({ page }) => {
      await scene(page).waitFor()
      const measure = page.getByRole('button', { name: 'Measure distance (M)' })
      await measure.click()
      assert.equal(await measure.getAttribute('aria-pressed'), 'true')
      const info = page.locator('.drawing-info')
      await info.getByText('Choose two or more points').waitFor()
      await clickAt(page, scene(page), 0.35, 0.55)
      await clickAt(page, scene(page), 0.62, 0.48)
      await info.getByRole('button', { name: 'Finish' }).click()
      const km = await info.locator('span').first().innerText()
      assert.match(km, /^\d+(\.\d+)? km$/)

      await sidebar(page).getByRole('button', { name: 'Map settings' }).click()
      await dialog(page, 'Workspace settings')
        .getByRole('combobox', { name: 'Distance units' })
        .selectOption('nmi')
      await dialog(page, 'Workspace settings').getByRole('button', { name: 'Done' }).click()
      const nmi = await info.locator('span').first().innerText()
      assert.match(nmi, /^\d+(\.\d+)? nmi$/)
      assert.ok(Math.abs(parseFloat(km) / 1.852 - parseFloat(nmi)) < 0.2, `${km} ≈ ${nmi}`)

      await page.keyboard.press('Escape')
      await info.waitFor({ state: 'detached' })
      assert.equal(
        await page.getByRole('button', { name: 'Select and pan (V)' }).getAttribute('aria-pressed'),
        'true',
      )
    }),
  )

  test(
    'pin annotations are saved, listed, persisted, and deletable',
    app({}, async ({ page }) => {
      await scene(page).waitFor()
      await page.getByRole('button', { name: 'Add pin (P)' }).click()
      await clickAt(page, scene(page), 0.45, 0.42)
      const d = dialog(page, 'Add pin')
      await d.getByRole('textbox', { name: 'Label' }).fill('Buoy B-42 sighting')
      await d.getByRole('button', { name: 'Color #64dfad' }).click()
      await d.getByRole('button', { name: 'Save annotation' }).click()
      await d.waitFor({ state: 'detached' })
      await toast(page).filter({ hasText: 'Annotation saved' }).waitFor()
      await page.locator('svg.scene [data-mark]', { hasText: 'Buoy B-42 sighting' }).waitFor()
      const marks = await stored(page, 'marks')
      assert.equal(marks.at(-1).name, 'Buoy B-42 sighting')
      assert.equal(marks.at(-1).color, '#64dfad')

      await page.reload()
      await page.locator('svg.scene [data-mark]', { hasText: 'Buoy B-42 sighting' }).waitFor()
      await sidebar(page).getByRole('button', { name: 'Tools' }).click()
      await sidebar(page).getByRole('button', { name: 'Buoy B-42 sighting' }).click()
      const edit = dialog(page, 'Edit pin')
      await edit.getByRole('button', { name: 'Delete' }).click()
      await edit.getByRole('button', { name: 'Confirm delete' }).click()
      await edit.waitFor({ state: 'detached' })
      assert.equal(await page.locator('svg.scene [data-mark]').count(), 0)
      assert.deepEqual(await stored(page, 'marks'), [])
    }),
  )

  test(
    'polygon completes with Enter and shows its area; undo removes a point',
    app({}, async ({ page }) => {
      await scene(page).waitFor()
      await page.getByRole('button', { name: 'Draw polygon (A)' }).click()
      await clickAt(page, scene(page), 0.4, 0.35)
      await clickAt(page, scene(page), 0.55, 0.38)
      await clickAt(page, scene(page), 0.5, 0.55)
      await clickAt(page, scene(page), 0.42, 0.6)
      await page.locator('.drawing-info').getByRole('button', { name: 'Undo point' }).click()
      await scene(page).focus() // Enter on the focused Undo button would press it again
      await page.keyboard.press('Enter')
      const d = dialog(page, 'Add polygon')
      await d.waitFor()
      assert.match(await d.locator('.location-preview').innerText(), /km²/)
      await d.getByRole('textbox', { name: 'Label' }).fill('Debris field')
      await d.getByRole('button', { name: 'Save annotation' }).click()
      const marks = await stored(page, 'marks')
      assert.equal(marks.at(-1).type, 'polygon')
      assert.equal(marks.at(-1).points.length, 3, 'undo removed the fourth vertex')
    }),
  )

  test(
    'box selection lists objects and saves them as an isolated map layer',
    app({}, async ({ page }) => {
      await scene(page).waitFor()
      await page.getByRole('button', { name: 'Box select (B)' }).click()
      const b = await scene(page).boundingBox()
      await drag(
        page,
        [b.x + b.width * 0.2, b.y + b.height * 0.2],
        [b.x + b.width * 0.85, b.y + b.height * 0.85],
      )
      const title = sidebar(page).locator('.box-title')
      await title.waitFor()
      const n = parseInt(await title.innerText())
      assert.ok(n > 0, 'box captured objects')
      await sidebar(page).getByRole('button', { name: 'Save as layer' }).click()
      const d = dialog(page, 'Add map layer')
      await d.getByRole('textbox', { name: 'Layer name' }).fill('Box group')
      await d.getByRole('button', { name: 'Add to map' }).click()
      await d.waitFor({ state: 'detached' })
      await page.locator('.active-set', { hasText: 'Box group' }).waitFor()
      const ids = (await stored(page, 'objectSets'))[0].ids
      assert.equal(ids.length, n)
      const shown = await markerIds(page)
      assert.ok(
        shown.every((id) => ids.includes(id)),
        'only layer objects are shown while isolated',
      )
      await page.locator('.active-set').click()
      await page.locator('.active-set').waitFor({ state: 'detached' })
    }),
  )
})

describe('inspector', () => {
  test(
    'tabs, activity seek, bookmarks and follow',
    app({}, async ({ page }) => {
      const insp = inspector(page)
      await insp.waitFor()
      await insp.getByRole('button', { name: 'Activity' }).click()
      const row = insp.locator('.log-row').first()
      await row.waitFor()
      const t = await row.locator('time').innerText()
      await row.click()
      assert.equal(await clockText(page), t, 'activity row seeks the playback clock')
      assert.equal(await page.locator('.live-btn').innerText(), 'Go live')

      await insp.getByRole('button', { name: /^Links/ }).click()
      const badge = Number(await insp.locator('.obj-tabs .tab-badge').innerText())
      assert.equal(await insp.locator('.linked .link-row').count(), badge)

      await insp.getByRole('button', { name: 'Save object' }).click()
      await insp.getByRole('button', { name: 'Remove from saved objects' }).waitFor()
      assert.deepEqual(await stored(page, 'bookmarks'), ['VES-001'])

      await insp.getByRole('button', { name: 'Follow' }).click()
      await page.locator('.following', { hasText: 'MV Meridian' }).waitFor()
      await page.locator('.following').click()
      await page.locator('.following').waitFor({ state: 'detached' })
    }),
  )

  test(
    'linking objects updates the relationship count and can be undone',
    app({}, async ({ page }) => {
      const insp = inspector(page)
      await insp.waitFor()
      await insp.getByRole('button', { name: /^Links/ }).click()
      const before = Number(await insp.locator('.obj-tabs .tab-badge').innerText())
      await insp.getByRole('button', { name: 'Object actions' }).click()
      await page.getByRole('button', { name: 'Link an object' }).click()
      const d = dialog(page, 'Link an object')
      await d.getByRole('textbox', { name: 'Find an object to link' }).fill('KESTREL 05')
      await d.locator('.entry', { hasText: 'KESTREL 05' }).click()
      await d.getByRole('textbox', { name: 'Relationship' }).fill('Escorted by')
      await d.getByRole('button', { name: 'Create link' }).click()
      await d.waitFor({ state: 'detached' })
      await until(
        async () => Number(await insp.locator('.obj-tabs .tab-badge').innerText()) === before + 1,
        'link count increments',
      )
      assert.deepEqual(await stored(page, 'links'), [
        { source: 'VES-001', target: 'AIR-004', label: 'Escorted by' },
      ])
      await insp.getByRole('button', { name: 'Remove link' }).click()
      await until(
        async () => Number(await insp.locator('.obj-tabs .tab-badge').innerText()) === before,
        'link count restored',
      )
    }),
  )

  test(
    'full object view and hide-on-map actions',
    app({}, async ({ page }) => {
      const insp = inspector(page)
      await insp.getByRole('button', { name: 'Expand object' }).click()
      const d = dialog(page, 'MV Meridian · VES-001')
      await d.waitFor()
      await d.getByRole('button', { name: 'Graph' }).click()
      await d.waitFor({ state: 'detached' })
      assert.deepEqual(await route(page), ['graph', 'VES-001'])
      await page.getByRole('navigation', { name: 'Workspaces' }).getByRole('button', { name: 'Map' }).click()
      await scene(page).waitFor()

      await inspector(page).getByRole('button', { name: 'Object actions' }).click()
      await page.getByRole('button', { name: 'Hide on map' }).click()
      await toast(page).filter({ hasText: 'Object hidden' }).waitFor()
      assert.equal(await marker(page, 'VES-001').count(), 0)
      assert.deepEqual(await route(page), ['map', 'none'])
    }),
  )
})

describe('notes, tasks and briefing exports', () => {
  const pageCount = async (page) => {
    const pdf = await page.pdf({
      format: 'A4',
      margin: { top: '14mm', right: '14mm', bottom: '14mm', left: '14mm' },
    })
    return (pdf.toString('latin1').match(/\/Type \/Page\b/g) || []).length
  }
  test(
    'the default briefing prints on one A4 page without menus',
    app({ hash: 'briefing/VES-001' }, async ({ page }) => {
      await page.emulateMedia({ media: 'print' })
      assert.equal(await page.locator('.brief-alert').count(), 5)
      assert.ok(await page.getByRole('button', { name: 'Export briefing' }).isHidden())
      assert.equal(await pageCount(page), 1)
    }),
  )
  test(
    'long briefing notes flow onto additional A4 pages',
    app(
      {
        hash: 'briefing/VES-001',
        storage: {
          'asteria.v1.notes': Array.from({ length: 25 }, (_, i) => ({
            id: 'note-' + i,
            entityId: 'VES-001',
            at: i * 60,
            body: ('Observation ' + i + ' of the eastbound crossing. ').repeat(7),
          })),
        },
      },
      async ({ page }) => {
        await page.emulateMedia({ media: 'print' })
        assert.equal(await page.locator('.brief-note').count(), 25)
        assert.ok((await pageCount(page)) >= 3)
        assert.ok(await page.locator('.brief-note').last().isVisible())
      },
    ),
  )
  test(
    'a note from the inspector appears in activity and briefing and exports',
    app({}, async ({ page }) => {
      const insp = inspector(page)
      await insp.waitFor()
      await insp.locator('.obj-footer').getByRole('button', { name: 'Add note' }).click()
      const d = dialog(page, 'Add note')
      assert.equal(await d.getByRole('combobox', { name: 'Linked object' }).inputValue(), 'VES-001')
      assert.ok(await d.getByRole('button', { name: 'Save note' }).isDisabled(), 'empty note cannot be saved')
      await d.getByRole('textbox', { name: 'Note' }).fill('Bridge confirmed revised ETA.')
      await d.getByRole('button', { name: 'Save note' }).click()
      await d.waitFor({ state: 'detached' })
      await insp.getByRole('button', { name: 'Activity' }).click()
      await insp.locator('.log-row', { hasText: 'Bridge confirmed revised ETA.' }).waitFor()

      await insp.getByRole('button', { name: 'Save object' }).click()
      await insp
        .locator('.obj-footer')
        .getByRole('button', { name: /Briefing/ })
        .click()
      await page.locator('.briefing').waitFor()
      const note = page.locator('.brief-note', { hasText: 'Bridge confirmed revised ETA.' })
      await note.waitFor()
      assert.match(await note.innerText(), /MV Meridian/)

      const [mdFile, md] = await captureDownload(page, async () => {
        await page.getByRole('button', { name: 'Export briefing' }).click()
        await page.getByRole('button', { name: 'Markdown briefing' }).click()
      })
      assert.equal(mdFile.suggestedFilename(), 'Breakwater-briefing.md')
      assert.match(md, /^# Operation Breakwater/)
      assert.match(md, /## Notes\n\n- \d\d:\d\d:\d\d · MV Meridian — Bridge confirmed revised ETA\./)
      assert.match(md, /## Saved objects\n\n- MV Meridian/)

      const [jsonFile, json] = await captureDownload(page, async () => {
        await page.getByRole('button', { name: 'Export briefing' }).click()
        await page.getByRole('button', { name: 'JSON with annotations' }).click()
      })
      assert.equal(jsonFile.suggestedFilename(), 'Breakwater-briefing.json')
      const data = JSON.parse(json)
      assert.equal(data.notes[0].body, 'Bridge confirmed revised ETA.')
      assert.equal(data.notes[0].entityId, 'VES-001')
      assert.deepEqual(data.savedObjects, ['MV Meridian'])
      assert.ok(Array.isArray(data.tasks) && data.tasks.length > 0)
      await toast(page).filter({ hasText: 'Briefing exported as JSON' }).waitFor()

      await page.reload()
      await page.locator('.brief-note', { hasText: 'Bridge confirmed revised ETA.' }).waitFor()
    }),
  )

  test(
    'tasks can be completed, created, linked, deleted and persist',
    app({ hash: 'briefing/none' }, async ({ page }) => {
      await page.locator('.briefing').waitFor()
      const progress = async () =>
        (await page.locator('h2', { hasText: 'Task list' }).locator('.tab-badge').innerText())
          .split('/')
          .map(Number)
      const [done, total] = await progress()
      const toggle = page.getByRole('button', { name: 'Complete Review the latest debris survey' })
      await toggle.click()
      await page.getByRole('button', { name: 'Reopen Review the latest debris survey' }).waitFor()
      assert.deepEqual(await progress(), [done + 1, total])

      await page.getByRole('button', { name: 'New task' }).click()
      const d = dialog(page, 'New task')
      await d.getByRole('textbox', { name: 'Task' }).fill('Brief harbor pilots on revised fairway')
      await d.getByRole('combobox', { name: 'Linked object' }).selectOption('PRT-002')
      await d.getByRole('button', { name: 'Save task' }).click()
      await d.waitFor({ state: 'detached' })
      const item = page.locator('.task-item', { hasText: 'Brief harbor pilots on revised fairway' })
      await item.waitFor()
      assert.deepEqual(await progress(), [done + 1, total + 1])

      await page.reload()
      await item.waitFor()
      await page.getByRole('button', { name: 'Reopen Review the latest debris survey' }).waitFor()

      await page.getByRole('button', { name: 'Edit task Brief harbor pilots on revised fairway' }).click()
      const edit = dialog(page, 'Edit task')
      await edit.getByRole('button', { name: 'Delete' }).click()
      await edit.getByRole('button', { name: 'Confirm delete' }).click()
      await item.waitFor({ state: 'detached' })

      await page
        .locator('.task-item', { hasText: 'Review the latest debris survey' })
        .getByRole('button', { name: 'Floating debris' })
        .click()
      assert.deepEqual(await route(page), ['objects', 'REP-001'])
      await until(
        async () => (await inspectorTitle(page).innerText()) === 'Floating debris',
        'linked object inspected',
      )
    }),
  )

  test(
    'priority events in the briefing open the event on the map',
    app({ hash: 'briefing/none' }, async ({ page }) => {
      const alert = page.locator('.brief-side .brief-alert').first()
      await alert.waitFor()
      const time = (await alert.locator('small').innerText()).slice(0, 8)
      await alert.click()
      assert.equal((await route(page))[0], 'map')
      await inspector(page).waitFor()
      assert.equal(await clockText(page), time)
    }),
  )
})

describe('objects explorer', () => {
  const rows = (page) => page.locator('.objects tbody tr')
  const rowIds = (page) => rows(page).evaluateAll((trs) => trs.map((tr) => tr.getAttribute('data-row')))

  test(
    'collections, search and status filters narrow the table',
    app({ hash: 'objects/none' }, async ({ page }) => {
      await page.locator('.objects').waitFor()
      const all = (await rowIds(page)).length
      assert.ok(all > 10)

      await page
        .locator('.object-nav')
        .getByRole('button', { name: /^Aircraft/ })
        .click()
      const air = await rowIds(page)
      assert.ok(air.length > 0 && air.length < all && air.every((id) => id.startsWith('AIR-')), 'aircraft only')
      await page.getByRole('button', { name: 'Clear', exact: true }).click()
      assert.equal((await rowIds(page)).length, all)

      await page.getByRole('textbox', { name: /Search names, IDs/ }).fill('rescue')
      const found = await rowIds(page)
      assert.ok(found.length > 0 && found.length < all && found.includes('VES-030'))
      await page.getByRole('textbox', { name: /Search names, IDs/ }).fill('')

      await page.getByRole('button', { name: 'Filter by status' }).click()
      const option = page.locator('.popup button').nth(1)
      const status = (await option.innerText()).trim()
      await option.click()
      const statuses = await rows(page).locator('td:nth-child(5)').allInnerTexts()
      assert.ok(
        statuses.length > 0 && statuses.every((s) => s.trim() === status),
        `all rows have status ${status}`,
      )
    }),
  )

  test(
    'sorting by column toggles ascending and descending order',
    app({ hash: 'objects/none' }, async ({ page }) => {
      await page.locator('.objects').waitFor()
      const header = page.locator('th', { hasText: 'Name' })
      const names = () => rows(page).locator('.table-name span').allInnerTexts()
      const cmp = (a, b) => a.localeCompare(b, 'en', { numeric: true })
      await header.getByRole('button').click()
      assert.equal(await header.getAttribute('aria-sort'), 'ascending')
      const asc = await names()
      assert.deepEqual(asc, [...asc].sort(cmp))
      await header.getByRole('button').click()
      assert.equal(await header.getAttribute('aria-sort'), 'descending')
      const desc = await names()
      assert.deepEqual(desc, [...desc].sort(cmp).reverse())
    }),
  )

  test(
    'row selection exports CSV and saves a map layer that persists',
    app({ hash: 'objects/none' }, async ({ page }) => {
      await page.locator('.objects').waitFor()
      await page.getByRole('checkbox', { name: 'Select row MV Meridian' }).check()
      await page.getByRole('checkbox', { name: 'Select row Rescue 07' }).check()
      await page.locator('.table-actions').getByText('2 selected').waitFor()

      const [file, csv] = await captureDownload(page, () =>
        page.getByRole('button', { name: 'Export CSV' }).click(),
      )
      assert.equal(file.suggestedFilename(), 'Asteria-objects.csv')
      const lines = csv.trim().split(/\r\n/)
      assert.match(lines[0], /^"Name","Object ID","Type"/)
      assert.equal(lines.length, 3)
      assert.ok(
        lines.some((l) => l.startsWith('"MV Meridian","VES-001"')) &&
          lines.some((l) => l.startsWith('"Rescue 07","VES-030"')),
      )

      await page.getByRole('button', { name: 'Save layer' }).click()
      const d = dialog(page, 'Add map layer')
      await d.getByText('2 selected').waitFor()
      await d.getByRole('textbox', { name: 'Layer name' }).fill('Watch list')
      await d.getByRole('button', { name: 'Add to map' }).click()
      await d.waitFor({ state: 'detached' })
      assert.equal((await route(page))[0], 'map')
      await page.locator('.active-set', { hasText: 'Watch list' }).waitFor()
      const shown = await markerIds(page)
      assert.ok(
        shown.length > 0 && shown.every((id) => ['VES-001', 'VES-030'].includes(id)),
        'map isolates the saved layer: ' + shown,
      )

      await page.reload()
      await page
        .getByRole('navigation', { name: 'Workspaces' })
        .getByRole('button', { name: 'Objects' })
        .click()
      await page
        .locator('.object-nav')
        .getByRole('button', { name: /Watch list/ })
        .click()
      assert.deepEqual((await rowIds(page)).sort(), ['VES-001', 'VES-030'])
    }),
  )

  test(
    'row click inspects; row actions locate and graph',
    app({ hash: 'objects/none' }, async ({ page }) => {
      await page.locator('.objects').waitFor()
      await page.locator('tr[data-row="PRT-002"] td').nth(2).click()
      assert.deepEqual(await route(page), ['objects', 'PRT-002'])
      await until(
        async () => (await inspectorTitle(page).innerText()) === 'Port Selene',
        'inspector shows port',
      )
      await page.getByRole('button', { name: 'Graph Port Selene' }).click()
      assert.deepEqual(await route(page), ['graph', 'PRT-002'])
      await page
        .getByRole('navigation', { name: 'Workspaces' })
        .getByRole('button', { name: 'Objects' })
        .click()
      await page.getByRole('button', { name: 'Locate Port Selene' }).click()
      assert.deepEqual(await route(page), ['map', 'PRT-002'])
      await marker(page, 'PRT-002').waitFor()
    }),
  )
})

describe('graph', () => {
  const nodes = (page) => page.locator('.gx-nodes [data-node]')
  const nodeIds = (page) => nodes(page).evaluateAll((els) => els.map((e) => e.getAttribute('data-node')))
  const viewport = (page) => page.locator('svg.gx-canvas > g').first()
  const zoomLevel = async (page) => parseInt(await page.locator('.gx-zoom-level').innerText())
  const opts = { hash: 'graph/VES-001' }

  test(
    'selecting nodes syncs the route and inspector',
    app(opts, async ({ page }) => {
      await page.locator('.gx-node--sel[data-node="VES-001"]').waitFor()
      const other = (await nodeIds(page)).find((id) => id !== 'VES-001')
      const name = await page.locator(`[data-node="${other}"]`).getAttribute('aria-label')
      await page.locator(`[data-node="${other}"] .gx-node-box`).click()
      assert.deepEqual(await route(page), ['graph', other])
      await until(async () => (await inspectorTitle(page).innerText()) === name, 'inspector shows ' + name)
      await page.locator(`.gx-node--sel[data-node="${other}"]`).waitFor()
    }),
  )

  test(
    'zoom buttons, wheel and fit change the zoom level',
    app(opts, async ({ page }) => {
      await page.locator('.gx-root').waitFor()
      const z0 = await zoomLevel(page)
      await page.getByTitle('Zoom in (+)').click()
      await until(async () => (await zoomLevel(page)) > z0, 'zoom in')
      const z1 = await zoomLevel(page)
      await page.getByTitle('Zoom out (−)').click()
      await until(async () => (await zoomLevel(page)) < z1, 'zoom out')
      const z2 = await zoomLevel(page)
      const b = await page.locator('svg.gx-canvas').boundingBox()
      await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.6)
      await page.mouse.wheel(0, -500)
      await until(async () => (await zoomLevel(page)) > z2, 'wheel zooms in')
      const t = await page.locator('svg.gx-canvas > g').first().getAttribute('transform')
      await page.getByTitle('Fit to view (F)').click()
      await until(
        async () => (await page.locator('svg.gx-canvas > g').first().getAttribute('transform')) !== t,
        'fit moves the viewport',
      )
    }),
  )

  test(
    'dragging a node pins it and the pin survives switching views',
    app(opts, async ({ page }) => {
      await page.locator('.gx-root').waitFor()
      await page.waitForTimeout(300)
      const id = (await nodeIds(page)).find((x) => x !== 'VES-001')
      const node = page.locator(`[data-node="${id}"]`)
      const before = await node.getAttribute('transform')
      const [x, y] = await centre(node.locator('.gx-node-box'))
      await drag(page, [x, y], [x + 70, y + 45])
      await until(async () => (await node.getAttribute('transform')) !== before, 'node moved')
      await node.locator('.gx-node-pin').waitFor()
      assert.equal((await route(page))[1], 'VES-001', 'dragging does not select')

      const nav = page.getByRole('navigation', { name: 'Workspaces' })
      await nav.getByRole('button', { name: 'Map' }).click()
      await scene(page).waitFor()
      await nav.getByRole('button', { name: 'Graph' }).click()
      await node.locator('.gx-node-pin').waitFor()
    }),
  )

  test(
    'panning the canvas and clicking the minimap move the viewport',
    app(opts, async ({ page }) => {
      await page.locator('.gx-minimap').waitFor()
      const t0 = await viewport(page).getAttribute('transform')
      const b = await page.locator('svg.gx-canvas').boundingBox()
      // Empty canvas: near the bottom-left above the footer.
      await drag(page, [b.x + 40, b.y + b.height * 0.78], [b.x + 160, b.y + b.height * 0.6])
      await until(async () => (await viewport(page).getAttribute('transform')) !== t0, 'pan changed viewport')
      assert.equal((await route(page))[1], 'VES-001', 'panning keeps the selection')

      const rect = page.locator('.gx-mini-view')
      const r0 = [await rect.getAttribute('x'), await rect.getAttribute('y')]
      const t1 = await viewport(page).getAttribute('transform')
      await clickAt(page, page.locator('.gx-minimap'), 0.1, 0.15)
      await until(async () => (await viewport(page).getAttribute('transform')) !== t1, 'minimap pans')
      assert.notDeepEqual(
        [await rect.getAttribute('x'), await rect.getAttribute('y')],
        r0,
        'minimap view box follows',
      )
    }),
  )

  test(
    'badge click, E key and toolbar expand add linked nodes; undo reverts',
    app(opts, async ({ page }) => {
      await page.locator('.gx-root').waitFor()
      const start = (await nodeIds(page)).length
      const badge = page.locator('.gx-nodes [data-badge]').first()
      await badge.click()
      await until(async () => (await nodeIds(page)).length > start, 'badge expands')
      await page.getByTitle('Undo graph change (⌘Z)').click()
      await until(async () => (await nodeIds(page)).length === start, 'undo restores')

      // Select a node that still has hidden links, then use the keyboard and the toolbar.
      const badged = page.locator('.gx-nodes [data-node]:has([data-badge])').first()
      const id = await badged.getAttribute('data-node')
      await badged.locator('.gx-node-box').click()
      assert.deepEqual(await route(page), ['graph', id])
      const expand = page.getByTitle(/Expand all links of selection/)
      assert.ok(await expand.isEnabled(), 'toolbar expand is enabled for a node with hidden links')
      await page.keyboard.press('e')
      await until(async () => (await nodeIds(page)).length > start, 'E expands')
      await page.keyboard.press('Control+z')
      await until(async () => (await nodeIds(page)).length === start, 'Ctrl+Z undo')
      await expand.click()
      await until(async () => (await nodeIds(page)).length > start, 'toolbar expand')
    }),
  )

  // REGRESSION: the toolbar and key hints promise "double-click: expand", but pointer
  // capture on the canvas retargets dblclick to <svg>, so it zooms instead.
  test(
    'double-clicking a node with hidden links expands it instead of zooming',
    app(opts, async ({ page }) => {
      await page.locator('.gx-root').waitFor()
      const start = (await nodeIds(page)).length
      const zoom = await zoomLevel(page)
      const badged = page.locator('.gx-nodes [data-node]:has([data-badge])').first()
      assert.ok(await badged.count(), 'a node has hidden links to expand')
      await badged.locator('.gx-node-box').dblclick()
      await page.waitForTimeout(400)
      assert.ok(
        (await nodeIds(page)).length > start,
        `double-click should expand the node (nodes ${start} -> ${(await nodeIds(page)).length}, zoom ${zoom}% -> ${await zoomLevel(page)}%)`,
      )
    }),
  )

  test(
    'type filters and graph search change graph content',
    app(opts, async ({ page }) => {
      await page.locator('.gx-root').waitFor()

      const chip = page.getByRole('group', { name: 'Filter by type' }).getByTitle('Hide vessels')
      await chip.click()
      await until(async () => (await nodeIds(page)).every((id) => !id.startsWith('VES-')), 'vessels filtered')
      await page.locator('.gx-status-warn').waitFor()
      await page.getByRole('group', { name: 'Filter by type' }).getByTitle('Show vessels').click()
      await page.locator('.gx-status-warn').waitFor({ state: 'detached' })

      const search = page.getByRole('textbox', { name: 'Search objects' })
      await search.fill('Westhaven Port Trust')
      await page.getByRole('option', { name: /Westhaven Port Trust/ }).click()
      await page.locator('[data-node="ORG-008"]').waitFor()
    }),
  )

  test(
    'context menu isolates and locates on the map',
    app(opts, async ({ page }) => {
      await page.locator('.gx-root').waitFor()
      const total = (await nodeIds(page)).length
      const node = page.locator('[data-node="VES-001"] .gx-node-box')
      await node.click({ button: 'right' })
      const menu = page.getByRole('menu')
      await menu.waitFor()
      await menu.getByRole('menuitem', { name: /Isolate neighbourhood/ }).click()
      assert.ok((await nodeIds(page)).length <= total)
      await node.click({ button: 'right' })
      await page
        .getByRole('menu')
        .getByRole('menuitem', { name: /Locate on map/ })
        .click()
      assert.deepEqual(await route(page), ['map', 'VES-001'])
      await marker(page, 'VES-001').waitFor()
    }),
  )

  test(
    'graph toolbar Locate on map uses the selection',
    app({ hash: 'graph/PRT-002' }, async ({ page }) => {
      await page.locator('.gx-node--sel[data-node="PRT-002"]').waitFor()
      await page.getByTitle('Locate selection on map (L)').click()
      assert.deepEqual(await route(page), ['map', 'PRT-002'])
    }),
  )
})

describe('timeline and playback', () => {
  const opts = { hash: 'timeline/VES-001' }
  const items = (page) => page.locator('.an-list .an-item')

  test(
    'clicking an event seeks the clock and selects its object',
    app(opts, async ({ page }) => {
      await page.locator('.an-root').waitFor()
      const item = items(page).nth(2)
      const time = (await item.locator('.an-item-time').innerText()).replace(/Z$/, '')
      const name = await item.locator('.an-item-name').innerText()
      await item.locator('.an-row-main').click()
      assert.equal(await clockText(page), time)
      assert.equal(await page.locator('.live-btn').innerText(), 'Go live')
      await until(async () => (await inspectorTitle(page).innerText()) === name, 'inspector shows ' + name)
      assert.equal(await item.locator('.an-row-main').getAttribute('aria-current'), 'true')
    }),
  )

  test(
    'severity and search filters narrow the event list',
    app(opts, async ({ page }) => {
      await page.locator('.an-root').waitFor()
      const all = await items(page).count()
      const chip = page.getByRole('group', { name: 'Severity' }).getByRole('button', { name: /Warning/ })
      await chip.click()
      assert.equal(await chip.getAttribute('aria-pressed'), 'true')
      const sev = await items(page)
        .locator('.an-item-sev')
        .evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')))
      assert.ok(
        sev.length > 0 && sev.length < all && sev.every((s) => /warning/i.test(s)),
        'only warnings: ' + sev,
      )
      await page.getByRole('button', { name: 'Clear' }).click()
      assert.equal(await items(page).count(), all)

      await page.getByRole('searchbox', { name: 'Search mission events' }).fill('Meridian')
      await until(async () => {
        const n = await items(page).count()
        return n > 0 && n < all
      }, 'search narrows')

      await page.getByRole('searchbox', { name: 'Search mission events' }).fill('zz-no-such-event')
      await page.locator('.an-list-empty').waitFor()
    }),
  )

  test(
    'scope chip limits events to the selection and combines with the type filter',
    app(opts, async ({ page }) => {
      await page.locator('.an-root').waitFor()
      const all = await items(page).count()
      await page.getByRole('button', { name: 'Only MV Meridian' }).click()
      const names = await items(page).locator('.an-item-name').allInnerTexts()
      assert.ok(
        names.length > 0 && names.length < all && names.every((n) => n === 'MV Meridian'),
        'scoped to selection',
      )
      await page.getByRole('combobox', { name: 'Entity type' }).selectOption('aircraft')
      await page.locator('.an-list-empty').waitFor()
      await page.locator('.an-list-empty').getByRole('button', { name: 'Clear filters' }).click()
      await until(async () => (await items(page).count()) === all, 'filters cleared')
    }),
  )

  test(
    'scrubbing the axis seeks; the playback rail and event skip buttons move time',
    app(opts, async ({ page }) => {
      await page.locator('.an-root').waitFor()
      await pause(page)
      const t0 = await clockText(page)
      await clickAt(page, page.locator('.an-axis'), 0.2, 0.5)
      await until(async () => (await clockText(page)) !== t0, 'axis click seeks')
      const t1 = clockToSec(await clockText(page))
      await clickAt(page, page.locator('.an-axis'), 0.7, 0.5)
      await until(async () => clockToSec(await clockText(page)) > t1, 'later on axis means later time')

      const t2 = clockToSec(await clockText(page))
      await page.getByRole('button', { name: 'Previous event' }).click()
      await until(async () => clockToSec(await clockText(page)) < t2, 'previous event is earlier')
      const t3 = clockToSec(await clockText(page))
      await page.getByRole('button', { name: 'Next event' }).click()
      await until(async () => clockToSec(await clockText(page)) > t3, 'next event is later')

      const slider = page.getByRole('slider', { name: 'Exercise time' })
      await slider.focus()
      await page.keyboard.press('Home')
      const min = Number(await slider.getAttribute('min'))
      await until(async () => Number(await slider.inputValue()) === min, 'slider at start')

      await page.locator('.live-btn').click()
      await until(async () => (await page.locator('.live-btn').innerText()) === 'LIVE', 'back to live')
    }),
  )

  test(
    'playback speed and range menus apply',
    app({}, async ({ page }) => {
      await scene(page).waitFor()
      await page.getByRole('button', { name: 'Playback speed' }).click()
      await page.getByRole('button', { name: '60×' }).click()
      assert.match(await page.getByRole('button', { name: 'Playback speed' }).innerText(), /60×/)
      assert.equal(await page.locator('.live-btn').innerText(), 'Go live', 'changing speed leaves live mode')
      await page.getByRole('button', { name: 'Timeline range' }).click()
      await page.getByRole('button', { name: '1 hour' }).click()
      assert.match(await page.getByRole('button', { name: 'Timeline range' }).innerText(), /1h/)
    }),
  )

  test(
    'notifications open an event and can be marked read',
    app({}, async ({ page }) => {
      await scene(page).waitFor()
      await page.getByRole('button', { name: 'Notifications' }).click()
      const item = page.locator('.alert-item').first()
      await item.waitFor()
      const time = (await item.locator('small').innerText()).slice(0, 8)
      await item.click()
      assert.equal(await clockText(page), time)
      assert.equal((await stored(page, 'read')).length, 1)
      await page.getByRole('button', { name: 'Notifications' }).click()
      await page.getByRole('button', { name: 'Mark all read' }).click()
      await until(
        async () => (await page.locator('.alert-item .status-dot:not(.quiet)').count()) === 0,
        'all read',
      )
    }),
  )
})

describe('small screens', () => {
  const mobile = { viewport: PHONE, mobile: true }
  const views = ['Map', 'Graph', 'Objects', 'Timeline', 'Briefing']

  test(
    'every workspace fits the phone width with a bottom nav',
    app(mobile, async ({ page }) => {
      const nav = page.locator('nav.mobile-nav')
      await nav.waitFor()
      await assertInViewport(page, nav, 'bottom nav')
      assert.equal(await page.locator('nav.top-nav').count(), 0)
      for (const name of views) {
        await nav.getByRole('button', { name }).click()
        await until(async () => (await route(page))[0] === name.toLowerCase(), name)
        await page.waitForTimeout(150)
        await assertNoHorizontalScroll(page, name)
        await assertInViewport(page, nav, 'bottom nav on ' + name)
      }
    }),
  )

  test(
    'layer drawer opens and dismisses; selection opens as a drawer',
    app(mobile, async ({ page }) => {
      await scene(page).waitFor()
      assert.equal(await sidebar(page).count(), 0, 'drawer starts closed')
      assert.equal(await inspector(page).count(), 0, 'inspector starts collapsed')
      await page.getByRole('button', { name: 'Open map layers' }).click()
      await assertInViewport(page, sidebar(page).locator('.side-tabs'), 'drawer tabs')
      await page.getByRole('button', { name: 'Dismiss panel' }).click({ position: { x: 370, y: 400 } })
      await sidebar(page).waitFor({ state: 'detached' })

      await page.locator('.compact-selection', { hasText: 'MV Meridian' }).click()
      await inspector(page).waitFor()
      await assertInViewport(
        page,
        inspector(page).getByRole('button', { name: 'Close selection' }),
        'inspector close',
      )
      await inspector(page).getByRole('button', { name: 'Close selection' }).click()
      await inspector(page).waitFor({ state: 'detached' })
      await page.locator('.compact-selection').waitFor()

      // Picking from the drawer closes it and opens the inspector.
      await page.getByRole('button', { name: 'Open map layers' }).click()
      await sidebar(page).getByRole('textbox', { name: 'Search map layers' }).fill('Rescue 07')
      await sidebar(page).locator('.entry', { hasText: 'Rescue 07' }).click()
      await sidebar(page).waitFor({ state: 'detached' })
      await until(
        async () => (await inspector(page).count()) && (await inspectorTitle(page).innerText()) === 'Rescue 07',
        'inspector drawer',
      )
      await page.keyboard.press('Escape')
      await inspector(page).waitFor({ state: 'detached' })
    }),
  )

  test(
    'search dialog and objects table remain usable on a phone',
    app(mobile, async ({ page }) => {
      await page.getByRole('button', { name: 'Search Obscura Layman' }).click()
      const d = dialog(page, 'Search Obscura Layman')
      await d.waitFor()
      await assertInViewport(page, d.getByRole('button', { name: 'Close dialog' }), 'search close')
      await d.getByRole('button', { name: 'Close dialog' }).click()

      await page.locator('nav.mobile-nav').getByRole('button', { name: 'Objects' }).click()
      await page.locator('tr[data-row="VES-030"] .table-name').click()
      await until(
        async () => (await inspector(page).count()) && (await inspectorTitle(page).innerText()) === 'Rescue 07',
        'row opens inspector',
      )
      await assertInViewport(
        page,
        inspector(page).getByRole('button', { name: 'Close selection' }),
        'inspector close',
      )
      await assertNoHorizontalScroll(page, 'objects with inspector')
    }),
  )

  test(
    'mobile measure tool works with taps',
    app(mobile, async ({ page }) => {
      await scene(page).waitFor()
      await page.getByRole('button', { name: 'Measure distance (M)' }).click()
      const b = await scene(page).boundingBox()
      await page.touchscreen.tap(b.x + b.width * 0.3, b.y + b.height * 0.45)
      await page.touchscreen.tap(b.x + b.width * 0.7, b.y + b.height * 0.55)
      await page.locator('.drawing-info').getByRole('button', { name: 'Finish' }).click()
      assert.match(await page.locator('.drawing-info span').first().innerText(), /\d km$/)
    }),
  )

  test(
    'narrow tablet keeps graph controls on screen',
    app({ viewport: { width: 740, height: 1000 }, mobile: true, hash: 'graph/VES-001' }, async ({ page }) => {
      await page.locator('.gx-root').waitFor()
      for (const title of ['Zoom in (+)', 'Fit to view (F)'])
        await assertInViewport(page, page.getByTitle(title), title)
      await assertNoHorizontalScroll(page, 'graph')
    }),
  )
})

describe('persisted state robustness', () => {
  const boot = async (values) => {
    const session = await openApp(browser, { hash: 'map/VES-001' })
    try {
      await session.page.evaluate((v) => {
        for (const [k, x] of Object.entries(v)) localStorage.setItem('asteria.v1.' + k, x)
      }, values)
      await session.page.reload()
      await session.page.locator('#root > .shell').waitFor({ timeout: 4000 })
      await scene(session.page).waitFor()
      assert.ok((await markerIds(session.page)).length > 0)
      assertClean(session)
    } finally {
      await session.close()
    }
  }
  test('unparseable stored JSON falls back to defaults', () =>
    boot({ layers: '{not json', marks: '[', views: 'undefined' }))

  // REGRESSION: useStored trusts any parsed JSON. A wrong-typed value (older schema,
  // manual edit, another build) leaves #root empty with "Cannot read properties of null".
  test('wrong-typed stored values do not blank the app', () => boot({ marks: 'null', bookmarks: 'null' }))
})
