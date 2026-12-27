/** The soldier's display: a quiet centre, facts at the edges, and the floor plan on demand. Drawn on the HUD canvas. */
import { angle, clamp } from '../util'
import { bay, type Point } from './layout'
import type { Ground } from './simulation'

export type RaidView = {
  game: Ground
  /** Screen place of the current goal; null hides it. */
  goal: { x: number; y: number; behind: boolean; distance: number; text: string } | null
  mate: { x: number; y: number; behind: boolean } | null
  /** Half the opening of the crosshair, in pixels at the centre */
  spread: number
  weapon: string
  capacity: number
  still: boolean
}
type Pen = {
  c: CanvasRenderingContext2D
  W: number
  H: number
  s: number
  F: { tiny: string; small: string; label: string; number: string; big: string }
  text(value: string, x: number, y: number, colour: string, font?: string, align?: CanvasTextAlign): void
  line(colour: string, width?: number): void
  tape(heading: number, colour: string, mark: number | null): void
}
const INK = '#eef3f5'
const MUTED = 'rgba(226,236,241,.62)'
const GOLD = '#f3c56c'
const RED = '#ff6f63'
const GREEN = '#6fe0ae'
const BLUE = '#7fc0ff'
const DARK = 'rgba(7,12,16,.62)'
const TAU = Math.PI * 2

