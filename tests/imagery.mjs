import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import {
  openApp,
  assertClean,
  clockText,
  pause,
  route,
  assertNoHorizontalScroll,
  drag,
  centre,
} from './helpers.mjs'
import { readFile, mkdir } from 'node:fs/promises'

let browser
const args = ['--enable-gpu', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])]
const launch = (extra = []) =>
  chromium.launch({ headless: true, channel: process.env.CHANNEL || 'chrome', args: [...args, ...extra] })
before(async () => {
  browser = await launch()
  await mkdir('output/playwright', { recursive: true })
})
after(async () => browser?.close())
const button = (p, name) => p.getByRole('button', { name, exact: true })
const shot = async (p, name) => {
  if (process.env.SHOTS) await p.screenshot({ path: 'output/playwright/' + name + '.png' })
}
const loaded = async (page) => {
  await page.locator('.im-scene').waitFor()
  await page.locator('.im-message').waitFor({ state: 'hidden', timeout: 30000 })
  await page.waitForFunction(() => !document.querySelector('[aria-label="Save frame (C)"]')?.disabled)
}
async function fixture(hash, fn, use = browser) {
  const s = await openApp(use, { hash })
  s.page.setDefaultTimeout(12000)
  try {
    await fn(s.page)
    assertClean(s)
  } catch (err) {
    await shot(s.page, 'imagery-error')
    console.error(s.errors)
    throw err
  } finally {
    await s.close()
  }
}
const mode = async (p, k) => {
  await button(p.locator('.im-top'), k).click()
  await loaded(p)
}
test('all 33 vessels have three co-timed angles, including while paused or seeking', () =>
  fixture('imagery/VES-001', async (p) => {
    await loaded(p)
    await button(p, 'Angles').click()
    const ready = () =>
      p.waitForFunction(() => {
        const panels = [...document.querySelectorAll('.im-scene,.im-angle-stack canvas')]
        return (
          panels.length === 3 &&
          panels[0].dataset.seconds &&
          panels.every((c) => c.dataset.seconds === panels[0].dataset.seconds)
        )
      })
    await ready()
    const start = Number(await p.locator('.im-scene').getAttribute('data-seconds'))
    await p.waitForFunction(
      (first) => Number(document.querySelector('.im-scene').dataset.seconds) > first + 0.5,
      start,
    )
    await pause(p)
    await ready()
    await p.getByRole('slider', { name: 'Exercise time' }).press('Home')
    await p.waitForFunction(() => document.querySelector('.im-scene').dataset.seconds === '0')
    await ready()
    await button(p, 'Switch to External 3D').click()
    await p.locator('.im-root[data-mode="external"]').waitFor()
    await ready()
    await shot(p, 'desktop-angles-start')
    const seek = async (sec) =>
      p.getByRole('slider', { name: 'Exercise time' }).evaluate((input, sec) => {
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, '' + sec)
        input.dispatchEvent(new Event('input', { bubbles: true }))
      }, sec)
    await seek(16946)
    await p.waitForFunction(() => document.querySelector('.im-scene').dataset.seconds === '16946')
    await ready()
    await shot(p, 'desktop-angles')
    for (let i = 1; i <= 33; i++) {
      const id = 'VES-' + String(i).padStart(3, '0')
      if (i > 1) {
        await button(p, 'Choose camera vessel').click()
        await p.getByRole('textbox', { name: 'Filter vessels' }).fill(id)
        await p.keyboard.press('Enter')
        await p.locator('.im-root[data-vessel="' + id + '"]').waitFor()
        await loaded(p)
        await seek(16946 + i)
        await p.waitForFunction(
          (t) => Number(document.querySelector('.im-scene').dataset.seconds) === t,
          16946 + i,
        )
        await ready()
      }
      const ok = await p.locator('.im-angle-stack canvas').evaluateAll((elements) =>
        elements.map((c) => {
          const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data
          let min = 255,
            max = 0
          for (let j = 0; j < data.length; j += 196) {
            min = Math.min(min, data[j])
            max = Math.max(max, data[j])
          }
          return max - min > 25
        }),
      )
      assert.deepEqual(ok, [true, true], id + ' missing view')
      if ([2, 4, 5, 29, 33].includes(i)) await shot(p, 'desktop-angles-' + i)
    }
    await button(p, 'Switch to Satellite').click()
    await ready()
    await button(p, 'Formation').click()
    await p.locator('.im-geometry').first().waitFor()
    assert.equal(await p.locator('.im-angle-stack').count(), 0)
  }))
