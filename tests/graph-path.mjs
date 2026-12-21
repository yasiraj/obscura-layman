// Browser checks for the graph's Find path tool. Opens the same dist build as the other
// desktop tests, over file:// with the network off.
//   node --test tests/graph-path.mjs
// GRAPH_PATH_HTML can override the build. Set SHOTS=1 or a folder to keep screenshots.
import { after, before, describe, test } from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import {
  distFile,
  assertInViewport,
  assertNoHorizontalScroll,
  centre,
  drag,
  stored,
  until,
} from './helpers.mjs'

let browser, url

before(async () => {
  const html = process.env.GRAPH_PATH_HTML || distFile
  assert.ok(existsSync(html), 'no build to test')
  url = pathToFileURL(resolve(html)).href
  browser = await chromium.launch({ headless: true })
})
after(async () => {
  await browser?.close()
})

/** Off-graph destination, five hops or more from the flagship. */
const FAR = { id: 'ZON-004', from: 'VES-001' }

function scenario(name, options, body) {
  test(name, async () => {
    const { hash = 'graph/VES-001', viewport = { width: 1440, height: 900 }, links } = options
    const context = await browser.newContext({ viewport, offline: true, reducedMotion: 'reduce' })
    context.setDefaultTimeout(7000)
    if (links)
      await context.addInitScript((v) => localStorage.setItem('asteria.v1.links', JSON.stringify(v)), links)
    const page = await context.newPage()
    const problems = []
    page.on('pageerror', (e) => problems.push(e.message))
    page.on('console', (m) => m.type() === 'error' && problems.push(m.text()))
    page.on('request', (r) => /^(file|data|blob|about):/.test(r.url()) || problems.push(r.url()))
    try {
      await page.goto(`${url}#${hash}`)
      await page.locator('.gx-root').waitFor()
      await page.evaluate(() => document.fonts.ready)
      await page.waitForTimeout(150)
      await body(page)
      assert.deepEqual(problems, [])
    } finally {
      await context.close()
    }
  })
}

const panel = (page) => page.getByRole('region', { name: 'Find path' })
const button = (page) => page.getByRole('button', { name: 'Find path', exact: true })
const nodeIds = (page) =>
  page.locator('.gx-nodes [data-node]').evaluateAll((els) => els.map((e) => e.dataset.node))
const chain = (page) => panel(page).getByRole('list', { name: 'Relationship sequence' })
/** Position of every object, rounded, plus pins. */
const arrangement = (page) =>
  page.locator('.gx-nodes [data-node]').evaluateAll((els) =>
    Object.fromEntries(
      els.map((e) => {
        const [x, y] = e.getAttribute('transform').match(/-?[\d.]+(?:e-?\d+)?/g)
        const pin = e.querySelector('.gx-node-pin') ? ' pinned' : ''
        return [e.dataset.node, `${Math.round(x)},${Math.round(y)}${pin}`]
      }),
    ),
  )
const viewport = async (page) => {
  const transform = await page.locator('svg.gx-canvas > g').first().getAttribute('transform')
  return transform.match(/-?[\d.]+/g).map((n) => Number(n).toFixed(3))
}
async function settled(page) {
  let last
  await until(async () => {
    const now = JSON.stringify([await arrangement(page), await viewport(page)])
    const same = now === last
    last = now
    if (!same) await page.waitForTimeout(120)
    return same
  }, 'graph to settle')
}
async function find(page, query, name) {
  await panel(page).getByRole('combobox', { name: 'Path destination' }).fill(query)
  if (name) await panel(page).getByRole('option', { name }).click()
  else await page.keyboard.press('Enter')
  await panel(page).getByRole('status').waitFor()
}
async function shot(page, name) {
  if (!process.env.SHOTS) return
  const folder = process.env.SHOTS === '1' ? 'output/playwright' : process.env.SHOTS
  mkdirSync(folder, { recursive: true })
  await page.screenshot({ path: join(folder, 'graph-' + name + '.png') })
}
/** Every object on the path is on the canvas and clear of the panel, toolbar, footer and minimap. */
async function assertFramed(page) {
  const box = await page.locator('.gx-root').boundingBox()
  const side = await panel(page).boundingBox()
  const map = await page.locator('.gx-minimap-wrap').boundingBox()
  for (const node of await page.locator('.gx-node--path .gx-node-box').all()) {
    const b = await node.boundingBox()
    assert.ok(b.x > side.x + side.width, 'path object is behind the panel')
    assert.ok(b.x + b.width < box.x + box.width && b.y > box.y + 42, 'path object is off the canvas')
    assert.ok(b.y + b.height < box.y + box.height - 40, 'path object is under the footer')
    assert.ok(b.x + b.width < map.x || b.y + b.height < map.y, 'path object is under the minimap')
  }
}

