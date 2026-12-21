import { useMemo } from 'react'

import { useMission } from '../mission'
import type { Point, Mark } from '../model'
import { position, tail, adjusted, length, area, distance, km, geoToScreen } from '../geo'
import { entities, locations, events } from '../data'
import { SymbolMark } from './Symbols'
import { kinds } from '../catalog'

type Projection = (p: Point) => Point
type Rect = [number, number, number, number]
type Camera = ReturnType<typeof adjusted>
export function pathString(pts: Point[]) {
  return pts.map((p) => p[0].toFixed(2) + ',' + p[1].toFixed(2)).join(' ')
}
function wedge(cx: number, cy: number, r: number, heading: number, spread: number) {
  function end(angle: number) {
    return cx + Math.sin((angle * Math.PI) / 180) * r + ' ' + (cy - Math.cos((angle * Math.PI) / 180) * r)
  }
  return (
    'M' +
    cx +
    ' ' +
    cy +
    ' L' +
    end(heading - spread) +
    ' A' +
    r +
    ' ' +
    r +
    ' 0 0 1 ' +
    end(heading + spread) +
    ' Z'
  )
}
export function useVisible() {
  const { layers, hidden, time, lists, activeList } = useMission()
  const filter = lists.find((set) => set.id === activeList)
  return useMemo(
    () =>
      entities
        .filter(
          (e) =>
            (!filter || filter.ids.includes(e.id)) &&
            e.point &&
            e.layer &&
            layers[e.layer] &&
            !hidden.includes(e.id) &&
            (e.kind !== 'report' || (events.find((ev) => ev.entityId === e.id)?.at || 0) <= time) &&
            (e.kind !== 'aircraft' || (time >= (e.start ?? 0) && time <= (e.end ?? 21600))),
        )
        .map((e) => ({ e, ...position(e, time) })),
    [layers, hidden, time, filter],
  )
}

function FeatureLayer({
  data,
  project,
  scale,
}: {
  data: ReturnType<typeof useVisible>
  project: Projection
  scale: number
}) {
  const { layers, selectedId } = useMission()
  return (
    <>
      {layers.coverage &&
        data
          .filter(({ e }) => e.kind === 'station')
          .map(({ e, point }) => {
            const [x, y] = project(point!),
              r = e.radius! * scale
            return (
              <g key={e.id} pointerEvents="none">
                <path
                  d={wedge(x, y, r, e.course!, 31)}
                  fill="#4caef3"
                  fillOpacity=".105"
                  stroke="#74c6ff"
                  strokeOpacity=".49"
                  strokeWidth="1"
                />
                <path
                  d={wedge(x, y, r * 0.72, e.course!, 31)}
                  fill="#4cb5ff"
                  fillOpacity=".045"
                  stroke="#87d3fa"
                  strokeOpacity=".23"
                  strokeDasharray="4 5"
                />
                <path
                  d={wedge(x, y, r * 0.46, e.course!, 31)}
                  fill="#4cb5ff"
                  fillOpacity=".065"
                  stroke="#87d3fa"
                  strokeOpacity=".30"
                  strokeDasharray="4 5"
                />
                <circle
                  cx={x}
                  cy={y}
                  r={r}
                  stroke="#7ecbf8"
                  fill="none"
                  strokeWidth="1"
                  strokeDasharray="6 6"
                  opacity=".24"
                />
              </g>
            )
          })}
      {data
        .filter(({ e }) => e.kind === 'zone')
        .map(({ e, point }) => {
          const [x, y] = project(point!),
            r = (e.radius || 0) * scale,
            red = e.id === 'ZON-001',
            selected = selectedId === e.id
          const style = {
            stroke: e.color,
            strokeWidth: selected ? 2 : 1.45,
            fill: e.color,
            fillOpacity: selected ? 0.21 : red ? 0.145 : 0.065,
            strokeDasharray: red ? '7 4' : '6 5',
          }
          const pts = pathString((e.polygon || []).map(project))
          return (
            <g key={e.id} role="button" tabIndex={0} aria-label={e.name} data-id={e.id} className="map-feature">
              {e.polygon ? (
                <>
                  <polygon points={pts} {...style} />
                  {red && <polygon points={pts} fill="url(#zoneHatch)" />}
                </>
              ) : (
                <>
                  <circle cx={x} cy={y} r={r} {...style} />
                  <circle
                    cx={x}
                    cy={y}
                    r={r * 0.64}
                    stroke={e.color}
                    strokeWidth=".8"
                    opacity=".52"
                    fill="none"
                  />
                </>
              )}
              {layers.labels && (
                <text
                  className="zone-label"
                  fill={e.color}
                  textAnchor="middle"
                  x={x}
                  y={y + (red ? 42 : r ? -r - 10 : 0)}
                >
                  {e.label}
                </text>
              )}
              {selected && <circle cx={x} cy={y} r={12} fill="none" stroke="#fff" strokeWidth="1.5" />}
            </g>
          )
        })}
    </>
  )
}