test('a pinned 3D feed stays with its vessel while the map moves and time changes', () =>
  fixture('map/VES-001', async (p) => {
    await pause(p)
    await button(p, 'Pin footage to map').click()
    const feed = p.locator('.map-camera')
    await p.locator('.map-camera[data-seconds]').waitFor({ timeout: 25000 })
    await button(feed, 'External 3D').click()
    await p.waitForTimeout(500)
    await shot(p, 'desktop-pinned')
    const before = await feed.boundingBox()
    const [x, y] = await centre(p.locator('.map-camera-grip'))
    await drag(p, [x, y], [x + 105, y - 90])
    await p.waitForFunction(
      ([x, y]) => {
        const box = document.querySelector('.map-camera').getBoundingClientRect()
        return Math.abs(box.x - x) < 1 && Math.abs(box.y - y) < 1
      },
      [before.x + 105, before.y - 90],
    )
    const after = await feed.boundingBox()
    assert.ok(after.x > before.x + 90 && after.y < before.y - 70)
    await button(p, 'Minimize camera').click()
    await button(p, 'Restore camera').waitFor()
    await p.waitForFunction(() => document.querySelector('.map-camera').getBoundingClientRect().height < 50)
    assert.ok((await feed.boundingBox()).height < 50)
    await button(p, 'Restore camera').click()
    await button(p, 'Minimize camera').waitFor()
    await p.keyboard.press('Control+k')
    await p.locator('.global-search input').fill('Orion Dawn')
    await p.keyboard.press('Enter')
    await p.waitForFunction(() => !location.hash.includes('VES-001'))
    assert.notEqual((await route(p))[1], 'VES-001')
    assert.equal(await feed.getAttribute('data-vessel'), 'VES-001')
    await p.getByRole('slider', { name: 'Exercise time' }).press('Home')
    await p.waitForFunction(() => document.querySelector('.map-camera').dataset.seconds === '0')
    await button(p, 'Locate camera vessel').click()
    await p.waitForFunction(() => location.hash.endsWith('VES-001'))
    assert.equal((await route(p))[1], 'VES-001')
    for (const [width, height] of [
      [1024, 720],
      [1366, 768],
      [1920, 1080],
    ]) {
      await p.setViewportSize({ width, height })
      await p.waitForTimeout(220)
      const bad = await p.evaluate(() =>
        [...document.querySelectorAll('.map-camera,.map-camera header,.map-camera footer')]
          .filter((el) => el.scrollWidth > el.clientWidth + 1)
          .map((el) => el.tagName),
      )
      assert.deepEqual(bad, [])
    }
    await button(p, 'Expand camera').click()
    await loaded(p)
    assert.equal(await p.locator('.im-root').getAttribute('data-mode'), 'external')
    await mode(p, 'Satellite')
    await button(p, 'Pin camera to map').click()
    await p.locator('.map-camera[data-seconds="0"][data-mode="orbital"]').waitFor({ timeout: 25000 })
    await button(p, 'Close pinned camera').click()
    await feed.waitFor({ state: 'detached' })
    assert.equal(await feed.count(), 0)
    assert.equal(await clockText(p), '08:00:00')
  }))
