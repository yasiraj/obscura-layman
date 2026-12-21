import type { Entity } from '../model'
import type { Readout } from './engine'
import { clock, clamp } from '../geo'
import { degrees, toKnots, type Optics } from './simulation'

export function labelAngle(v: number) {
  return String(Math.round((v + 360) % 360) % 360).padStart(3, '0') + '°'
}
export const passName = (pass: number) => 'HELIOS ' + String(((pass + 606) % 24) + 1).padStart(2, '0')
export const sensorName = (opt: Optics) =>
  opt.sensor === 'color' ? 'COLOR' : opt.sensor === 'mono' ? 'MONO' : 'WHITE HOT'
export const viewName = (opt: Optics) =>
  opt.mode === 'orbital' ? 'Orbital' : opt.mode === 'drone' ? 'Drone' : 'External'
export const scaleText = (metres: number) =>
  metres >= 1000
    ? (metres / 1000).toFixed(metres >= 10000 ? 0 : 1) + ' km'
    : (metres >= 10 ? metres.toFixed(0) : metres.toFixed(1)) + ' m'
export const sampleText = (gsd: number) =>
  gsd < 1 ? (gsd * 100).toFixed(1) + ' cm/px' : gsd.toFixed(1) + ' m/px'
export const zulu = (t: number) =>
  clock(t) + '.' + String(Math.floor((t % 1) * 100 + 0.0001) % 100).padStart(2, '0') + ' Z'

