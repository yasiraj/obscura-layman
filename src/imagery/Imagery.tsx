import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import {
  Camera,
  PictureInPicture2,
  Film,
  RotateCcw,
  Scan,
  ZoomIn,
  ZoomOut,
  PanelRightOpen,
  Maximize,
  Minimize,
  Pause,
  Play,
  Orbit,
  Map,
  ScanLine,
} from 'lucide-react'
import { useMission } from '../mission'
import { Button } from '../ui'
import type { Entity } from '../model'
import { mainId } from '../data'
import { initialTime, clamp } from '../geo'
import { defaults, type Optics, type CameraMode } from './simulation'
import { Viewer, zoomRange, zoomStep, type AngleCanvases } from './Viewer'
import { Geometry } from './Geometry'
import { CameraTabs, VesselPicker, modes } from './controls'
import { sequence } from './sequence'
import { Recordings } from './Recordings'
import type { Readout } from './engine'
import './imagery.css'

const palettes = [
  ['color', 'Color'],
  ['mono', 'Mono'],
  ['thermal', 'White hot'],
] as const
export default function Imagery({ e }: { e: Entity }) {
  const m = useMission()
  const [opt, setOpt] = useState<Optics>(() => (m.feed?.vessel.id === e.id ? m.feed.optics : defaults))
  const [hud, setHud] = useState(true)
  const [side, setSide] = useState(true)
  const [pane, setPane] = useState<'Formation' | 'Region' | 'Angles'>('Angles')
  const [failed, setFailed] = useState(false)
  // Angles need the 3D view. Show the plan while it is down, and return to the
  // chosen panel by itself once the view recovers.
  const shownPane = failed && pane === 'Angles' ? 'Formation' : pane
  const angles = useRef<AngleCanvases>({})
  const [r, read] = useState<Readout | null>(null)
  const [archive, showArchive] = useState(false)
  const capture = useRef<null | (() => void)>(null)
  const last = useRef(e.id)
  const restorePlayback = useRef({ live: false, playing: false })
  const change = (mode: CameraMode) => {
    setOpt({ ...defaults, mode, sensor: opt.sensor })
    read(null)
  }
  const reset = () => change(opt.mode)
  function choose(v: Entity) {
    if (v.id !== e.id) m.navigate('imagery', v.id)
  }
  const record = () => {
    restorePlayback.current = { live: m.live, playing: m.playing }
    if (m.playing) m.togglePlay()
    showArchive(true)
  }
  function closeArchive() {
    if (restorePlayback.current.live) m.goLive()
    else if (restorePlayback.current.playing && !m.playing) m.togglePlay()
    showArchive(false)
  }
  // Browser history can dismiss the archive without going through its close
  // button. Restore the clock before the route handler unmounts this view.
  // "Open moment" writes history directly and intentionally stays paused.
  useEffect(() => {
    if (!archive) return
    window.addEventListener('popstate', closeArchive, true)
    return () => window.removeEventListener('popstate', closeArchive, true)
  })
  function openMoment(mode: CameraMode, seconds: number, map: boolean) {
    const t = initialTime + Math.floor(seconds * 30 + 0.00001) / 30
    m.seek(t)
    showArchive(false)
    last.current = mainId
    if (map) m.locate(mainId, false, 2, t)
    else {
      m.navigate('imagery', mainId)
      setOpt(sequence(mode, t - initialTime))
      read(null)
      setHud(true)
    }
  }
  // Before paint, so a new vessel is never shown beside the last one's figures.
  useLayoutEffect(() => {
    if (last.current !== e.id) {
      last.current = e.id
      read(null)
      setOpt((o) => ({ ...defaults, mode: o.mode, sensor: o.sensor }))
    }
  }, [e.id])
  const [min, max] = zoomRange(opt, e)
  const zoom = (factor: number) => setOpt((v) => ({ ...v, zoom: clamp(v.zoom * factor, min, max) }))
  const step = zoomStep(opt)
  useEffect(() => {
    const keydown = (evt: KeyboardEvent) => {
      if (
        archive ||
        m.modal ||
        evt.defaultPrevented ||
        evt.ctrlKey ||
        evt.metaKey ||
        evt.altKey ||
        (evt.target as Element)?.matches('input:not([type=range]),textarea,select,[contenteditable]')
      )
        return
      const k = evt.key.toLowerCase()
      if (evt.repeat && 'fhc'.includes(k)) return
      if (k === '1' || k === '2' || k === '3') change(modes[Number(k) - 1][0])
      else if (k === 'f') m.setFocusMode(!m.focusMode)
      else if (k === 'h') setHud((v) => !v)
      else if (k === '0') reset()
      else if (k === '+' || k === '=') zoom(step)
      else if (k === '-') zoom(1 / step)
      else if (k === 'c') capture.current?.()
      else return
      evt.preventDefault()
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  })
  const details = side && !m.focusMode
  const otherMode = opt.mode === 'orbital' ? 'Region' : opt.mode === 'external' ? 'Airframe' : 'Close-up'
  const alternate =
    opt.mode === 'orbital' ? opt.zoom < 0.03 : opt.mode === 'external' ? !!opt.orbit : opt.zoom > 1.45
  const togglePreset = () => {
    if (alternate) {
      reset()
      return
    }
    const next = { ...defaults, mode: opt.mode, sensor: opt.sensor }
    if (opt.mode === 'orbital') next.zoom = min
    else if (opt.mode === 'external') {
      next.orbit = 0.93
      next.zoom = 2.14
    } else next.zoom = 1.87
    setOpt(next)
  }
  return (
    <div className="im-root" data-mode={opt.mode} data-vessel={e.id}>
      <div className="im-viewport">
        <header className="im-top">
          <VesselPicker e={e} choose={choose} />
          <span className="im-divider" />
          <CameraTabs mode={opt.mode} change={change} />
          <span className="push" />
          <button className="btn im-recordings" onClick={record}>
            <Film />
            Recordings
          </button>
          <Button
            label="Pin camera to map"
            onClick={() => {
              m.setFeed({ vessel: e, optics: opt })
              m.locate(e.id, true, m.camera.z, m.sampleTime())
            }}
          >
            <PictureInPicture2 />
          </Button>
          <Button label="Save frame (C)" disabled={!r} onClick={() => capture.current?.()}>
            <Camera />
          </Button>
          <Button
            label={m.focusMode ? 'Exit focus (F)' : 'Focus camera (F)'}
            onClick={() => m.setFocusMode(!m.focusMode)}
          >
            {m.focusMode ? <Minimize /> : <Maximize />}
          </Button>
          {!details && (
            <Button
              label="Show camera details"
              onClick={() => {
                m.setFocusMode(false)
                setSide(true)
              }}
            >
              <PanelRightOpen />
            </Button>
          )}
        </header>
        <Viewer
          e={e}
          optics={opt}
          setOptics={setOpt}
          showHud={hud}
          capture={capture}
          read={(next) => {
            setFailed(false)
            read(next)
          }}
          reset={reset}
          archived={archive}
          angles={details && shownPane === 'Angles' ? angles : undefined}
          onFailure={() => {
            read(null)
            setFailed(true)
          }}
          unavailable={record}
        />
        <div className="im-foot">
          {(m.focusMode || !m.showTime) && (
            <Button label={m.playing ? 'Pause camera' : 'Resume camera'} onClick={m.togglePlay}>
              {m.playing ? <Pause /> : <Play />}
            </Button>
          )}
          <div className="im-tabs im-palettes" role="group" aria-label="Display palette">
            {palettes.map(([sensor, label]) => (
              <button
                key={sensor}
                aria-pressed={opt.sensor === sensor}
                title={sensor === 'thermal' ? 'Simulated white-hot palette' : label}
                onClick={() => setOpt({ ...opt, sensor })}
              >
                {label}
              </button>
            ))}
          </div>
          <Button label="Toggle telemetry (H)" aria-pressed={hud} onClick={() => setHud(!hud)}>
            <Scan size={16} />
          </Button>
          <span className="push" />
          <span className="im-hint">Drag to {opt.orbit ? 'orbit' : 'pan'} · Scroll to zoom</span>
          <span className="push" />
          <button className="im-alt" onClick={togglePreset}>
            {opt.mode === 'orbital' ? (
              <Map size={15} />
            ) : opt.mode === 'external' ? (
              <Orbit size={15} />
            ) : (
              <ScanLine size={15} />
            )}
            {alternate ? 'Follow vessel' : otherMode}
          </button>
          <span className="im-divider" />
          <Button label="Zoom out (−)" disabled={opt.zoom <= min} onClick={() => zoom(1 / step)}>
            <ZoomOut size={16} />
          </Button>
          <button className="im-magnification" onClick={reset} title="Reset camera (0)">
            {opt.zoom < 0.01 ? 'Wide' : (opt.zoom < 0.1 ? opt.zoom.toFixed(2) : opt.zoom.toFixed(1)) + '×'}
          </button>
          <Button label="Zoom in (+)" disabled={opt.zoom >= max} onClick={() => zoom(step)}>
            <ZoomIn size={16} />
          </Button>
          <Button label="Reset camera (0)" onClick={reset}>
            <RotateCcw size={15} />
          </Button>
        </div>
      </div>
      {details && (
        <Geometry
          e={e}
          readout={r}
          opt={opt}
          pane={shownPane}
          setPane={setPane}
          angles={angles}
          change={change}
          hide={() => setSide(false)}
          choose={choose}
        />
      )}
      {archive && <Recordings mode={opt.mode} close={closeArchive} open={openMoment} />}
    </div>
  )
}
