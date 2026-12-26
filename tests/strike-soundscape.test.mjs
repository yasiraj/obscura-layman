// Kite 6 and the street, rendered by a real Web Audio engine through the game's own makeSound(). No GPU.
// SOUNDSCAPE_BROWSER=webkit runs it in the Mac app's engine.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import test, { after } from 'node:test'
import { build } from 'esbuild'
import * as playwright from 'playwright'

const engine = process.env.SOUNDSCAPE_BROWSER ?? 'chromium'
const browser = await playwright[engine]
  .launch(engine === 'chromium' ? { args: ['--mute-audio', '--disable-gpu'] } : {})
  .catch((e) => {
    if (/Executable doesn't exist/.test(e.message)) return null
    throw e
  })
const skip = !browser && `Playwright's ${engine} is not installed`
after(() => browser?.close())

/** Runs inside the page: the game on an offline context, and ways to measure what came out. */
function lab() {
  const rate = 44100
  /** Every render starts from the same seed, so two renders carry the very same noise. */
  function seed() {
    let n = 1
    Math.random = () => (n = (n * 16807) % 2147483647) / 2147483647
  }
  /** `frame` is called 30 times a second of audio time, as the game loop would. */
  async function play(seconds, frame) {
    seed()
    const o = new OfflineAudioContext(2, seconds * rate, rate)
    let state = 'running',
      made = 0
    Object.defineProperty(o, 'state', { get: () => state })
    for (const name of Object.getOwnPropertyNames(BaseAudioContext.prototype)) {
      if (!/^create(?!Buffer$|PeriodicWave)/.test(name)) continue
      const real = o[name].bind(o)
      o[name] = (...a) => (made++, real(...a))
    }
    const context = window.AudioContext,
      interval = window.setInterval
    window.AudioContext = function () {
      return o
    }
    // The score's wall-clock timer has no place in an offline render.
    window.setInterval = () => 0
    const sound = S.makeSound()
    sound.start()
    window.AudioContext = context
    window.setInterval = interval
    const game = { sound, made: () => made, state: (s) => (state = s) }
    let error = null
    const run = (n) => {
      try {
        frame(game, n / 30, n)
      } catch (e) {
        error ??= e
      }
    }
    run(0)
    for (let n = 1; n < seconds * 30; n++)
      o.suspend(n / 30).then(() => {
        run(n)
        o.resume()
      })
    const buffer = await o.startRendering()
    if (error) throw error
    return buffer
  }
  const span = (b, from, to) => [Math.floor(from * rate), Math.min(b.length, Math.floor(to * rate))]
  const db = (v) => 10 * Math.log10(v + 1e-12)
  function level(b, from, to, channel) {
    const [a, z] = span(b, from, to)
    let sum = 0,
      n = 0
    for (const c of channel === undefined ? [0, 1] : [channel]) {
      const d = b.getChannelData(c)
      for (let i = a; i < z; i++, n++) sum += d[i] ** 2
    }
    return db(sum / n)
  }
  function peak(b) {
    let top = 0
    for (const c of [0, 1])
      for (const v of b.getChannelData(c)) {
        if (!Number.isFinite(v)) return Infinity
        top = Math.max(top, Math.abs(v))
      }
    return top
  }
  /** The largest jump between neighbouring samples: a click shows up here. */
  function step(b, from, to) {
    const [a, z] = span(b, from, to)
    let top = 0
    for (const c of [0, 1]) {
      const d = b.getChannelData(c)
      for (let i = a + 1; i < z; i++) top = Math.max(top, Math.abs(d[i] - d[i - 1]))
    }
    return top
  }
  /** Welch spectrum of the mono mix */
  function spectrum(b, from, to) {
    const N = 8192,
      power = new Float64Array(N / 2),
      [a, z] = span(b, from, to),
      L = b.getChannelData(0),
      R = b.getChannelData(1)
    let frames = 0
    for (let at = a; at + N <= z; at += N / 2, frames++) {
      const re = new Float64Array(N),
        im = new Float64Array(N)
      for (let i = 0; i < N; i++)
        re[i] = ((L[at + i] + R[at + i]) / 2) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / N))
      for (let i = 1, j = 0; i < N; i++) {
        let bit = N >> 1
        for (; j & bit; bit >>= 1) j ^= bit
        j ^= bit
        if (i < j) [re[i], re[j]] = [re[j], re[i]]
      }
      for (let len = 2; len <= N; len *= 2)
        for (let k = 0; k < len / 2; k++) {
          const wr = Math.cos((-2 * Math.PI * k) / len),
            wi = Math.sin((-2 * Math.PI * k) / len)
          for (let i = k; i < N; i += len) {
            const j = i + len / 2,
              xr = re[j] * wr - im[j] * wi,
              xi = re[j] * wi + im[j] * wr
            re[j] = re[i] - xr
            im[j] = im[i] - xi
            re[i] += xr
            im[i] += xi
          }
        }
      for (let k = 0; k < N / 2; k++) power[k] += (re[k] ** 2 + im[k] ** 2) / (N * N * 0.375)
    }
    const hz = rate / N
    return {
      band(lo, hi) {
        let sum = 0
        for (let k = Math.ceil(lo / hz); k < Math.min(N / 2, hi / hz); k++) sum += (2 * power[k]) / frames
        return db(sum)
      },
      loudest(lo, hi) {
        let best = Math.ceil(lo / hz)
        for (let k = best; k < hi / hz; k++) if (power[k] > power[best]) best = k
        return best * hz
      },
    }
  }
  /** A level camera looking north (or south), as a three.js world matrix. */
  const camera = (y, turned = false) => ({
    matrixWorld: {
      elements: [turned ? -1 : 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, turned ? -1 : 1, 0, 0, y, 0, 1],
    },
  })
  const land = () => 0
  window.lab = { seed, play, level, peak, step, spectrum, camera, land }
}

