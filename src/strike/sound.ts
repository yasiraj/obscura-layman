/** All game audio. Everything except the radio voices is synthesized here, including the score. */
import type { Cue, Nearby, RadioLine, Sound } from './contract'
import { bytes } from './bytes'
import { makeFoley, type Foley, type GroundCue, type Where } from './raids/foley'
import { makeKiteVoice, makeStreet, type Kit } from './soundscape'
import { clamp } from './util'

const files = Object.fromEntries(
  Object.entries(
    import.meta.glob('./assets/voice/*.m4a', { eager: true, query: '?url', import: 'default' }),
  ).map(([k, v]) => [k.split('/').pop()!.replace('.m4a', ''), v as string]),
)
export const voiceIds = Object.keys(files)

export const voiceFiles = Object.values(files)

export async function voiceBytes(id: string): Promise<ArrayBuffer> {
  const url = files[id]
  if (!url) throw new Error(`no voice for ${id}`)
  return bytes(url)
}

type Mood = Parameters<Sound['music']>[0]
type Place = Parameters<Sound['ambience']>[0]
type Kind = Parameters<Sound['volume']>[0]
type Machine = Parameters<Sound['engine']>[0]

const midi = (n: number) => 440 * 2 ** ((n - 69) / 12)
/** One bar of 4/4 is sixteen steps. Every mood shares the clock and the key, so they can overlap. */
const STEP = 60 / 92 / 4
const BARS: Record<Exclude<Mood, 'none'>, { chords: number[][]; bass: number[] }> = {
  watch: {
    chords: [
      [50, 57, 64, 65],
      [46, 57, 62, 65],
      [43, 58, 62, 69],
      [45, 57, 62, 64],
    ],
    bass: [38, 34, 31, 33],
  },
  hunt: {
    chords: [
      [50, 57, 60, 65],
      [51, 58, 62, 67],
      [48, 55, 63, 67],
      [45, 55, 60, 64],
    ],
    bass: [38, 39, 36, 33],
  },
  strike: {
    chords: [
      [50, 57, 62, 65],
      [50, 56, 62, 68],
      [46, 53, 62, 65],
      [45, 57, 61, 67],
    ],
    bass: [38, 38, 34, 33],
  },
  calm: {
    chords: [
      [53, 60, 64, 69],
      [50, 57, 64, 65],
      [46, 58, 62, 65],
      [48, 55, 62, 67],
    ],
    bass: [41, 38, 34, 36],
  },
}
const MOODS = Object.keys(BARS) as Exclude<Mood, 'none'>[]