type Unit = (km: number) => string
/** Text and placement of a shape's label. A shape being drawn is labelled at the
 * pointer, a saved one at its first visible point. Labels flip away from the edge. */
function markLabel(obj: Mark, project: Projection, unit: Unit, [w, h]: Point, editing = false) {
  const pts = obj.points.map(project)
  const size =
    obj.type === 'ring'
      ? unit(distance(obj.points[0], obj.points[1] || obj.points[0]) * km)
      : obj.type === 'polygon'
        ? area(obj.points).toFixed(1) + ' km²'
        : obj.type === 'pin'
          ? ''
          : unit(length(obj.points) * km)
  const text = (obj.name || '') + (size ? (obj.name ? ' · ' : '') + size : '')
  const [px, py] = editing ? pts.at(-1)! : pts.find(([x, y]) => x > 0 && y > 0 && x < w && y < h) || pts[0]
  const wide = text.length * 6.7,
    gap = editing ? 14 : 9
  const flip = px + gap + wide > w - 6 && px - gap - wide > 6
  const x = flip ? px - gap - wide : px + gap,
    y = py - 12 < 16 ? py + 22 : py - 12
  const rect: Rect = [x - 5, y - 13, x + wide + 5, y + 6]
  return { text, x: flip ? px - gap : x, y, flip, rect }
}
export function Geometry({
  obj,
  project,
  scale,
  view,
  editing = false,
}: {
  obj: Mark
  project: Projection
  scale: number
  view: Point
  editing?: boolean
}) {
  const { unit } = useMission()
  const [x, y] = project(obj.points[0])
  const coords = pathString(obj.points.map(project)),
    r = distance(obj.points[0], obj.points[1] || obj.points[0]) * scale
  const color = obj.color
  const s = {
    fill: color,
    stroke: color,
    fillOpacity: 0.12,
    strokeWidth: 1.8,
    strokeDasharray: editing ? '5 4' : '',
  }
  const label = markLabel(obj, project, unit, view, editing)
  const [left, top, right, bottom] = label.rect
  // Each leg of a route gets its own length while drawing, where the leg is long enough to hold it.
  const legs =
    editing && obj.type === 'line' && obj.points.length > 2
      ? obj.points.slice(1).flatMap((p, i) => {
          const a = project(obj.points[i]),
            b = project(p)
          const at: Point = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]
          const box: Rect = [at[0] - 28, at[1] - 10, at[0] + 28, at[1] + 10]
          return distance(a, b) < 90 || collides(box, [label.rect])
            ? []
            : [{ at, text: unit(distance(obj.points[i], p) * km) }]
        })
      : []
  return (
    <g
      {...(editing
        ? { className: 'inert' }
        : {
            'data-mark': obj.id,
            className: 'map-feature',
            role: 'button',
            tabIndex: 0,
            'aria-label': 'Edit annotation ' + label.text,
          })}
    >
      {obj.type === 'pin' && (
        <path
          d="M0 0C-2-3-9-10-9-17A9 9 0 1 1 9-17C9-10 2-3 0 0Z"
          transform={'translate(' + x + ' ' + y + ')'}
          fill={color}
          stroke="#10151a"
          strokeWidth="1.5"
        />
      )}
      {obj.type === 'ring' && <circle {...s} cx={x} cy={y} r={r} />}
      {obj.type === 'polygon' && <polygon points={coords} {...s} />}
      {editing && <polyline className="draft-casing" points={coords} />}
      {(obj.type === 'line' || editing) && <polyline {...s} points={coords} fill="none" />}
      {obj.points.map((p, i) => {
        const [cx, cy] = project(p)
        return <circle key={i} r="3" cx={cx} cy={cy} fill={color} stroke="#102332" />
      })}
      {legs.map(({ at, text }, i) => (
        <text key={i} x={at[0]} y={at[1] + 4} textAnchor="middle" className="map-ink leg-label" fill={color}>
          {text}
        </text>
      ))}
      {editing && label.text && (
        <rect className="draft-plate" x={left} y={top} width={right - left} height={bottom - top} rx="3" />
      )}
      <text
        x={label.x}
        y={label.y}
        textAnchor={label.flip ? 'end' : 'start'}
        className={'map-ink' + (editing ? ' draft-label' : '')}
        fill={color}
      >
        {label.text}
      </text>
    </g>
  )
}
function collides(rect: Rect, blocks: Rect[]) {
  return blocks.some((r) => rect[0] < r[2] && rect[2] > r[0] && rect[1] < r[3] && rect[3] > r[1])
}
function Grid({ project, camera, w, h }: { project: Projection; camera: Camera; w: number; h: number }) {
  const step = camera.scale < 0.65 ? 400 : camera.scale > 3 ? 50 : 200
  const xs = Array.from({ length: Math.floor(2240 / step) }, (_, i) => project([i * step, 0])[0]).filter(
    (x) => x > 0 && x < w,
  )
  const ys = Array.from({ length: Math.floor(1740 / step) }, (_, i) => project([0, i * step])[1]).filter(
    (y) => y > 0 && y < h,
  )
  return (
    <g className="inert">
      <g stroke="#c7e4fe" strokeOpacity=".098" strokeWidth="1">
        {xs.map((x) => (
          <path key={x} d={'M' + x + ' 0v' + h} />
        ))}
        {ys.map((y) => (
          <path key={y} d={'M0 ' + y + 'h' + w} />
        ))}
      </g>
      <g stroke="#c7e4fe" strokeOpacity=".3">
        {xs.map((x) => ys.map((y) => <path key={x + ',' + y} d={'M' + (x - 3) + ' ' + y + 'h6m-3 -3v6'} />))}
      </g>
    </g>
  )
}