let page
async function inPage(run, arg) {
  if (!page) {
    const { outputFiles } = await build({
      entryPoints: ['src/strike/sound.ts'],
      bundle: true,
      format: 'iife',
      globalName: 'S',
      write: false,
      plugins: [
        {
          // The clips are collected by Vite; these renders bring their own.
          name: 'no-clips',
          setup: (b) =>
            b.onLoad({ filter: /strike\/sound\.ts$/ }, async (a) => ({
              loader: 'ts',
              contents: (await readFile(a.path, 'utf8')).replace(/import\.meta\.glob\([^)]*\)/, '({})'),
            })),
        },
      ],
    })
    page = await browser.newPage()
    await page.addScriptTag({ content: outputFiles[0].text })
    await page.addScriptTag({ content: `(${lab})()` })
  }
  return page.evaluate(run, arg)
}
const show = (t, values) =>
  t.diagnostic(
    Object.entries(values)
      .map(([k, v]) => `${k} ${typeof v === 'number' ? +v.toFixed(1) : JSON.stringify(v)}`)
      .join(' · '),
  )

test('Kite 6 carries its whole flight envelope without clipping or a shrill top', { skip }, async (t) => {
  const r = await inPage(async () => {
    const { play, level, peak, spectrum } = window.lab
    // hover, flat out from the chase camera, brake, flat out onboard, hover onboard
    const b = await play(15, ({ sound }, s) => {
      if (s < 3) sound.engine('kite', 0.48, 0, false)
      else if (s < 6) sound.engine('kite', 0.99, Math.min(41, (s - 3) * 20), false)
      else if (s < 8) sound.engine('kite', 0.8, Math.max(0, 41 - (s - 6) * 30), false)
      else if (s < 11) sound.engine('kite', 0.99, 41, true)
      else sound.engine('kite', 0.48, 0, true)
    })
    const part = (from, to) => {
      const f = spectrum(b, from, to),
        all = f.band(20, 20000)
      return { level: level(b, from, to), mid: f.band(2000, 6000) - all, top: f.band(6000, 20000) - all }
    }
    return {
      peak: peak(b),
      hover: part(1.5, 3),
      fast: part(4.8, 6),
      onboard: part(9, 11),
      inside: part(13, 15),
    }
  })
  show(t, r)
  assert.ok(r.peak < 0.7, `headroom, peak ${r.peak}`)
  assert.ok(r.hover.level > -30 && r.hover.level < -22, `hover sits with the patrol drone: ${r.hover.level}`)
  assert.ok(r.fast.level > r.hover.level + 0.7, 'harder flying is louder')
  assert.ok(r.onboard.level > r.fast.level + 1.5, 'the wind is closer onboard')
  assert.ok(r.onboard.level < -18, 'and still leaves room')
  for (const part of [r.hover, r.fast, r.onboard, r.inside]) {
    assert.ok(part.mid < -12, `little energy from 2 to 6 kHz: ${part.mid}`)
    assert.ok(part.top < -25, `almost none above 6 kHz: ${part.top}`)
  }
})

