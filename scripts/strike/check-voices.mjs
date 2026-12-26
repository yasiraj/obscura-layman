/** Verify every radio asset and measure the audio on disk instead of estimating running time from prose.
 * Run node scripts/strike/check-voices.mjs --write after scripts/strike/voices.py.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'
import { lines } from '../../src/strike/script.ts'

const directory = new URL('../../src/strike/assets/voice/', import.meta.url)
const output = new URL('timings.json', directory)
const timings = {}
const rate = 24000
const broken = []
let longest = 0,
  shortest = Infinity,
  total = 0,
  maxPeak = 0
for (const id of Object.keys(lines).sort()) {
  const file = fileURLToPath(new URL(id + '.m4a', directory))
  const bytes = execFileSync(
    'ffmpeg',
    ['-nostdin', '-v', 'error', '-xerror', '-i', file, '-ac', '1', '-ar', String(rate), '-f', 'f32le', '-'],
    { maxBuffer: 8 * 1024 * 1024 },
  )
  const data = new Float32Array(bytes.buffer, bytes.byteOffset, bytes.byteLength / 4)
  const seconds = data.length / rate
  let power = 0,
    peak = 0,
    clips = 0,
    tail = 0,
    maxGap = 0,
    first = data.length
  for (let i = 0; i < data.length; i++) {
    const level = Math.abs(data[i])
    power += level * level
    if (level >= 1) clips++
    peak = Math.max(peak, level)
    if (level > 0.008) {
      first = Math.min(first, i)
      maxGap = Math.max(maxGap, tail / rate)
      tail = 0
    } else tail++
  }
  const rms = 10 * Math.log10(power / Math.max(1, data.length))
  if (
    seconds < 0.28 ||
    seconds > 24 ||
    first / rate > 0.65 ||
    tail / rate > 0.8 ||
    maxGap > 1.4 ||
    clips > 2 ||
    !Number.isFinite(rms) ||
    rms < -38 ||
    rms > -9
  )
    broken.push({ id, seconds, clips, peak, rms, first: first / rate, tail: tail / rate, maxGap })
  longest = Math.max(longest, seconds)
  shortest = Math.min(shortest, seconds)
  maxPeak = Math.max(maxPeak, peak)
  total += seconds
  timings[id] = Math.ceil(seconds * 1000)
}
console.log({
  lines: Object.keys(timings).length,
  seconds: Math.round(total),
  shortest,
  longest,
  maxPeak,
  broken,
})
const result = JSON.stringify(timings, null, 2) + '\n'
if (broken.length) process.exitCode = 1
else if (process.argv.includes('--write')) writeFileSync(output, result)
else if (readFileSync(output, 'utf8') !== result) throw Error('Radio timings changed. Regenerate with --write.')
