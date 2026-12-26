/**
 * Kite 6, and what a low camera hears of the street. All of it is made from oscillators and the shared noise
 * buffers. Only sound.ts imports this: it owns the context, the buses and the volume controls.
 */
import type { Nearby } from './contract'
import { clamp } from './util'

export type Kit = {
  ctx: BaseAudioContext
  gain(value: number, to?: AudioNode): GainNode
  filter(type: BiquadFilterType, frequency: number, q: number, to: AudioNode): BiquadFilterNode
  loop(buffer: AudioBuffer, to: AudioNode, speed?: number): AudioBufferSourceNode
  /** A slow oscillator on any parameter */
  sway(hz: number, depth: number, to: AudioParam): void
  white: AudioBuffer
  pink: AudioBuffer
  brown: AudioBuffer
}

const panner = (ctx: BaseAudioContext, to: AudioNode, pan = 0) => {
  const p = ctx.createStereoPanner()
  p.pan.value = pan
  p.connect(to)
  return p
}

/** Blade pass of a two-blade rotor is twice this: 125 Hz hovering, 170 Hz flat out. */
const shaftHz = (throttle: number) => 43 + throttle * 42

/** Six rotors, the air they chop, two motor tones far underneath, and wind over the airframe. */
export function makeKiteVoice(kit: Kit, out: AudioNode, echo: AudioNode) {
  const { ctx, gain, filter, loop, sway, white, pink, brown } = kit
  const level = gain(0, out)
  const send = gain(0.14, echo)
  level.connect(send)
  // Low over a street the rotors come back off the ground and the walls.
  const bounce = gain(0, echo)
  level.connect(bounce)

  // One propeller: harmonic 2 is the blade pass, the odd ones its small imbalance. Nothing above the 16th,
  // so there is no thin top to tire of.
  const amplitudes = [0, 0.14, 1, 0.08, 0.55, 0.05, 0.33, 0.03, 0.2, 0, 0.12, 0, 0.075, 0, 0.045, 0, 0.028]
  const real = new Float32Array(amplitudes.length),
    imag = new Float32Array(amplitudes.length)
  amplitudes.forEach((a, i) => {
    // Spread phases keep the wave from being all spikes, which sounds like a buzzer.
    real[i] = a * Math.cos(i * i * 2.4)
    imag[i] = a * Math.sin(i * i * 2.4)
  })
  const wave = ctx.createPeriodicWave(real, imag)

  const tone = filter('lowpass', 1600, 0.5, level)
  const stack = gain(0.16, tone)
  // Speed ratio, place across the airframe, how near it is, pace of its own wander, lean under load.
  // The nearest pair leads; six equal tones would cancel each other into a heavy throb.
  const rotors = [
    [1, -0.5, 0.44, 0.23, 1],
    [1.009, 0.5, 0.26, 0.31, -0.9],
    [0.974, -1, 0.18, 0.17, 0.6],
    [1.026, 1, 0.14, 0.41, -0.5],
    [0.991, -0.5, 0.11, 0.29, -1],
    [0.982, 0.5, 0.09, 0.37, 0.8],
  ].map(([ratio, side, nearness, wander, lean]) => {
    const o = ctx.createOscillator()
    o.setPeriodicWave(wave)
    o.frequency.value = shaftHz(0.48) * ratio
    sway(wander, 6, o.detune)
    const pan = panner(ctx, stack, side * 0.25)
    o.connect(gain(nearness, pan))
    o.start()
    return { o, pan, ratio, side, lean }
  })

  // The broad whoosh of the blades: noise pulsed once for every blade that goes by.
  const chops = [-0.6, 0.6].map((side, i) => {
    const amount = gain(0.1, panner(ctx, level, side))
    const pulse = gain(0.5, amount)
    const band = filter('bandpass', 560 + i * 190, 0.8, pulse)
    loop(pink, band, 1 + i * 0.17)
    const beat = ctx.createOscillator()
    beat.frequency.value = shaftHz(0.48) * 2
    const depth = gain(0.45)
    beat.connect(depth)
    depth.connect(pulse.gain)
    beat.start()
    return { amount, band, beat }
  })

  // The downwash, a low rush under the tones. It also fills the dips where rotors briefly cancel.
  const wash = gain(0, filter('lowpass', 340, 0.6, level))
  loop(pink, wash, 1.09)

  const whine = gain(0, filter('lowpass', 1900, 0.5, level))
  const motors = [14, 14.17].map((harmonic) => {
    const o = ctx.createOscillator()
    o.frequency.value = shaftHz(0.48) * harmonic
    sway(0.19 + harmonic / 90, 9, o.detune)
    o.connect(whine)
    o.start()
    return { o, harmonic }
  })

  const windTone = filter('lowpass', 500, 0.4, level)
  const gusts = gain(1, windTone)
  sway(0.43, 0.17, gusts.gain)
  sway(1.13, 0.09, gusts.gain)
  const wind = gain(0, gusts)
  loop(white, wind, 0.83)
  const buffet = gain(0, filter('lowpass', 110, 0.7, level))
  loop(brown, buffet, 1.31)

  let seen = -9,
    lastThrottle = 0,
    lastSpeed = 0,
    inside: boolean | null = null
  function tune(throttle: number, speed: number, t: number, onboard: boolean) {
    const dt = t - seen
    // How hard the flight controller is working, which pulls the rotors apart for a moment.
    const load =
      dt > 0 && dt < 0.5
        ? clamp(Math.abs(speed - lastSpeed) / dt / 18 + (Math.abs(throttle - lastThrottle) / dt) * 0.8)
        : 0
    seen = t
    lastThrottle = throttle
    lastSpeed = speed
    const s = clamp(speed / 41),
      shaft = shaftHz(throttle),
      moved = inside !== onboard
    inside = onboard
    for (const r of rotors) {
      r.o.frequency.setTargetAtTime(shaft * r.ratio, t, 0.12)
      r.o.detune.cancelScheduledValues(t)
      r.o.detune.setTargetAtTime(load * r.lean * 60, t, 0.07)
      r.o.detune.setTargetAtTime(0, t + 0.18, 0.4)
      if (moved) r.pan.pan.setTargetAtTime(r.side * (onboard ? 0.75 : 0.28), t, 0.12)
    }
    stack.gain.setTargetAtTime((0.27 + throttle * 0.15) * (onboard ? 1 : 0.8), t, 0.15)
    wash.gain.setTargetAtTime((0.2 + throttle * 0.12) * (onboard ? 1 : 0.8), t, 0.15)
    // From the chase camera, 15 m behind, the air has taken the edge off.
    tone.frequency.setTargetAtTime((onboard ? 1900 : 950) + throttle * 800, t, 0.15)
    chops.forEach(({ amount, band, beat }, i) => {
      beat.frequency.setTargetAtTime(shaft * 2 * (i ? 1.014 : 0.99), t, 0.12)
      band.frequency.setTargetAtTime(420 + throttle * 300 + i * 190, t, 0.2)
      amount.gain.setTargetAtTime((0.11 + throttle * 0.13 + s * 0.04) * (onboard ? 1 : 0.7), t, 0.15)
    })
    for (const m of motors) m.o.frequency.setTargetAtTime(shaft * m.harmonic, t, 0.1)
    whine.gain.setTargetAtTime((onboard ? 0.006 : 0.0018) * (1 - 0.6 * s), t, 0.2)
    windTone.frequency.setTargetAtTime(320 + s * (onboard ? 1700 : 1100), t, 0.25)
    wind.gain.setTargetAtTime(s * s * (onboard ? 0.26 : 0.15), t, 0.25)
    buffet.gain.setTargetAtTime(s * s * (onboard ? 0.5 : 0.22), t, 0.25)
    if (moved) send.gain.setTargetAtTime(onboard ? 0.05 : 0.14, t, 0.15)
  }
  /** 1 just over the ground, 0 well above it. Falls back to 0 if not told again. */
  function near(amount: number, t: number) {
    bounce.gain.cancelScheduledValues(t)
    bounce.gain.setTargetAtTime(clamp(amount) * 0.16, t, 0.2)
    bounce.gain.setTargetAtTime(0, t + 0.5, 0.3)
  }
  return { level, tune, near }
}