test('Kite 6 is pitched by its six rotors, apart from the patrol drone', { skip }, async (t) => {
  const r = await inPage(async () => {
    const { play, spectrum } = window.lab
    const pitch = async (kind, throttle) => {
      const b = await play(5, ({ sound }) => sound.engine(kind, throttle, 0))
      return spectrum(b, 1.5, 5).loudest(40, 320)
    }
    return {
      warden: await pitch('drone', 0.46),
      hover: await pitch('kite', 0.48),
      climb: await pitch('kite', 0.99),
    }
  })
  show(t, r)
  assert.ok(r.warden < 90, `patrol drone ${r.warden} Hz`)
  assert.ok(r.hover > 110 && r.hover < 140, `blade pass at hover ${r.hover} Hz`)
  assert.ok(r.climb > r.hover * 1.25, 'the rotors rise with throttle')
})

test('the six rotors warble without throbbing', { skip }, async (t) => {
  const r = await inPage(async () => {
    const { play, level } = window.lab
    const waver = async (kind, throttle, speed, onboard) => {
      const b = await play(12, ({ sound }) => sound.engine(kind, throttle, speed, onboard))
      const w = []
      for (let s = 3; s < 11.9; s += 0.1) w.push(level(b, s, s + 0.1))
      return Math.max(...w) - Math.min(...w)
    }
    return {
      warden: await waver('drone', 0.46, 12),
      hover: await waver('kite', 0.48, 0),
      chase: await waver('kite', 0.6, 20),
      onboard: await waver('kite', 0.6, 20, true),
    }
  })
  show(t, r)
  for (const view of ['hover', 'chase', 'onboard'])
    assert.ok(r[view] < 7 && r[view] < r.warden, `${view} wavers ${r[view]} dB, patrol drone ${r.warden}`)
})

test('changing craft, view or to silence makes no click', { skip }, async (t) => {
  const r = await inPage(async () => {
    const { play, level, step } = window.lab
    const b = await play(11, ({ sound }, s) => {
      if (s < 2) sound.engine('drone', 0.46, 12)
      else if (s < 4) sound.engine('kite', 0.6, 20, false)
      else if (s < 6) sound.engine('kite', 0.6, 20, true)
      else if (s < 7) sound.engine('kite', 0.6, 20, false)
      else sound.engine('none', 0, 0)
    })
    const windows = []
    for (let s = 1.5; s < 7; s += 0.1) windows.push(level(b, s, s + 0.1))
    return {
      steady: Math.max(step(b, 1, 2), step(b, 3, 4), step(b, 5, 6)),
      changing: Math.max(step(b, 2, 2.5), step(b, 4, 4.5), step(b, 6, 6.5), step(b, 7, 7.5)),
      jump: Math.max(...windows.slice(1).map((v, i) => Math.abs(v - windows[i]))),
      worst: windows
        .slice(1)
        .map((v, i) => [+(1.6 + i * 0.1).toFixed(1), +(v - windows[i]).toFixed(1)])
        .filter(([, d]) => Math.abs(d) > 2.5),
      after: level(b, 10, 11),
    }
  })
  show(t, r)
  assert.ok(r.changing < r.steady * 1.3, 'no sample jumps beyond the steady sound')
  assert.ok(r.jump < 4, `loudness moves gently: ${r.jump} dB in 100 ms`)
  assert.ok(r.after < -70, `silent once told: ${r.after}`)
})

