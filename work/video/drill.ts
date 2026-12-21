import { makeDrone } from '../../src/imagery/aircraft'
import { createEngine } from '../../src/imagery/engine'
import { defaults, type CameraMode } from '../../src/imagery/simulation'
import { initialTime } from '../../src/geo'
import { makeStage } from '../../src/range/stage'
import { drawSignals } from '../../src/range/cues'
import { rangeActor, Exercise, trainingPhases } from '../../src/range/exercise'
import fontURL from '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2'
const gl = document.createElement('canvas'),
  c = document.createElement('canvas')
const g = c.getContext('2d', { alpha: false })!
document.body.append(gl)

function demoAt(seconds: number) {
  let stamp = 0
  const session = new Exercise(() => stamp)
  session.choose(1)
  const replay = seconds >= 12
  const t = replay ? 7.33 + (seconds - 12) * 0.5 : seconds
  const at = [1.7, 3.7, 4.3, 6.4, 7.95]
  for (let i = 0; i < at.length; i++) {
    if (t < at[i]) break
    stamp = at[i]
    session.advance(i)
  }
  stamp = t
  const s = session.tick()
  s.replay = replay
  const mode: CameraMode = replay
    ? 'drone'
    : s.phase === 1
      ? 'orbital'
      : s.phase === 2 || s.phase === 3
        ? 'drone'
        : 'external'
  return { s, mode }
}
async function start() {
  document.fonts.add(await new FontFace('IBM Plex Mono', 'url(' + fontURL + ')').load())
  let view = demoAt(0)
  const stage = makeStage(() => view.s)
  const actor = rangeActor(1)
  const renderer = await createEngine(gl, makeDrone, true, stage)
  Object.assign(window, {
    draw: (_: number, seconds: number, width: number, height: number) => {
      if (c.width !== width || c.height !== height) {
        c.width = width
        c.height = height
      }
      view = demoAt(seconds)
      const { s, mode } = view
      const r = renderer.render(
        actor,
        initialTime + s.t,
        { ...defaults, mode, zoom: s.replay ? 1.2 : mode === 'external' ? 1.018 : 1 },
        width,
        height,
      )
      g.drawImage(gl, 0, 0)
      drawSignals(g, s, r, mode)
      const scale = width / 1200
      g.save()
      g.scale(scale, scale)
      g.font = '13px "IBM Plex Mono",Menlo,monospace'
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      const y = height / scale - 41
      if (s.replay) {
        g.fillStyle = '#0c192ad4'
        g.beginPath()
        g.roundRect(482, y - 15, 236, 30, 3)
        g.fill()
        g.fillStyle = '#ffcf87'
        g.fillText('PULSE REPLAY   /   0.5×', 600, y)
      } else {
        g.fillStyle = '#0c192aca'
        g.beginPath()
        g.roundRect(322, y - 17, 556, 34, 3)
        g.fill()
        for (let j = 0; j < 6; j++) {
          const x = 375 + j * 90
          if (s.phase === j) {
            g.fillStyle = '#2b567d'
            g.beginPath()
            g.roundRect(x - 43, y - 13, 86, 26, 2)
            g.fill()
          }
          g.fillStyle = j < s.phase ? '#8fe3bf' : j === s.phase ? '#f7faff' : '#9fb4c7'
          g.fillText(trainingPhases[j].name.toUpperCase(), x, y)
        }
      }
      g.restore()
      return {
        image: c.toDataURL('image/jpeg', 0.958),
        metrics: {
          selected: s.prop,
          phase: s.phase,
          play: s.t,
          replay: s.replay,
          hit: s.hit,
          mode,
          position: r.ship,
        },
      }
    },
  })
}
start().catch((e) => {
  console.error(e)
  ;(window as any).failed = e.message
})