test('Map to all camera views, palettes, frame capture, sidebar and map return', () =>
  fixture('map/VES-001', async (p) => {
    await pause(p)
    const at = await clockText(p)
    await button(p, 'View footage').click()
    await loaded(p)
    assert.equal((await route(p))[0], 'imagery')
    await shot(p, 'desktop-drone')
    await button(p, 'White hot').click()
    await button(p, 'Mono').click()
    assert.equal(await button(p, 'Mono').getAttribute('aria-pressed'), 'true')
    await button(p, 'Color').click()
    await mode(p, 'Satellite')
    await p.locator('.im-alt').click()
    await p.waitForTimeout(340)
    await shot(p, 'desktop-satellite-region')
    assert.equal(await p.locator('.im-magnification').innerText(), 'Wide')
    await button(p, 'Reset camera (0)').click()
    await mode(p, 'External 3D')
    await p.waitForTimeout(220)
    await shot(p, 'desktop-external')
    await button(p, 'Airframe').click()
    await p.waitForTimeout(230)
    await shot(p, 'desktop-airframe')
    await p.keyboard.press('0')
    await button(p, 'Hide camera details').click()
    await p.keyboard.press('f')
    await p.locator('.focus-shell').waitFor()
    await p.keyboard.press('Escape')
    await button(p, 'Show camera details').click()
    await button(p, 'Choose camera vessel').click()
    await p.getByRole('textbox', { name: 'Filter vessels' }).fill('Rescue 12')
    await p.keyboard.press('Enter')
    await p.locator('[data-vessel="VES-029"]').waitFor()
    await p.keyboard.press('1')
    await p.locator('[data-mode="drone"]').waitFor()
    await loaded(p)
    await p.mouse.move(420, 400)
    await p.mouse.wheel(0, -120)
    await p.waitForTimeout(200)
    assert.notEqual(await p.locator('.im-magnification').innerText(), '1.0×')
    await p.mouse.down()
    await p.mouse.move(480, 450, { steps: 4 })
    await p.mouse.up()
    await p.locator('.im-stage').dblclick()
    await p.waitForTimeout(240)
    assert.equal(await p.locator('.im-magnification').innerText(), '1.0×')
    const download = p.waitForEvent('download')
    await button(p, 'Save frame (C)').click()
    const frame = await download
    assert.match(frame.suggestedFilename(), /Simulation-VES-029-drone.*png$/)
    const bytes = await readFile(await frame.path())
    assert.equal(bytes.subarray(1, 4).toString(), 'PNG')
    assert.ok(bytes.length > 60000)
    assert.equal(at, await clockText(p))
    await button(p, 'Show on map').click()
    assert.deepEqual((await route(p)).slice(0, 2), ['map', 'VES-029'])
    await p.locator('.compact-selection,.inspector').first().waitFor()
  }))
test('co-timed offline recordings preserve paused time across angles and open matching 3D and map frames', () =>
  fixture('imagery/VES-004', async (p) => {
    await loaded(p)
    await button(p, 'Recordings').click()
    const modal = p.getByRole('dialog', { name: 'Exercise recordings' })
    const ready = () => p.waitForFunction(() => document.querySelector('video')?.readyState >= 2)
    await ready()
    await p.locator('video').evaluate((v) => {
      v.pause()
      v.currentTime = 9.5
    })
    await p.waitForFunction(() => !document.querySelector('video').seeking)
    for (const name of ['Satellite', 'External 3D', 'Compare', 'Drone']) {
      await button(modal, name).click()
      await ready()
      const [sec, duration, paused] = await p
        .locator('video')
        .evaluate((v) => [v.currentTime, v.duration, v.paused])
      assert.ok(Math.abs(sec - 9.5) < 0.08, name + ' at ' + sec)
      assert.equal(duration, 30)
      assert.equal(paused, true)
      if (name === 'Compare') {
        await p.waitForTimeout(300)
        await shot(p, 'desktop-camera-comparison')
        await button(modal, 'Next frame').click()
        assert.ok(Math.abs((await p.locator('video').evaluate((v) => v.currentTime)) - 9.5 - 1 / 30) < 0.001)
        await button(modal, 'Previous frame').click()
      }
    }
    await shot(p, 'desktop-recordings')
    await button(modal, 'Open moment in 3D').click()
    await loaded(p)
    assert.equal(await clockText(p), '12:42:25')
    assert.equal((await route(p))[1], 'VES-001')
    assert.equal(await p.locator('.im-magnification').innerText(), '1.2×')
    await button(p, 'Recordings').click()
    await ready()
    await p.locator('video').evaluate((v) => {
      v.pause()
      v.currentTime = 13.4
    })
    await button(modal, 'Show on map').click()
    assert.equal(await clockText(p), '12:42:29')
    assert.deepEqual((await route(p)).slice(0, 2), ['map', 'VES-001'])
  }))
test('Imagery has usable desktop controls at laptop, monitor, and ultrawide widths', () =>
  fixture('imagery/VES-001', async (p) => {
    await pause(p)
    await loaded(p)
    for (const [width, height] of [
      [1024, 720],
      [1280, 720],
      [1366, 768],
      [1440, 900],
      [1920, 1080],
      [2560, 1080],
    ]) {
      await p.setViewportSize({ width, height })
      await p.waitForTimeout(250)
      await assertNoHorizontalScroll(p, 'imagery ' + width)
      const clipped = await p.evaluate(() =>
        [...document.querySelectorAll('.topbar,.top-nav,.im-top,.im-foot,.im-id,.im-facts,.im-viewport')]
          .filter((el) => el.scrollWidth > el.clientWidth + 2)
          .map((el) => el.className),
      )
      assert.deepEqual(clipped, [], 'controls clipped at ' + width)
      if (width === 1280 || width === 1920) await shot(p, 'desktop-camera-' + width)
    }
  }))
