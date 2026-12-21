import { useLayoutEffect, useRef, useState } from 'react'
import {
  ChevronDown,
  ChevronUp,
  GripVertical,
  LocateFixed,
  Maximize2,
  Pause,
  Play,
  RotateCcw,
  X,
} from 'lucide-react'
import { useMission, type PinnedFeed } from '../mission'
import { clamp } from '../geo'
import { Button } from '../ui'
import { CameraTabs } from './controls'
import { defaults, type Optics, type CameraMode } from './simulation'
import { Viewer } from './Viewer'
import './map-camera.css'

type XY = { x: number; y: number }
// The camera unmounts with the map, so keep the position the user chose.
let placed: XY | null = null

// This view follows a designated vessel even when the map selection changes.
// Only the mission clock drives it. There is no separate player or video loop.
export function MapCamera({ feed }: { feed: PinnedFeed }) {
  const m = useMission()
  const { vessel, optics } = feed
  const box = useRef<HTMLElement>(null)
  const capture = useRef<null | (() => void)>(null)
  const drag = useRef<(XY & { id: number }) | null>(null)
  const [collapsed, collapse] = useState(false)
  const [size, resize] = useState({ w: 0, h: 0 })
  const [pos, setPos] = useState<XY | null>(placed)
  const move = (next: XY | null) => {
    placed = next
    setPos(next)
  }
  const [frameTime, stamp] = useState<number | null>(null)
  useLayoutEffect(() => {
    const el = box.current!.parentElement!
    const measure = () => resize({ w: el.clientWidth, h: el.clientHeight })
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    measure()
    return () => observer.disconnect()
  }, [])
  const width = Math.max(
    1,
    Math.min(size.w - 16, Math.max(280, Math.min(455, size.w * 0.45, ((size.h * 0.5 - 94) * 16) / 9))),
  )
  const height = collapsed ? 36 : Math.round((width * 9) / 16) + 74
  const x = clamp(pos?.x ?? 12, 8, Math.max(8, size.w - width - 8))
  const y = clamp(pos?.y ?? size.h - height - 30, 8, Math.max(8, size.h - height - 8))
  const setOptics = (opt: Optics) => m.setFeed({ vessel, optics: opt })
  const angle = (mode: CameraMode) => setOptics({ ...defaults, mode, sensor: optics.sensor })
  const open = () => m.navigate('imagery', vessel.id)
  return (
    <section
      ref={box}
      className="map-camera"
      aria-label="Pinned camera"
      data-vessel={vessel.id}
      data-mode={optics.mode}
      data-seconds={frameTime}
      style={{ width, height, left: x, top: y, visibility: size.w ? 'visible' : 'hidden' }}
    >
      <header>
        <button
          className="map-camera-grip"
          title="Drag to move, or use arrow keys. Home restores the default position."
          onPointerDown={(e) => {
            if (e.button !== 0) return
            drag.current = { x: e.clientX - x, y: e.clientY - y, id: e.pointerId }
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={(e) => {
            const d = drag.current
            if (d && e.pointerId === d.id) move({ x: e.clientX - d.x, y: e.clientY - d.y })
          }}
          onPointerUp={(e) => {
            const d = drag.current
            if (d && e.pointerId === d.id) move({ x: e.clientX - d.x, y: e.clientY - d.y })
            drag.current = null
          }}
          onLostPointerCapture={() => {
            drag.current = null
          }}
          onDoubleClick={() => move(null)}
          onKeyDown={(e) => {
            const step = e.shiftKey ? 64 : 12
            if (e.key === 'Home') move(null)
            else if (e.key === 'ArrowUp') move({ x, y: y - step })
            else if (e.key === 'ArrowDown') move({ x, y: y + step })
            else if (e.key === 'ArrowLeft') move({ x: x - step, y })
            else if (e.key === 'ArrowRight') move({ x: x + step, y })
            else return
            e.preventDefault()
            e.stopPropagation()
          }}
        >
          <GripVertical size={15} />
          <strong>{vessel.name}</strong>
        </button>
        <Button
          label="Locate camera vessel"
          onClick={() => m.locate(vessel.id, true, m.camera.z, m.sampleTime())}
        >
          <LocateFixed />
        </Button>
        <Button label={collapsed ? 'Restore camera' : 'Minimize camera'} onClick={() => collapse((v) => !v)}>
          {collapsed ? <ChevronUp /> : <ChevronDown />}
        </Button>
        <Button label="Expand camera" onClick={open}>
          <Maximize2 />
        </Button>
        <Button label="Close pinned camera" onClick={() => m.setFeed(null)}>
          <X />
        </Button>
      </header>
      <div className="map-camera-view" hidden={collapsed}>
        <Viewer
          e={vessel}
          optics={optics}
          setOptics={setOptics}
          read={(info) => stamp(info.f.time)}
          showHud={true}
          capture={capture}
          reset={() => angle(optics.mode)}
          archived={collapsed}
          unavailable={open}
          onFailure={() => stamp(null)}
          fallbackLabel="Open imagery"
        />
        <footer>
          <Button label={m.playing ? 'Pause mission clock' : 'Play mission clock'} onClick={m.togglePlay}>
            {m.playing ? <Pause fill="currentColor" /> : <Play fill="currentColor" />}
          </Button>
          <CameraTabs mode={optics.mode} change={angle} shortcuts={false} />
          <Button label="Reset pinned camera" onClick={() => angle(optics.mode)}>
            <RotateCcw />
          </Button>
        </footer>
      </div>
    </section>
  )
}