export function drawRaid(p: Pen, v: RaidView) {
  const { c, W, H, s, F, text } = p
  const { player, state, partner, raid } = v.game
  const x = W / 2
  const y = H / 2
  const gun = v.game.equipment()
  if (state.map) return plan(p, v)

  // ---- crosshair, only while the sight is not up
  const show = clamp((1 - player.aim * 1.8) * (1 - player.lower) * (1 - player.sprint * 1.4))
  if (show > 0.03 && !state.finished) {
    c.globalAlpha = show * 0.92
    const r = v.spread + 3 * s
    c.beginPath()
    for (const [a, b] of [
      [1, 0],
      [-1, 0],
      [0, 1],
    ]) {
      c.moveTo(x + a * r, y + b * r)
      c.lineTo(x + a * (r + 6 * s), y + b * (r + 6 * s))
    }
    c.lineCap = 'round'
    c.strokeStyle = 'rgba(4,8,10,.65)'
    c.lineWidth = 3.2 * s
    c.stroke()
    c.strokeStyle = INK
    c.lineWidth = 1.35 * s
    c.stroke()
    c.beginPath()
    c.arc(x, y, 1.1 * s, 0, TAU)
    c.fillStyle = INK
    c.fill()
    c.lineCap = 'butt'
    c.globalAlpha = 1
  }
  if (player.hit > 0) {
    const t = 1 - player.hit / 0.19
    const r = (v.still ? 9 : 7 + 4 * t) * s
    c.globalAlpha = clamp(player.hit * 12)
    c.beginPath()
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        c.moveTo(x + a * r, y + b * r)
        c.lineTo(x + a * (r + 7 * s), y + b * (r + 7 * s))
      }
    p.line(player.hitType === 'bad' ? RED : '#fff', 1.7)
    c.globalAlpha = 1
  }
  // Where the last hit came from
  if (player.pain > 0.02) {
    const a = angle(player.hurtFrom - player.yaw) - Math.PI / 2
    c.globalAlpha = clamp(player.pain * 1.5)
    c.beginPath()
    c.arc(x, y, 128 * s, a - 0.32, a + 0.32)
    p.line(RED, 4.5)
    c.globalAlpha = 1
  }

  // ---- how close they are to seeing you: under the compass, clear of the face being watched
  if (!state.alarm && state.suspicion > 0.06) {
    const w = 62 * s
    const top = 76 * s
    const colour = state.suspicion > 0.66 ? RED : GOLD
    c.fillStyle = DARK
    c.fillRect(x - w, top + 9 * s, w * 2, 4 * s)
    c.fillStyle = colour
    c.fillRect(x - w * state.suspicion, top + 9 * s, w * 2 * state.suspicion, 4 * s)
    text(state.suspicion > 0.66 ? 'ALMOST SEEN' : 'NOTICED', x, top, colour, F.tiny)
  }

  // ---- goal and partner
  const pin = (at: { x: number; y: number; behind: boolean }, colour: string, size: number, words?: string) => {
    let { x: ax, y: ay } = at
    const mx = W / 2 - 90 * s
    const my = H / 2 - 120 * s
    let dx = ax - x
    let dy = ay - y
    if (at.behind) ((dx = -dx), (dy = Math.max(Math.abs(dy), H * 0.4)))
    const k = Math.max(Math.abs(dx) / mx, Math.abs(dy) / my)
    const out = at.behind || k > 1
    if (out && k > 0) ((ax = x + dx / Math.max(1, k)), (ay = y + dy / Math.max(1, k)))
    if (at.behind && k < 1) ((ax = x + dx), (ay = y + my))
    // Never sits on the thing being aimed at.
    c.globalAlpha =
      (out ? 0.95 : clamp(Math.hypot(ax - x, ay - y) / (90 * s), 0.4, 0.95)) * (1 - player.aim * 0.35)
    c.beginPath()
    c.moveTo(ax, ay - size)
    c.lineTo(ax + size, ay)
    c.lineTo(ax, ay + size)
    c.lineTo(ax - size, ay)
    c.closePath()
    c.fillStyle = colour
    c.strokeStyle = 'rgba(4,8,10,.7)'
    c.lineWidth = 2.4 * s
    c.stroke()
    c.fill()
    if (words) text(words, ax, ay + size + 14 * s, INK, F.small)
    c.globalAlpha = 1
  }
  if (v.goal) pin(v.goal, GOLD, 6 * s, v.goal.distance > 2.4 ? Math.round(v.goal.distance) + ' m' : '')
  if (v.mate) {
    pin(
      v.mate,
      partner.status === 'down' ? RED : BLUE,
      3.6 * s,
      partner.status === 'down' ? 'Mace is down' : '',
    )
  }

  // ---- hold to act
  const act = state.interaction
  if (act && !state.finished) {
    const ay = y + 58 * s
    c.font = F.label
    const w = c.measureText(act.label).width
    const blocked = act.kind === 'blocked'
    const full = w + (blocked ? 24 : 58) * s
    // Left of centre: the gun fills the right.
    const x = W / 2 - full / 2 - 34 * s
    c.fillStyle = 'rgba(7,12,16,.74)'
    c.beginPath()
    c.roundRect(x - full / 2, ay - 16 * s, full, 32 * s, 4 * s)
    c.fill()
    if (!blocked) {
      const kx = x - full / 2 + 21 * s
      c.beginPath()
      c.arc(kx, ay, 11 * s, 0, TAU)
      c.strokeStyle = 'rgba(238,243,245,.42)'
      c.lineWidth = 1.6 * s
      c.stroke()
      if (state.work > 0) {
        c.beginPath()
        c.arc(kx, ay, 11 * s, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(state.work))
        c.strokeStyle = GOLD
        c.lineWidth = 3 * s
        c.stroke()
      }
      c.font = F.label
      c.textAlign = 'center'
      c.fillStyle = INK
      c.fillText('F', kx, ay + 4.5 * s)
    }
    c.font = F.label
    c.textAlign = 'left'
    c.fillStyle = blocked ? GOLD : INK
    c.fillText(act.label, x - full / 2 + (blocked ? 12 : 42) * s, ay + 4.5 * s)
  }
  if (state.station) {
    const w = 120 * s
    const inside = state.holding
    text(inside ? 'HOLD THIS ROOM' : 'GET BACK IN THE CIRCLE', x, 124 * s, inside ? INK : RED, F.label)
    c.fillStyle = DARK
    c.fillRect(x - w, 132 * s, w * 2, 5 * s)
    c.fillStyle = inside ? GOLD : RED
    c.fillRect(x - w, 132 * s, w * 2 * clamp(state.stationProgress), 5 * s)
  }

  // ---- bottom right: rounds, then what is on the belt
  const rx = W - 26 * s
  const by = H - 30 * s
  const low = gun.ammo <= v.capacity * 0.24
  c.font = F.big
  const reserve = ' / ' + gun.reserve
  c.font = F.number
  const rw = c.measureText(reserve).width
  text(reserve, rx, by - 26 * s, MUTED, F.number, 'right')
  text(
    player.reload >= 0 ? 'Reloading' : String(gun.ammo),
    rx - rw - 2 * s,
    by - 26 * s,
    low ? RED : '#fff',
    F.big,
    'right',
  )
  text(v.weapon, rx, by - 54 * s, INK, F.label, 'right')
  text(`G  Stun ${player.stuns}     H  Medkit ${player.meds}`, rx, by, MUTED, F.small, 'right')

  // ---- bottom left: how you are doing
  const lx = 26 * s
  const bar = (row: number, name: string, value: number, colour: string) => {
    const ay = by - row * 19 * s
    text(name, lx, ay + 4 * s, MUTED, F.tiny, 'left')
    c.fillStyle = DARK
    c.fillRect(lx + 52 * s, ay - 3 * s, 132 * s, 6 * s)
    c.fillStyle = colour
    c.fillRect(lx + 52 * s, ay - 3 * s, 132 * s * clamp(value), 6 * s)
  }
  bar(0, 'HEALTH', player.health / 100, player.health < 36 ? RED : INK)
  bar(1, 'ARMOUR', player.armor / 80, BLUE)
  if (player.stamina < 0.97) bar(2, 'BREATH', player.stamina, player.tired ? RED : GREEN)
  const where = v.game.labelAt(player)
  text(where, lx, by - (player.stamina < 0.97 ? 60 : 42) * s, INK, F.label, 'left')
  if (state.alarm) text('ALARM RAISED', lx, by - (player.stamina < 0.97 ? 78 : 60) * s, RED, F.tiny, 'left')
  if (state.holds)
    text('MACE HOLDING', lx + 110 * s, by - (player.stamina < 0.97 ? 78 : 60) * s, BLUE, F.tiny, 'left')
  p.tape(
    player.yaw,
    INK,
    v.goal ? Math.atan2(v.game.target().x - player.x, player.z - v.game.target().z) : null,
  )
  void raid
}