test('a machine without WebGL can use the recorded clips', async () => {
  const fallback = await launch(['--disable-webgl'])
  try {
    await fixture(
      'imagery/VES-001',
      async (p) => {
        await button(p, 'View recordings').click()
        await p.waitForFunction(() => document.querySelector('video')?.readyState >= 2)
        await p.keyboard.press('Escape')
        await p.locator('.im-archive').waitFor({ state: 'detached' })
        assert.equal((await route(p))[0], 'imagery')
      },
      fallback,
    )
  } finally {
    await fallback.close()
  }
})

// Recordings: what is on screen, not only what the player was asked for.
const initial = 4 * 3600 + 42 * 60 + 16
const film = (p) => p.getByRole('dialog', { name: 'Exercise recordings' })
const openFilm = async (p) => {
  // Note every decoded frame from the moment a clip starts loading. A paused
  // player does not report its picture again to a listener that arrives late.
  await p.evaluate(() =>
    document.addEventListener(
      'loadstart',
      ({ target: v }) => {
        const note = (_, meta) => {
          v.shown = Math.round(meta.mediaTime * 30)
          v.requestVideoFrameCallback(note)
        }
        v.requestVideoFrameCallback(note)
      },
      true,
    ),
  )
  await button(p, 'Recordings').click()
  await p.waitForFunction(() => document.querySelector('video')?.readyState >= 2)
}
/** Wait until the decoded picture, the counter and the player agree on a frame. */
const showing = async (p, frame) => {
  const state = () =>
    p.evaluate(() => {
      const v = document.querySelector('video')
      return {
        shown: v.shown,
        slider: Number(document.querySelector('[aria-label="Recording frame"]').value),
        paused: v.paused,
        visible: getComputedStyle(v).visibility,
      }
    })
  const want = { shown: frame, slider: frame, paused: true, visible: 'visible' }
  let got
  for (const end = Date.now() + 4000; Date.now() < end; await p.waitForTimeout(25)) {
    got = await state()
    if (JSON.stringify(got) === JSON.stringify(want)) return
  }
  assert.deepEqual(got, want)
}
const jump = (p, frame) => p.getByRole('slider', { name: 'Recording frame' }).fill(String(frame))
test('stepping a paused recording shows exactly the requested frame, first and last included', () =>
  fixture('imagery/VES-001', async (p) => {
    await loaded(p)
    await openFilm(p)
    const modal = film(p)
    for (const name of ['Drone', 'Satellite', 'External 3D', 'Compare']) {
      await button(modal, name).click()
      await jump(p, 100)
      await showing(p, 100)
      // Three neighbours cover every rounding of n / 30 to whole microseconds.
      for (const frame of [101, 102, 103]) {
        await button(modal, 'Next frame').click()
        await showing(p, frame)
      }
      await button(modal, 'Previous frame').click()
      await showing(p, 102)
      await jump(p, 898)
      await showing(p, 898)
      await button(modal, 'Next frame').click()
      await showing(p, 899)
      // Neither end wraps or overshoots, and the step button keeps the focus.
      await p.keyboard.press('Enter')
      await p.keyboard.press('ArrowRight')
      await showing(p, 899)
      await button(modal, 'Replay recording').waitFor()
      await jump(p, 1)
      await button(modal, 'Previous frame').click()
      await showing(p, 0)
      await p.keyboard.press('ArrowLeft')
      await showing(p, 0)
      await p.keyboard.press('ArrowRight')
      await showing(p, 1)
    }
  }))
test('rapid angle changes keep the paused moment, even before the next clip has loaded', () =>
  fixture('imagery/VES-001', async (p) => {
    await loaded(p)
    await openFilm(p)
    await jump(p, 285)
    await showing(p, 285)
    // Each click lands before the previous clip can report any position.
    const rapid = (names) =>
      p.evaluate(async (names) => {
        for (const name of names) {
          const all = [...document.querySelectorAll('.im-archive button')]
          all.find((b) => b.textContent.trim() === name || b.title === name).click()
          await Promise.resolve()
        }
      }, names)
    await rapid(['Satellite', 'External 3D', 'Compare', 'Drone', 'Satellite'])
    await showing(p, 285)
    await rapid(['Compare', 'Next frame', 'Next frame', 'Drone'])
    await showing(p, 287)
    await rapid(['External 3D', 'Open moment in 3D'])
    await loaded(p)
    await p.waitForFunction(
      (t) => Math.abs(Number(document.querySelector('.im-scene').dataset.seconds) - t) < 0.0001,
      initial + 287 / 30,
    )
    assert.equal(await p.locator('.im-root').getAttribute('data-mode'), 'external')
  }))
