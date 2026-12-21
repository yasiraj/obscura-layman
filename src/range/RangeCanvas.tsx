import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { LoaderCircle } from 'lucide-react'
import type { ExerciseFrame } from './exercise'
import { Exercise, rangeActor } from './exercise'
import { makeStage } from './stage'
import { drawBoard, drawSignals } from './cues'
import { createEngine, type Engine } from '../imagery/engine'
import { makeDrone } from '../imagery/aircraft'
import { initialTime } from '../geo'
import { defaults, type CameraMode } from '../imagery/simulation'

type Props = {
  session: Exercise
  camera: CameraMode
  onUpdate: (snapshot: ExerciseFrame) => void
  onReady: (state: '3d' | 'board') => void
}
export function RangeCanvas(props: Props) {
  const host = useRef<HTMLDivElement>(null),
    canvas = useRef<HTMLCanvasElement>(null),
    ui = useRef<HTMLCanvasElement>(null)
  const current = useRef(props)
  const [status, ready] = useState<'3d' | 'board' | 'loading'>('loading')
  useLayoutEffect(() => {
    current.current = props
  })
  useEffect(() => {
    const surface = canvas.current!,
      screen = ui.current!,
      el = host.current!,
      ctx = screen.getContext('2d')!
    const sim = current.current.session
    let state = sim.snapshot()
    let running = true,
      token = 0,
      engine: Engine | null = null,
      board = false,
      started = false,
      scale = 1
    const markers = ([0, 1, 2] as const).map(rangeActor)
    const stage = makeStage(() => state)
    let stamp = 0,
      lastUpdate = 0,
      dirty = true
    const resize = new ResizeObserver(() => {
      const { width, height } = el.getBoundingClientRect()
      if (!(width > 0 && height > 0)) return
      scale = Math.min(devicePixelRatio || 1, 2, Math.sqrt(2160000 / (width * height)))
      screen.width = Math.round(width * scale)
      screen.height = Math.round(height * scale)
      dirty = true
    })
    resize.observe(el)
    const lost = (event: Event) => {
      event.preventDefault()
      board = true
      dirty = true
      started = false
    }
    surface.addEventListener('webglcontextlost', lost)
    let prev = '',
      previous: ExerciseFrame | null = null
    const draw = (ts: number) => {
      if (!running) return
      token = requestAnimationFrame(draw)
      if (document.hidden || ts - stamp < 30) return
      stamp = ts
      const p = current.current
      state = sim.tick()
      const key = [
        state.prop,
        state.phase,
        state.replay,
        state.paused,
        state.tracking,
        state.fired,
        p.camera,
      ].join('/')
      const update = prev !== key || dirty || !previous || state.t !== previous.t
      if (!update) return
      dirty = false
      ctx.clearRect(0, 0, screen.width, screen.height)
      const view = { ...defaults, mode: p.camera, zoom: p.camera === 'external' ? 1.018 : 1 }
      let output = null
      if (engine && !board) {
        try {
          output = engine.render(markers[state.prop], initialTime + state.t, view, screen.width, screen.height)
        } catch {
          board = true
          started = false
        }
      }
      if (board) drawBoard(ctx, state)
      drawSignals(ctx, state, output, p.camera, scale)
      if (!started) {
        const value = board ? 'board' : '3d'
        ready(value)
        p.onReady(value)
        started = true
      }
      if (prev !== key || !previous || state.paused || ts - lastUpdate >= 84) {
        p.onUpdate(state)
        lastUpdate = ts
      }
      prev = key
      previous = state
    }
    async function start() {
      try {
        if (
          !('WebGL2RenderingContext' in window) ||
          !surface.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' })
        )
          board = true
        else engine = await createEngine(surface, makeDrone, false, stage)
      } catch {
        board = true
      }
      if (running) token = requestAnimationFrame(draw)
      else engine?.dispose()
    }
    start()
    return () => {
      running = false
      cancelAnimationFrame(token)
      resize.disconnect()
      surface.removeEventListener('webglcontextlost', lost)
      if (engine) engine.dispose()
      else if (board) stage.dispose()
    }
  }, [])
  return (
    <div className="rg-display" ref={host} data-renderer={status} aria-label="Simulated range camera">
      <canvas className="im-scene" ref={canvas} />
      <canvas className="im-hud" ref={ui} />
      {status === 'loading' && (
        <div className="im-message">
          <LoaderCircle className="im-spinner" />
          Preparing the training range…
        </div>
      )}
    </div>
  )
}