test('repeated swaps build nothing more and never stack', { skip }, async (t) => {
  const r = await inPage(async () => {
    const { play, level, peak, camera, land } = window.lab
    const views = [camera(6), camera(12)],
      cars = [{ x: 9, z: -6, speed: 9 }]
    let early = 0,
      late = 0
    const b = await play(21, (game, s, n) => {
      const { sound } = game
      if (s < 15) {
        const turn = Math.floor(n / 6) % 6
        const kind = ['kite', 'kite', 'drone', 'kite', 'none', 'jet'][turn]
        sound.engine(kind, 0.6, 20, turn === 1)
        sound.nearby(turn % 3 ? { camera: views[turn % 2], height: land, cars } : null)
      } else sound.engine('kite', 0.48, 0, false)
      if (n === 60) early = game.made()
      late = game.made()
    })
    const fresh = await play(6, ({ sound }) => sound.engine('kite', 0.48, 0, false))
    return { early, late, peak: peak(b), after: level(b, 18, 21), fresh: level(fresh, 3, 6) }
  })
  show(t, r)
  assert.equal(r.late, r.early, 'no new audio nodes after the first round of swaps')
  assert.ok(r.peak < 0.8)
  assert.ok(Math.abs(r.after - r.fresh) < 1.5, `same level as a fresh start: ${r.after} vs ${r.fresh}`)
})

test('quitting from the pause menu leaves no engine or street running', { skip }, async (t) => {
  const r = await inPage(async () => {
    const { play, level, camera, land } = window.lab
    const out = {}
    for (const kind of ['kite', 'drone']) {
      let quit = false
      const b = await play(8, (game, s) => {
        const { sound } = game
        if (s < 2) {
          sound.engine(kind, 0.6, 15)
          sound.nearby({ camera: camera(8), height: land, cars: [{ x: 7, z: -5, speed: 10 }] })
        } else if (!quit) {
          quit = true
          // As game.quit() does it, while the context is still on its way back from the pause.
          game.state('suspended')
          sound.engine('none', 0, 0)
          sound.ambience('none')
          sound.nearby(null)
          game.state('running')
        }
      })
      out[kind] = level(b, 7, 8)
    }
    return out
  })
  show(t, r)
  assert.ok(r.kite < -70, `kite ${r.kite}`)
  assert.ok(r.drone < -70, `drone ${r.drone}`)
})

test('cars are heard from their side and fade with distance, height and silence', { skip }, async (t) => {
  const r = await inPage(async () => {
    const { play, level, camera, land } = window.lab
    const street = async ({ x = 8, y = 6, speed = 10, turned = false, until = 9, scale } = {}) => {
      const view = camera(y, turned),
        cars = [{ x, z: -4, speed }]
      const b = await play(5, ({ sound }, s) => {
        if (s < until) sound.nearby({ camera: view, height: land, level: scale, cars })
      })
      return {
        all: level(b, 1.5, 3),
        left: level(b, 1.5, 3, 0),
        right: level(b, 1.5, 3, 1),
        end: level(b, 4.5, 5),
      }
    }
    // Told to stop, then called again with nothing about: the old voice must not come back with it.
    const one = [{ x: 8, z: -4, speed: 10 }]
    const again = await play(5, ({ sound }, s) => {
      const view = camera(6)
      if (s < 2) sound.nearby({ camera: view, height: land, cars: one })
      else if (s < 2.1) sound.nearby(null)
      else if (s > 3) sound.nearby({ camera: view, height: land, cars: [] })
    })
    return {
      again: level(again, 4, 5),
      near: await street(),
      turned: await street({ turned: true }),
      far: await street({ x: 45 }),
      up: await street({ y: 55 }),
      high: await street({ y: 160 }),
      parked: await street({ speed: 0 }),
      monitor: await street({ scale: 0.5 }),
      stopped: await street({ until: 3 }),
    }
  })
  show(t, {
    near: r.near.all,
    far: r.far.all,
    up55m: r.up.all,
    monitor: r.monitor.all,
    afterCallsStop: r.stopped.end,
    calledAgainEmpty: r.again,
  })
  assert.ok(r.near.all > -40, `a car 9 m off is heard: ${r.near.all}`)
  assert.ok(r.near.right - r.near.left > 5, 'it is on the right')
  assert.ok(r.turned.left - r.turned.right > 5, 'and on the left when the camera turns round')
  assert.ok(r.near.all - r.far.all > 12, 'distance')
  assert.ok(r.near.all - r.up.all > 20, 'height')
  assert.ok(r.high.all < -70, 'nothing from high up')
  assert.ok(r.parked.all < -70, 'parked cars are quiet')
  assert.ok(Math.abs(r.near.all - r.monitor.all - 6) < 1.5, 'the rear monitor is at half level')
  assert.ok(r.stopped.end < -60, `it shuts itself when the calls stop: ${r.stopped.end}`)
  assert.ok(r.again < -70, `no stale voice after a stop: ${r.again}`)
})