test('recording speed, playback and shortcuts carry across angles without moving the mission clock', () =>
  fixture('imagery/VES-001', async (p) => {
    await pause(p)
    await loaded(p)
    const at = await clockText(p)
    await openFilm(p)
    const modal = film(p)
    const video = p.locator('video')
    await modal.getByRole('combobox', { name: 'Recording speed' }).selectOption('0.5')
    await button(modal, 'Satellite').click()
    await p.waitForFunction(() => {
      const v = document.querySelector('video')
      return v.currentTime > 0.2 && !v.paused && v.playbackRate === 0.5 && v.src.includes('Satellite')
    })
    await button(modal, 'Pause recording').click()
    await button(modal, 'Play recording').waitFor()
    // A pause rests on a frame, so every angle resumes from the same instant.
    await p.waitForFunction(() => !document.querySelector('video').seeking)
    const rest = Number(await p.getByRole('slider', { name: 'Recording frame' }).inputValue())
    await showing(p, rest)
    for (const [key, name] of [
      ['1', 'Drone'],
      ['3', 'External 3D'],
      ['4', 'Compare'],
      ['2', 'Satellite'],
    ]) {
      await p.keyboard.press(key)
      assert.equal(await button(modal, name).getAttribute('aria-pressed'), 'true')
      await showing(p, rest)
    }
    // Shortcuts must work, and stay in the dialog, when nothing has focus.
    await p.evaluate(() => document.activeElement.blur())
    await p.keyboard.press('Home')
    await showing(p, 0)
    await p.keyboard.press('Shift+ArrowRight')
    await showing(p, 30)
    await p.keyboard.press('End')
    await showing(p, 899)
    await p.keyboard.press('Space')
    await p.waitForFunction(() => {
      const v = document.querySelector('video')
      return !v.paused && v.currentTime > 0.05 && v.currentTime < 5
    })
    await p.keyboard.press('Space')
    await button(modal, 'Play recording').waitFor()
    // A clip that fails resumes where it was.
    await jump(p, 412)
    await showing(p, 412)
    await video.evaluate((v) => v.dispatchEvent(new Event('error')))
    await button(modal, 'Retry').click()
    await showing(p, 412)
    // Releasing a scrub outside the dialog does not dismiss it.
    const [x, y] = await centre(p.getByRole('slider', { name: 'Recording frame' }))
    await drag(p, [x, y], [x, 896])
    await modal.waitFor()
    await p.keyboard.press('Escape')
    await modal.waitFor({ state: 'detached' })
    assert.equal(await clockText(p), at)
    await button(p, 'Play').waitFor()
  }))
const loseContext = (p, scope = '') =>
  p.locator(scope + '.im-scene').evaluate((c) => {
    window.gpu = c.getContext('webgl2').getExtension('WEBGL_lose_context')
    window.gpu.loseContext()
  })
test('the 3D view recovers from a lost GPU at the same moment, angle and panel', () =>
  fixture('imagery/VES-001', async (p) => {
    await pause(p)
    await loaded(p)
    await p.locator('.im-angle-stack').waitFor()
    await mode(p, 'Satellite')
    const at = await p.locator('.im-scene').getAttribute('data-seconds')
    const recovered = async () => {
      await loaded(p)
      await p.waitForFunction((at) => {
        const views = [...document.querySelectorAll('.im-scene,.im-angle-stack canvas')]
        return views.length === 3 && views.every((c) => c.dataset.seconds === at)
      }, at)
      assert.equal(await p.locator('.im-root').getAttribute('data-mode'), 'orbital')
    }
    await loseContext(p)
    await p.getByText('3D view unavailable').waitFor()
    await p.locator('.im-geometry').waitFor()
    assert.equal(await button(p, 'Save frame (C)').isDisabled(), true)
    await button(p, 'Retry').click()
    await recovered()
    // The browser can also return the context without being asked.
    await loseContext(p)
    await p.getByText('3D view unavailable').waitFor()
    await p.evaluate(() => window.gpu.restoreContext())
    await recovered()
  }))
