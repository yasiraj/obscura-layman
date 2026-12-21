import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent as PE } from 'react'
import {
  MousePointer2,
  MapPin,
  Ruler,
  Plus,
  Minus,
  LocateFixed,
  ChevronRight,
  Layers,
  PanelLeftOpen,
  CircleDashed,
  Pentagon,
  Route,
  Maximize,
  Minimize,
  SquareDashedMousePointer,
  Undo2,
  X,
  Bookmark,
  Info,
  ChevronDown,
} from 'lucide-react'
import { useMission } from '../mission'
import { Button, Pop, Copy, MarkerCheck } from '../ui'
import { maps } from '../catalog'
import type { BaseMap, Mark, Point, Tool } from '../model'
import { Geometry, Scene, useVisible } from './Scene'
import { adjusted, clamp, coords, distance, geoToScreen, height, km, length, screenToGeo, width } from '../geo'
import './map.css'

export const tools = [
  ['select', 'Select and pan', MousePointer2, 'V'],
  ['box', 'Box select', SquareDashedMousePointer, 'B'],
  ['pin', 'Add pin', MapPin, 'P'],
  ['line', 'Draw line', Route, 'L'],
  ['polygon', 'Draw polygon', Pentagon, 'A'],
  ['ring', 'Draw circle', CircleDashed, 'C'],
  ['measure', 'Measure distance', Ruler, 'M'],
] as const
const guidance: Record<Tool, string> = {
  select: '',
  box: 'Drag a rectangle around objects',
  pin: 'Choose a location for the pin',
  line: 'Click to add points',
  polygon: 'Click to draw a boundary',
  ring: 'Choose the center, then the radius',
  measure: 'Choose two or more points',
}
function BasemapMenu({ compact = false }: { compact?: boolean }) {
  const m = useMission()
  return (
    <Pop
      label="Switch basemap"
      align={compact ? 'right' : 'left'}
      up
      className={compact ? 'icon-btn' : 'map-picker'}
      trigger={
        compact ? (
          <Layers />
        ) : (
          <>
            <img src={maps[m.baseMap].src} alt="" />
            <span>{maps[m.baseMap].title}</span>
            <ChevronDown size={14} />
          </>
        )
      }
    >
      {() => (
        <>
          <div className="menu-caption">Basemap</div>
          {Object.entries(maps).map(([k, map]) => (
            <button key={k} className="base-option" onClick={() => m.setBase(k as BaseMap)}>
              <img src={map.src} alt="" />
              <span>
                {map.title}
                <small>{map.desc}</small>
              </span>
              <MarkerCheck ok={m.baseMap === k} />
            </button>
          ))}
          <hr />
          <button onClick={() => m.setModal('about')}>
            <Info />
            Imagery credits
          </button>
        </>
      )}
    </Pop>
  )
}
export { BasemapMenu }

