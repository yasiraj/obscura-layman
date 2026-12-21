import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { byId } from '../src/data.ts'
import { initialTime } from '../src/geo.ts'
import { frame, demoSeconds } from '../src/imagery/simulation.ts'
import { recordingNames } from '../src/imagery/sequence.ts'

const fps = 30,
  count = demoSeconds * fps
const metadata = (name) => JSON.parse(readFileSync('work/qa/' + name + '-frames.json', 'utf8'))
const main = metadata('external')
const reference = byId.get('VES-001')
for (const mode of Object.keys(recordingNames)) {
  const rows = metadata(mode)
  assert.equal(rows.length, count)
  rows.forEach((r, i) => {
    assert.equal(r.length, 19)
    assert.ok(r.every(Number.isFinite), mode + ' non-finite samples at ' + i)
    assert.deepEqual(r.slice(0, 12), main[i].slice(0, 12), mode + ' scene drift at ' + i)
    const f = frame(reference, initialTime + i / fps)
    const expected = [i, f.time, ...f.point, f.course, f.speed, f.drone.x, f.drone.y, f.drone.z]
    assert.deepEqual(
      r.slice(0, 9),
      expected.map((n) => +n.toFixed(7)),
      mode + ' clock, track or aircraft mismatch at ' + i,
    )
    for (const p of [13, 16]) {
      assert.ok(
        r[p] >= 0.02 && r[p] <= 0.98 && r[p + 1] >= 0.035 && r[p + 1] <= 0.965,
        mode + ' hull outside frame at ' + i,
      )
    }
  })
}
const drill = metadata('range')
assert.equal(drill.length, 20 * fps)
assert.deepEqual([...new Set(drill.map((r) => r.phase))], [0, 1, 2, 3, 4, 5])
assert.deepEqual(new Set(drill.map((r) => r.mode)), new Set(Object.keys(recordingNames)))
assert.ok(drill.every((r) => r.selected === 1 && r.position.every(Number.isFinite)))
assert.ok(drill.some((r) => r.replay && r.hit) && drill.some((r) => !r.replay && r.hit))
console.log(
  'Camera geometry and timestamps match across ' +
    count +
    ' samples per angle. All six exercise stages and replay are present.',
)

// Probe the container and decode every frame, checking for blank/corrupt pictures.
// The small luma copies also allow frame-by-frame comparison of each pane to its source.
const w = 96,
  h = 54,
  area = w * h
function check(name, width, frames, filter = '') {
  const path = (process.argv[2] ?? 'recordings') + '/' + name + '.mp4'
  const {
    streams: [v],
  } = JSON.parse(
    execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_streams', '-of', 'json', path], {
      encoding: 'utf8',
    }),
  )
  assert.equal(v.width, width)
  assert.equal(v.height, 1080)
  assert.equal(v.avg_frame_rate, fps + '/1')
  assert.equal(v.codec_name, 'h264')
  assert.equal(+v.nb_frames, frames)
  assert.equal(+v.duration, frames / fps)
  const bytes = execFileSync(
    'ffmpeg',
    [
      '-hide_banner',
      '-v',
      'error',
      '-xerror',
      '-threads',
      '3',
      '-i',
      path,
      '-an',
      '-vf',
      filter + 'scale=' + w + ':' + h + ':flags=area,format=gray',
      '-fps_mode',
      'passthrough',
      '-f',
      'rawvideo',
      'pipe:1',
    ],
    { maxBuffer: frames * area + 4096 },
  )
  assert.equal(bytes.length, frames * area)
  for (let i = 0; i < frames; i++) {
    let max = 0,
      min = 255
    for (let j = i * area; j < (i + 1) * area; j++) {
      max = Math.max(max, bytes[j])
      min = Math.min(min, bytes[j])
    }
    assert.ok(max - min > 30, name + ' blank frame ' + i)
  }
  return bytes
}
const crops = { external: '1920:1080:0:0', drone: '960:540:1920:0', orbital: '960:540:1920:540' }
for (const [mode, filename] of Object.entries(recordingNames)) {
  const a = check(filename, 1920, count)
  const b = check('Asteria-Matched-Views', 2880, count, 'crop=' + crops[mode] + ',')
  let worst = 0
  for (let i = 0; i < count; i++) {
    let err = 0
    for (let j = i * area; j < (i + 1) * area; j++) err += Math.abs(a[j] - b[j])
    worst = Math.max(worst, err / area)
  }
  assert.ok(worst < 4, mode + ' differs from the matched view by ' + worst.toFixed(2) + ' luma levels')
  console.log(
    filename + ' and its comparison pane decoded. Largest mean frame difference ' + worst.toFixed(2) + '/255.',
  )
}
check('Asteria-Range-04', 1920, drill.length)
console.log('Verified 5 local MP4 files, ' + (count * 4 + drill.length) + ' frames at 30 fps.')
