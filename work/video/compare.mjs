import { spawnSync } from 'node:child_process'
import { renameSync, rmSync } from 'node:fs'
import { recordingNames } from '../../src/imagery/sequence.ts'
const output = 'recordings/Asteria-Matched-Views.mp4'
const inputs = ['external', 'drone', 'orbital'].flatMap((key) => [
  '-i',
  'recordings/' + recordingNames[key] + '.mp4',
])
const tmp = 'recordings/.compare-rendering.mp4'
const result = spawnSync(
  'ffmpeg',
  [
    '-y',
    '-nostdin',
    '-v',
    'error',
    ...inputs,
    '-filter_complex',
    [
      '[0:v]setpts=PTS-STARTPTS[left]',
      '[1:v]scale=960:540:flags=lanczos,setpts=PTS-STARTPTS[top]',
      '[2:v]scale=960:540:flags=lanczos,setpts=PTS-STARTPTS[bottom]',
      '[top][bottom]vstack=inputs=2:shortest=1,drawbox=x=0:y=538:w=iw:h=4:c=0x101b27:t=fill[right]',
      '[left][right]hstack=inputs=2:shortest=1,drawbox=x=1918:y=0:w=4:h=ih:c=0x101b27:t=fill,setsar=1[out]',
    ].join(';'),
    '-map',
    '[out]',
    '-an',
    '-c:v',
    'libx264',
    '-crf',
    '18',
    '-maxrate',
    '18000k',
    '-bufsize',
    '30000k',
    '-threads',
    '4',
    '-preset',
    'medium',
    '-pix_fmt',
    'yuv420p',
    '-colorspace',
    'bt709',
    '-color_primaries',
    'bt709',
    '-color_trc',
    'bt709',
    '-movflags',
    '+faststart',
    '-g',
    '30',
    '-metadata',
    'title=Asteria · Synchronized views · Simulation',
    '-metadata',
    'comment=Simulated footage only. All three views share one scene and exercise time.',
    tmp,
  ],
  { stdio: 'inherit' },
)
if (result.status !== 0) {
  rmSync(tmp, { force: true })
  throw result.error || Error('Cannot compose the three recordings')
}
renameSync(tmp, output)
console.log('Saved ' + output)