/** The complete synthesizer for any context, so the test page can render it offline. */
export function makeSynth(ctx: BaseAudioContext) {
  const rate = ctx.sampleRate
  const gain = (value: number, to?: AudioNode) => {
    const g = ctx.createGain()
    g.gain.value = value
    if (to) g.connect(to)
    return g
  }
  const filter = (type: BiquadFilterType, frequency: number, q: number, to: AudioNode) => {
    const f = ctx.createBiquadFilter()
    f.type = type
    f.frequency.value = frequency
    f.Q.value = q
    f.connect(to)
    return f
  }
  const curve = (amount: number) => {
    const c = new Float32Array(new ArrayBuffer(2049 * 4))
    for (let i = 0; i < 2049; i++) c[i] = Math.tanh(((i - 1024) / 1024) * amount)
    return c
  }

  // Master: glue compressor, fast limiter, then a hard ceiling that can never reach 1.0
  const ceiling = ctx.createWaveShaper()
  ceiling.curve = curve(1.35)
  ceiling.connect(ctx.destination)
  const limiter = ctx.createDynamicsCompressor()
  limiter.threshold.value = -8
  limiter.knee.value = 4
  limiter.ratio.value = 20
  limiter.attack.value = 0.001
  limiter.release.value = 0.12
  limiter.connect(gain(0.92, ceiling))
  const master = gain(0.8, limiter)

  const bus = { voice: gain(1, master), music: gain(0.6, master), effects: gain(0.9, master) }
  const musicDuck = gain(1, bus.music)
  const effectsDuck = gain(1, bus.effects)
  // Close explosions briefly push the engine and ambience down, which reads as loudness.
  const bed = gain(1, effectsDuck)
  // Rapid repeated cues share one compressor, so a burst stays level.
  const hits = ctx.createDynamicsCompressor()
  hits.threshold.value = -16
  hits.ratio.value = 6
  hits.attack.value = 0.003
  hits.release.value = 0.18
  hits.connect(gain(0.8, effectsDuck))

  const noise = (seconds: number, colour: 'white' | 'pink' | 'brown') => {
    const b = ctx.createBuffer(1, Math.floor(seconds * rate), rate)
    const d = b.getChannelData(0)
    let last = 0,
      p0 = 0,
      p1 = 0,
      p2 = 0
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1
      if (colour === 'white') d[i] = w * 0.6
      else if (colour === 'brown') d[i] = (last = (last + 0.02 * w) / 1.02) * 3.4
      else {
        p0 = 0.99765 * p0 + w * 0.099
        p1 = 0.963 * p1 + w * 0.2965
        p2 = 0.57 * p2 + w * 1.0526
        d[i] = (p0 + p1 + p2 + w * 0.1848) * 0.2
      }
    }
    // Blend the ends together so loops never click
    const n = Math.floor(0.05 * rate)
    for (let i = 0; i < n; i++) d[i] = d[i] * (i / n) + d[d.length - n + i] * (1 - i / n)
    return b
  }
  const white = noise(2.3, 'white')
  const pink = noise(5.1, 'pink')
  const brown = noise(6.7, 'brown')
  // Crackle: sparse random pops, denser at the start
  const crackle = ctx.createBuffer(1, Math.floor(1.6 * rate), rate)
  {
    const d = crackle.getChannelData(0)
    for (let n = 0; n < 150; n++) {
      const at = Math.floor(Math.random() ** 1.7 * (d.length - 600))
      const size = 0.25 + Math.random() * 0.75
      const length = 40 + Math.random() * 400
      for (let i = 0; i < length; i++) d[at + i] += (Math.random() * 2 - 1) * size * Math.exp((-5 * i) / length)
    }
  }
  const room = (seconds: number, damp: number) => {
    const b = ctx.createBuffer(2, Math.floor(seconds * rate), rate)
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c)
      let s = 0
      for (let i = 0; i < d.length; i++) {
        const t = i / d.length
        s += (Math.random() * 2 - 1 - s) * (damp * (1 - t) + 0.05)
        d[i] = s * (1 - t) ** 3
      }
    }
    const v = ctx.createConvolver()
    v.buffer = b
    return v
  }
  const hall = room(2.8, 0.5)
  hall.connect(gain(0.8, musicDuck))
  const outdoors = room(2.4, 0.22)
  outdoors.connect(gain(0.9, hits))

  const loop = (buffer: AudioBuffer, to: AudioNode, speed = 1) => {
    const s = ctx.createBufferSource()
    s.buffer = buffer
    s.loop = true
    s.playbackRate.value = speed
    s.connect(to)
    s.start(0, Math.random() * buffer.duration)
    return s
  }
  /** One shaped burst of a buffer. */
  const burst = (
    b: AudioBuffer,
    t: number,
    seconds: number,
    volume: number,
    to: AudioNode,
    attack = 0.002,
    speed = 1,
  ) => {
    const g = gain(0, to)
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(volume, t + attack)
    g.gain.exponentialRampToValueAtTime(0.0004, t + seconds)
    const s = ctx.createBufferSource()
    s.buffer = b
    s.loop = b !== crackle
    s.playbackRate.value = speed
    s.connect(g)
    s.start(t, b === crackle ? 0 : Math.random() * (b.duration - 0.1))
    s.stop(t + seconds + 0.02)
    return s
  }
  /** One shaped tone, optionally sliding to another pitch. */
  const tone = (
    type: OscillatorType,
    f: number,
    t: number,
    seconds: number,
    volume: number,
    to: AudioNode,
    end = f,
    attack = 0.004,
  ) => {
    const g = gain(0, to)
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(volume, t + attack)
    g.gain.exponentialRampToValueAtTime(0.0004, t + seconds)
    const o = ctx.createOscillator()
    o.type = type
    o.frequency.setValueAtTime(f, t)
    if (end !== f) o.frequency.exponentialRampToValueAtTime(end, t + seconds * 0.8)
    o.connect(g)
    o.start(t)
    o.stop(t + seconds + 0.02)
    return o
  }
  /** Flat-topped alarm tone: no decay, short edges. */
  const beep = (type: OscillatorType, f: number, t: number, seconds: number, volume: number, to: AudioNode) => {
    const g = gain(0, to)
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(volume, t + 0.004)
    g.gain.setValueAtTime(volume, t + seconds - 0.008)
    g.gain.linearRampToValueAtTime(0, t + seconds)
    const o = ctx.createOscillator()
    o.type = type
    o.frequency.value = f
    o.connect(g)
    o.start(t)
    o.stop(t + seconds + 0.01)
  }

  const blast = (t: number, to: AudioNode, far: boolean) => {
    const v = 0.85 + Math.random() * 0.3
    if (!far) {
      const top = filter('highpass', 900, 0.5, to)
      burst(white, t, 0.09, 1.1, top, 0.001)
      const body = filter('lowpass', 2600, 0.6, to)
      body.frequency.setValueAtTime(3800, t)
      body.frequency.exponentialRampToValueAtTime(140, t + 1.1)
      burst(brown, t, 1.7, 1.5, body, 0.004, v)
      burst(pink, t, 0.6, 0.8, body, 0.003, v)
      tone('sine', 105 * v, t, 0.5, 1.1, to, 32)
      tone('sine', 47, t + 0.02, 1.6, 0.85, to, 24, 0.02)
      burst(crackle, t + 0.12, 1.5, 0.42, filter('bandpass', 2200, 0.5, to), 0.01, 0.7 + Math.random() * 0.4)
      burst(brown, t + 0.3, 2.6, 0.5, filter('lowpass', 260, 0.4, to), 0.25, 0.6)
      bed.gain.cancelScheduledValues(t)
      bed.gain.setTargetAtTime(0.35, t, 0.01)
      bed.gain.setTargetAtTime(1, t + 0.35, 0.5)
    } else {
      const low = filter('lowpass', 420, 0.5, to)
      low.frequency.setValueAtTime(420, t)
      low.frequency.exponentialRampToValueAtTime(90, t + 2)
      burst(brown, t, 2.9, 1.6, low, 0.06, 0.7 * v)
      tone('sine', 58, t, 1.5, 0.55, to, 27, 0.05)
      burst(crackle, t + 0.35, 1.4, 0.3, filter('lowpass', 700, 0.4, to), 0.02, 0.5)
    }
  }
  const missile = (t: number, to: AudioNode) => {
    tone('square', 170, t, 0.06, 0.25, filter('lowpass', 900, 1, to), 60)
    const f = filter('bandpass', 700, 0.7, to)
    f.frequency.setValueAtTime(500, t)
    f.frequency.exponentialRampToValueAtTime(3400, t + 0.25)
    f.frequency.exponentialRampToValueAtTime(380, t + 1.7)
    burst(white, t + 0.04, 1.8, 1.6, f, 0.03)
    burst(brown, t + 0.04, 1.5, 1.2, filter('lowpass', 500, 0.7, to), 0.02, 1.3)
    tone('sine', 85, t + 0.04, 0.7, 0.5, to, 38)
  }
  const players: Record<Cue, (t: number, to: AudioNode) => void> = {
    click(t, to) {
      tone('sine', 1500, t, 0.045, 0.22, to, 900, 0.001)
      burst(white, t, 0.018, 0.12, filter('highpass', 3000, 0.7, to), 0.001)
    },
    lock(t, to) {
      beep('triangle', 1180, t, 0.055, 0.3, to)
      beep('sine', 2360, t, 0.055, 0.08, to)
    },
    locked(t, to) {
      beep('triangle', 1480, t, 0.09, 0.32, to)
      beep('triangle', 1480, t + 0.13, 0.32, 0.32, to)
      beep('sine', 1110, t + 0.13, 0.32, 0.18, to)
    },
    launch: missile,
    cannon(t, to) {
      const v = 0.9 + Math.random() * 0.2
      burst(white, t, 0.05, 0.9, filter('highpass', 1300, 0.6, to), 0.001)
      burst(pink, t, 0.16, 1.1, filter('lowpass', 1500, 0.8, to), 0.001, v)
      tone('sine', 165 * v, t, 0.14, 1, to, 46, 0.001)
      tone('square', 620 * v, t + 0.006, 0.03, 0.1, filter('bandpass', 1500, 3, to), 300, 0.001)
      burst(brown, t + 0.05, 0.45, 0.35, filter('lowpass', 380, 0.5, to), 0.03)
    },
    blast: (t, to) => blast(t, to, false),
    blastFar: (t, to) => blast(t, to, true),
    jam(t, to) {
      const band = filter('bandpass', 1300, 2.2, to)
      for (let i = 0; i < 12; i++) band.frequency.setValueAtTime(500 + Math.random() * 2600, t + i * 0.085)
      burst(white, t, 1.15, 0.9, band, 0.05)
      tone('sawtooth', 96, t, 1.1, 0.24, filter('lowpass', 1100, 3, to), 71, 0.06)
      tone('square', 47, t, 1, 0.16, filter('lowpass', 500, 1, to), 53, 0.05)
    },
    flare(t, to) {
      for (let i = 0; i < 4; i++) {
        const s = t + i * 0.11
        tone('sine', 210, s, 0.09, 0.55, to, 70, 0.001)
        burst(white, s, 0.55, 0.42, filter('bandpass', 3300 - i * 300, 0.8, to), 0.006)
      }
    },
    evidence(t, to) {
      ;[74, 81, 86].forEach((n, i) => {
        tone('sine', midi(n), t + i * 0.09, 1.1, 0.24, to)
        tone('sine', midi(n) * 2.01, t + i * 0.09, 0.35, 0.06, to)
      })
    },
    fail(t, to) {
      ;[50, 53, 56].forEach((n, i) =>
        tone('sawtooth', midi(n), t + i * 0.02, 2.2, 0.16, filter('lowpass', 700, 0.7, to), midi(n - 1), 0.08),
      )
      tone('sine', midi(26), t, 2.4, 0.7, to, midi(25), 0.03)
    },
    win(t, to) {
      ;[50, 57, 62, 65, 69, 74].forEach((n, i) => {
        tone('triangle', midi(n), t + i * 0.1, 2.6 - i * 0.1, 0.17, to, midi(n), 0.05)
        tone('sine', midi(n + 12), t + i * 0.1, 1.4, 0.05, to)
      })
      tone('sine', midi(38), t, 2.4, 0.4, to, midi(38), 0.05)
    },
    samWarning(t, to) {
      const soft = filter('lowpass', 3600, 0.6, to)
      for (let i = 0; i < 6; i++) beep('square', i % 2 ? 880 : 1245, t + i * 0.085, 0.08, 0.2, soft)
    },
    bombAway(t, to) {
      tone('square', 130, t, 0.07, 0.4, filter('lowpass', 700, 1, to), 50, 0.001)
      burst(white, t, 0.04, 0.5, filter('bandpass', 1700, 1.5, to), 0.001)
      tone('sine', 82, t + 0.01, 0.35, 0.8, to, 36)
      const f = filter('bandpass', 1500, 1.1, to)
      f.frequency.setValueAtTime(1700, t + 0.1)
      f.frequency.exponentialRampToValueAtTime(320, t + 1.3)
      burst(pink, t + 0.08, 1.3, 0.8, f, 0.12)
    },
  }
  /** Balance between cues; interface tones are far quieter than blasts by nature. */
  const trim: Partial<Record<Cue, number>> = {
    click: 2.2,
    lock: 1.7,
    locked: 1.3,
    samWarning: 2.2,
    jam: 2,
    flare: 1.4,
    cannon: 1.25,
  }
  /** Shortest gap between repeats, how long a cue counts as sounding, and its send to the outdoor echo. */
  const rules: Record<Cue, [gap: number, length: number, echo: number]> = {
    click: [0.03, 0.05, 0],
    lock: [0.05, 0.06, 0],
    locked: [0.3, 0.45, 0],
    launch: [0.08, 1.4, 0.35],
    cannon: [0.045, 0.16, 0.22],
    blast: [0.07, 1.4, 0.5],
    blastFar: [0.09, 1.8, 0.4],
    jam: [0.4, 1.1, 0.05],
    flare: [0.2, 0.7, 0.15],
    evidence: [0.3, 1, 0.25],
    fail: [1, 2, 0.3],
    win: [1, 2.5, 0.35],
    samWarning: [0.45, 0.5, 0],
    bombAway: [0.12, 1, 0.1],
  }
  // Kite 6 and the street pass through their own gates, which dip under beeps and speech.
  const clear = [gain(1, bed), gain(1, outdoors)] as const
  const talk = [gain(1, clear[0]), gain(1, clear[1])] as const
  const dip = (gates: readonly GainNode[], low: number, from: number, until: number) => {
    for (const { gain } of gates) {
      gain.cancelScheduledValues(from)
      gain.setTargetAtTime(low, from, 0.012)
      gain.setTargetAtTime(1, until, 0.18)
    }
  }
  const BEEPS = new Set<Cue>(['click', 'lock', 'locked', 'evidence', 'samWarning'])
  const last = {} as Record<Cue, number>
  const ends = {} as Record<Cue, number[]>
  for (const k of Object.keys(rules) as Cue[]) {
    last[k] = -9
    ends[k] = []
  }
  const cue = (name: Cue, volume = 1, pan = 0, at = ctx.currentTime) => {
    const t = Math.max(at, 0) + 0.003
    const [gap, length, echo] = rules[name]
    if (t - last[name] < gap || volume <= 0) return false
    const list = ends[name]
    while (list.length && list[0] < t) list.shift()
    if (list.length >= 6) return false
    last[name] = t
    list.push(t + length)
    // Each overlapping copy is quieter, so ten blasts sum to roughly two.
    const out = gain((clamp(volume, 0, 1.5) * (trim[name] ?? 1)) / Math.sqrt(list.length))
    const p = ctx.createStereoPanner()
    p.pan.value = clamp(pan, -1, 1)
    out.connect(p)
    p.connect(hits)
    if (echo) p.connect(gain(echo, outdoors))
    players[name](t, out)
    if (BEEPS.has(name)) dip(clear, 0.4, t, t + length)
    return true
  }

  /** A slow oscillator on any parameter. */
  const sway = (hz: number, depth: number, to: AudioParam) => {
    const o = ctx.createOscillator()
    o.frequency.value = hz
    const g = ctx.createGain()
    g.gain.value = depth
    o.connect(g)
    g.connect(to)
    o.start()
  }

  // Engines run continuously and are only re-tuned.
  type Tune = (throttle: number, speed: number, t: number) => void
  const machine = {} as Record<Exclude<Machine, 'none' | 'kite'>, { level: GainNode; tune: Tune }>
  const startEngines = () => {
    {
      const level = gain(0, bed)
      const roarFilter = filter('lowpass', 300, 0.6, level)
      const roar = gain(0.5, roarFilter)
      loop(brown, roar)
      const hissFilter = filter('bandpass', 1400, 0.5, level)
      const hiss = gain(0.05, hissFilter)
      loop(pink, hiss)
      const burner = gain(0, filter('lowpass', 170, 1.2, level))
      loop(brown, burner, 0.55)
      const whine = gain(0.02, filter('lowpass', 5200, 0.5, level))
      const a = ctx.createOscillator()
      const b = ctx.createOscillator()
      a.type = 'triangle'
      a.connect(whine)
      b.connect(whine)
      a.start()
      b.start()
      const windFilter = filter('bandpass', 700, 0.5, level)
      const wind = gain(0, windFilter)
      loop(white, wind)
      machine.jet = {
        level,
        tune(throttle, speed, t) {
          const s = clamp(speed / 320)
          roarFilter.frequency.setTargetAtTime(190 + throttle * throttle * 1150, t, 0.25)
          roar.gain.setTargetAtTime(0.35 + throttle * 0.5, t, 0.2)
          hissFilter.frequency.setTargetAtTime(900 + throttle * 1500, t, 0.3)
          hiss.gain.setTargetAtTime(0.06 + throttle * 0.26, t, 0.25)
          burner.gain.setTargetAtTime(clamp((throttle - 0.85) / 0.12) * 1.5, t, 0.15)
          whine.gain.setTargetAtTime(0.022 + throttle * 0.016, t, 0.4)
          a.frequency.setTargetAtTime(780 + throttle * 1350, t, 0.5)
          b.frequency.setTargetAtTime(1175 + throttle * 2040, t, 0.5)
          windFilter.frequency.setTargetAtTime(450 + s * 1700, t, 0.3)
          wind.gain.setTargetAtTime(s * s * 0.5, t, 0.3)
        },
      }
    }
    {
      const level = gain(0, bed)
      const tone_ = filter('lowpass', 420, 1.4, level)
      const beat = gain(0.5, tone_)
      const oscillators = [1, 1.012, 2.003, 3.01].map((m, i) => {
        const o = ctx.createOscillator()
        o.type = i < 2 ? 'sawtooth' : 'triangle'
        o.connect(gain([0.3, 0.26, 0.16, 0.07][i], beat))
        o.start()
        return [o, m] as const
      })
      const lfo = ctx.createOscillator()
      lfo.frequency.value = 11
      const depth = gain(0.13)
      lfo.connect(depth)
      depth.connect(beat.gain)
      lfo.start()
      const airFilter = filter('bandpass', 620, 0.5, level)
      const air = gain(0.08, airFilter)
      loop(pink, air)
      machine.drone = {
        level,
        tune(throttle, speed, t) {
          for (const [o, m] of oscillators) o.frequency.setTargetAtTime((58 + throttle * 34) * m, t, 0.4)
          lfo.frequency.setTargetAtTime(8 + throttle * 7, t, 0.5)
          tone_.frequency.setTargetAtTime(260 + throttle * 420, t, 0.4)
          air.gain.setTargetAtTime(0.07 + clamp(speed / 90) * 0.22, t, 0.4)
        },
      }
    }
  }
  startEngines()

  // Kite 6 and the street are built on first use, so the other flights pay nothing for them.
  const kit: Kit = { ctx, gain, filter, loop, sway, white, pink, brown }
  let kite: ReturnType<typeof makeKiteVoice> | null = null
  let street: ReturnType<typeof makeStreet> | null = null

  const LEVEL = { jet: 0.42, drone: 0.3, kite: 0.49 }
  const engineState = { kind: 'none' as Machine, onboard: false, throttle: -1, speed: -1, at: -1 }
  const engine = (kind: Machine, throttle: number, speed: number, t = ctx.currentTime, onboard = false) => {
    const e = engineState
    if (kind === 'kite') kite ??= makeKiteVoice(kit, ...talk)
    const moved = kind === 'kite' && onboard !== e.onboard
    if (kind !== e.kind || moved) {
      const swap = kind === 'kite' || e.kind === 'kite'
      for (const [k, level] of [
        ['jet', machine.jet.level],
        ['drone', machine.drone.level],
        ['kite', kite?.level],
      ] as const)
        // To and from Kite 6 the newcomer rises faster than the other fades, so the change has no hole in it.
        level?.gain.setTargetAtTime(k === kind ? LEVEL[k] : 0, t, k === kind && swap ? 0.16 : 0.35)
      e.kind = kind
      e.onboard = onboard
      // Whatever was last heard, the new voice or view has to be tuned now.
      e.at = e.throttle = -1
    }
    // Called every frame, but the parameters only need about 15 updates a second.
    if (
      kind === 'none' ||
      t - e.at < 0.065 ||
      (Math.abs(throttle - e.throttle) < 0.004 && Math.abs(speed - e.speed) < 0.5)
    )
      return
    e.at = t
    e.throttle = throttle
    e.speed = speed
    if (kind === 'kite') kite!.tune(clamp(throttle), Math.max(0, speed), t, onboard)
    else machine[kind].tune(clamp(throttle), Math.max(0, speed), t)
  }
  /** Street, water and night around a low camera. Silent again shortly after the last call. */
  const nearby = (scene: Nearby | null, t = ctx.currentTime) => {
    if (!scene) return street?.stop(t)
    street ??= makeStreet(kit, ...talk)
    const close = street.update(scene, t)
    if (engineState.kind === 'kite') kite!.near(close, t)
    const dark = clamp(scene.night ?? 0)
    if (dark !== night) {
      night = dark
      murmur.gain.setTargetAtTime(1 - 0.65 * night, t, 0.8)
    }
  }

  // Ambience beds with a few slow oscillators so they never sit still.
  const place = {} as Record<Exclude<Place, 'none'>, GainNode>
  /** The voices of the city, which mostly go home at night. */
  const murmur = gain(1)
  let night = 0
  {
    const city = (place.city = gain(0, bed))
    loop(brown, gain(0.5, filter('lowpass', 240, 0.5, city)))
    murmur.connect(city)
    const crowd = gain(0.17, filter('bandpass', 520, 1.1, murmur))
    loop(pink, crowd)
    sway(0.31, 0.05, crowd.gain)
    sway(1.7, 0.03, crowd.gain)
    const crowd2 = gain(0.08, filter('bandpass', 1350, 1.6, murmur))
    loop(pink, crowd2, 1.3)
    sway(0.47, 0.035, crowd2.gain)
    sway(2.6, 0.02, crowd2.gain)

    const sea = (place.sea = gain(0, bed))
    const swell = gain(0.6, filter('lowpass', 480, 0.4, sea))
    loop(brown, swell)
    sway(0.11, 0.28, swell.gain)
    const foamFilter = filter('bandpass', 1900, 0.4, sea)
    const foam = gain(0.11, foamFilter)
    loop(pink, foam)
    sway(0.11, 0.07, foam.gain)
    sway(0.173, 0.04, foam.gain)
    sway(0.07, 600, foamFilter.frequency)

    const storm = (place.storm = gain(0, bed))
    loop(white, gain(0.15, filter('highpass', 2600, 0.4, storm)))
    loop(pink, gain(0.2, filter('bandpass', 900, 0.4, storm)))
    for (const [f, hz, amount] of [
      [330, 0.13, 110],
      [610, 0.21, 190],
    ]) {
      const howl = filter('bandpass', f, 7, storm)
      const g = gain(0.42, howl)
      loop(pink, g)
      sway(hz, amount, howl.frequency)
      sway(hz * 1.7, 0.22, g.gain)
    }
    loop(brown, gain(0.55, filter('lowpass', 210, 0.5, storm)))
  }
  let nowPlace: Place = 'none'
  let nextSpot = 1
  const ambience = (kind: Place, t = ctx.currentTime) => {
    // A new sky or a new flight: the street says again whether it is night.
    night = 0
    murmur.gain.setTargetAtTime(1, t, 0.8)
    if (kind === nowPlace) return
    nowPlace = kind
    if (kind === 'none') street?.stop(t)
    for (const k of ['city', 'sea', 'storm'] as const)
      place[k].gain.setTargetAtTime(k === kind ? 0.42 : 0, t, 0.8)
    nextSpot = t + 1
  }
  /** Distant events: horns and a harbour bell, gulls, thunder. */
  const spot = (t: number) => {
    if (nowPlace === 'none') return 1
    const p = ctx.createStereoPanner()
    p.pan.value = Math.random() * 1.4 - 0.7
    p.connect(place[nowPlace])
    p.connect(gain(0.5, outdoors))
    if (nowPlace === 'city') {
      const roll = Math.random()
      // A horn every few minutes, far off; now and then a harbour bell; mostly nothing at all.
      if (roll < 0.1 && night < 0.5) {
        const f = 300 + Math.random() * 120
        const far = filter('lowpass', 620, 0.6, p)
        tone('sawtooth', f, t, 0.5, 0.06, far, f, 0.05)
        tone('sawtooth', f * 1.26, t, 0.5, 0.045, far, f * 1.26, 0.05)
      } else if (roll < 0.35)
        [523, 1251, 2093].forEach((f, i) => tone('sine', f, t, 2.2 - i * 0.6, 0.06 / (i + 1), p))
      return 7 + Math.random() * 12
    }
    if (nowPlace === 'sea') {
      const f = 900 + Math.random() * 350
      for (let i = 0; i < 2 + Math.random() * 3; i++)
        tone('triangle', f * 1.5, t + i * 0.3, 0.26, 0.1, filter('bandpass', 1700, 1.2, p), f, 0.05)
      return 4 + Math.random() * 7
    }
    const near = Math.random()
    const f = filter('lowpass', 200, 0.5, p)
    f.frequency.setValueAtTime(260 + near * 900, t)
    f.frequency.exponentialRampToValueAtTime(75, t + 3.2)
    if (near > 0.6) burst(crackle, t, 0.7, 1.1, filter('lowpass', 2600, 0.5, p), 0.002, 1.2)
    burst(brown, t + 0.05, 4.6, 3.2, f, 0.12, 0.6 + near * 0.3)
    burst(brown, t + 0.9, 3.4, 1.8, f, 0.5, 0.5)
    return 5 + Math.random() * 9
  }

  // Score. A shared bar clock drives four parts; only audible moods are scheduled.
  const part = {} as Record<Exclude<Mood, 'none'>, { out: GainNode; wet: GainNode }>
  for (const m of MOODS) {
    const out = gain(0, musicDuck)
    part[m] = { out, wet: gain(0.55, hall) }
    out.connect(part[m].wet)
  }
  let mood: Mood = 'none'
  const until = { watch: -1, hunt: -1, strike: -1, calm: -1 }
  const music = (next: Mood, t = ctx.currentTime) => {
    if (next === mood) return
    if (mood !== 'none') until[mood] = t + 5
    mood = next
    for (const m of MOODS) part[m].out.gain.setTargetAtTime(m === next ? 1 : 0, t, m === next ? 0.9 : 1.3)
  }
  const pad = (
    notes: number[],
    t: number,
    seconds: number,
    volume: number,
    cut: number,
    to: AudioNode,
    type: OscillatorType = 'sawtooth',
  ) => {
    const g = gain(0, to)
    g.gain.setValueAtTime(0, t)
    g.gain.linearRampToValueAtTime(volume, t + seconds * 0.35)
    g.gain.setValueAtTime(volume, t + seconds * 0.75)
    g.gain.linearRampToValueAtTime(0, t + seconds * 1.3)
    const f = filter('lowpass', cut, 0.7, g)
    f.frequency.setValueAtTime(cut * 0.55, t)
    f.frequency.linearRampToValueAtTime(cut, t + seconds * 0.6)
    f.frequency.linearRampToValueAtTime(cut * 0.5, t + seconds * 1.3)
    for (const n of notes)
      for (const cents of [-7, 6]) {
        const o = ctx.createOscillator()
        o.type = type
        o.frequency.value = midi(n)
        o.detune.value = cents
        o.connect(f)
        o.start(t)
        o.stop(t + seconds * 1.3 + 0.05)
      }
  }
  const kick = (t: number, v: number, to: AudioNode) => {
    tone('sine', 118, t, 0.34, v, to, 40, 0.002)
    burst(white, t, 0.012, v * 0.2, filter('lowpass', 2500, 0.7, to), 0.001)
  }
  const drum = (t: number, f: number, v: number, to: AudioNode) => {
    tone('sine', f, t, 0.3, v, to, f * 0.55, 0.002)
    burst(pink, t, 0.12, v * 0.6, filter('bandpass', f * 5, 0.8, to), 0.001)
  }
  const tick = (t: number, v: number, to: AudioNode) =>
    burst(white, t, 0.035, v, filter('highpass', 6800, 0.7, to), 0.001)
  const bassNote = (n: number, t: number, seconds: number, v: number, cut: number, to: AudioNode) => {
    const f = filter('lowpass', cut, 3, to)
    f.frequency.setValueAtTime(cut, t)
    f.frequency.exponentialRampToValueAtTime(110, t + seconds)
    tone('sawtooth', midi(n), t, seconds, v, f)
    tone('sine', midi(n), t, seconds, v * 0.7, to)
  }
  const pluck = (n: number, t: number, v: number, to: AudioNode) => {
    tone('triangle', midi(n), t, 1.3, v, to, midi(n), 0.006)
    tone('sine', midi(n) * 3.005, t, 0.22, v * 0.22, to)
  }
  // Rests are 0; other numbers pick chord notes, counted up through octaves.
  const TUNE = {
    watch: [3, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 4, 0, 0, 0, 0, 0, 0, 0, 6, 0, 0, 0, 0, 3, 0, 0, 0, 0, 0, 0, 0],
    hunt: [2, 0, 3, 0, 4, 0, 3, 0, 2, 0, 5, 0, 4, 0, 3, 0, 2, 0, 3, 0, 4, 0, 6, 0, 5, 0, 4, 0, 3, 0, 1, 0],
    calm: [4, 0, 0, 0, 0, 0, 6, 0, 7, 0, 0, 0, 0, 0, 5, 0, 0, 0, 0, 0, 6, 0, 0, 0, 4, 0, 0, 0, 3, 0, 0, 0],
  }
  const chordNote = (chord: number[], i: number) => chord[(i - 1) % 4] + 12 * Math.floor((i - 1) / 4)
  const STRIKE_BASS = [1, 0, 1, 1, 0, 1, 1, 0, 1, 0, 1, 1, 0, 1, 2, 3]
  const play = (m: Exclude<Mood, 'none'>, step: number, t: number) => {
    const to = part[m].out
    const s16 = step % 16
    const bar = Math.floor(step / 16)
    const { chords, bass } = BARS[m]
    const at = Math.floor(bar / 2) % 4
    const chord = chords[at]
    const root = bass[at]
    const s32 = step % 32
    const long = STEP * 32
    if (m === 'watch') {
      if (s32 === 0) {
        pad(chord, t, long, 0.045, 900, to)
        pad([root], t, long, 0.12, 260, to)
      }
      if (TUNE.watch[s32]) pluck(chordNote(chord, TUNE.watch[s32]) + 12, t, 0.1, to)
      if (s16 === 0) kick(t, 0.26, to)
      if (s16 === 3) kick(t, 0.13, to)
      if (s16 % 8 === 4) tick(t, 0.05, to)
    } else if (m === 'hunt') {
      if (s32 === 0) pad(chord, t, long, 0.045, 1200, to)
      if (s16 % 2 === 0)
        bassNote(
          root + (s16 === 14 ? 12 : 0),
          t,
          0.24,
          s16 % 8 === 0 ? 0.3 : 0.2,
          520 + 160 * Math.sin(step / 19),
          to,
        )
      if (TUNE.hunt[s32]) pluck(chordNote(chord, TUNE.hunt[s32]) + 12, t, 0.055, to)
      if (s16 % 8 === 0) kick(t, 0.5, to)
      if (s16 % 4 === 2) tick(t, 0.13, to)
      if (s16 % 2 === 1) tick(t, 0.045, to)
      if (s16 === 12) drum(t, 190, 0.2, to)
    } else if (m === 'strike') {
      if (s32 === 0) pad(chord, t, long, 0.05, 1700, to)
      const b = STRIKE_BASS[s16]
      if (b)
        bassNote(
          root + [0, 0, 3, 5][b],
          t,
          0.17,
          s16 % 4 === 0 ? 0.34 : 0.24,
          850 + 300 * Math.sin(step / 23),
          to,
        )
      if (s16 % 4 === 0) kick(t, 0.62, to)
      if (s16 === 4 || s16 === 12) {
        drum(t, 205, 0.42, to)
        burst(white, t, 0.14, 0.2, filter('bandpass', 2300, 0.6, to), 0.001)
      }
      if (bar % 4 === 3 && s16 >= 10) drum(t, 230 - s16 * 8, 0.36, to)
      tick(t, s16 % 4 === 2 ? 0.15 : 0.06, to)
      // Low stabs on the off beat
      if (s32 === 0 || s32 === 6 || s32 === 22) {
        const f = filter('lowpass', 1500, 1.2, to)
        for (const n of chord.slice(1)) tone('sawtooth', midi(n), t, 0.42, 0.075, f, midi(n), 0.012)
      }
    } else {
      if (s32 === 0) {
        pad(chord, t, long, 0.05, 780, to, 'triangle')
        pad(chord.slice(1), t, long, 0.022, 1100, to)
        pad([root], t, long, 0.1, 220, to)
      }
      if (TUNE.calm[s32]) pluck(chordNote(chord, TUNE.calm[s32]), t, 0.13, to)
    }
  }
  let clock = 0
  let nextStep = 0
  /** Books everything due before `to`. */
  const schedule = (from: number, to: number) => {
    if (clock < from - 0.2) clock = from + 0.02
    while (clock < to) {
      for (const m of MOODS) if (m === mood || until[m] > clock) play(m, nextStep, clock)
      nextStep++
      clock += STEP
    }
    if (nextSpot < to) nextSpot = Math.max(nextSpot, from) + spot(Math.max(nextSpot, from))
  }

  /** Speech: squelch in, hiss under the words, squelch out. Wait for `source` to end. */
  const speak = (words: AudioBuffer | null, seconds: number, t = ctx.currentTime, hiss = 0.05) => {
    const start = t + 0.02
    const end = start + 0.14 + seconds
    // Everything of one line passes this gate, so cutting it off also silences the squelch still to come.
    const gate = gain(1, bus.voice)
    const band = filter('bandpass', 1800, 0.7, gate)
    burst(white, start, 0.075, 0.42, band, 0.002)
    tone('square', 420, start, 0.02, 0.05, band, 250, 0.001)
    const bedGain = gain(0, band)
    bedGain.gain.setValueAtTime(0, start)
    bedGain.gain.linearRampToValueAtTime(hiss, start + 0.05)
    bedGain.gain.setValueAtTime(hiss, end)
    bedGain.gain.linearRampToValueAtTime(0, end + 0.03)
    const static_ = ctx.createBufferSource()
    static_.buffer = white
    static_.loop = true
    static_.connect(bedGain)
    static_.start(start)
    static_.stop(end + 0.16)
    let s: AudioBufferSourceNode | null = null
    if (words) {
      s = ctx.createBufferSource()
      s.buffer = words
      s.connect(gain(1.25, gate))
      s.start(start + 0.1)
    }
    burst(white, end, 0.1, 0.5, band, 0.002)
    for (const [g, low] of [
      [musicDuck.gain, 0.32],
      [effectsDuck.gain, 0.55],
    ] as const) {
      g.cancelScheduledValues(start)
      g.setTargetAtTime(low, start, 0.06)
      g.setTargetAtTime(1, end + 0.05, 0.35)
    }
    dip(talk, 0.6, start, end + 0.05)
    const stop = () => {
      const now = ctx.currentTime
      gate.gain.setTargetAtTime(0, now, 0.012)
      static_.stop(now + 0.08)
      s?.stop(now + 0.08)
      for (const g of [musicDuck.gain, effectsDuck.gain]) {
        g.cancelScheduledValues(now)
        g.setTargetAtTime(1, now, 0.35)
      }
      dip(talk, 1, now, now)
    }
    return { source: static_, stop }
  }
  /** Someone in the room: no radio, just a voice with a place and the walls around it. */
  const near = (words: AudioBuffer, w: Nearness, t = ctx.currentTime) => {
    const gate = gain(1, bus.voice)
    const pan = ctx.createStereoPanner()
    pan.pan.value = clamp(w.pan, -1, 1)
    pan.connect(gate)
    const cut = filter('lowpass', 15000 * (1 - w.dull) ** 2 + 700, 0.4, pan)
    cut.connect(gain(0.16 + w.dull * 0.2, ground().room))
    const s = ctx.createBufferSource()
    s.buffer = words
    s.connect(gain(1.2 * w.volume, cut))
    s.start(t + 0.01)
    const end = t + words.duration
    const deep = 1 - 0.45 * clamp(w.volume)
    musicDuck.gain.cancelScheduledValues(t)
    musicDuck.gain.setTargetAtTime(deep, t, 0.06)
    musicDuck.gain.setTargetAtTime(1, end, 0.35)
    const stop = () => {
      gate.gain.setTargetAtTime(0, ctx.currentTime, 0.02)
      s.stop(ctx.currentTime + 0.12)
    }
    return { source: s, stop }
  }
  let feet: Foley | null = null
  const ground = () =>
    (feet ??= makeFoley({
      ctx,
      gain,
      filter,
      loop,
      burst,
      tone,
      white,
      pink,
      brown,
      crackle,
      hits,
      open: outdoors,
      bed,
    }))
  const levels = { master: 0.8, voice: 1, music: 0.6, effects: 0.9 }
  const volume = (kind: Kind, value: number, t = ctx.currentTime) =>
    (kind === 'master' ? master : bus[kind]).gain.setTargetAtTime(levels[kind] * clamp(value) ** 1.5, t, 0.03)
  return { cue, engine, nearby, ambience, music, schedule, speak, near, ground, volume }
}
export type Nearness = { volume: number; pan: number; dull: number }

