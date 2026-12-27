/** What a soldier hears up close. Shots, steps, doors and gear, made from noise and tones like the rest of the game. */
import type { Cue as Foot, Round } from './simulation'

export type GroundCue = Foot | 'shot' | 'far' | 'glass' | 'impact' | 'snap'
export type Where = {
  volume: number
  /** -1 left .. 1 right */
  pan: number
  /** 0 beside you .. 1 behind walls */
  dull: number
  inside: boolean
  weapon?: Round
  floor?: 'hard' | 'soft' | 'wood' | 'wet'
}
export type Bench = {
  ctx: BaseAudioContext
  gain(value: number, to?: AudioNode): GainNode
  filter(type: BiquadFilterType, frequency: number, q: number, to: AudioNode): BiquadFilterNode
  loop(buffer: AudioBuffer, to: AudioNode, speed?: number): AudioBufferSourceNode
  burst(
    b: AudioBuffer,
    t: number,
    seconds: number,
    volume: number,
    to: AudioNode,
    attack?: number,
    speed?: number,
  ): unknown
  tone(
    type: OscillatorType,
    f: number,
    t: number,
    seconds: number,
    volume: number,
    to: AudioNode,
    end?: number,
    attack?: number,
  ): unknown
  white: AudioBuffer
  pink: AudioBuffer
  brown: AudioBuffer
  crackle: AudioBuffer
  /** Close sounds, and two spaces to send them to */
  hits: AudioNode
  open: AudioNode
  /** Room tone and weather sit under this */
  bed: AudioNode
}

