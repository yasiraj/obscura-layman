/** Marks specific to the recovery team. Distances are read back from the same camera as the scene. */
export type RecoveryGuide =
  | {
      type: 'lifeline'
      selected: number
      crew: { x: number; y: number; safe: boolean }[]
      aimX: number
      aimY: number
      radius: number
      ready: boolean
      inside: boolean
      falling?: { x: number; y: number; height: number }
    }
  | { type: 'bearing'; angle: number; strength: number; time: number }
  | {
      type: 'sling'
      loadX: number
      loadY: number
      padX: number
      padY: number
      radius: number
      aligned: boolean
      height: number
    }

export function drawGuide(c: CanvasRenderingContext2D, g: RecoveryGuide, x: number, y: number, s: number) {
  const gold = '#ffca78',
    mint = '#79fbd0'
  c.save()
  c.lineJoin = 'round'
  c.lineCap = 'round'
  c.shadowColor = '#000a'
  c.shadowBlur = 3 * s
  const stroke = (col: string, w = 1.5) => {
    c.strokeStyle = col
    c.lineWidth = w * s
    c.stroke()
  }
  const circle = (px: number, py: number, r: number, col: string, w = 1.5) => {
    c.beginPath()
    c.arc(px, py, r, 0, Math.PI * 2)
    stroke(col, w)
  }
  if (g.type === 'lifeline') {
    const tint = !g.ready ? '#cfd8df' : g.inside ? mint : '#fff'
    const r = Math.max(10 * s, g.radius)
    c.textAlign = 'center'
    c.font = '600 ' + Math.round(12 * s) + 'px "IBM Plex Mono",monospace'
    for (const [i, p] of g.crew.entries()) {
      const selected = i === g.selected && !p.safe
      const col = p.safe ? mint : selected ? gold : '#fff'
      const dx = p.x - x,
        dy = p.y - y
      const edge = Math.max(Math.abs(dx) / (0.56 * x), Math.abs(dy) / (0.61 * y))
      if (edge > 1) {
        if (!selected) continue
        const u = x + dx / edge,
          v = y + dy / edge
        c.save()
        c.translate(u, v)
        c.rotate(Math.atan2(dy, dx))
        c.beginPath()
        c.moveTo(14 * s, 0)
        c.lineTo(-3 * s, -7 * s)
        c.lineTo(0, 0)
        c.lineTo(-3 * s, 7 * s)
        c.closePath()
        c.fillStyle = col
        c.fill()
        c.restore()
        c.fillStyle = col
        c.fillText(String(i + 1).padStart(2, '0'), u, v - 15 * s)
        continue
      }
      if (!selected) c.setLineDash([3 * s, 4 * s])
      circle(p.x, p.y, r, '#00141bba', 4)
      circle(p.x, p.y, r, col, selected ? 2 : 1.5)
      c.setLineDash([])
      c.fillStyle = col
      c.fillText(p.safe ? 'SAFE' : String(i + 1).padStart(2, '0'), p.x, p.y - r - 8 * s)
    }
    if (g.falling) {
      const q = g.falling
      circle(q.x, q.y, 8 * s, '#06151bbf', 4)
      circle(q.x, q.y, 8 * s, '#fff')
      c.fillStyle = '#fff'
      c.fillText(q.height.toFixed(1) + ' m', q.x, q.y + 23 * s)
    } else if (g.ready) {
      const a = g.aimX,
        b = g.aimY
      if (Math.hypot(x - a, y - b) > 20 * s) {
        c.beginPath()
        c.setLineDash([3 * s, 5 * s])
        c.moveTo(x, y)
        c.lineTo(a, b)
        stroke(tint)
        c.setLineDash([])
      }
      c.beginPath()
      c.moveTo(a - 8 * s, b)
      c.lineTo(a, b - 8 * s)
      c.lineTo(a + 8 * s, b)
      c.lineTo(a, b + 8 * s)
      c.closePath()
      stroke('#04171e', 5)
      stroke(tint, 2.4)
      c.fillStyle = tint
      c.fillRect(a - 1.6 * s, b - 1.6 * s, 3.2 * s, 3.2 * s)
    }
  } else if (g.type === 'bearing') {
    c.translate(x, y)
    c.rotate(g.angle)
    // Signal pulses quicken towards the transmitter. The arrow works without colour or audio.
    const length = 66 * s
    const pulse = (g.time * (0.65 + g.strength * 1.2)) % 1
    c.globalAlpha = 0.76 * (1 - pulse)
    circle(0, 0, length * (1 + pulse * 0.45), gold, 1.5)
    c.globalAlpha = 1
    c.beginPath()
    c.arc(0, 0, length, -Math.PI / 2 - 0.47, -Math.PI / 2 + 0.47)
    stroke(gold, 2.3)
    c.beginPath()
    c.moveTo(-7 * s, -length - 7 * s)
    c.lineTo(0, -length - 18 * s)
    c.lineTo(7 * s, -length - 7 * s)
    c.closePath()
    c.fillStyle = gold
    c.fill()
  } else {
    const { loadX: lx, loadY: ly, padX: px, padY: py } = g
    const tint = g.aligned ? mint : gold
    const r = Math.max(9 * s, g.radius)
    circle(px, py, r, '#071822a8', 4.6)
    circle(px, py, r, tint, 2)
    c.beginPath()
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2,
        dx = Math.cos(a),
        dy = Math.sin(a)
      c.moveTo(px + dx * (r - 6 * s), py + dy * (r - 6 * s))
      c.lineTo(px + dx * (r + 7 * s), py + dy * (r + 7 * s))
    }
    stroke(tint, 2)
    const distance = Math.hypot(px - lx, py - ly)
    if (distance > 23 * s) {
      c.setLineDash([4 * s, 5 * s])
      c.beginPath()
      c.moveTo(lx, ly)
      c.lineTo(px, py)
      stroke('#ffffffcb', 1.5)
      c.setLineDash([])
    }
    // A diamond marks the load through the rotor disc, even looking straight down.
    c.save()
    c.translate(lx, ly)
    c.rotate(Math.PI / 4)
    c.beginPath()
    c.rect(-7 * s, -7 * s, 14 * s, 14 * s)
    stroke('#04171e', 5)
    stroke('#fff', 2)
    c.restore()
    c.fillStyle = '#fff'
    c.fillRect(lx - 2 * s, ly - 2 * s, 4 * s, 4 * s)
    // A height tape well clear of the pad and of the moving crate.
    const bx = x + 165 * s,
      by = y - 65 * s
    c.fillStyle = '#0a171eba'
    c.fillRect(bx - 5 * s, by - 5 * s, 10 * s, 140 * s)
    c.fillStyle = tint
    c.fillRect(bx - 2 * s, by, 4 * s, (1 - g.height / 12) * 130 * s)
    c.fillStyle = '#fff'
    c.fillRect(bx - 8 * s, by - 1 * s + (1 - g.height / 12) * 130 * s, 16 * s, 2 * s)
    c.font = 'bold ' + Math.round(12 * s) + 'px "IBM Plex Mono",monospace'
    c.textAlign = 'center'
    c.fillText(g.height.toFixed(1) + ' m', bx, by - 15 * s)
  }
  c.restore()
}