export function Scene({
  w,
  h,
  camera,
  data,
  hover,
  focused = null,
}: {
  w: number
  h: number
  camera: Camera
  data: ReturnType<typeof useVisible>
  hover: string | null
  /** Reached with the keyboard: labelled like a hovered object, without changing the tab order. */
  focused?: string | null
}) {
  const m = useMission()
  const project: Projection = (p) => geoToScreen(p, camera, w, h)
  const { scale, z } = camera
  const selected = m.selectedId
  const screen = data
    .filter((item) => item.e.kind !== 'zone')
    .map((item) => {
      const [x, y] = project(item.point!)
      return {
        ...item,
        x,
        y,
        priority:
          item.e.id === selected
            ? 999
            : item.e.id === hover
              ? 998
              : item.e.id === focused
                ? 997
                : item.e.priority || 0,
      }
    })
    .filter((v) => v.x > -45 && v.y > -45 && v.x < w + 45 && v.y < h + 45)
    .sort((a, b) => b.priority - a.priority)
  const blocks: Rect[] = screen.map(({ x, y }) => [x - 12, y - 12, x + 12, y + 12])
  blocks.push(
    [0, 0, m.leftOpen ? 270 : 312, 55],
    [w - 66, h - 284, w, h],
    [0, h - 36, w, h],
    [w - 58, 0, w, 56],
  )
  for (const { e, point } of data) {
    if (e.kind !== 'zone' || !point) continue
    const [x, y] = project(point)
    const ty = y + (e.id === 'ZON-001' ? 42 : e.radius ? -e.radius * scale - 10 : 0)
    const pad = (e.label?.length || 8) * 4
    blocks.push([x - pad, ty - 13, x + pad, ty + 4])
  }
  if (m.tool !== 'select' || m.activeList) blocks.push([0, 58, 320, 98])
  if (m.layers.annotations) for (const obj of m.marks) blocks.push(markLabel(obj, project, m.unit, [w, h]).rect)
  const seen: Rect[] = []
  const markers = screen.map(({ e, x, y, course, speed, status, priority }) => {
    const current = e.id === selected,
      hovered = hover === e.id || focused === e.id

    const hide =
      (collides([x - 8, y - 8, x + 8, y + 8], seen) || x < 9 || x > w - 9 || y < 9 || y > h - 9) &&
      !current &&
      !hovered
    if (hide) return null
    seen.push([x - 7, y - 7, x + 7, y + 7])
    const focus = hovered && !current
    const full = current || focus
    const label = e.label || e.name
    const textWidth = label.length * 6.55 + 8
    const lw = focus
      ? Math.max(158, e.name.length * 7.25 + 20)
      : current
        ? Math.max(98, e.name.length * 7.25 + 28)
        : textWidth
    const lh = focus ? 48 : current ? 26 : 16
    const candidates: Point[] = full
      ? [
          [27, -lh / 2],
          [-lw - 26, -lh / 2],
          [-lw / 2, 26],
          [-lw / 2, -lh - 26],
        ]
      : [
          [14, -8],
          [-lw - 14, -8],
          [-lw / 2, 15],
          [-lw / 2, -30],
        ]
    let place: Point | undefined
    const permit = full || (m.layers.labels && (m.showNames || priority > 0 || z > 1.68 || e.kind === 'port'))
    if (permit) {
      place = candidates.find(
        ([a, b]) =>
          x + a > 3 &&
          x + a + lw < w - 4 &&
          y + b > 4 &&
          y + b + lh < h - 5 &&
          !collides([x + a, y + b, x + a + lw, y + b + lh], blocks),
      )
      if (!place && full) place = x + lw + 30 < w ? candidates[0] : candidates[1]
      if (place) blocks.push([x + place[0] - 2, y + place[1] - 2, x + place[0] + lw + 2, y + place[1] + lh + 2])
    }
    const I = kinds[e.kind].icon
    return (
      <g
        role="button"
        key={e.id}
        transform={'translate(' + x + ' ' + y + ')'}
        tabIndex={0}
        aria-label={e.name}
        className={'map-feature feature-' + e.kind + (current ? ' current' : '')}
        data-id={e.id}
      >
        <circle r={current ? 24 : 14} fill="transparent" />
        <SymbolMark e={e} selected={current} course={course} />
        {place && (
          <g
            transform={'translate(' + place[0] + ' ' + place[1] + ')'}
            className={full ? 'map-tag' : 'map-name'}
          >
            {full ? (
              <>
                <rect
                  width={lw}
                  height={lh}
                  rx="3"
                  fill="#0c1723"
                  stroke={current ? '#66baff' : '#5c707e'}
                  strokeWidth={current ? 1.3 : 1}
                />
                {current && <I x={7} y={6} size={14} color={e.color} />}
                <text x={current ? 27 : 10} y={17} fill="#eff8ff" fontSize="12" fontWeight="600">
                  {e.name}
                </text>
                {focus && (
                  <text x={10} y={35} fill="#afc3d8" fontSize="11">
                    {speed !== undefined
                      ? speed.toFixed(1) + ' kn   ·   ' + Math.round(course || 0) + '°'
                      : status || e.kind}
                  </text>
                )}
              </>
            ) : (
              <text
                x={place[0] === 14 ? 0 : lw / 2}
                y="12"
                textAnchor={place[0] === 14 ? 'start' : 'middle'}
                fill={e.kind === 'port' ? '#cee1ee' : e.color}
                className="map-ink"
              >
                {label}
              </text>
            )}
          </g>
        )}
      </g>
    )
  })
  // Paint order is lowest priority first. A focused object keeps its normal place, so Tab moves on from it.
  const rank = ({ e }: (typeof screen)[number]) =>
    e.id === selected ? 999 : e.id === hover ? 998 : e.priority || 0
  const stacked = screen
    .map((item, i) => ({ i, rank: rank(item), order: data.findIndex((d) => d.e === item.e) }))
    .sort((a, b) => a.rank - b.rank || b.order - a.order)
    .map(({ i }) => markers[i])
  const placeLabels =
    m.layers.labels &&
    locations.map(([label, x0, y0, type]) => {
      if (z < 0.82 && type === 'town') return null
      const [x, y] = project([x0, y0])
      const width = label.length * (type === 'town' ? 5.5 : type === 'sea' ? 9 : 10)
      if (x - width / 2 < 5 || x + width / 2 > w - 5 || y < 15 || y > h - 10) return null
      const r: Rect = [x - width / 2, y - 9, x + width / 2, y + 8]
      if (collides(r, blocks)) return null
      blocks.push(r)
      return (
        <text
          key={label}
          className={'geo-label ' + type}
          x={x}
          y={y}
          textAnchor="middle"
          transform={type === 'sea' ? 'rotate(-24 ' + x + ' ' + y + ')' : ''}
        >
          {type === 'town' ? '· ' : ''}
          {label}
        </text>
      )
    })
  return (
    <>
      <defs>
        <pattern
          id="zoneHatch"
          width="8"
          height="8"
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(40)"
        >
          <line x1="0" y1="0" x2="0" y2="8" stroke="#ff6666" strokeWidth="2" strokeOpacity=".23" />
        </pattern>
      </defs>
      {m.layers.grid && <Grid w={w} h={h} project={project} camera={camera} />}
      <g pointerEvents="none">{placeLabels}</g>
      <FeatureLayer data={data} scale={scale} project={project} />
      {m.layers.tracks && (
        <g pointerEvents="none">
          {data.map(({ e, trail }) => {
            if (!e.track || !trail.length) return null
            const current = e.id === selected
            const planned =
              current && e.kind === 'vessel' && e.end! > m.time
                ? [trail.at(-1)!, ...e.track.slice(trail.length - 1)].map(project)
                : []
            const points = tail(
              trail,
              current ? ((m.historyRange / 3600) * e.speed! * 1.852) / km : e.kind === 'aircraft' ? 148 : 38,
            ).map(project)
            const pts = pathString(points)
            return (
              <g key={e.id} opacity={current ? 1 : 0.62}>
                {planned.length > 1 && (
                  <>
                    <polyline
                      points={pathString(planned)}
                      stroke="#73ccff"
                      strokeOpacity=".72"
                      strokeDasharray="6 5"
                      fill="none"
                      strokeWidth="1.4"
                    />
                    {planned.slice(1).map(([x, y], i) => (
                      <circle key={i} cx={x} cy={y} r="2.7" fill="#0e2941" stroke="#64bdfa" />
                    ))}
                  </>
                )}
                {current && (
                  <polyline points={pts} fill="none" stroke="#041627" strokeOpacity=".7" strokeWidth={5} />
                )}
                <polyline
                  points={pts}
                  fill="none"
                  stroke={current ? '#4bbaff' : e.color}
                  strokeWidth={current ? 2.6 : 1.15}
                  strokeDasharray={!current && e.kind === 'aircraft' ? '5 3' : undefined}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {current &&
                  points
                    .slice(0, -1)
                    .map(([x, y], i) => (
                      <circle key={i} cx={x} cy={y} r="3" fill="#142939" stroke="#87d6ff" strokeWidth="1.7" />
                    ))}
              </g>
            )
          })}
        </g>
      )}
      {m.layers.annotations &&
        m.marks.map((obj) => <Geometry key={obj.id} obj={obj} project={project} scale={scale} view={[w, h]} />)}
      {stacked}
    </>
  )
}