export function makeFoley(k: Bench) {
  const { ctx, gain, filter, burst, tone, white, pink, brown, crackle } = k
  // A small hard room: early slaps, then a short tail. Shots indoors live or die by this.
  const room = ctx.createConvolver()
  {
    const rate = ctx.sampleRate
    const b = ctx.createBuffer(2, Math.floor(0.95 * rate), rate)
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c)
      let low = 0
      for (let i = 0; i < d.length; i++) {
        const t = i / rate
        low += (Math.random() * 2 - 1 - low) * (0.75 - 0.55 * Math.min(1, t * 2))
        d[i] = low * Math.exp(-t * 6.4) * 0.55
      }
      for (const [ms, v] of [
        [7, 0.7],
        [13, 0.55],
        [21, 0.5],
        [34, 0.36],
        [49, 0.27],
        [71, 0.2],
      ])
        d[Math.floor(((ms + c * 1.7) / 1000) * rate)] += v * (c ? -1 : 1)
    }
    room.buffer = b
  }
  room.connect(gain(0.62, k.hits))
  const vary = (v: number) => 1 - v + Math.random() * v * 2

  /** One route from a place in the world to the ears. */
  function way(w: Where, wet: number) {
    const pan = ctx.createStereoPanner()
    pan.pan.value = Math.max(-1, Math.min(1, w.pan))
    pan.connect(k.hits)
    const send = gain(wet, w.inside ? room : k.open)
    const out = gain(w.volume)
    const cut = filter('lowpass', 19000 * (1 - w.dull) ** 2.4 + 420, 0.4, pan)
    cut.connect(send)
    out.connect(cut)
    return out
  }
  function shot(t: number, w: Where) {
    const quiet = w.weapon === 'compact'
    const small = w.weapon === 'sidearm'
    const to = way(w, quiet ? 0.32 : w.inside ? 0.8 : 0.55)
    const v = vary(0.07)
    if (quiet) {
      burst(white, t, 0.034, 0.65, filter('bandpass', 2600 * v, 0.6, to), 0.001)
      burst(pink, t, 0.1, 0.9, filter('lowpass', 900, 0.7, to), 0.001, v)
      tone('sine', 190 * v, t, 0.06, 0.45, to, 70, 0.001)
    } else {
      // The crack, the chest thump, and the pressure rolling off
      burst(white, t, 0.022, 1.5, filter('highpass', small ? 1700 : 1250, 0.5, to), 0.0006)
      burst(white, t, small ? 0.1 : 0.15, 1.15, filter('bandpass', (small ? 1500 : 1050) * v, 0.45, to), 0.001)
      const body = filter('lowpass', small ? 900 : 650, 0.7, to)
      burst(brown, t, small ? 0.17 : 0.27, 2.2, body, 0.001, 1.6 * v)
      tone('sine', (small ? 175 : 132) * v, t, small ? 0.1 : 0.16, 1, to, small ? 62 : 41, 0.001)
      if (!w.inside) burst(pink, t + 0.07, 0.75, 0.24, filter('lowpass', 1300, 0.4, to), 0.05, 0.8)
    }
    // The action cycling
    if (w.dull < 0.2) {
      burst(white, t + 0.026, 0.02, 0.17, filter('bandpass', 4300, 2.6, to), 0.001)
      burst(white, t + 0.055, 0.024, 0.13, filter('bandpass', 3100, 3, to), 0.001)
      if (Math.random() < 0.7) {
        const at = t + 0.32 + Math.random() * 0.2
        for (let i = 0; i < 3; i++)
          tone(
            'sine',
            (5100 + Math.random() * 900) * (1 - i * 0.04),
            at + i * (0.075 - i * 0.012),
            0.05,
            0.028 / (i + 1),
            to,
          )
      }
    }
  }
  const click = (t: number, to: AudioNode, f: number, v: number, long = 0.02) => {
    burst(white, t, long, v, filter('bandpass', f * vary(0.05), 3.2, to), 0.0008)
    tone('triangle', f * 0.41, t, long * 1.4, v * 0.2, to, f * 0.3, 0.0008)
  }
  const cloth = (t: number, to: AudioNode, v: number, long = 0.18) =>
    burst(pink, t, long, v, filter('bandpass', 1500 * vary(0.2), 0.7, to), long * 0.4, vary(0.2))

  const cues: Record<Exclude<GroundCue, 'shot' | 'far'>, (t: number, to: AudioNode, w: Where) => void> = {
    foot(t, to, w) {
      const v = vary(0.12)
      const hard = w.floor === 'hard' || w.floor === 'wood' || !w.floor
      burst(
        brown,
        t,
        0.075,
        hard ? 1 : 0.8,
        filter('lowpass', w.floor === 'wood' ? 380 : 260 * v, 0.9, to),
        0.002,
        v,
      )
      burst(
        pink,
        t + 0.004,
        hard ? 0.045 : 0.13,
        hard ? 0.3 : 0.34,
        filter('bandpass', (hard ? 2100 : 1250) * v, 0.7, to),
        hard ? 0.002 : 0.02,
      )
      burst(pink, t + 0.075, 0.07, 0.13, filter('highpass', 2300 * v, 0.5, to), 0.02)
      if (w.floor === 'wet') burst(white, t + 0.01, 0.12, 0.16, filter('bandpass', 4200 * v, 0.8, to), 0.02)
      if (w.floor === 'wood') tone('sine', 118 * v, t, 0.08, 0.35, to, 82, 0.002)
      cloth(t + 0.06, to, 0.05, 0.12)
    },
    door(t, to) {
      click(t, to, 2300, 0.55, 0.03)
      click(t + 0.07, to, 1500, 0.4, 0.04)
      const creak = filter('bandpass', 640, 7, to)
      creak.frequency.setValueAtTime(520, t + 0.1)
      creak.frequency.linearRampToValueAtTime(860 * vary(0.2), t + 0.55)
      burst(pink, t + 0.1, 0.55, 0.5, creak, 0.12, 0.6)
      burst(brown, t + 0.52, 0.2, 0.8, filter('lowpass', 240, 0.8, to), 0.004)
    },
    alarm(t, to) {
      for (let i = 0; i < 6; i++) {
        const f = filter('lowpass', 1900, 0.8, to)
        tone('sawtooth', i % 2 ? 466 : 622, t + i * 0.42, 0.44, 0.3, f, i % 2 ? 466 : 622, 0.012)
      }
    },
    change(t, to) {
      cloth(t, to, 0.42, 0.22)
      click(t + 0.12, to, 1900, 0.2)
      click(t + 0.23, to, 2700, 0.3)
    },
    reload(t, to) {
      click(t + 0.2, to, 2500, 0.42)
      burst(pink, t + 0.24, 0.14, 0.28, filter('bandpass', 1750, 1.6, to), 0.03)
      cloth(t + 0.42, to, 0.36, 0.3)
    },
    ready(t, to) {
      click(t, to, 1350, 0.62, 0.035)
      burst(brown, t, 0.05, 0.8, filter('lowpass', 420, 1, to), 0.001)
      burst(white, t + 0.23, 0.05, 0.28, filter('bandpass', 2900, 2.2, to), 0.02)
      click(t + 0.31, to, 2100, 0.56, 0.03)
    },
    dry(t, to) {
      click(t, to, 3000, 0.4)
      click(t + 0.03, to, 1700, 0.2)
    },
    throw(t, to) {
      tone('sine', 3900, t, 0.09, 0.09, to)
      click(t, to, 4100, 0.26)
      cloth(t + 0.04, to, 0.5, 0.26)
    },
    stun(t, to) {
      burst(white, t, 0.06, 2.4, to, 0.0006)
      burst(brown, t, 0.75, 3.1, filter('lowpass', 520, 0.6, to), 0.001, 1.3)
      tone('sine', 120, t, 0.45, 1.6, to, 34, 0.001)
      burst(crackle, t + 0.03, 0.9, 0.5, filter('bandpass', 2600, 0.5, to), 0.01)
      tone('sine', 3150, t + 0.05, 2.6, 0.12, k.hits, 3150, 0.05)
    },
    switch(t, to) {
      click(t, to, 3300, 0.4)
    },
    hiss(t, to) {
      click(t, to, 2700, 0.24)
      tone('sine', 5200, t + 0.03, 0.6, 0.035, to, 11800, 0.05)
    },
    confirm(t, to) {
      tone('sine', 880, t, 0.09, 0.12, to)
      tone('sine', 1320, t + 0.085, 0.16, 0.12, to)
    },
    pain(t, to) {
      burst(brown, t, 0.16, 2, filter('lowpass', 330, 0.9, to), 0.001)
      tone('sine', 96, t, 0.2, 0.9, to, 45, 0.001)
      burst(pink, t, 0.07, 0.6, filter('bandpass', 1300, 0.8, to), 0.001)
    },
    body(t, to) {
      burst(brown, t, 0.1, 1.2, filter('lowpass', 480, 1, to), 0.001)
      burst(pink, t, 0.05, 0.45, filter('bandpass', 1700, 1, to), 0.001)
      cloth(t + 0.03, to, 0.3, 0.2)
    },
    zip(t, to) {
      for (let i = 0; i < 13; i++) click(t + i * 0.021, to, 3400 + i * 90, 0.23, 0.008)
      cloth(t, to, 0.24, 0.3)
    },
    wrap(t, to) {
      cloth(t, to, 0.5, 0.35)
      cloth(t + 0.5, to, 0.4, 0.3)
      burst(white, t + 0.95, 0.24, 0.2, filter('bandpass', 2400, 1.5, to), 0.02)
    },
    done() {},
    glass(t, to) {
      burst(white, t, 0.09, 0.8, filter('highpass', 3100, 0.6, to), 0.001)
      for (let i = 0; i < 15; i++) {
        const at = t + Math.random() ** 1.6 * 0.75
        tone(
          'sine',
          2300 + Math.random() * 5200,
          at,
          0.05 + Math.random() * 0.12,
          0.05 + Math.random() * 0.06,
          to,
        )
      }
      burst(crackle, t + 0.05, 0.8, 0.3, filter('highpass', 3800, 0.6, to), 0.01, 1.3)
    },
    impact(t, to) {
      const v = vary(0.25)
      burst(white, t, 0.03, 0.75, filter('bandpass', 1900 * v, 0.8, to), 0.0008)
      burst(brown, t, 0.08, 0.8, filter('lowpass', 500, 0.8, to), 0.001)
      if (Math.random() < 0.3) tone('sine', 3400 * v, t, 0.32, 0.07, to, 1300, 0.002)
      burst(crackle, t + 0.05, 0.3, 0.13, filter('bandpass', 2600, 0.8, to), 0.01)
    },
    snap(t, to) {
      // A round going past: a crack with no body
      burst(white, t, 0.018, 1.2, filter('highpass', 2600, 0.7, to), 0.0005)
      burst(white, t + 0.004, 0.16, 0.22, filter('bandpass', 1500 * vary(0.2), 1.6, to), 0.003)
    },
  }
  const loud: Partial<Record<GroundCue, number>> = {
    foot: 0.32,
    stun: 1.25,
    confirm: 0.7,
    body: 0.8,
    alarm: 0.55,
  }
  function cue(name: GroundCue, w: Where, t = ctx.currentTime + 0.004) {
    if (w.volume < 0.008) return
    if (name === 'shot' || name === 'far') return shot(t, w)
    cues[name](
      t,
      way({ ...w, volume: w.volume * (loud[name] ?? 0.62) }, name === 'foot' ? 0.12 : w.inside ? 0.34 : 0.14),
      w,
    )
  }

  // ---- the place itself
  let place: {
    hum: GainNode
    wind: GainNode
    rain: GainNode
    roof: GainNode
    tone: BiquadFilterNode
    stop(): void
  } | null = null
  function start(weather: string, snow: boolean) {
    stop()
    const out = gain(0, k.bed)
    out.gain.setTargetAtTime(1, ctx.currentTime, 0.7)
    const hum = gain(0, out)
    const wind = gain(0, out)
    const rain = gain(0, out)
    const roof = gain(0, out)
    const sources: AudioScheduledSourceNode[] = []
    sources.push(k.loop(brown, filter('lowpass', 210, 0.7, gain(0.55, hum)), 0.7))
    for (const [f, v] of [
      [50, 0.028],
      [100, 0.022],
      [150, 0.007],
    ]) {
      const o = ctx.createOscillator()
      o.frequency.value = f
      o.connect(gain(v, hum))
      o.start()
      sources.push(o)
    }
    const tone = filter('bandpass', 420, 0.6, wind)
    sources.push(k.loop(pink, tone, 0.8), k.loop(brown, filter('lowpass', 320, 0.4, wind), 0.55))
    if (weather === 'storm' && !snow) {
      sources.push(k.loop(white, filter('bandpass', 5200, 0.35, gain(0.32, rain)), 0.93))
      sources.push(k.loop(pink, filter('lowpass', 1700, 0.4, gain(0.5, rain)), 1.1))
      sources.push(k.loop(pink, filter('lowpass', 620, 0.6, roof), 0.75))
    }
    place = {
      hum,
      wind,
      rain,
      roof,
      tone,
      stop() {
        out.gain.setTargetAtTime(0, ctx.currentTime, 0.15)
        for (const s of sources) s.stop(ctx.currentTime + 0.9)
      },
    }
  }
  function stop() {
    place?.stop()
    place = null
  }
  /** `inside` and `gust` 0..1. */
  function feel(inside: number, gust: number) {
    if (!place) return
    const t = ctx.currentTime
    place.hum.gain.setTargetAtTime(0.05 + 0.34 * inside, t, 0.3)
    place.wind.gain.setTargetAtTime((0.1 + 0.2 * gust) * (1 - 0.86 * inside), t, 0.35)
    place.tone.frequency.setTargetAtTime(300 + 420 * gust, t, 0.6)
    place.rain.gain.setTargetAtTime(0.55 * (1 - 0.88 * inside), t, 0.25)
    place.roof.gain.setTargetAtTime(0.5 * inside, t, 0.25)
  }
  return { cue, start, stop, feel, room }
}
export type Foley = ReturnType<typeof makeFoley>