test('camera input is cumulative and reachable from the keyboard', () =>
  fixture('imagery/VES-001', async (p) => {
    await pause(p)
    await loaded(p)
    const zoom = p.locator('.im-magnification')
    // Five wheel steps before a single render are all counted: exp(5 × 0.1).
    await p.locator('.im-stage').evaluate((el) => {
      for (let i = 0; i < 5; i++)
        el.dispatchEvent(new WheelEvent('wheel', { deltaY: -40, bubbles: true, cancelable: true }))
    })
    await p.waitForFunction(() => document.querySelector('.im-magnification').textContent === '1.6×')
    await p.locator('.im-stage').focus()
    await p.keyboard.press('0')
    await p.waitForTimeout(200)
    assert.equal(await zoom.innerText(), '1.0×')
    const picture = () => p.locator('.im-stage').screenshot()
    const still = await picture()
    await p.keyboard.press('Shift+ArrowRight')
    await p.waitForTimeout(200)
    assert.ok(!still.equals(await picture()), 'arrow keys pan')
    await p.keyboard.press('0')
    await p.keyboard.press('+')
    await p.waitForTimeout(100)
    assert.equal(await zoom.innerText(), '1.2×', 'one key press is one zoom step')
    // The time slider keeps its arrows, but not the camera shortcuts.
    await p.getByRole('slider', { name: 'Exercise time' }).focus()
    await p.keyboard.press('2')
    await p.locator('.im-root[data-mode="orbital"]').waitFor()
  }))
test('a pinned camera holds its moment and place through angle changes, views and GPU loss', () =>
  fixture('map/VES-001', async (p) => {
    await pause(p)
    await button(p, 'Pin footage to map').click()
    const feed = p.locator('.map-camera')
    await p.locator('.map-camera[data-seconds]').waitFor({ timeout: 25000 })
    const at = await feed.getAttribute('data-seconds')
    const rendered = (mode) =>
      p.waitForFunction(
        ([mode, at]) => {
          const el = document.querySelector('.map-camera[data-mode="' + mode + '"]')
          return el?.dataset.seconds === at && el.querySelector('.im-scene').dataset.seconds === at
        },
        [mode, at],
      )
    for (const [name, mode] of [
      ['Satellite', 'orbital'],
      ['Drone', 'drone'],
      ['External 3D', 'external'],
    ]) {
      await button(feed, name).click()
      await rendered(mode)
    }
    await p.locator('.map-camera-grip').focus()
    await p.keyboard.press('Shift+ArrowRight')
    await p.keyboard.press('Shift+ArrowUp')
    await p.waitForTimeout(100)
    const box = await feed.boundingBox()
    await button(p, 'Expand camera').click()
    await loaded(p)
    await button(p, 'Show on map').click()
    await rendered('external')
    const back = await feed.boundingBox()
    assert.ok(Math.abs(back.x - box.x) < 1 && Math.abs(back.y - box.y) < 1, 'pinned camera moved')
    await loseContext(p, '.map-camera ')
    await feed.getByText('3D view unavailable').waitFor()
    assert.equal(await feed.getAttribute('data-seconds'), null)
    await button(feed, 'Retry').click()
    await rendered('external')
  }))

test('browser Back from Recordings restores the prior live, paused or historical clock', () =>
  fixture('map/VES-001', async (p) => {
    const visit = async () => {
      await button(p, 'View footage').click()
      await button(p, 'Recordings').click()
      await film(p).waitFor()
      await p.goBack()
      await p.locator('svg.scene').waitFor()
      await film(p).waitFor({ state: 'hidden' })
      assert.deepEqual(await route(p), ['map', 'VES-001'])
    }
    await visit()
    assert.ok(await button(p, 'Pause playback').isVisible(), 'live playback should resume')
    assert.equal(await p.locator('.live-btn.at-live').count(), 1)
    await pause(p)
    const at = await clockText(p)
    await visit()
    assert.equal(await clockText(p), at)
    assert.ok(await button(p, 'Play').isVisible(), 'paused playback should stay paused')
    await p.getByRole('slider', { name: 'Exercise time' }).press('Home')
    await button(p, 'Playback speed').click()
    await button(p, '5×').click()
    await button(p, 'Play').click()
    await visit()
    assert.ok(await button(p, 'Pause playback').isVisible(), 'historical playback should resume')
    assert.equal(await p.locator('.live-btn.at-live').count(), 0)
    assert.match(await button(p, 'Playback speed').innerText(), /5×/)
    assert.match(await clockText(p), /^08:/)
  }))
