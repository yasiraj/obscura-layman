import { Fragment, type MutableRefObject } from 'react'
import type { AngleCanvases } from './Viewer'
import type { CameraMode } from './simulation'
import { modes } from './controls'
import {
  ArrowUpRight,
  LocateFixed,
  NotebookPen,
  PanelRightClose,
  Ship,
  Network,
  Plane,
  Satellite,
} from 'lucide-react'
import { useMission } from '../mission'
import { clamp, coords, height, width } from '../geo'
import { maps } from '../catalog'
import type { Entity } from '../model'
import { byId } from '../data'
import { Button } from '../ui'
import { degrees, frame, toKnots, type Optics, type Frame } from './simulation'
import { labelAngle, passName, scaleText, sampleText } from './hud'
import type { Readout } from './engine'

function Overhead({ f, opt, r }: { f: Frame; opt: Optics; r?: Readout }) {
  const { drone: d } = f
  const norb = opt.mode !== 'orbital'
  const ratio = 73 / d.radius
  const a = 149 + d.x * ratio,
    b = 92 + d.z * ratio
  const len = f.size.length * ratio
  const beam = Math.max(4.2, f.size.beam * ratio)
  const footprint = clamp((r?.span ?? 430) * 0.5 * ratio, 4.7, 81)
  const half = d.bearing - Math.PI * 0.5
  const dx = Math.sin(half) * footprint,
    dy = -Math.cos(half) * footprint
  const y = b < 51 ? b + 17 : b - 12
  return (
    <svg
      className="im-geometry"
      viewBox="0 0 298 184"
      role="img"
      aria-label="Drone orbit and vessel position, looking north"
    >
      <defs>
        <pattern id="im-grid" x={149 % 23} y="0" width="23" height="23" patternUnits="userSpaceOnUse">
          <path d="M23 0 H0 V23" fill="none" stroke="#95bed727" strokeWidth="1" />
        </pattern>
        <radialGradient id="im-bg">
          <stop offset="0%" stopColor="#162f43" />
          <stop offset="100%" stopColor="#0c1a29" />
        </radialGradient>
      </defs>
      <path d="M0 0H298V184H0Z" fill="url(#im-bg)" />
      <path d="M0 0H298V184H0Z" fill="url(#im-grid)" />
      <g fill="none" stroke="#6b9cb9" strokeWidth=".9">
        <circle cx="149" cy="92" r="73" strokeDasharray="3 3" />
        <circle cx="149" cy="92" r="36.5" strokeOpacity=".48" strokeDasharray="1 3" />
        <path d="M149 13v12M149 159v12M70 92h12M216 92h12" strokeOpacity=".68" />
      </g>
      {norb ? (
        <path
          d={'M' + a + ' ' + b + 'L' + (149 + dx) + ' ' + (92 + dy) + 'L' + (149 - dx) + ' ' + (92 - dy) + 'Z'}
          fill="#75beff1c"
          stroke="#73c4ff83"
          strokeWidth=".8"
        />
      ) : (
        <rect
          x={149 - footprint}
          y={92 - footprint / (r?.aspect || 1.7)}
          width={2 * footprint}
          height={(2 * footprint) / (r?.aspect || 1.7)}
          stroke="#e2c27c"
          fill="#f8de6911"
          strokeWidth=".9"
        />
      )}
      <path d={'M149 92L' + a + ' ' + b} stroke="#b8d3e9" opacity=".7" strokeDasharray="3 4" />
      <g transform={'translate(149,92) rotate(' + degrees(f.course) + ')'}>
        <path d="M0 -8V-100M0 0v100" stroke="#6cbcfda1" strokeDasharray="4 4" />
        <path
          d={
            'M0 ' +
            -len / 2 +
            'Q' +
            beam * 0.6 +
            ' ' +
            -len * 0.33 +
            ' ' +
            beam * 0.5 +
            ' ' +
            -len * 0.12 +
            'V' +
            len * 0.47 +
            'H' +
            -beam * 0.5 +
            'V' +
            -len * 0.12 +
            'Q' +
            -beam * 0.6 +
            ' ' +
            -len * 0.33 +
            ' 0 ' +
            -len / 2
          }
          fill="#56acfa"
          stroke="#bde0ff"
          strokeWidth="1"
        />
        {len > 20 && (
          <rect x={-beam * 0.43} y={len * 0.28} width={beam * 0.86} height={len * 0.076} fill="#d3edff" />
        )}
      </g>
      <g
        transform={'translate(' + a + ',' + b + ') rotate(' + degrees(d.heading) + ')'}
        fill="#f1f8ff"
        stroke="#09182c"
        strokeWidth=".7"
      >
        <path d="M0-9L2-8 2-3 12-2 12 0 2 0 1.2 6 5 7 5 9 -5 9 -5 7 -1.2 6 -2 0 -12 0 -12 -2 -2 -3 -2-8Z" />
      </g>
      <g
        fill="#ceebff"
        fontSize="10.3"
        fontFamily="var(--mono)"
        stroke="#0d1a27"
        strokeWidth={2.7}
        paintOrder="stroke"
      >
        <text x={a > 149 ? a + 12 : a - 12} y={y} textAnchor={a > 149 ? 'start' : 'end'}>
          S-04
        </text>
        <text x="17" y="19" textAnchor="middle">
          N
        </text>
        <path d="M17 24l4 12-4-3-4 3Z" stroke="none" fill="#cadff5" />
        <text x="11" y="168">
          {Math.round(d.radius)} m
        </text>
        <text x="287" y="168" textAnchor="end" fill="#81c2ff">
          {labelAngle(degrees(f.course))}
        </text>
      </g>
    </svg>
  )
}
function Region({ e, f }: { e: Entity; f: Frame }) {
  const x = clamp(f.point[0] - 499, 0, width - 998),
    y = clamp(f.point[1] - 308, 0, height - 616)
  return (
    <svg
      className="im-geometry"
      viewBox={x + ' ' + y + ' 998 616'}
      aria-label={'Map position of ' + e.name}
      role="img"
    >
      <image href={maps.satellite.src} x={0} y={0} width={width} height={height} />
      <polyline
        points={e.track!.map((q) => q.join(',')).join(' ')}
        fill="none"
        stroke="#b7d9ff"
        strokeWidth="4"
        strokeDasharray="15 12"
      />
      <g transform={'translate(' + f.point.join(' ') + ') rotate(' + degrees(f.course) + ')'}>
        <circle r="49" fill="#2e8bee56" stroke="#85beff" strokeWidth="3" />
        <path d="M0 -33L18 13 0 27 -18 13Z" fill="#68b9ff" stroke="#102641" strokeWidth="5" />
      </g>
    </svg>
  )
}
function Info({ rows }: { rows: [string, string][] }) {
  return (
    <dl className="im-facts">
      {rows.map(([k, v]) => (
        <Fragment key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </Fragment>
      ))}
    </dl>
  )
}
type InfoProps = {
  e: Entity
  readout: Readout | null
  opt: Optics
  hide: () => void
  choose: (e: Entity) => void
  pane: 'Formation' | 'Region' | 'Angles'
  setPane: (v: 'Formation' | 'Region' | 'Angles') => void
  change: (mode: CameraMode) => void
  angles: MutableRefObject<AngleCanvases>
}
export function Geometry({ e, readout: r, opt, hide, choose, pane, setPane, angles, change }: InfoProps) {
  const m = useMission()
  const f = r?.f ?? frame(e, m.sampleTime()),
    d = f.drone
  const satellite = opt.mode === 'orbital'
  const presets = ['VES-001', 'VES-029', 'VES-004', 'VES-005', 'VES-002']
    .map((id) => byId.get(id)!)
    .filter((other) => other.id !== e.id)
  return (
    <aside aria-label="Camera and vessel details" className="im-info">
      <div className="im-head">
        Flight geometry
        <span className="push" />
        <Button label="Hide camera details" onClick={hide}>
          <PanelRightClose size={16} />
        </Button>
      </div>
      <div className="im-inner scroll">
        <section>
          <div className="im-switcher" role="group" aria-label="Camera detail view">
            {(['Formation', 'Region', 'Angles'] as const).map((option) => (
              <button
                key={option}
                aria-pressed={pane === option}
                disabled={option === 'Angles' && !r}
                title={option === 'Angles' ? 'Show synchronized camera angles' : option}
                onClick={() => setPane(option)}
              >
                {option}
              </button>
            ))}
          </div>
          {pane === 'Angles' ? (
            <div className="im-angle-stack">
              {modes
                .filter(([mode]) => mode !== opt.mode)
                .map(([mode, name, Icon]) => (
                  <button
                    key={mode}
                    aria-label={'Switch to ' + name}
                    title={'Switch to ' + name}
                    onClick={() => change(mode)}
                  >
                    <canvas
                      ref={(el) => {
                        angles.current[mode] = el
                      }}
                      data-angle={mode}
                      width={512}
                      height={288}
                      aria-label={name + ' preview'}
                    />
                    <span>
                      <Icon size={13} />
                      {name}
                    </span>
                    <ArrowUpRight size={15} />
                  </button>
                ))}
            </div>
          ) : pane === 'Region' ? (
            <Region e={e} f={f} />
          ) : (
            <Overhead f={f} opt={opt} r={r ?? undefined} />
          )}
          <div className="im-id">
            {satellite ? <Satellite /> : <Plane />}
            <strong>{satellite ? passName(f.orbital.pass) : 'SKYLARK 04'}</strong>
            <small>{satellite ? 'Optical' : 'Survey UAS'}</small>
          </div>
          <Info
            rows={
              satellite
                ? [
                    ['Altitude', (f.orbital.altitude / 1000).toFixed(0) + ' km'],
                    ['Orbital speed', (f.orbital.velocity / 1000).toFixed(2) + ' km/s'],
                    ['Image width', r ? scaleText(r.span) : '—'],
                    ['Sample spacing', r ? sampleText(r.gsd) : '—'],
                  ]
                : [
                    ['Altitude', Math.round(d.y) + ' m'],
                    ['Ground speed', (d.groundspeed * toKnots).toFixed(1) + ' kn'],
                    ['Heading', labelAngle(degrees(d.heading))],
                    ['Slant range', Math.round(Math.hypot(d.radius, d.y - f.size.aim)) + ' m'],
                  ]
            }
          />
        </section>
        <section>
          <div className="im-id">
            <Ship style={{ color: e.color }} />
            <strong>{e.name}</strong>
            <small>{e.id}</small>
          </div>
          <Info
            rows={[
              ['Position', coords(f.point, 4).join('  ')],
              ['Speed', (f.speed * toKnots).toFixed(1) + ' kn'],
              ['Course', labelAngle(degrees(f.course))],
              ['Length × beam', f.size.length + ' × ' + f.size.beam + ' m'],
            ]}
          />
          <div className="im-jump">
            <button className="btn" onClick={() => m.locate(e.id, false, 2)}>
              <LocateFixed />
              Show on map
            </button>
            <Button label="Open vessel graph" onClick={() => m.navigate('graph', e.id)}>
              <Network size={16} />
            </Button>
            <Button label="Add vessel note" onClick={() => m.note()}>
              <NotebookPen size={16} />
            </Button>
          </div>
        </section>
        <section>
          <div className="im-sub">Other vessels</div>
          {presets.map((a) => (
            <button key={a.id} className="im-preset" onClick={() => choose(a)}>
              <Ship size={15} color={a.color} />
              <span>{a.name}</span>
              <small>{a.subtitle}</small>
              <ArrowUpRight size={13} />
            </button>
          ))}
        </section>
      </div>
    </aside>
  )
}