type Car = NonNullable<Nearby['cars']>[number]
/** Vehicles further than this are not heard, and no more than this many at once. */
const EARSHOT = 90
const VOICES = 4

/** Passing tyres and motors, water at the shore and the hush of a night city. */
export function makeStreet(kit: Kit, out: AudioNode, echo: AudioNode) {
  const { ctx, gain, filter, loop, sway, pink, brown } = kit
  const gate = gain(0, out)
  gate.connect(gain(0.18, echo))

  const shore = panner(ctx, gate)
  const water = gain(0, shore)
  const swell = gain(0.7, water)
  loop(pink, filter('bandpass', 460, 0.6, swell), 0.9)
  sway(0.19, 0.22, swell.gain)
  sway(0.31, 0.13, swell.gain)
  const hush = gain(0, filter('lowpass', 150, 0.6, gate))
  loop(brown, hush, 0.7)

  const voices = Array.from({ length: VOICES }, (_, i) => {
    const pan = panner(ctx, gate)
    const level = gain(0, pan)
    const muffle = filter('lowpass', 3000, 0.5, level)
    const tyre = gain(0, muffle)
    const band = filter('bandpass', 900, 0.6, tyre)
    const noise = loop(pink, band, 1)
    const motor = ctx.createOscillator()
    motor.type = 'triangle'
    motor.frequency.value = 60
    const hum = gain(0, filter('lowpass', 260, 0.7, muffle))
    motor.connect(hum)
    motor.start()
    return {
      car: null as Car | null,
      freeAt: 0,
      d: 0,
      own: i * 3.7,
      pan,
      level,
      muffle,
      tyre,
      band,
      noise,
      motor,
      hum,
    }
  })

  const found: { car: Car; d: number; weight: number }[] = []
  let at = -9,
    looked = -9,
    wet = 0,
    wetSide = 0,
    nextLap = 0,
    proximity = 0

  function lap(t: number, volume: number) {
    const g = gain(0, shore)
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(volume, t + 0.14)
    g.gain.exponentialRampToValueAtTime(0.0004, t + 0.75)
    const source = ctx.createBufferSource()
    source.buffer = pink
    source.loop = true
    source.connect(filter('bandpass', 650 + Math.random() * 700, 1.1, g))
    source.start(t, Math.random() * (pink.duration - 1))
    source.stop(t + 0.8)
    source.onended = () => g.disconnect()
  }

  /** Returns how close to the ground the camera is, 0..1. */
  function update(scene: Nearby, t: number) {
    // Called every frame; 15 times a second is plenty.
    if (t - at < 0.065) return proximity
    const dt = t - at
    at = t
    const m = scene.camera.matrixWorld.elements
    // The camera matrix holds its right-hand direction first and its position last.
    const rx = m[0],
      rz = m[2],
      x = m[12],
      y = m[13],
      z = m[14]
    const floor = Math.max(0, scene.height(x, z))
    const above = y - floor
    const low = clamp((120 - above) / 90)
    proximity = clamp(1 - above / 30)

    // Shuts by itself shortly after the last call, so nothing has to remember to stop it.
    gate.gain.cancelScheduledValues(t)
    gate.gain.setTargetAtTime(clamp(scene.level ?? 1), t, 0.12)
    gate.gain.setTargetAtTime(0, t + 0.4, 0.2)

    found.length = 0
    for (const car of scene.cars ?? []) {
      const speed = Math.abs(car.speed)
      if (car.dead || !(speed > 0.8)) continue
      const dx = car.x - x,
        dz = car.z - z
      if (Math.abs(dx) > EARSHOT || Math.abs(dz) > EARSHOT) continue
      const d = Math.hypot(dx, y - (car.y ?? floor), dz)
      if (d >= EARSHOT) continue
      const weight = clamp(speed / 12, 0.3, 1) / (1 + (d / 11) ** 2)
      let i = found.length
      while (i && found[i - 1].weight < weight) i--
      if (i < VOICES) {
        found.splice(i, 0, { car, d, weight })
        if (found.length > VOICES) found.pop()
      }
    }
    // A voice stays with its vehicle. One that drops out fades before the voice is used again.
    for (const v of voices) {
      if (!v.car || found.some((f) => f.car === v.car)) continue
      v.car = null
      v.freeAt = t + 0.45
      v.level.gain.setTargetAtTime(0, t, 0.09)
    }
    // Several close at once are turned down together, so a busy street never swamps the rest.
    const nearness = (d: number) => (0.4 * clamp((EARSHOT - d) / 35)) / (1 + (d / 11) ** 2)
    const crowd = Math.min(1, 0.2 / Math.hypot(0, ...found.map((f) => nearness(f.d))))
    for (const { car, d } of found) {
      let v = voices.find((v) => v.car === car)
      const fresh = !v
      v ??= voices.find((v) => !v.car && t >= v.freeAt)
      if (!v) continue
      v.car = car
      const speed = Math.abs(car.speed),
        pace = clamp(speed / 14),
        dx = car.x - x,
        dz = car.z - z
      // Doppler from the change in distance; a jump of the camera is not movement.
      const bend =
        !fresh && dt < 0.3 && Math.abs(d - v.d) < 14 ? clamp(1 - (d - v.d) / dt / 343, 0.93, 1.07) : 1
      v.d = d
      const ease = fresh ? 0.004 : 0.08
      v.pan.pan.setTargetAtTime(
        clamp((dx * rx + dz * rz) / Math.max(Math.hypot(dx, dz), 6), -1, 1) * 0.85,
        t,
        ease,
      )
      v.muffle.frequency.setTargetAtTime(600 + 5200 / (1 + d / 14), t, ease)
      v.band.frequency.setTargetAtTime(520 + 55 * Math.min(speed, 18), t, ease)
      v.noise.playbackRate.setTargetAtTime(bend, t, ease)
      v.motor.frequency.setTargetAtTime((36 + Math.min(speed, 25) * 3 + v.own) * bend, t, ease)
      v.tyre.gain.setTargetAtTime(0.32 + 1.4 * pace ** 1.5, t, ease)
      v.hum.gain.setTargetAtTime(0.16 - 0.08 * pace, t, ease)
      v.level.gain.setTargetAtTime(nearness(d) * crowd * low, t, fresh ? 0.12 : 0.07)
    }

    if (t - looked > 0.45) {
      looked = t
      let n = 0,
        sx = 0,
        sz = 0
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI) / 6,
          r = i % 2 ? 42 : 17
        if (scene.height(x + Math.cos(a) * r, z + Math.sin(a) * r) >= 0) continue
        n++
        sx += Math.cos(a)
        sz += Math.sin(a)
      }
      wet = n / 12
      wetSide = n ? (sx * rx + sz * rz) / n : 0
    }
    // Water lies at height 0, so it is the camera's height above that which counts.
    const shoreline = clamp(wet * 2) * clamp((70 - y) / 55)
    shore.pan.setTargetAtTime(clamp(wetSide * 1.2, -0.8, 0.8), t, 0.4)
    water.gain.setTargetAtTime(shoreline * 0.23, t, 0.4)
    if (shoreline > 0.08 && t >= nextLap) {
      lap(t + 0.02, shoreline * (0.15 + Math.random() * 0.18))
      nextLap = t + 0.6 + Math.random() * 1.7
    }
    hush.gain.setTargetAtTime(clamp(scene.night ?? 0) * clamp((180 - above) / 150) * 0.11, t, 0.6)
    return proximity
  }
  function stop(t: number) {
    gate.gain.cancelScheduledValues(t)
    gate.gain.setTargetAtTime(0, t, 0.12)
    at = looked = -9
    // Let go of the vehicles, which belong to a flight that may be over, and leave no voice turned up.
    found.length = 0
    for (const v of voices) {
      v.car = null
      v.freeAt = t + 0.45
      v.level.gain.setTargetAtTime(0, t, 0.09)
    }
  }
  return { update, stop }
}
