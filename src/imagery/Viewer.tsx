import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type {
  KeyboardEvent as ReactKeyboardEvent,
  MutableRefObject,
  PointerEvent as ReactPointerEvent,
} from 'react'
import { LoaderCircle, RotateCcw, VideoOff } from 'lucide-react'
import { useMission } from '../mission'
import { nativeMessage, onMac } from '../mac'
import type { Entity } from '../model'
import { clock, clamp } from '../geo'
import { createEngine } from './engine'
import type { Engine, Readout } from './engine'
import { makeDrone } from './aircraft'
import { drawHud } from './hud'
import { defaults, type Optics, type CameraMode } from './simulation'
export type AngleCanvases = Partial<Record<CameraMode, HTMLCanvasElement | null>>

export function zoomRange(opt: Optics, e: Entity) {
  const length = parseFloat(e.properties?.Length || '290')
  if (opt.mode === 'orbital') return [Math.max(0.00048, length * 0.0000078), 3.6]
  if (opt.mode === 'external') return opt.orbit ? [0.82, 3.22] : [0.78, 1.5]
  return [0.68, 3.8]
}
export const zoomStep = (opt: Optics) => (opt.mode === 'orbital' ? 1.6 : 1.18)
type ViewerProps = {
  e: Entity
  optics: Optics
  setOptics: (opt: Optics) => void
  showHud: boolean
  read: (next: Readout) => void
  capture: MutableRefObject<null | (() => void)>
  reset: () => void
  archived: boolean
  unavailable: () => void
  fallbackLabel?: string
  onFailure?: () => void
  angles?: MutableRefObject<AngleCanvases>
}
export function Viewer(props: ViewerProps) {
  const m = useMission()
  const [status, setStatus] = useState<'loading' | 'ready' | 'failed'>('loading')
  const [retry, again] = useState(0)
  const host = useRef<HTMLDivElement>(null),
    webgl = useRef<HTMLCanvasElement>(null),
    hud = useRef<HTMLCanvasElement>(null)
  const current = useRef({ ...props, m })
  const dirty = useRef(true)
  const live = useRef(false)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  useLayoutEffect(() => {
    current.current = { ...props, m }
    live.current = status === 'ready'
  })
  useLayoutEffect(() => {
    dirty.current = true
  }, [props.e, props.optics, props.showHud, props.archived, props.angles, m.time, m.playing])
  useEffect(() => {
    const stage = host.current!,
      a = webgl.current!,
      b = hud.current!,
      g = b.getContext('2d')!
    let engine: Engine | undefined,
      raf = 0,
      done = false,
      ready = false,
      failed = false,
      shown = '',
      last = 0,
      throttle = 0
    let w = 0,
      h = 0,
      dpr = 1
    const measure = () => {
      const rect = stage.getBoundingClientRect()
      if (!rect.width || !rect.height) return
      dpr = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2100000 / (rect.width * rect.height)))
      w = Math.max(1, Math.round(rect.width * dpr))
      h = Math.max(1, Math.round(rect.height * dpr))
      if (b.width !== w || b.height !== h) {
        b.width = w
        b.height = h
      }
      dirty.current = true
    }
    const resize = new ResizeObserver(measure)
    resize.observe(stage)
    measure()
    function fail() {
      if (done || failed) return
      failed = true
      setStatus('failed')
      current.current.onFailure?.()
      current.current.capture.current = null
      cancelAnimationFrame(raf)
    }
    const lost = (event: Event) => {
      event.preventDefault()
      fail()
    }
    // The browser can hand the GPU back by itself, for example after sleep.
    const restored = () => {
      if (!failed) return
      setStatus('loading')
      again((v) => v + 1)
    }
    a.addEventListener('webglcontextlost', lost)
    a.addEventListener('webglcontextrestored', restored)
    // A paused HUD is drawn once. Repeat it if its typeface arrives later.
    const redraw = () => {
      dirty.current = true
    }
    document.fonts.addEventListener('loadingdone', redraw)
    function draw(ts: number, capture = false) {
      if (!engine || failed || !w || !h) return
      const { e, m, optics, showHud, read, archived } = current.current
      if (archived || (!capture && document.hidden)) return
      if (!capture && !dirty.current && (!m.playing || ts - last < 30)) return
      last = ts
      dirty.current = false
      const time = m.sampleTime()
      const angles = current.current.angles?.current
      if (angles) {
        for (const mode of ['external', 'drone', 'orbital'] as const) {
          const panel = angles[mode]
          if (!panel || mode === optics.mode) continue
          const context = panel.getContext('2d', { alpha: false })
          if (!context) continue
          engine.render(e, time, { ...defaults, mode, sensor: optics.sensor }, w, h, context)
          panel.dataset.seconds = String(time)
        }
      }
      const info = engine.render(e, time, optics, w, h)
      a.dataset.seconds = String(time)
      g.clearRect(0, 0, w, h)
      drawHud(g, e, info, optics, showHud, dpr)
      if (!ready) {
        ready = true
        setStatus('ready')
      }
      const subject = e.id + optics.mode
      if (ts - throttle >= 240 || !m.playing || !throttle || subject !== shown) {
        shown = subject
        read(info)
        throttle = ts
      }
      if (capture) {
        const exportCanvas = document.createElement('canvas')
        exportCanvas.width = w
        exportCanvas.height = h
        const ctx = exportCanvas.getContext('2d')!
        ctx.drawImage(a, 0, 0)
        ctx.drawImage(b, 0, 0)
        const file =
          'Asteria-Simulation-' +
          e.id +
          '-' +
          optics.mode +
          '-' +
          clock(info.f.time).replaceAll(':', '') +
          'Z.png'
        if (onMac) {
          const png = exportCanvas.toDataURL('image/png').split(',')[1]
          void nativeMessage({ action: 'frame', name: file, png }).then((saved) => {
            if (saved) m.notify('Frame saved · ' + clock(info.f.time) + ' UTC')
          })
          return
        }
        exportCanvas.toBlob((blob) => {
          if (!blob) {
            m.notify('Frame capture unavailable')
            return
          }
          const url = URL.createObjectURL(blob)
          const link = document.createElement('a')
          link.href = url
          link.download = file
          link.click()
          setTimeout(() => URL.revokeObjectURL(url), 1200)
          m.notify('Frame saved · ' + clock(info.f.time) + ' UTC')
        }, 'image/png')
      }
    }
    const tick = (ts: number) => {
      if (done || failed) return
      try {
        draw(ts)
      } catch {
        fail()
        return
      }
      raf = requestAnimationFrame(tick)
    }
    async function boot() {
      if (
        !('WebGL2RenderingContext' in window) ||
        !a.getContext('webgl2', { alpha: false, antialias: false, powerPreference: 'high-performance' })
      ) {
        fail()
        return
      }
      const next = await createEngine(a, makeDrone)
      if (done || failed) {
        next.dispose()
        return
      }
      engine = next
      current.current.capture.current = () => draw(performance.now(), true)
      raf = requestAnimationFrame(tick)
    }
    boot().catch(fail)
    return () => {
      done = true
      resize.disconnect()
      cancelAnimationFrame(raf)
      a.removeEventListener('webglcontextlost', lost)
      a.removeEventListener('webglcontextrestored', restored)
      document.fonts.removeEventListener('loadingdone', redraw)
      current.current.capture.current = null
      engine?.dispose()
    }
  }, [retry])
  // Several input events can arrive before React renders. Record each result at
  // once so the next event builds on it instead of discarding it.
  function apply(next: Optics) {
    current.current.optics = next
    current.current.setOptics(next)
  }
  function zoom(factor: number) {
    const { optics, e } = current.current
    const [lo, hi] = zoomRange(optics, e)
    apply({ ...optics, zoom: clamp(optics.zoom * factor, lo, hi) })
  }
  useEffect(() => {
    const c = host.current!
    const wheel = (e: WheelEvent) => {
      if (e.target instanceof Element && e.target.closest('button')) return
      e.preventDefault()
      if (!live.current) return
      const delta = e.deltaY * (e.deltaMode === WheelEvent.DOM_DELTA_LINE ? 33 : 1)
      zoom(Math.exp(clamp(-delta * 0.0025, -0.32, 0.32)))
    }
    c.addEventListener('wheel', wheel, { passive: false })
    return () => c.removeEventListener('wheel', wheel)
  }, [])
  function pointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || status !== 'ready' || (e.target as Element).closest('button')) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    e.currentTarget.setPointerCapture(e.pointerId)
  }
  function pointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const map = pointers.current,
      prev = map.get(e.pointerId)
    if (!prev) return
    map.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (map.size >= 2) {
      const other = Array.from(map).find(([id]) => id !== e.pointerId)![1]
      zoom(
        Math.hypot(e.clientX - other.x, e.clientY - other.y) /
          Math.max(1, Math.hypot(prev.x - other.x, prev.y - other.y)),
      )
      return
    }
    nudge(
      (e.clientX - prev.x) / Math.max(10, e.currentTarget.clientWidth),
      (e.clientY - prev.y) / Math.max(10, e.currentTarget.clientHeight),
    )
  }
  /** Move the picture by a fraction of the view, as if it had been dragged. */
  function nudge(x: number, y: number) {
    const opt = current.current.optics
    if (opt.mode === 'external' && opt.orbit) {
      apply({
        ...opt,
        orbit: clamp(opt.orbit - x * 4.45, 0.35, 2.29),
        tilt: clamp(opt.tilt + y * 2, -0.75, 0.75),
      })
    } else
      apply({
        ...opt,
        pan: clamp(opt.pan - x * 2, -1.83, 1.83),
        tilt: clamp(opt.tilt + y * 2, -1.35, 1.1),
      })
  }
  function keyDown(e: ReactKeyboardEvent) {
    if (e.target !== e.currentTarget || status !== 'ready' || e.ctrlKey || e.metaKey || e.altKey) return
    const by = e.shiftKey ? 0.12 : 0.03
    const opt = current.current.optics
    if (e.key === 'ArrowLeft') nudge(by, 0)
    else if (e.key === 'ArrowRight') nudge(-by, 0)
    else if (e.key === 'ArrowUp') nudge(0, by)
    else if (e.key === 'ArrowDown') nudge(0, -by)
    else if (e.key === '+' || e.key === '=') zoom(zoomStep(opt))
    else if (e.key === '-') zoom(1 / zoomStep(opt))
    else if (e.key === '0') props.reset()
    else return
    e.preventDefault()
    e.stopPropagation()
  }
  const finish = (e: ReactPointerEvent) => pointers.current.delete(e.pointerId)
  return (
    <div
      ref={host}
      className="im-stage"
      tabIndex={0}
      role="region"
      aria-label="3D camera. Drag or use the arrow keys to adjust, scroll to zoom, double-click to reset."
      onKeyDown={keyDown}
      onPointerDown={pointerDown}
      onPointerMove={pointerMove}
      onLostPointerCapture={finish}
      onPointerCancel={finish}
      onPointerUp={finish}
      onDoubleClick={props.reset}
    >
      <canvas
        className="im-scene"
        ref={webgl}
        key={retry}
        aria-label={'Simulated ' + props.optics.mode + ' view of ' + props.e.name}
      />
      <canvas className="im-hud" ref={hud} aria-hidden="true" />
      {status === 'loading' && (
        <div className="im-message">
          <LoaderCircle size={23} className="im-spinner" />
          Preparing the 3D scene…
        </div>
      )}
      {status === 'failed' && (
        <div className="im-message" role="status">
          <VideoOff size={24} />
          <b>3D view unavailable</b>
          <p>This camera needs WebGL 2. The recorded exercise is available offline.</p>
          <div>
            <button
              className="btn"
              onClick={() => {
                setStatus('loading')
                again((v) => v + 1)
              }}
            >
              <RotateCcw />
              Retry
            </button>
            <button className="btn primary" onClick={props.unavailable}>
              {props.fallbackLabel ?? 'View recordings'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