test('a car passing crosses from side to side without pulsing', { skip }, async (t) => {
  const r = await inPage(async () => {
    const { play, level, camera, land } = window.lab
    const view = camera(6),
      car = { x: -40, z: -7, speed: 10 }
    const b = await play(8, ({ sound }, s) => {
      car.x = (s - 4) * 10
      sound.nearby({ camera: view, height: land, cars: [car] })
    })
    const windows = []
    for (let s = 2; s < 6; s += 0.2) windows.push(level(b, s, s + 0.2))
    return {
      approaching: level(b, 2.5, 3.5, 0) - level(b, 2.5, 3.5, 1),
      leaving: level(b, 4.5, 5.5, 1) - level(b, 4.5, 5.5, 0),
      swell: level(b, 3.8, 4.2) - level(b, 2, 2.4),
      step: Math.max(...windows.slice(1).map((v, i) => Math.abs(v - windows[i]))),
    }
  })
  show(t, r)
  assert.ok(r.approaching > 4 && r.leaving > 4, 'left, then right')
  assert.ok(r.swell > 6, 'loudest as it passes')
  assert.ok(r.step < 3.5, `one smooth swell: ${r.step} dB in 200 ms`)
})

test('a hundred moving cars share four voices', { skip }, async (t) => {
  const r = await inPage(async () => {
    const { play, level, peak, step, camera, land } = window.lab
    const cars = Array.from({ length: 100 }, (_, i) => ({ x: 0, z: 0, speed: 6 + (i % 9) }))
    const view = camera(5)
    let early = 0,
      late = 0
    const b = await play(12, (game, s, n) => {
      cars.forEach((c, i) => {
        c.x = ((i * 37 + s * c.speed) % 120) - 60
        c.z = ((i * 53) % 80) - 40
      })
      game.sound.nearby({ camera: view, height: land, cars })
      if (n === 30) early = game.made()
      late = game.made()
    })
    return { early, late, peak: peak(b), level: level(b, 2, 12), step: step(b, 2, 12) }
  })
  show(t, r)
  assert.equal(r.late, r.early, 'a changing crowd of cars builds nothing')
  assert.ok(r.peak < 0.8 && r.level < -20)
  assert.ok(r.step < 0.15, `no clicks as voices move from car to car: ${r.step}`)
})

test('water lies to its own side, night hums low, and a dry day adds nothing', { skip }, async (t) => {
  const r = await inPage(async () => {
    const { play, level, spectrum, camera } = window.lab
    const view = camera(9)
    const around = async (height, night = 0) => {
      const b = await play(8, ({ sound }) => sound.nearby({ camera: view, height, night }))
      const f = spectrum(b, 3, 8)
      return {
        all: level(b, 3, 8),
        left: level(b, 3, 8, 0),
        right: level(b, 3, 8, 1),
        low: f.band(20, 200),
        high: f.band(800, 20000),
      }
    }
    return {
      water: await around((x) => (x < -5 ? -3 : 0)),
      dry: await around(() => 0),
      night: await around(() => 0, 1),
    }
  })
  show(t, { water: r.water.all, left: r.water.left, right: r.water.right, dry: r.dry.all, night: r.night.all })
  assert.ok(r.water.all > -45 && r.water.all < -26, `a small sound of water: ${r.water.all}`)
  assert.ok(r.water.left - r.water.right > 3)
  assert.ok(r.dry.all < -70)
  assert.ok(r.night.all > -45 && r.night.all < -26)
  assert.ok(r.night.low - r.night.high > 25, 'a low hush, no chirps')
})

