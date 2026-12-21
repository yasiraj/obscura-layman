import { run } from './runtime.mjs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdir, writeFile, rename, rm } from 'node:fs/promises'
import assert from 'node:assert/strict'
const fps = 30,
  seconds = 20
const tmp = 'recordings/.range-rendering.mp4'
await mkdir('recordings', { recursive: true })
await mkdir('work/qa', { recursive: true })
await run(async (draw) => {
  const ff = spawn(
    'ffmpeg',
    [
      '-v',
      'error',
      '-y',
      '-f',
      'image2pipe',
      '-framerate',
      '30',
      '-c:v',
      'mjpeg',
      '-i',
      'pipe:0',
      '-an',
      '-c:v',
      'libx264',
      '-threads',
      '4',
      '-crf',
      '17',
      '-maxrate',
      '12800k',
      '-bufsize',
      '23000k',
      '-preset',
      'medium',
      '-vf',
      'scale=in_range=full:out_range=tv:out_color_matrix=bt709',
      '-pix_fmt',
      'yuv420p',
      '-colorspace',
      'bt709',
      '-color_trc',
      'bt709',
      '-color_primaries',
      'bt709',
      '-g',
      '30',
      '-movflags',
      '+faststart',
      '-metadata',
      'title=Asteria · Range 04 · Virtual pulse exercise',
      '-metadata',
      'comment=Fictional game. Computer-generated scene and effects.',
      tmp,
    ],
    { stdio: ['pipe', 'ignore', 'inherit'] },
  )
  const done = once(ff, 'close')
  const data = []
  try {
    for (let i = 0; i < fps * seconds; i++) {
      const { bytes, metrics } = await draw(0, i / fps, 1920, 1080, {})
      assert.ok(metrics.position.slice(0, 2).every((x) => x > 0.14 && x < 0.86))
      data.push(metrics)
      if (!ff.stdin.write(bytes)) await once(ff.stdin, 'drain')
      if (i % 150 === 0) console.log('Range demo', i, 'of', fps * seconds)
    }
    ff.stdin.end()
    const [code] = await done
    assert.equal(code, 0)
    assert.equal(new Set(data.map((s) => s.phase)).size, 6)
    assert.ok(data.some((d) => d.replay && d.hit) && data.some((d) => !d.replay && d.hit))
    await writeFile('work/qa/range-frames.json', JSON.stringify(data))
    await rename(tmp, 'recordings/Asteria-Range-04.mp4')
    console.log('Complete', data.length, 'frames')
  } catch (err) {
    ff.stdin.destroy()
    ff.kill('SIGTERM')
    await done
    await rm(tmp, { force: true })
    throw err
  }
}, 'work/video/drill.ts')