// The first click of a possible double-click, with the view it was made in.
type Tap = {
  at: number
  x: number
  y: number
  id: string | null
  selected: string | null
  p: Point
  anchor: Point
  cam: ReturnType<typeof adjusted>
  w: number
  h: number
}
type Drag = { p: Point; id: string | null; mark: string | null; center: Point; moved: boolean; pinch?: boolean }
export default function OperationalMap() {
  const m = useMission(),
    data = useVisible()
  const host = useRef<HTMLDivElement>(null)
  const svg = useRef<SVGSVGElement>(null)
  const [{ w, h, ready }, setSize] = useState({ w: 820, h: 660, ready: false })
  const [cursor, setCursor] = useState<Point | null>(null)
  const [points, setPoints] = useState<Point[]>([])
  const [hover, setHover] = useState<string | null>(null)
  const [focused, setFocused] = useState<string | null>(null)
  const [finished, setFinished] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [bounds, setBounds] = useState<[Point, Point] | null>(null)
  const drag = useRef<Drag | null>(null)
  const touch = useRef(new Map<number, Point>())
  const pinch = useRef<{ d: number; z: number; anchor: Point } | null>(null)
  const tap = useRef<Tap | null>(null)
  const framed = useRef<{ id: string | null; w: number; h: number; inside: boolean } | null>(null)
  const target = m.follow ? data.find((item) => item.e.id === m.follow)?.point : null
  const cam = adjusted(target ? { x: target[0], y: target[1], z: m.camera.z } : m.camera, w, h)
  const { scale } = cam
  const project = (p: Point) => geoToScreen(p, cam, w, h)
  const projectBack = (p: Point) => screenToGeo(p, cam, w, h)
  const origin = project([0, 0])
  const positionText = coords(cursor || [cam.x, cam.y], 4).join('  ')
  const zoom = (next: number, p: Point = [w / 2, h / 2], anchor?: Point) => {
    const z = adjusted({ ...cam, z: next }, w, h).z
    // Zooming keeps a followed object centred. Only panning, or a pinch, lets go of it.
    if (target && !anchor) {
      m.setCamera({ x: target[0], y: target[1], z })
      return
    }
    anchor ??= projectBack(p)
    const factor = (scale * z) / cam.z
    m.setCamera({ z, x: anchor[0] - (p[0] - w / 2) / factor, y: anchor[1] - (p[1] - h / 2) / factor })
    if (p[0] !== w / 2 || p[1] !== h / 2) m.setFollow(null)
  }
  const wheel = useRef<(e: WheelEvent) => void>(() => {})
  wheel.current = (e) => {
    e.preventDefault()
    const rect = host.current!.getBoundingClientRect()
    zoom(cam.z * Math.exp(clamp(-e.deltaY * (e.ctrlKey ? 0.007 : 0.002), -0.6, 0.6)), [
      e.clientX - rect.left,
      e.clientY - rect.top,
    ])
  }
  useLayoutEffect(() => {
    const el = host.current!
    const resize = () => {
      if (el.clientWidth > 1 && el.clientHeight > 1)
        setSize({ w: el.clientWidth, h: el.clientHeight, ready: true })
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(el)
    const listener = (e: WheelEvent) => wheel.current(e)
    el.addEventListener('wheel', listener, { passive: false })
    return () => {
      ro.disconnect()
      el.removeEventListener('wheel', listener)
    }
  }, [])
  // Keep the stored camera on the followed object, so the view stays put when following ends.
  const followX = target?.[0],
    followY = target?.[1]
  const { setCamera } = m
  useEffect(() => {
    if (followX === undefined || followY === undefined) return
    setCamera((c) => (c.x === followX && c.y === followY ? c : { ...c, x: followX, y: followY }))
  }, [followX, followY, setCamera])
  // Opening a side panel narrows the map. Pan just enough to keep a visible selection in view.
  const selectedPoint = data.find((item) => item.e.id === m.selectedId)?.point
  const selectedAt = selectedPoint ? project(selectedPoint) : null
  useLayoutEffect(() => {
    if (!ready || m.mobile) return
    const last = framed.current
    const inside =
      !!selectedAt && selectedAt[0] >= 0 && selectedAt[0] <= w && selectedAt[1] >= 0 && selectedAt[1] <= h
    framed.current = { id: m.selectedId, w, h, inside }
    if (!selectedAt || m.follow || !last?.inside || last.id !== m.selectedId) return
    if (last.w === w && last.h === h) return
    const dx = selectedAt[0] - clamp(selectedAt[0], 48, Math.max(48, w - 84)),
      dy = selectedAt[1] - clamp(selectedAt[1], 72, Math.max(72, h - 64))
    if (dx || dy) m.setCamera({ x: cam.x + dx / scale, y: cam.y + dy / scale, z: cam.z })
  })
  useEffect(() => {
    setPoints([])
    setFinished(false)
    setBounds(null)
    setHover(null)
  }, [m.tool])
  const finish = () => {
    if (m.tool === 'measure') {
      if (points.length > 1) setFinished(true)
      return
    }
    if ((m.tool === 'line' && points.length > 1) || (m.tool === 'polygon' && points.length > 2))
      m.annotate(points, m.tool)
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const from = e.target as HTMLElement
      // Shortcuts keep working after a button or the time slider was used. Enter still presses a button.
      if (
        m.modal ||
        m.view !== 'map' ||
        from.matches('input:not([type=range]),textarea,select,[contenteditable]') ||
        (e.key === 'Enter' && from.matches('button'))
      )
        return
      const key = e.key.toLowerCase()
      if (key === 'enter' && points.length > 1) {
        e.preventDefault()
        finish()
      } else if ((key === 'backspace' || (key === 'z' && (e.ctrlKey || e.metaKey))) && points.length) {
        e.preventDefault()
        setPoints((p) => p.slice(0, -1))
        setFinished(false)
      } else if (e.metaKey || e.ctrlKey || e.altKey) return
      else if (key === '+' || key === '=') zoom(cam.z * 1.35)
      else if (key === '-') zoom(cam.z / 1.35)
      else if (key === '0') m.goHome()
      else if (key === 'f') m.setFocusMode(!m.focusMode)
      else {
        const t = tools.find((t) => t[3].toLowerCase() === key)
        if (t) m.activateTool(t[0])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })
  const xy = (ev: PE): Point => {
    const rect = svg.current!.getBoundingClientRect()
    return [ev.clientX - rect.left, ev.clientY - rect.top]
  }
  const objectOf = (ev: PE) => (ev.target as Element).closest('[data-id]')?.getAttribute('data-id') || null
  function down(ev: PE<SVGSVGElement>) {
    if (ev.button === 2) return
    const p = xy(ev)
    touch.current.set(ev.pointerId, p)
    if (touch.current.size === 2) {
      const [a, b] = [...touch.current.values()]
      pinch.current = {
        d: Math.max(1, distance(a, b)),
        z: cam.z,
        anchor: projectBack([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]),
      }
      if (drag.current) drag.current.pinch = true
    } else if (touch.current.size === 1) {
      drag.current = {
        p,
        id: objectOf(ev),
        mark: (ev.target as Element).closest('[data-mark]')?.getAttribute('data-mark') || null,
        center: [cam.x, cam.y],
        moved: false,
      }
    }
    ev.currentTarget.setPointerCapture(ev.pointerId)
  }
  function move(ev: PE<SVGSVGElement>) {
    const p = xy(ev)
    setCursor(projectBack(p))
    if (touch.current.has(ev.pointerId)) touch.current.set(ev.pointerId, p)
    if (pinch.current && touch.current.size === 2) {
      const [a, b] = [...touch.current.values()]
      const { d, z, anchor } = pinch.current
      zoom((z * distance(a, b)) / d, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], anchor)
      return
    }
    const d = drag.current
    if (!d) {
      setHover(m.tool === 'select' ? objectOf(ev) : null)
      return
    }
    if (d.pinch || (!d.moved && distance(d.p, p) < 4)) return
    d.moved = true
    if (m.tool === 'box') {
      setBounds([d.p, p])
      return
    }
    setDragging(true)
    setHover(null)
    m.setFollow(null)
    m.setCamera({
      x: d.center[0] - (p[0] - d.p[0]) / scale,
      y: d.center[1] - (p[1] - d.p[1]) / scale,
      z: cam.z,
    })
  }
  function up(ev: PE<SVGSVGElement>) {
    const d = drag.current
    touch.current.delete(ev.pointerId)
    if (touch.current.size < 2) pinch.current = null
    if (!touch.current.size) drag.current = null
    setDragging(false)
    if (!d || d.pinch || ev.type === 'pointercancel') {
      setBounds(null)
      return
    }
    const p = xy(ev),
      pt = projectBack(p)
    if (d.moved) {
      if (bounds && m.tool === 'box') {
        const ids = data
          .filter(({ point }) => {
            const [x, y] = project(point!)
            return (
              x >= Math.min(p[0], d.p[0]) &&
              x <= Math.max(p[0], d.p[0]) &&
              y >= Math.min(p[1], d.p[1]) &&
              y <= Math.max(p[1], d.p[1])
            )
          })
          .map(({ e }) => e.id)
        setBounds(null)
        m.setBox(ids)
        m.activateTool('select')
        m.setDrawer('layers')
      }
      return
    }
    if (m.tool === 'select') {
      // Selecting can resize the map under the pointer, so the second click of a double-click
      // must not be read as a new choice.
      const first = tap.current
      if (first && ev.timeStamp - first.at < 450 && Math.hypot(ev.clientX - first.x, ev.clientY - first.y) < 6)
        return
      tap.current = {
        at: ev.timeStamp,
        x: ev.clientX,
        y: ev.clientY,
        id: d.id || d.mark,
        selected: m.selectedId,
        p,
        anchor: pt,
        cam,
        w,
        h,
      }
      if (d.mark) {
        openMark(d.mark)
      } else {
        m.select(d.id)
        setHover(null)
      }
    } else if (m.tool === 'pin') {
      m.annotate([pt], 'pin')
    } else if (m.tool === 'ring' && points.length) {
      if (distance(points[0], pt) > 0.15) m.annotate([points[0], pt], 'ring')
    } else if (m.tool !== 'box') {
      if (finished) {
        setPoints([pt])
        setFinished(false)
        return
      }
      if (points.length > 2 && m.tool === 'polygon' && distance(points[0], pt) < 10 / scale) {
        finish()
        return
      }
      if (!points.length || distance(points.at(-1)!, pt) > 1 / scale) setPoints((prev) => [...prev, pt])
    }
  }
  const openMark = (id: string) => {
    m.setDraft(m.marks.find((mark) => mark.id === id)!)
    m.setModal('annotation')
  }
  const markPts = cursor && !dragging && !finished && points.length ? [...points, cursor] : points
  const scaleKm = m.units === 'km' ? 1 : 1.852
  const step =
    [0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 25, 50, 100].filter((k) => (k * scaleKm * scale) / km < 98).at(-1) || 0.1
  const draw = m.tool !== 'select'
  const running =
    (m.tool === 'measure' || m.tool === 'line') && length(markPts) * scale > 2
      ? m.unit(length(markPts) * km)
      : ''
  const showToolbar = !m.focusMode && !m.mobileInspect
  return (
    <div
      className={'op-map ' + m.baseMap + (draw ? ' drawing' : '') + (dragging ? ' dragging' : '')}
      ref={host}
    >
      <div
        className="map-base"
        style={{
          backgroundImage: 'url(' + maps[m.baseMap].src + ')',
          transform: 'translate(' + origin[0] + 'px,' + origin[1] + 'px) scale(' + scale + ')',
          width,
          height,
        }}
      />
      <svg
        className="scene"
        ref={svg}
        width={w}
        height={h}
        aria-label="Asterian Strait operational map"
        role="group"
        tabIndex={0}
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onPointerLeave={() => {
          setCursor(null)
          setHover(null)
        }}
        onContextMenu={(ev) => {
          ev.preventDefault()
          if (draw) m.activateTool('select')
        }}
        onFocus={(e) => {
          const el = e.target as Element
          setFocused(el.matches(':focus-visible') ? el.getAttribute('data-id') : null)
        }}
        onBlur={() => setFocused(null)}
        onKeyDown={(e) => {
          const el = e.target as Element
          const id = el.getAttribute('data-id'),
            mark = el.getAttribute('data-mark')
          // While drawing, Enter finishes the shape even if the last click focused an object.
          if (!draw && (id || mark) && ['Enter', ' '].includes(e.key)) {
            e.preventDefault()
            e.stopPropagation()
            if (id) m.select(id)
            else openMark(mark!)
          }
          if (e.key.startsWith('Arrow')) {
            e.preventDefault()
            m.setFollow(null)
            m.setCamera({
              x: cam.x + ((e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0) * 48) / scale,
              y: cam.y + ((e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0) * 48) / scale,
              z: cam.z,
            })
          }
        }}
        onDoubleClick={() => {
          if (draw) finish()
          else {
            const first = tap.current
            if (!first || first.id) return
            if (first.selected) m.select(first.selected)
            if (target) {
              zoom(cam.z * 1.6)
              return
            }
            const { cam: c, p, anchor } = first
            const z = adjusted({ ...c, z: c.z * 1.6 }, first.w, first.h).z,
              factor = (c.scale * z) / c.z
            m.setCamera({
              z,
              x: anchor[0] - (p[0] - first.w / 2) / factor,
              y: anchor[1] - (p[1] - first.h / 2) / factor,
            })
          }
        }}
      >
        <Scene camera={cam} w={w} h={h} data={data} hover={hover} focused={draw ? null : focused} />
        {points.length > 0 && draw && (
          <Geometry
            obj={{
              type: m.tool === 'measure' ? 'line' : (m.tool as Mark['type']),
              points: markPts,
              id: 'draft',
              name: '',
              color: '#ffd466',
            }}
            project={project}
            scale={scale}
            view={[w, h]}
            editing
          />
        )}
        {bounds && (
          <rect
            x={Math.min(bounds[0][0], bounds[1][0])}
            y={Math.min(bounds[0][1], bounds[1][1])}
            width={Math.abs(bounds[0][0] - bounds[1][0])}
            height={Math.abs(bounds[0][1] - bounds[1][1])}
            stroke="#6dbaff"
            strokeDasharray="4 2"
            fill="#6dbaff"
            fillOpacity=".15"
          />
        )}
      </svg>
      {showToolbar && (
        <div className="floating map-tools" role="toolbar" aria-label="Map tools">
          {(m.mobile || !m.leftOpen) && (
            <>
              <Button label="Open map layers" onClick={() => m.setDrawer(m.panel)}>
                <PanelLeftOpen />
              </Button>
              <span className="rule" />
            </>
          )}
          {tools.map(([id, title, I, key], i) => (
            <span key={id} className={'tool slot-' + i}>
              {i === 2 && <span className="rule" />}
              <Button
                label={title + ' (' + key + ')'}
                aria-pressed={m.tool === id}
                onClick={() => m.activateTool(id === m.tool ? 'select' : id)}
              >
                <I />
              </Button>
            </span>
          ))}
        </div>
      )}
      {m.activeList && !draw && (
        <button className="active-set" title="Show all objects" onClick={() => m.isolateList(null)}>
          <Layers size={14} color={m.lists.find((l) => l.id === m.activeList)?.color} />
          <span>{m.lists.find((l) => l.id === m.activeList)?.name}</span>
          <X size={13} />
        </button>
      )}
      {draw && (
        <div className="floating drawing-info">
          <span>{running || guidance[m.tool]}</span>
          {points.length > 0 && (
            <Button
              label="Undo point"
              onClick={() => {
                setPoints(points.slice(0, -1))
                setFinished(false)
              }}
            >
              <Undo2 />
            </Button>
          )}
          {((m.tool === 'polygon' && points.length >= 3) ||
            ((m.tool === 'line' || m.tool === 'measure') && points.length >= 2)) &&
            !finished && (
              <button className="text-btn" onClick={finish}>
                Finish
              </button>
            )}
          {finished && (
            <button className="text-btn" onClick={() => m.annotate(points, 'line')}>
              Save
            </button>
          )}
          <Button label="Cancel drawing" onClick={() => m.activateTool('select')}>
            <X />
          </Button>
        </div>
      )}
      <div className="top-map-right">
        <Button
          label={m.focusMode ? 'Exit focus mode' : 'Focus mode (F)'}
          className="floating"
          onClick={() => {
            m.setFocusMode(!m.focusMode)
            m.setMobileInspect(false)
          }}
        >
          {m.focusMode ? <Minimize /> : <Maximize />}
        </Button>
      </div>
      {!m.mobileInspect && (
        <div className="map-controls">
          <div className="compass" title="North up" aria-label="North up">
            <b>N</b>
            <svg viewBox="0 0 28 28">
              <path fill="#eef8ff" d="M14 2 22 24 14 19 6 24Z" />
              <path fill="#ff756d" d="M14 2 14 19 6 24Z" />
            </svg>
          </div>
          <div className="floating control-stack">
            <Button label="Zoom in" onClick={() => zoom(cam.z * 1.35)} disabled={cam.z >= 7.999}>
              <Plus />
            </Button>
            <Button
              label="Zoom out"
              onClick={() => zoom(cam.z / 1.35)}
              disabled={w / scale >= width - 0.01 || h / scale >= height - 0.01}
            >
              <Minus />
            </Button>
            <Button label="Reset map view (0)" onClick={m.goHome}>
              <LocateFixed />
            </Button>
          </div>
          <div className="floating control-stack">
            <BasemapMenu compact />
            <Button label="Bookmark map view" onClick={() => m.setModal('snapshot')}>
              <Bookmark />
            </Button>
          </div>
        </div>
      )}
      <div className="geo-status">
        <div className="scale-bar" style={{ width: (step * scaleKm * scale) / km }}>
          <span>
            {step} {m.units}
          </span>
        </div>
        {m.showPosition && <Copy value={positionText}>{positionText}</Copy>}
        <button className="map-credits" onClick={() => m.setModal('about')}>
          Map data
        </button>
      </div>
      {m.follow && (
        <button className="following" onClick={() => m.setFollow(null)}>
          <LocateFixed size={14} />
          Following {m.entity?.name}
          <X size={14} />
        </button>
      )}
      {m.mobile && !m.mobileInspect && m.entity && !draw && !m.focusMode && (
        <button className="compact-selection" onClick={() => m.setMobileInspect(true)}>
          <i style={{ background: m.entity.color }} />
          {m.entity.name}
          <ChevronRight size={15} />
        </button>
      )}
    </div>
  )
}