test('the volume controls and mute reach the new sounds', { skip }, async (t) => {
  const r = await inPage(async () => {
    const { play, level, camera } = window.lab
    const out = {}
    for (const kind of ['none', 'effects', 'master', 'music', 'voice']) {
      const cars = [{ x: 8, z: -5, speed: 10 }]
      const b = await play(4.5, ({ sound }, s, n) => {
        if (n === 0 && kind !== 'none') sound.volume(kind, 0)
        sound.engine('kite', 0.7, 25)
        sound.nearby({
          camera: camera(8),
          height: (x) => (x < -5 ? -3 : 0),
          night: 1,
          cars,
        })
      })
      out[kind] = level(b, 2.5, 4.5)
    }
    return out
  })
  show(t, r)
  assert.ok(r.none > -35)
  assert.ok(r.effects < -70 && r.master < -70, 'effects and master silence them')
  assert.ok(Math.abs(r.music - r.none) < 1.5 && Math.abs(r.voice - r.none) < 1.5)
})

test('beeps and the radio stay clear of Kite 6 at its loudest', { skip }, async (t) => {
  const voice = readFileSync('src/strike/assets/voice/seaGuide.m4a').toString('base64')
  const r = await inPage(async (voice) => {
    const { seed, level, spectrum, camera, land } = window.lab
    const rate = 44100
    const render = async (script) => {
      seed()
      const o = new OfflineAudioContext(2, 7 * rate, rate)
      await script(S.makeSynth(o), o)
      return o.startRendering()
    }
    // Flat out onboard, low over a busy street in the city.
    const loud = (s) => {
      s.ambience('city', 0)
      s.engine('kite', 0.99, 41, 0.01, true)
      const view = camera(5),
        cars = [4, -6, 9, -11].map((x) => ({ x, z: -5, speed: 14 }))
      for (let t = 0.02; t < 7; t += 0.07) s.nearby({ camera: view, height: land, cars }, t)
    }
    const bed = await render(loud)
    const out = {}
    // Each beep against what is sounding under it, in the third of an octave where the beep lives.
    for (const [name, hz, seconds] of [
      ['lock', 1180, 0.2],
      ['locked', 1480, 0.45],
      ['evidence', 880, 0.3],
      ['samWarning', 1245, 0.5],
    ]) {
      const cue = await render((s) => void s.cue(name, 0.48, 0, 3))
      const both = await render((s) => {
        loud(s)
        s.cue(name, 0.48, 0, 3)
      })
      // Same noise in every render, so taking the beep away leaves exactly what played beneath it.
      for (const c of [0, 1]) {
        const d = both.getChannelData(c),
          beep = cue.getChannelData(c)
        for (let i = 0; i < d.length; i++) d[i] -= beep[i]
      }
      const band = (b) => spectrum(b, 3, 3 + seconds).band(hz / 1.122, hz * 1.122)
      out[name] = band(cue) - band(both)
      out[name + 'Dip'] = band(bed) - band(both)
    }
    const spoken = async (s, o, words) => {
      const data = Uint8Array.from(atob(voice), (c) => c.charCodeAt(0))
      const clip = await o.decodeAudioData(data.buffer)
      s.speak(words ? clip : o.createBuffer(1, clip.length, rate), clip.duration, 1, words ? 0.05 : 0)
    }
    const alone = await render((s, o) => spoken(s, o, true))
    const under = await render(async (s, o) => {
      loud(s)
      await spoken(s, o, false)
    })
    const talk = (b) => spectrum(b, 1.3, 3.3).band(300, 3400)
    out.radio = talk(alone) - talk(under)
    out.ducked = level(bed, 2, 3) - level(under, 2, 3)
    return out
  }, voice)
  show(t, r)
  for (const name of ['lock', 'locked', 'evidence', 'samWarning']) {
    assert.ok(r[name] > 8, `${name} stands ${r[name]} dB clear`)
    assert.ok(r[name + 'Dip'] > 2, `the street and rotors step back for ${name}: ${r[name + 'Dip']}`)
  }
  assert.ok(r.radio > 12, `radio ${r.radio} dB over everything beneath it`)
  assert.ok(r.ducked > 2.5, 'the radio still pushes the new sounds down')
})