/** The floor plan, north up, with rooms named. It shows your own side and the goal, never the guards. */
function plan(p: Pen, v: RaidView) {
  const { c, W, H, s, F, text } = p
  const { game } = v
  const { plan: level, player, state, actors, raid } = game
  c.fillStyle = 'rgba(6,11,15,.86)'
  c.fillRect(0, 0, W, H)
  const k = Math.min((H - 190 * s) / level.depth, (W - 300 * s) / level.width)
  const x0 = W / 2 - (level.width * k) / 2
  const z0 = H / 2 - (level.depth * k) / 2 + 22 * s
  const at = (q: Point): [number, number] => [x0 + q.x * k, z0 + q.z * k]
  const names = new Map<string, { x: number; z: number; n: number; text: string }>()
  for (const r of level.cells) {
    const [x, y] = at(r)
    c.fillStyle = r.inside ? '#22333d' : '#121d22'
    c.fillRect(x - (bay * k) / 2, y - (bay * k) / 2, bay * k + 0.6, bay * k + 0.6)
    if (!r.inside) continue
    const n = names.get(r.code) ?? { x: 0, z: 0, n: 0, text: r.label }
    n.x += r.x
    n.z += r.z
    n.n++
    names.set(r.code, n)
  }
  c.fillStyle = 'rgba(160,184,196,.16)'
  for (const b of level.solid)
    if (b.finish === 'prop') c.fillRect(x0 + (b.x - b.w / 2) * k, z0 + (b.z - b.d / 2) * k, b.w * k, b.d * k)
  for (const b of level.shell) {
    if (b.y < 0 || b.y > 0.1 || b.finish === 'roof' || b.finish === 'glass') continue
    c.fillStyle = b.finish === 'rail' ? '#5c7684' : b.h < 1.2 ? '#7fc0ff' : '#c9d7dd'
    const w = Math.max(2 * s, b.w * k)
    const h = Math.max(2 * s, b.d * k)
    c.fillRect(x0 + b.x * k - w / 2, z0 + b.z * k - h / 2, w, h)
  }
  for (const d of level.doors) {
    const [x, y] = at(d)
    const w = d.across ? d.width * k : 3 * s
    const h = d.across ? 3 * s : d.width * k
    c.fillStyle = d.locked ? RED : d.open > 0.5 ? 'rgba(111,224,174,.35)' : GREEN
    c.fillRect(x - w / 2, y - h / 2, w, h)
  }
  for (const n of names.values())
    text(n.text, x0 + (n.x / n.n) * k, z0 + (n.z / n.n) * k + 4 * s, MUTED, F.small)
  const dot = (q: Point, colour: string, r: number, word = '') => {
    const [x, y] = at(q)
    c.beginPath()
    c.arc(x, y, r * s, 0, TAU)
    c.fillStyle = colour
    c.strokeStyle = 'rgba(4,8,10,.8)'
    c.lineWidth = 2 * s
    c.stroke()
    c.fill()
    if (word) text(word, x, y - (r + 6) * s, colour, F.label)
  }
  dot(level.exit, game.evac() ? GOLD : GREEN, 5, 'Extraction')
  for (const a of actors) if (a.active && (a.status === 'follow' || a.status === 'hold')) dot(a, BLUE, 4)
  const goal = game.target()
  if (!game.evac()) dot(goal, GOLD, 6, game.raid.orders[state.objective]?.task)
  const [px, py] = at(player)
  c.save()
  c.translate(px, py)
  c.rotate(player.yaw)
  c.beginPath()
  c.moveTo(0, -11 * s)
  c.lineTo(7.5 * s, 8 * s)
  c.lineTo(0, 4 * s)
  c.lineTo(-7.5 * s, 8 * s)
  c.closePath()
  c.strokeStyle = 'rgba(4,8,10,.85)'
  c.lineWidth = 3 * s
  c.stroke()
  c.fillStyle = '#fff'
  c.fill()
  c.restore()
  text(raid.place, W / 2, 46 * s, '#fff', F.big)
  text('M  Close plan', W / 2, H - 30 * s, MUTED, F.small)
  text('N', x0 + level.width * k + 22 * s, z0 + 16 * s, INK, F.label)
}
