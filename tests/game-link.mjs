// The way into the game and back, on the built pages over file://.
import { describe, test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { launch, openApp, withApp, assertClean, assertNoHorizontalScroll, PHONE } from './helpers.mjs'

const label = 'Play Strike, the game'
let browser
const app = (options, body) => withApp(() => browser, options, body)
before(async () => {
  browser = await launch()
})
after(async () => {
  await browser?.close()
})

const file = (page) => new URL(page.url()).pathname.split('/').pop()
async function inGame(page) {
  await page.waitForURL(/\/strike\.html$/)
  assert.match(page.url(), /^file:/)
  assert.equal(await page.title(), 'Obscura Layman: Strike')
  const back = page.locator('a[href="./index.html"]').and(page.getByRole('link', { name: /workspace/i }))
  await back.waitFor()
  return back
}

describe('game link', () => {
  test(
    'the top bar button opens the game, and its link leads back',
    app({}, async ({ page }) => {
      await page.getByRole('button', { name: label }).click()
      const back = await inGame(page)
      await back.click()
      await page.locator('#root > .shell').waitFor()
      assert.equal(file(page), 'index.html')
    }),
  )

  test(
    'the brand menu opens the game, and browser Back returns to the same view',
    app({ hash: 'graph/VES-001' }, async ({ page }) => {
      await page.getByRole('button', { name: 'Obscura Layman menu' }).click()
      await page.getByRole('button', { name: 'Strike, the game', exact: true }).click()
      await inGame(page)
      await page.goBack()
      await page.locator('.gx-root').waitFor()
      assert.equal(new URL(page.url()).hash, '#graph/VES-001')
    }),
  )

  test(
    'the top bar has room for its controls at every desktop size',
    app({}, async ({ page }) => {
      for (const [width, height] of [
        [581, 900],
        [740, 1000],
        [931, 700],
        [1024, 640],
        [1101, 700],
        [1241, 700],
        [1280, 720],
        [1366, 768],
        [1440, 900],
        [1920, 1080],
        [2560, 1080],
      ]) {
        await page.setViewportSize({ width, height })
        await page.waitForTimeout(80)
        await assertNoHorizontalScroll(page, 'top bar ' + width)
        const close = await page.evaluate(() => {
          const boxes = [
            ...document.querySelectorAll('.brand-zone > *, .top-nav button, .top-actions > *'),
          ].flatMap((el) => {
            const r = el.getBoundingClientRect()
            return r.width ? [[el.getAttribute('aria-label') ?? el.className, r.left, r.right]] : []
          })
          const hits = boxes
            .slice(1)
            .flatMap((b, i) => (b[1] < boxes[i][2] - 0.6 ? [boxes[i][0] + ' / ' + b[0]] : []))
          if (boxes.at(-1)[2] > innerWidth) hits.push(boxes.at(-1)[0] + ' / window edge')
          return hits
        })
        assert.deepEqual(close, [], 'controls overlap at ' + width)
      }
    }),
  )

  test('a touch screen has no game button, upright or sideways', async () => {
    for (const viewport of [PHONE, { width: PHONE.height, height: PHONE.width }]) {
      const session = await openApp(browser, { viewport, mobile: true })
      try {
        assert.equal(await session.page.getByRole('button', { name: label }).count(), 0)
        await assertNoHorizontalScroll(session.page, 'phone ' + viewport.width)
        assertClean(session)
      } finally {
        await session.close()
      }
    }
  })
})
