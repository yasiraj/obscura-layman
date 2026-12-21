import { run } from './runtime.mjs'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import * as fs from 'node:fs/promises'
import { recordingNames } from '../../src/imagery/sequence.ts'
import { demoSeconds } from '../../src/imagery/simulation.ts'
const cameraNames = process.argv.slice(2)
const modes = cameraNames.length ? cameraNames : ['drone', 'external', 'orbital']
if (modes.some((m) => !recordingNames[m])) throw Error('Unknown camera')
const width = 1920,
  height = 1080,
  fps = 30,
  seconds = demoSeconds
await fs.mkdir('recordings', { recursive: true })
await fs.mkdir('work/qa', { recursive: true })
await run(async (draw) => {
  for (const mode of modes) {
    const name = recordingNames[mode]
    const path = 'recordings/' + name + '.mp4'
    const tmp = 'recordings/.' + name + '-rendering.mp4'
    const started = Date.now(),
      frames = seconds * fps,
      timestamps = []
    const video = spawn(
      'ffmpeg',
      [
        '-v',
        'error',
        '-nostdin',
        '-y',
        '-f',
        'image2pipe',
        '-framerate',
        String(fps),
        '-c:v',
        'mjpeg',
        '-i',
        'pipe:0',
        '-an',
        '-c:v',
        'libx264',
        '-preset',
        'medium',
        '-threads',
        '4',
        '-crf',
        '17',
        '-maxrate',
        mode === 'orbital' ? '9300k' : '13200k',
        '-bufsize',
        '22000k',
        '-pix_fmt',
        'yuv420p',
        '-vf',
        'scale=in_range=full:out_range=tv:out_color_matrix=bt709',
        '-colorspace',
        'bt709',
        '-color_primaries',
        'bt709',
        '-color_trc',
        'bt709',
        '-movflags',
        '+faststart',
        '-g',
        String(fps),
        '-metadata',
        'title=Asteria simulation · ' + name.replaceAll('-', ' '),
        '-metadata',
        'comment=Fictional maritime exercise. Fully synthetic 3D simulation. No real sensor data.',
        tmp,
      ],
      { stdio: ['pipe', 'ignore', 'inherit'] },
    )
    const closed = once(video, 'close')
    video.stdin.on('error', (e) => console.error(e.message))
    try {
      for (let i = 0; i < frames; i++) {
        const { metrics: r, bytes } = await draw(1, i / fps, width, height, {
          mode,
          program: true,
          quality: 0.96,
        })
        if (
          !r.f.point.every(Number.isFinite) ||
          [r.bow, r.stern, r.ship].some(
            (p) =>
              p.some((v) => !Number.isFinite(v)) || p[0] < 0.02 || p[0] > 0.98 || p[1] < 0.035 || p[1] > 0.965,
          )
        )
          throw Error('Framing error ' + mode + ' ' + i)
        timestamps.push(
          [
            i,
            r.f.time,
            ...r.f.point,
            r.f.course,
            r.f.speed,
            r.f.drone.x,
            r.f.drone.y,
            r.f.drone.z,
            ...r.lens,
            r.hfov,
            ...r.bow,
            ...r.stern,
          ].map((n) => +n.toFixed(7)),
        )
        if (!video.stdin.writable) throw Error('Video encoder closed')
        if (!video.stdin.write(bytes)) await once(video.stdin, 'drain')
        if (i % 150 === 0) console.log(name, i + '/' + frames, ((Date.now() - started) / 1000).toFixed(1) + 's')
      }
      video.stdin.end()
      const [code] = await closed
      if (code !== 0) throw Error('Encoder returned ' + code)
      await fs.rename(tmp, path)
      await fs.writeFile('work/qa/' + mode + '-frames.json', JSON.stringify(timestamps))
      console.log(
        path,
        ((await fs.stat(path)).size / 1048576).toFixed(1) + ' MiB',
        ((Date.now() - started) / 1000).toFixed(1) + 's',
      )
    } catch (e) {
      video.stdin.destroy()
      video.kill('SIGTERM')
      await closed
      await fs.rm(tmp, { force: true })
      throw e
    }
  }
})
