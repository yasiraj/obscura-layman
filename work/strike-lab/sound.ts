// Renders every sound offline and measures it. Modes: cues, music, beds, stress, voices0..3, live
import type { Cue } from '../../src/strike/contract'
import { lines } from '../../src/strike/script'
import { makeSound, makeSynth, voiceBytes, voiceIds } from '../../src/strike/sound'
const c = (document.getElementById('c') as HTMLCanvasElement).getContext('2d')!
const wave = (d: Float32Array, row: number, rows: number, name: string) => {
  const h = 900 / rows, y = row * h
  c.fillStyle = '#64afff'
  for (let x = 0; x < 1400; x++) {
    let a = 0, b = 0
    const w = d.length / 1400
    for (let i = Math.floor(x * w); i < (x + 1) * w; i += 4) { a = Math.min(a, d[i]); b = Math.max(b, d[i]) }
    c.fillRect(190 + x, y + h / 2 - b * h * 0.48, 1, Math.max(1, (b - a) * h * 0.48))
  }
  c.fillStyle = '#e7edf4'; c.font = '14px monospace'; c.fillText(name, 8, y + h / 2)
}
const measure = (b: AudioBuffer) => {
  let peak = 0, sum = 0, bad = 0, loud = 0
  const block = b.sampleRate * 0.1
  for (let ch = 0; ch < b.numberOfChannels; ch++) {
    const d = b.getChannelData(ch)
    let s = 0
    for (let i = 0; i < d.length; i++) {
      if (!Number.isFinite(d[i])) bad++
      peak = Math.max(peak, Math.abs(d[i])); sum += d[i] ** 2; s += d[i] ** 2
      if (i % block === 0) { loud = Math.max(loud, s / block); s = 0 }
    }
  }
  const db = (v: number) => +(10 * Math.log10(v + 1e-12)).toFixed(1)
  return { peak: +peak.toFixed(3), rms: db(sum / b.length / b.numberOfChannels), loudest: db(loud), ...(bad ? { bad } : {}) }
}
type Synth = ReturnType<typeof makeSynth>
const render = async (seconds: number, build: (s: Synth, o: OfflineAudioContext) => void) => {
  const o = new OfflineAudioContext(2, seconds * 44100, 44100)
  build(makeSynth(o), o)
  return o.startRendering()
}
;(window as any).shot = async (mode: string) => {
  c.fillStyle = '#0e141a'; c.fillRect(0, 0, 1600, 900)
  const out: Record<string, unknown> = {}
  const began = performance.now()
  const run = async (jobs: [string, number, (s: Synth, o: OfflineAudioContext) => void][]) => {
    for (const [i, [name, seconds, build]] of jobs.entries()) {
      const b = await render(seconds, build)
      const m = (out[name] = measure(b))
      if (m.peak >= 1 || (m.loudest < -45) !== (name === 'none') || (m as any).bad) out.FAILED = [...((out.FAILED as string[]) ?? []), name]
      wave(b.getChannelData(0), i, jobs.length, name)
    }
  }
  if (mode === 'cues') {
    const all: Cue[] = ['click', 'lock', 'locked', 'launch', 'cannon', 'blast', 'blastFar', 'jam', 'flare', 'evidence', 'fail', 'win', 'samWarning', 'bombAway']
    await run(all.map((k) => [k, 3, (s) => void s.cue(k, 1, 0, 0.05)]))
  }
  if (mode === 'music') await run((['watch', 'hunt', 'strike', 'calm'] as const).map((k) => [k, 22, (s) => (s.music(k, 0), s.schedule(0, 21))]))
  if (mode === 'beds') await run([
    ...(['city', 'sea', 'storm'] as const).map((k) => [k, 14, (s: Synth) => { s.ambience(k, 0); for (let t = 0; t < 14; t += 0.3) s.schedule(t, t + 0.3) }] as [string, number, (s: Synth) => void]),
    ['drone', 5, (s) => s.engine('drone', 0.5, 60, 0)], ['jet idle', 5, (s) => s.engine('jet', 0.2, 80, 0)],
    ['jet cruise', 5, (s) => s.engine('jet', 0.7, 220, 0)], ['jet full', 5, (s) => s.engine('jet', 1, 320, 0)],
    ['none', 2, () => {}],
  ])
  if (mode === 'stress') await run([
    ['cannon burst', 4, (s) => { for (let t = 0; t < 3; t += 0.05) s.cue('cannon', 1, 0, t) }],
    ['blast pile', 5, (s) => { for (let t = 0; t < 3; t += 0.075) s.cue('blast', 1.5, 0, t) }],
    ['everything', 10, (s) => { s.music('strike', 0); s.ambience('storm', 0); s.engine('jet', 1, 320, 0); s.schedule(0, 10); for (let t = 1; t < 8; t += 0.1) { s.cue('blast', 1.5, 0, t); s.cue('samWarning', 1, 0, t); s.cue('launch', 1, 0, t); s.cue('cannon', 1, 0, t) } }],
    ['mood change', 14, (s) => { s.music('watch', 0); s.schedule(0, 6); s.music('strike', 6); s.schedule(6, 14) }],
  ])
  if (mode.startsWith('voices')) {
    const missing = Object.keys(lines).filter((id) => !voiceIds.includes(id)), extra = voiceIds.filter((id) => !lines[id])
    const o = new OfflineAudioContext(1, 1, 44100)
    const odd: string[] = []
    let total = 0, shortest = 99, longest = 0
    for (const id of voiceIds) {
      const b = await o.decodeAudioData(await voiceBytes(id)), m = measure(b)
      total += b.duration; shortest = Math.min(shortest, b.duration); longest = Math.max(longest, b.duration)
      const per = b.duration / lines[id].text.length
      if (b.duration < 0.4 || b.duration > 9 || per < 0.035 || per > 0.12 || m.peak >= 1 || m.rms < -30) odd.push(`${id} ${b.duration.toFixed(2)}s ${JSON.stringify(m)}`)
    }
    Object.assign(out, { count: voiceIds.length, missing, extra, odd, total, shortest, longest })
    const mix = await o.decodeAudioData(await voiceBytes('identified'))
    await run([['voice over score', 8, (s) => { s.music('hunt', 0); s.schedule(0, 8); s.ambience('city', 0); s.speak(mix, mix.duration, 1.5) }], ['voice only', 8, (s) => { s.speak(mix, mix.duration, 1.5) }]])
  }
  if (mode === 'live') {
    // Exercises the real queue. Headless autoplay may leave the context suspended, which must also resolve.
    const s = makeSound(), log: string[] = []
    s.onSpeak = (l, n) => log.push(`${l.id} ${n.toFixed(2)}`)
    s.start(); s.music('hunt'); s.ambience('sea'); s.volume('music', 0.5); s.engine('jet', 0.5, 200)
    await new Promise((r) => setTimeout(r, 300))
    const t = performance.now()
    const a = s.say(lines.turbineDown), same = s.say(lines.turbineDown) === a
    s.cue('blast'); void s.say(lines.fuelLow).then(() => log.push('fuel dropped'))
    await a
    const first = performance.now() - t
    s.hush(); await s.say(lines.altitude)
    s.dispose(); await s.say(lines.win)
    Object.assign(out, { same, first, log })
  }
  return { ...out, ms: Math.round(performance.now() - began) }
}
;(window as any).ready = true