/** Draw at the video resolution. The watermark is kept even in the clean view. */
export function drawHud(
  g: CanvasRenderingContext2D,
  e: Entity,
  r: Readout,
  opt: Optics,
  full = true,
  pixelRatio = 1,
) {
  const { width, height } = g.canvas
  const { f } = r
  const s = clamp(Math.min(width / 1216, height / 692) / pixelRatio, 0.77, 1.64) * pixelRatio
  const w = width / s,
    h = height / s,
    mobile = w < 735,
    short = h < 465,
    small = mobile || short
  const ext = opt.mode === 'external',
    orb = opt.mode === 'orbital'
  const ink = '#f9fcff',
    sub = '#e6f1f8'
  const edge = small ? 16 : 28,
    yt = edge + 10
  g.save()
  g.scale(s, s)
  g.textBaseline = 'middle'
  g.lineJoin = 'round'
  g.lineCap = 'round'
  const type = (n: number, bold = false) => {
    g.font = (bold ? '600 ' : '400 ') + n + 'px "IBM Plex Mono",Menlo,monospace'
  }
  const text = (
    v: string,
    x: number,
    y: number,
    n = 13,
    align: CanvasTextAlign = 'left',
    color = ink,
    bold = false,
  ) => {
    type(n, bold)
    g.textAlign = align
    g.fillStyle = color
    g.shadowBlur = 3.6 * s
    g.shadowColor = '#071019ed'
    g.shadowOffsetY = 1 * s
    g.fillText(v, x, y)
    g.shadowBlur = 0
    g.shadowOffsetY = 0
  }
  const line = (x: number, y: number, x2: number, y2: number, a = 0.83, l = 1.1) => {
    g.globalAlpha = a
    g.lineWidth = l
    g.strokeStyle = ink
    g.beginPath()
    g.moveTo(x, y)
    g.lineTo(x2, y2)
    g.stroke()
    g.globalAlpha = 1
  }
  const fill = (x: number, y: number, w: number, h: number, r: number, c: string) => {
    g.fillStyle = c
    g.beginPath()
    g.roundRect(x, y, w, h, r)
    g.fill()
  }
  if (full) {
    const size = Math.min(h * 0.25, 137)
    for (const k of [0, 1]) {
      const grad = g.createLinearGradient(0, k * h, 0, k * h + (k ? -size : size))
      grad.addColorStop(0, '#06121bc9')
      grad.addColorStop(0.62, '#08141f3c')
      grad.addColorStop(1, '#06162300')
      g.fillStyle = grad
      g.fillRect(0, k ? h - size : 0, w, size)
    }
  }
  fill(edge, yt - 10.5, 93, 21, 2, '#edbc68')
  type(12.5, true)
  g.textAlign = 'center'
  g.fillStyle = '#1d2023'
  g.fillText('SIMULATION', edge + 46.5, yt + 0.1)
  if (!full) {
    g.restore()
    return
  }
  const identity = orb ? passName(f.orbital.pass) : 'SKYLARK 04'
  const camera = orb ? 'OPTICAL 01' : ext ? 'EXTERNAL' : 'GIMBAL EO'
  if (w >= 600) {
    text(identity, edge + 105, yt, 15, 'left', ink, true)
    text(camera + '  /  ' + sensorName(opt), edge, yt + 26, 12.6, 'left', sub)
  } else {
    text(identity, edge, yt + 27, 14, 'left', ink, true)
    if (!short) text(camera + '  /  ' + sensorName(opt), edge, yt + 48, 12, 'left', sub)
  }
  text(zulu(f.time), w - edge, yt, small ? 14 : 16, 'right', ink, true)
  text('18 JUN 2026', w - edge, yt + 25, 12.5, 'right', sub)
  const heading = orb ? degrees(f.course) : r.azimuth
  if (!mobile && !short) {
    const center = w / 2,
      base = yt + 14
    const length = clamp(w * 0.265, 190, 371),
      step = length / 56
    const start = Math.floor((heading - 28) / 2) * 2
    for (let a = start; a <= heading + 28; a += 2) {
      const x = center + (a - heading) * step,
        alpha = clamp((28 - Math.abs(a - heading)) * 0.19, 0, 1)
      if (alpha < 0.05) continue
      const num = ((a + 720) % 360).toString().padStart(3, '0')
      line(x, base, x, base - (a % 10 === 0 ? 11 : 5), 0.89 * alpha, 1)
      if (a % 10 === 0) {
        g.globalAlpha = alpha
        text(num, x, base - 21, 11.5, 'center')
        g.globalAlpha = 1
      }
    }
    g.fillStyle = ink
    g.beginPath()
    g.moveTo(center, base + 1)
    g.lineTo(center + 4.7, base + 8)
    g.lineTo(center - 4.7, base + 8)
    g.fill()
    fill(center - 24, base + 10, 48, 21, 2, '#0b1721b5')
    text(labelAngle(heading), center, base + 21, 13.2, 'center', ink, true)
    if (orb) text('COURSE', center, base + 44, 10.8, 'center', sub)
    const alt = orb ? Math.round(f.orbital.altitude / 1000) + ' KM' : Math.round(f.drone.y) + ' M'
    const gs = orb
      ? (f.orbital.velocity / 1000).toFixed(2) + ' KM/S'
      : (f.drone.groundspeed * toKnots).toFixed(1) + ' KN'
    text('ALT   ' + alt, edge, yt + 62, 12.7)
    text((orb ? 'VEL   ' : 'GS    ') + gs, edge, yt + 83, 12.7)
    if (!ext) {
      text(
        orb
          ? 'GSD   ' + sampleText(r.gsd)
          : 'EL   ' + (r.depression >= 0 ? '−' : '+') + Math.abs(r.depression).toFixed(1) + '°',
        w - edge,
        yt + 62,
        12.7,
        'right',
      )
      text('FOV   ' + r.hfov.toFixed(orb && r.hfov < 1 ? 3 : 1) + '°', w - edge, yt + 83, 12.7, 'right')
    }
  }
  // Registration corners follow the projected centre at all scales. The small
  // registered chip at a regional footprint stands in for the subpixel ship.
  const x = r.ship[0] * w,
    y = r.ship[1] * h
  const outside = x < 18 || x > w - 18 || y < 32 || y > h - 32 || r.ship[2] > 1
  if (orb && r.span < 8100 && r.span > 730 && !outside) {
    const u = r.droneScreen[0] * w,
      v = r.droneScreen[1] * h
    if (u > 28 && u < w - 28 && v > 90 && v < h - 67) {
      const len = Math.hypot(x - u, y - v)
      const dx = (x - u) / len,
        dy = (y - v) / len
      if (len > 56) {
        g.setLineDash([4, 5])
        line(u + dx * 13, v + dy * 13, x - dx * 38, y - dy * 38, 0.61, 1.13)
        g.setLineDash([])
        g.beginPath()
        g.strokeStyle = ink
        g.lineWidth = 1.35
        g.arc(u, v, 8.4, 0, Math.PI * 2)
        g.stroke()
        const align = u > w - 143 ? 'right' : 'left'
        text('SKYLARK 04', u + (align === 'right' ? -14 : 14), v, 12.6, align)
      }
    }
  }
  if (!ext && !outside) {
    const far = r.span > f.size.length * 6
    const dx = far ? 14 : clamp(w * 0.038, 19, 51)
    const dy = far ? 12 : clamp(h * 0.057, 17, 42)
    const l = far ? 8 : 10
    g.shadowBlur = 2 * s
    g.shadowColor = '#000a'
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        line(x + dx * a, y + dy * b, x + (dx - l) * a, y + dy * b, 0.9, 1.32)
        line(x + dx * a, y + dy * b, x + dx * a, y + (dy - l) * b, 0.9, 1.32)
      }
    g.shadowBlur = 0
    if (far) {
      g.fillStyle = ink
      g.beginPath()
      g.arc(x, y, 2.1, 0, Math.PI * 2)
      g.fill()
      const after = Math.max(r.bow[0] * w, r.stern[0] * w, x + dx) + 14
      if (after < w - 138) text(e.name.toUpperCase(), after, y, 13.5)
    }
  }
  const by = h - edge
  const shipText = e.name.toUpperCase()
  text(shipText, edge, by - (small ? 29 : 47), small ? 15 : 16, 'left', ink, true)
  text(
    (f.speed * toKnots).toFixed(1) + ' KN  /  ' + labelAngle(degrees(f.course)),
    edge,
    by - (small ? 6 : 24),
    small ? 12 : 13,
  )
  if (!small) text(f.coords.join('    '), edge, by, 12.7, 'left', sub)
  if (!short) {
    const north = r.north
    const cx = w - edge - 18,
      cy = by - 36
    g.save()
    g.translate(cx, cy)
    g.rotate(north)
    g.lineWidth = 1.2
    g.strokeStyle = '#041425cc'
    g.fillStyle = ink
    g.beginPath()
    g.moveTo(0, -15)
    g.lineTo(7, 10)
    g.lineTo(0, 6)
    g.lineTo(-7, 10)
    g.closePath()
    g.fill()
    g.stroke()
    g.restore()
    text('N', cx + Math.sin(north) * 26, cy - Math.cos(north) * 26, 13, 'center', ink, true)
    if (!small && !ext) {
      // At the surface under the centre ray. The label is an approximate
      // scale across an oblique frame and intentionally confined to its centre.
      const m = (r.span * 136) / w
      const p = 10 ** Math.floor(Math.log10(m))
      const metres = (m / p < 2 ? 1 : m / p < 5 ? 2 : 5) * p,
        len = (metres / r.span) * w
      const sx = w * 0.5,
        sy = by - 4
      line(sx - len / 2, sy, sx + len / 2, sy, 1, 1.37)
      for (const j of [-1, 0, 1])
        line(sx + j * len * 0.5, sy, sx + j * len * 0.5, sy - (j === 0 ? 4 : 8), 1, 1.3)
      text(scaleText(metres), sx, sy - 18, 12.5, 'center')
    }
  }
  if (!small) {
    const zoom = opt.zoom < 0.1 ? 'WIDE' : opt.zoom.toFixed(1) + '×'
    const code = ext ? 'AIRFRAME' : Math.abs(opt.pan) + Math.abs(opt.tilt) > 0.001 ? 'MANUAL' : 'TRACK'
    text(code + (ext ? '' : '   ' + zoom), w - edge - 70, by - 16, 12.6, 'right', ink, true)
    text(e.id, w - edge - 70, by - 39, 12.5, 'right', sub)
  }
  g.restore()
}
