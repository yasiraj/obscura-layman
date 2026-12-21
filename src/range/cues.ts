import type { Readout } from '../imagery/engine'
import type { CameraMode } from '../imagery/simulation'
import { clamp } from '../geo'
import { burstDuration, elapsedString, props, type ExerciseFrame } from './exercise'

const light = '#f8fbff',
  muted = '#cfdeeb',
  amber = '#ffd18c',
  green = '#87f1ca'
export function drawSignals(
  ctx: CanvasRenderingContext2D,
  s: ExerciseFrame,
  r: Readout | null,
  angle: CameraMode,
  ratio = 1,
) {
  const { width, height } = ctx.canvas
  const scale = clamp(Math.min(width / 1100, height / 632) / ratio, 0.78, 1.72) * ratio
  const w = width / scale,
    h = height / scale
  const marker = props[s.prop]
  const color = s.hit ? green : s.phase === 4 ? amber : light
  const label = s.hit
    ? 'MARKER LIT'
    : s.inFlight
      ? 'PULSE IN FLIGHT'
      : s.replay
        ? 'REPLAY'
        : s.phase === 4
          ? 'ARMED'
          : s.tracking !== null
            ? 'TRACKING'
            : s.phase === 3
              ? 'TRACK HELD'
              : 'STANDBY'
  const u = r?.ship[0] ?? 0.626,
    v = r?.ship[1] ?? 0.415
  ctx.save()
  ctx.scale(scale, scale)
  ctx.textBaseline = 'middle'
  function text(txt: string, x: number, y: number, n = 13, align: CanvasTextAlign = 'left', c = light) {
    ctx.fillStyle = c
    ctx.textAlign = align
    ctx.font = n + 'px "IBM Plex Mono",Menlo,monospace'
    ctx.shadowBlur = 3.5 * scale
    ctx.shadowColor = '#00111d'
    ctx.shadowOffsetY = scale * 0.78
    ctx.fillText(txt, x, y)
    ctx.shadowBlur = 0
    ctx.shadowOffsetY = 0
  }
  for (const j of [0, 1]) {
    const grad = ctx.createLinearGradient(0, j * h, 0, j * h + (j ? -130 : 130))
    grad.addColorStop(0, '#040c17cb')
    grad.addColorStop(1, '#07131e00')
    ctx.fillStyle = grad
    ctx.fillRect(0, j ? h - 130 : 0, w, 130)
  }
  ctx.fillStyle = '#eebd68'
  ctx.beginPath()
  ctx.roundRect(24, 24, 100, 22, 2)
  ctx.fill()
  ctx.font = 'bold 13px "IBM Plex Mono",Menlo,monospace'
  ctx.fillStyle = '#16202b'
  ctx.textAlign = 'center'
  ctx.fillText('SIMULATION', 74, 35.5)
  text('RANGE 04', 136, 35, 14)
  text(
    r ? (angle === 'external' ? 'EXTERNAL 3D' : angle === 'orbital' ? 'OVERHEAD' : 'DRONE EO') : 'SCHEMATIC',
    24,
    65,
    13,
    'left',
    muted,
  )
  text((s.replay ? 'REPLAY  ' : 'T+ ') + elapsedString(s.t), w - 24, 35, 15, 'right')
  text(s.paused ? 'PAUSED' : 'SKYLARK 04', w - 24, 64, 13, 'right', muted)
  const x = w * u,
    y = h * v
  const pad = angle === 'external' ? 34 : 51
  const k = s.tracking !== null ? 1.34 - 0.34 * clamp((s.t - s.tracking) / 1.35, 0, 1) : 1
  const size = k * pad
  ctx.strokeStyle = color
  ctx.lineWidth = 1.55
  ctx.beginPath()
  ctx.shadowColor = '#031624a8'
  ctx.shadowBlur = 3 * scale
  for (const a of [-1, 1])
    for (const b of [-1, 1]) {
      const q = x + a * size,
        p = y + b * size * 0.756
      ctx.moveTo(q, p - b * 12)
      ctx.lineTo(q, p)
      ctx.lineTo(q - a * 12, p)
    }
  ctx.stroke()
  ctx.shadowBlur = 0
  if (s.phase !== 0 || s.replay) {
    ctx.fillStyle = '#071421a6'
    ctx.beginPath()
    ctx.roundRect(x - 34, y - size * 0.756 - 31, 68, 21, 3)
    ctx.fill()
    text(marker.code, x, y - size * 0.756 - 20, 13, 'center', color)
  }
  if (s.fired !== null && s.t >= s.fired && s.t < s.fired + burstDuration + 1.9) {
    const z = s.t - s.fired
    const str = z < burstDuration ? 'PULSE FIRED' : 'HIT CONFIRMED'
    const glow = z < burstDuration ? amber : green
    ctx.fillStyle = '#081620d9'
    ctx.beginPath()
    ctx.roundRect(w / 2 - 85, 24, 170, 28, 3)
    ctx.fill()
    text(str, w / 2, 38, 14, 'center', glow)
  }
  text('SKYLARK 04', 24, h - 51, 15)
  text('VIRTUAL PULSE', 24, h - 27, 12, 'left', muted)
  text(marker.code + '  /  ' + marker.name.toUpperCase(), w - 24, h - 51, 15, 'right')
  text(label, w - 24, h - 27, 13, 'right', color)
  ctx.restore()
}
// A small local board keeps the complete exercise interactive without WebGL.
export function drawBoard(g: CanvasRenderingContext2D, s: ExerciseFrame) {
  const w = g.canvas.width,
    h = g.canvas.height
  const x = w * 0.626,
    y = h * 0.415
  const k = Math.min(w / 840, h / 480)
  g.save()
  g.fillStyle = '#0e2334'
  g.fillRect(0, 0, w, h)
  g.strokeStyle = '#41688147'
  g.lineWidth = k
  g.beginPath()
  for (let i = -20; i <= 20; i++) {
    g.moveTo(x + i * 41 * k, 0)
    g.lineTo(x + i * 41 * k, h)
    g.moveTo(0, y + i * 41 * k)
    g.lineTo(w, y + i * 41 * k)
  }
  g.stroke()
  const d = s.t * 0.14 + 2.14,
    u = x + w * 0.31 * Math.cos(d),
    v = y + h * 0.34 * Math.sin(d)
  g.strokeStyle = '#cde9ff44'
  g.setLineDash([k * 6, k * 6])
  g.beginPath()
  g.ellipse(x, y, w * 0.31, h * 0.34, 0, 0, Math.PI * 2)
  g.stroke()
  g.setLineDash([])
  g.fillStyle = '#e1ebf4'
  g.save()
  g.translate(u, v)
  g.rotate(d + 0.1)
  g.scale(k, k)
  g.beginPath()
  g.moveTo(0, -21)
  g.lineTo(4, -3)
  g.lineTo(27, 3)
  g.lineTo(27, 7)
  g.lineTo(3, 6)
  g.lineTo(7, 21)
  g.lineTo(-7, 21)
  g.lineTo(-3, 6)
  g.lineTo(-27, 7)
  g.lineTo(-27, 3)
  g.lineTo(-4, -3)
  g.fill()
  g.restore()
  g.save()
  g.translate(x, y)
  g.rotate(-0.36)
  g.fillStyle = props[s.prop].tint
  g.fillRect(-76 * k, -22 * k, 152 * k, 44 * k)
  for (let i = 0; i < 4; i++) {
    g.fillStyle = i % 2 === 0 ? '#eff4fa' : s.hit ? green : props[s.prop].tint
    g.beginPath()
    g.arc(0, 0, k * (19 - 4 * i), 0, Math.PI * 2)
    g.fill()
  }
  g.restore()
  if (s.fired !== null && s.inFlight) {
    const t = (s.t - s.fired) / burstDuration
    g.beginPath()
    g.moveTo(u, v)
    g.lineTo(u + (x - u) * t, v + (y - v) * t)
    g.strokeStyle = amber
    g.lineWidth = k * 2.1
    g.stroke()
  }
  if (s.hit) {
    g.strokeStyle = green
    g.lineWidth = 2.7 * k
    g.beginPath()
    g.arc(x, y, k * (32 + 4 * Math.sin(s.t * 4)), 0, Math.PI * 2)
    g.stroke()
  }
  g.restore()
}
