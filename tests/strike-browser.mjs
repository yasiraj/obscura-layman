// The single-file build, offline. Step the real simulation to avoid depending on the runner's frame rate.
import test from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'

const game = pathToFileURL('dist/strike.html').href + '?lab'

test(
  'Strike · chapters, launch, film, escort controls, pause and rear seat work from disk',
  { timeout: 210000 },
  async () => {
    const browser = await chromium.launch({
      headless: true,
      args:
        process.platform === 'darwin'
          ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']
          : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    })
    try {
      const errors = []
      const page = await browser.newPage({
        viewport: { width: 1040, height: 655 },
        offline: true,
        reducedMotion: 'reduce',
      })
      const click = async (name) => page.getByRole('button', { name, exact: typeof name === 'string' }).click()
      const step = async (n = 1) =>
        page.evaluate((n) => {
          for (let i = 0; i < n; i++) bench.step(0.05)
        }, n)
      const press = async (key) => {
        await page.keyboard.press(key)
        await step()
      }
      const ready = async (craft) =>
        page.waitForFunction((craft) => window.bench?.craft === craft && over() === 'play', craft, {
          timeout: 75000,
        })
      page.on('pageerror', (e) => errors.push(e.message))
      page.on('console', (m) => {
        if (m.type() === 'error') errors.push(m.text().slice(0, 300))
      })
      page.on('request', (r) => {
        if (/^https?:/.test(r.url())) errors.push(r.url())
      })
      await page.goto(game, { timeout: 90000 })
      await page.waitForFunction(() => window.ready)
      assert.equal(await page.locator('.mr-chapter').count(), 10)
      assert.equal(await page.locator('.mr-mission-name').textContent(), 'First Light')
      await page.evaluate(() => document.fonts.ready)
      const loaded = await page.evaluate(async () => {
        const imgs = [...document.querySelectorAll('.mr-home img')]
        await Promise.all(imgs.map((img) => img.decode()))
        return imgs.filter((img) => img.naturalWidth > 0).length
      })
      assert.equal(loaded, 11)
      const names = new Set()
      for (let i = 0; i < 10; i++) {
        await page.locator('.mr-chapter').nth(i).click()
        const group = page.locator('.mr-mission')
        assert.equal(await group.count(), 3)
        for (let j = 0; j < 3; j++) {
          await group.nth(j).click()
          names.add(await page.locator('.mr-subhead').textContent())
          assert.equal(await group.nth(j).getAttribute('aria-pressed'), 'true')
        }
        await click('All chapters')
      }
      assert.equal(names.size, 30)
      await click('Free play')
      assert.equal(await page.getByRole('combobox', { name: 'City' }).locator('option').count(), 11)
      await page.getByRole('combobox').selectOption('axis')
      assert.equal(await page.locator('.mr-subhead').textContent(), 'Axis Prime')
      await click('Tern 21 · Jet')
      assert.equal(await page.getByRole('combobox', { name: 'Flight area' }).locator('option').count(), 3)
      await click('Settings')
      await click('Low')
      await click('Hard')
      await click('Campaign')
      await page.locator('.mr-chapter').first().click()
      await page.locator('.mr-mission').first().click()
      await page.reload()
      await page.waitForFunction(() => window.ready)
      assert.deepEqual(
        await page.evaluate(() => [hud.settings.difficulty, hud.settings.quality, hud.settings.operation]),
        ['hard', 'low', 'first-light'],
      )
      await click('Launch mission')
      await ready('drone')
      assert.equal(await page.locator('.strike-cinema').isVisible(), true)
      await page.keyboard.press('p')
      await page.getByRole('button', { name: 'Resume' }).waitFor()
      assert.equal(await page.locator('.strike-cinema').isVisible(), false)
      await click('Resume')
      await page.evaluate(() => {
        bench.flight.stage.state.quiet = true
      })
      await step(10)
      await page.evaluate(() => {
        bench.flight.stage.state.quiet = false
      })
      await press('Space')
      assert.equal(await page.locator('.strike-cinema').isVisible(), false)
      assert.equal(await page.evaluate(() => bench.tools.mission.state.shots), 0)
      assert.equal(await page.locator('.mr-monitor').isVisible(), true)
      await press('f')
      assert.equal(await page.locator('.mr-monitor').isVisible(), false)
      await press('c')
      const { moving, travel, threats } = await page.evaluate(() => {
        const d = bench.flight.debug
        d.stage.state.quiet = true
        for (let i = 0; i < 100; i++) bench.step(0.05)
        return { moving: d.run.state.moving, travel: d.run.state.travel, threats: d.defence.active().length }
      })
      assert.ok(moving && travel > 0 && threats > 0)
      await press('t')
      await step(32)
      assert.equal(await page.evaluate(() => bench.flight.debug.kit.lock), 1)
      await press('Space')
      await step(100)
      assert.equal(await page.evaluate(() => bench.flight.debug.run.state.defended), 1)
      await page.keyboard.press('Escape')
      await click('Quit to title')
      await click('Original missions')
      await click(/Night Lantern/)
      await click('Start mission')
      await ready('jet')
      const view = await page.evaluate(() => bench.flight.debug.station?.view)
      assert.ok(['seat', 'pod'].includes(view))
      await press('c')
      assert.notEqual(await page.evaluate(() => bench.flight.debug.station.view), view)
      await page.keyboard.press('p')
      await click('Quit to title')
      assert.equal(await page.locator('.strike-cinema,.mr-monitor').count(), 0)
      assert.deepEqual(errors, [])
    } finally {
      await browser.close()
    }
  },
)