export type StrikeSound = Omit<Sound, 'say'> & {
  /** Fires when a queued line really starts, so its caption can match the voice. */
  onSpeak: ((line: RadioLine, seconds: number) => void) | null
  /** Decode the next call while the camera is moving to its first shot. */
  prepare?(line: RadioLine): void
  /** Withdraw instructions waiting for airtime when the task has already changed. */
  discardPending?(...ids: string[]): void
  say(line: RadioLine, dry?: boolean): Promise<void>
  /** True while anyone has the air or is waiting for it. */
  busy(): boolean
  /** Speech in the room, at once and over whatever else is being said. */
  near(line: RadioLine, at: Nearness): void
  ground(name: GroundCue, at: Where): void
  /** Room tone, wind and rain on foot; null ends them. */
  place(weather: string | null, snow?: boolean): void
  feel(inside: number, gust: number): void
  /** Freezes every sound, speech included, while the game is paused. */
  pause(on: boolean): void
  /** Drops queued and current speech; its promises resolve at once. */
  hush(): void
}

/** Warnings that cannot wait for the line being spoken. */
const URGENT = new Set(['missile', 'pullUp'])

export function makeSound(): StrikeSound {
  let ctx: AudioContext | null = null
  let synth: ReturnType<typeof makeSynth> | null = null
  let timer = 0
  let paused = false
  let gone = false
  const wants = {
    place: 'none' as Place,
    mood: 'none' as Mood,
    levels: { master: 1, voice: 1, music: 1, effects: 1 } as Record<Kind, number>,
  }
  const cache = new Map<string, Promise<AudioBuffer | null>>()
  const load = (id: string) => {
    let p = cache.get(id)
    if (!p) {
      const c = ctx!
      p = voiceBytes(id)
        .then((b) => c.decodeAudioData(b))
        .catch(() => null)
      cache.set(id, p)
      // Offline playback is normal. A transient read failure should not mute a later retry.
      void p.then((words) => {
        if (!words && cache.get(id) === p) cache.delete(id)
      })
      if (cache.size > 24) cache.delete(cache.keys().next().value!)
    }
    return p
  }
  type Job = {
    line: RadioLine
    dry?: boolean
    done: Promise<void>
    finish(): void
    held?: boolean
    again?: boolean
  }
  const queue: Job[] = []
  const close = new Map<string, () => void>()
  let spoken = 0
  let silenced = 0
  let current: Job | null = null
  let stopCurrent: (() => void) | null = null

  /** Waits for the audio clock, or for wall time when the browser has no running audio. */
  const wait = (seconds: number, speech: { source: AudioBufferSourceNode; stop(): void } | null) =>
    new Promise<void>((resolve) => {
      let left = seconds
      let ended = false
      const id = window.setInterval(() => {
        if (!paused) left -= 0.1
        if (left <= (speech ? -1.5 : 0)) end()
      }, 100)
      const end = () => {
        if (ended) return
        ended = true
        clearInterval(id)
        stopCurrent = null
        resolve()
      }
      if (speech) speech.source.onended = end
      stopCurrent = () => {
        speech?.stop()
        end()
      }
    })
  const pump = async () => {
    if (current || gone || paused) return
    const job = queue.shift()
    if (!job) return
    current = job
    let seconds = 0.9 + job.line.text.length * 0.058
    const words = ctx ? await load(job.line.id) : null
    // The file can finish decoding while the audio context is suspended.
    // Leave the job intact for resume, including its caption and completion promise.
    if (current === job && paused) {
      current = null
      queue.unshift(job)
      return
    }
    // hush() may have ended this job while its file was decoding
    if (current === job) {
      if (words) seconds = words.duration
      const speech =
        synth && ctx?.state === 'running'
          ? job.dry && words
            ? synth.near(words, { volume: 0.86, pan: 0, dull: 0 })
            : synth.speak(words, seconds)
          : null
      api.onSpeak?.(job.line, seconds)
      if (queue[0] && ctx) void load(queue[0].line.id)
      await wait(seconds + 0.35, speech)
      if (!job.held) job.finish()
      if (current === job) current = null
    }
    void pump()
  }
  const wake = () => {
    if (ctx && !paused && !gone && ctx.state !== 'running') void ctx.resume().catch(() => {})
  }
  const api: StrikeSound = {
    onSpeak: null,
    start() {
      if (gone) return
      if (!ctx) {
        try {
          ctx = new AudioContext({ latencyHint: 'interactive' })
        } catch {
          return
        }
        const c = ctx
        const s = (synth = makeSynth(c))
        for (const k of Object.keys(wants.levels) as Kind[]) s.volume(k, wants.levels[k])
        s.ambience(wants.place)
        s.music(wants.mood)
        // Hidden tabs throttle timers to about a second, so book further ahead there.
        const book = () =>
          c.state === 'running' && s.schedule(c.currentTime, c.currentTime + (document.hidden ? 1.6 : 0.35))
        timer = window.setInterval(book, 100)
        document.addEventListener('visibilitychange', book)
        document.addEventListener('visibilitychange', wake)
        // Safari leaves the audio interrupted after a call or a sleep until the page asks again.
        for (const e of ['pointerdown', 'keydown']) document.addEventListener(e, wake)
        dropBook = () => document.removeEventListener('visibilitychange', book)
      }
      wake()
    },
    cue(name, volume, pan) {
      if (ctx?.state === 'running') synth!.cue(name, volume, pan)
    },
    prepare(line) {
      if (ctx && !gone) void load(line.id)
    },
    discardPending(...ids) {
      for (let i = queue.length - 1; i >= 0; i--)
        if (ids.includes(queue[i].line.id)) queue.splice(i, 1)[0].finish()
      // A line requested just before the objective changed may still be decoding.
      // Never cut the one already on air.
      if (current && !stopCurrent && ids.includes(current.line.id)) {
        current.finish()
        current = null
        void pump()
      }
    },
    say(line, dry) {
      if (gone) return Promise.resolve()
      const same = current?.line.id === line.id ? current : queue.find((j) => j.line.id === line.id)
      if (same) return same.done
      let finish = () => {}
      const done = new Promise<void>((r) => (finish = r))
      const job: Job = { line, dry, done, finish }
      // Cockpit warnings go first; everything else keeps its order.
      if (line.who === 'Warning') queue.unshift(job)
      else queue.push(job)
      // A missile will not wait for a briefing: break in, then say the interrupted line once more.
      const cut = current
      if (URGENT.has(line.id) && cut && cut.line.who !== 'Warning') {
        if (!cut.again) queue.splice(1, 0, { ...cut, again: true })
        cut.held = !cut.again
        if (cut.again) cut.finish()
        current = null
        stopCurrent?.()
      }
      void pump()
      return done
    },
    busy: () => !!current || queue.length > 0,
    near(line, at) {
      if (gone) return
      const turn = ++spoken
      close.get(line.who)?.()
      close.delete(line.who)
      if (!ctx) return api.onSpeak?.(line, 0.9 + line.text.length * 0.058)
      void load(line.id).then((words) => {
        // Restarting or quitting silences what was still being read from disk.
        if (gone || paused || turn < silenced) return
        api.onSpeak?.(line, words?.duration ?? 0.9 + line.text.length * 0.058)
        if (!words || ctx?.state !== 'running') return
        const s = synth!.near(words, at)
        close.set(line.who, s.stop)
        s.source.onended = () => close.get(line.who) === s.stop && close.delete(line.who)
      })
    },
    ground(name, at) {
      if (ctx?.state === 'running') synth!.ground().cue(name, at)
    },
    place(weather, snow) {
      if (!synth) return
      if (weather) synth.ground().start(weather, !!snow)
      else synth.ground().stop()
    },
    feel(inside, gust) {
      if (ctx?.state === 'running') synth!.ground().feel(inside, gust)
    },
    engine(kind, throttle, speed, onboard) {
      // Silence is taken at any time: quitting from the pause menu asks while the context is still resuming.
      if (ctx?.state === 'running' || kind === 'none')
        synth?.engine(kind, throttle, speed, ctx!.currentTime, onboard)
    },
    nearby(scene) {
      if (ctx?.state === 'running' || !scene) synth?.nearby(scene)
    },
    ambience(kind) {
      wants.place = kind
      synth?.ambience(kind)
    },
    music(mood) {
      wants.mood = mood
      synth?.music(mood)
    },
    volume(kind, value) {
      wants.levels[kind] = value
      synth?.volume(kind, value)
    },
    pause(on) {
      paused = on
      if (on) void ctx?.suspend().catch(() => {})
      else if (ctx && ctx.state !== 'running' && !gone)
        void ctx
          .resume()
          .catch(() => {})
          .then(pump)
      else void pump()
    },
    hush() {
      silenced = ++spoken
      for (const stop of close.values()) stop()
      close.clear()
      for (const j of queue.splice(0)) j.finish()
      const job = current
      current = null
      if (stopCurrent) stopCurrent()
      job?.finish()
    },
    dispose() {
      gone = true
      api.hush()
      clearInterval(timer)
      dropBook()
      for (const e of ['visibilitychange', 'pointerdown', 'keydown']) document.removeEventListener(e, wake)
      void ctx?.close().catch(() => {})
      ctx = synth = null
      cache.clear()
    },
  }
  let dropBook = () => {}
  return api
}