describe('find path', { concurrency: 4 }, () => {
  scenario('reveals, frames and explains a path, then undo restores the graph exactly', {}, async (page) => {
    await page.getByTitle('Hide reports').click()
    await settled(page)
    // A pinned object must stay put throughout.
    const free = (await nodeIds(page)).find((id) => id !== FAR.from)
    const at = await centre(page.locator(`[data-node="${free}"] .gx-node-box`))
    await drag(page, at, [at[0] + 40, at[1] + 30])
    await settled(page)
    const before = await arrangement(page)
    const view = await viewport(page)
    assert.ok(!(FAR.id in before), 'destination starts off the graph')

    await button(page).click()
    await shot(page, 'pick')
    await find(page, FAR.id)
    await settled(page)
    const after = await arrangement(page)
    for (const [id, where] of Object.entries(before)) assert.equal(after[id], where, id + ' moved')

    const names = await chain(page).locator('.gx-path-name').allInnerTexts()
    const onCanvas = await page.locator('.gx-node--path').evaluateAll((els) =>
      els
        .map((e) => [Number(e.querySelector('.gx-node-step').textContent), e.getAttribute('aria-label')])
        .sort((a, b) => a[0] - b[0])
        .map((x) => x[1]),
    )
    assert.deepEqual(onCanvas, names, 'the panel and canvas agree')
    assert.equal(names.length, 7)
    assert.equal(await page.locator('.gx-edge--path').count(), 6)
    assert.match(await panel(page).getByRole('status').innerText(), /6 links apart[\s\S]*added[\s\S]*Reports/)
    assert.match(await chain(page).innerText(), /Destination/)
    await assertFramed(page)
    await page.locator('.gx-minimap').waitFor()
    await shot(page, 'path')

    await panel(page).getByRole('button', { name: 'Undo' }).click()
    await panel(page).waitFor({ state: 'detached' })
    await settled(page)
    assert.deepEqual(await arrangement(page), before)
    assert.deepEqual(await viewport(page), view)
    await page.getByTitle('Show reports').waitFor()
  })

  scenario('selecting along the path keeps it; Escape closes only the path', {}, async (page) => {
    await page.locator('.gx-root').focus()
    await page.keyboard.press('t')
    await find(page, FAR.id)
    await settled(page)
    const count = (await nodeIds(page)).length
    const second = chain(page).getByRole('button').nth(2)
    const name = await second.locator('.gx-path-name').innerText()
    await second.click()
    await until(async () => (await page.locator('.inspector').innerText()).includes(name), 'inspector follows')
    await page.locator('.gx-node--sel.gx-node--path').waitFor()
    assert.equal(await page.locator('.gx-edge--path').count(), 6)

    await page.locator('.gx-node--sel .gx-node-box').click()
    await page.keyboard.press('Escape')
    await panel(page).waitFor({ state: 'detached' })
    assert.equal(await page.locator('.gx-node--path, .gx-edge--path').count(), 0)
    assert.equal((await nodeIds(page)).length, count, 'closing keeps the revealed objects')
    assert.ok(await page.locator('.gx-node--sel').count(), 'selection survives')
    await page.keyboard.press('Control+z')
    await until(async () => (await nodeIds(page)).length < count, 'undo still removes them')
    await page.keyboard.press('Escape')
    await page.locator('.gx-node--sel').waitFor({ state: 'detached' })
  })

  scenario('explains the same object and lets the user try again', {}, async (page) => {
    const before = await arrangement(page)
    await button(page).click()
    await find(page, FAR.from)
    assert.match(await panel(page).getByRole('status').innerText(), /Same object/)
    assert.deepEqual(await arrangement(page), before)
    await panel(page).getByRole('button', { name: 'New path' }).click()
    assert.ok(
      await panel(page)
        .getByRole('combobox')
        .evaluate((e) => e === document.activeElement),
    )
    await panel(page).getByRole('combobox').fill('zzzz')
    await panel(page).getByText('No matching objects').waitFor()
    await page.keyboard.press('Escape')
    await page.keyboard.press('Escape')
    await panel(page).waitFor({ state: 'detached' })
  })

  scenario('starts from whichever object is selected', { hash: 'graph/none' }, async (page) => {
    await button(page).click()
    await panel(page).getByText('Select an object on the graph').waitFor()
    await panel(page).getByRole('combobox').fill('west')
    assert.ok(await panel(page).getByRole('option').first().isDisabled())
    const node = page.locator('[data-node="PRT-002"]')
    await node.locator('.gx-node-box').click()
    await panel(page)
      .locator('.gx-path-start', { hasText: await node.getAttribute('aria-label') })
      .waitFor()
  })

  const own = [{ source: FAR.id, target: FAR.from, label: 'Chartered escort' }]
  scenario('user-created links are used, with their own direction and label', { links: own }, async (page) => {
    await button(page).click()
    await find(page, FAR.id)
    assert.equal((await stored(page, 'links')).length, 1)
    assert.match(await panel(page).getByRole('status').innerText(), /1 link apart/)
    const text = await chain(page).locator('.gx-path-link').getAttribute('title')
    const [from, label, to] = text.split(' → ')
    const names = await chain(page).locator('.gx-path-name').allInnerTexts()
    assert.deepEqual([from, label, to], [names[1], 'Chartered escort', names[0]])
    const drawn = await page.locator('.gx-edge--path').getAttribute('data-edge')
    assert.ok(drawn.startsWith(FAR.id), 'the canvas arrow keeps the recorded direction')
  })

  for (const layout of ['Radial from focus', 'Hierarchy from focus', 'Grouped by type'])
    scenario(`${layout}: pins hold and undo restores the layout`, {}, async (page) => {
      await page.getByTitle(layout).click()
      await settled(page)
      const at = await centre(page.locator('[data-node="PRT-002"] .gx-node-box'))
      await drag(page, at, [at[0] + 30, at[1] + 20])
      await settled(page)
      const before = await arrangement(page)
      assert.match(before['PRT-002'], /pinned/)
      await button(page).click()
      await find(page, FAR.id)
      await settled(page)
      assert.equal((await arrangement(page))['PRT-002'], before['PRT-002'])
      await assertFramed(page)
      await shot(page, layout.split(' ')[0].toLowerCase())
      await page.getByTitle('Undo graph change (⌘Z)').click()
      await settled(page)
      assert.deepEqual(await arrangement(page), before)
    })

  for (const width of [1024, 1100, 1280])
    scenario(`fits a ${width}px desktop`, { viewport: { width, height: 768 } }, async (page) => {
      const bar = page.locator('.gx-toolbar')
      await button(page).click()
      await shot(page, `pick-${width}`)
      await find(page, FAR.id)
      await settled(page)
      await shot(page, `path-${width}`)
      await assertNoHorizontalScroll(page, 'graph')
      await assertInViewport(page, panel(page), 'path panel')
      const edge = await bar.boundingBox()
      for (const b of await bar.locator('button').all()) {
        const box = await b.boundingBox()
        assert.ok(box.x + box.width <= edge.x + edge.width, 'toolbar control overflows')
      }
      assert.ok(edge.height < 40, 'toolbar stays on one row')
      const p = await panel(page).boundingBox()
      const f = await page.locator('.gx-footer').boundingBox()
      assert.ok(p.y + p.height <= f.y, 'panel overlaps the filters')
      await assertFramed(page)
    })
})
