/** Blueprint atlas: every craft is painted in metres on flat side, top, front and rear views. */
import * as T from 'three'
import { canvasTexture, random } from '../util'
export type P2 = [number, number]
export type P3 = [number, number, number]
type C = CanvasRenderingContext2D
/** Height 0..1 (0.5 is flush), roughness factor 0..1, tint mask 0..1 */
export type Data = [number, number, number]
export type Axis = 0 | 1 | 2
export interface View {
  /** pixel corner and pixel size */
  x: number
  y: number
  w: number
  h: number
  /** model axis along the picture, start value and direction */
  u: [Axis, number, 1 | -1]
  v: [Axis, number, 1 | -1]
  /** pixels per metre */
  s: number
  /** fold left and right together */
  fold?: boolean
}
export type Ink = { c?: string; d?: Data; e?: string; w?: number; a?: number; open?: boolean }
const css = (d: Data) => `rgb(${d.map((v) => Math.round(v * 255)).join()})`

export class Pen {
  readonly rand = random(77)
  constructor(
    readonly layers: { c: C; d: C; e?: C },
    readonly s: number,
    readonly us: number,
    readonly vs: number,
  ) {}
  private each(ink: Ink, path: (c: C) => void) {
    const go = (c: C | undefined, style: string | undefined) => {
      if (!c || !style) return
      c.globalAlpha = ink.a ?? 1
      c.beginPath()
      path(c)
      if (ink.w) {
        c.strokeStyle = style
        c.lineWidth = ink.w
        c.lineJoin = c.lineCap = 'round'
        c.stroke()
      } else {
        c.fillStyle = style
        c.fill()
      }
      c.globalAlpha = 1
    }
    go(this.layers.c, ink.c)
    go(this.layers.d, ink.d && css(ink.d))
    go(this.layers.e, ink.e)
  }
  path(pts: P2[], ink: Ink) {
    this.each(ink, (c) => {
      pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])))
      if (!ink.open && (!ink.w || pts.length > 2)) c.closePath()
    })
  }
  rect(x0: number, y0: number, x1: number, y1: number, ink: Ink, r = 0) {
    this.each(ink, (c) =>
      c.roundRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0), r),
    )
  }
  disc(x: number, y: number, r: number, ink: Ink, ry = r) {
    this.each(ink, (c) => c.ellipse(x, y, r, ry, 0, 0, 7))
  }
  /** Recessed panel gap: dark hairline in colour, groove in height. */
  seam(pts: P2[], w = 0.012, a = 0.55, close = false) {
    this.path(pts, { c: '#15181b', w, a, open: !close })
    this.path(pts, { d: [0.22, 1, 1], w: w * 1.35, open: !close })
  }
  hatch(x0: number, y0: number, x1: number, y1: number, r = 0.03, fasten = 0.09, w = 0.01) {
    this.rect(x0, y0, x1, y1, { c: '#15181b', w, a: 0.5 }, r)
    this.rect(x0, y0, x1, y1, { d: [0.25, 1, 1], w: w * 1.3 }, r)
    if (!fasten) return
    const g = Math.max(0.022, w * 2.2)
    const [ax, bx, ay, by] = [
      Math.min(x0, x1) + g,
      Math.max(x0, x1) - g,
      Math.min(y0, y1) + g,
      Math.max(y0, y1) - g,
    ]
    this.rivets([ax, ay], [bx, ay], fasten)
    this.rivets([ax, by], [bx, by], fasten)
    this.rivets([ax, ay], [ax, by], fasten)
    this.rivets([bx, ay], [bx, by], fasten)
  }
  rivets(a: P2, b: P2, step: number, r = 0.007) {
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / step))
    for (let i = 0; i <= n; i++) {
      const x = a[0] + ((b[0] - a[0]) * i) / n,
        y = a[1] + ((b[1] - a[1]) * i) / n
      this.disc(x, y, r, { c: '#23272b', a: 0.45, d: [0.38, 0.9, 1] })
    }
  }
  text(
    str: string,
    x: number,
    y: number,
    size: number,
    colour = '#2b3034',
    flip = false,
    weight = 700,
    turn = 0,
  ) {
    const c = this.layers.c
    c.save()
    c.translate(x, y)
    c.scale(this.us * (flip ? -1 : 1), this.vs)
    c.rotate(turn)
    c.scale(size / 100, size / 100)
    c.font = `${weight} 100px "Arial Narrow", Arial, sans-serif`
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = colour
    c.fillText(str, 0, 0)
    c.restore()
  }
  /** Soft irregular patches: grime, fading, primer showing through. */
  blotch(
    n: number,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    r: P2,
    colours: string[],
    a: number,
    sx = 1,
    sy = 1,
  ) {
    const c = this.layers.c
    for (let i = 0; i < n; i++) {
      const x = x0 + (x1 - x0) * this.rand(),
        y = y0 + (y1 - y0) * this.rand(),
        q = r[0] + (r[1] - r[0]) * this.rand() ** 2
      c.save()
      c.translate(x, y)
      c.scale(sx, sy)
      const g = c.createRadialGradient(0, 0, 0, 0, 0, q)
      const k = new T.Color(colours[Math.floor(this.rand() * colours.length)]).getStyle().replace('rgb', 'rgba')
      g.addColorStop(0, k.replace(')', `,${a})`))
      g.addColorStop(1, k.replace(')', ',0)'))
      c.fillStyle = g
      c.fillRect(-q, -q, q * 2, q * 2)
      c.restore()
    }
  }
  /** Streak that fades from a to b. */
  streak(a: P2, b: P2, w: number, colour: string, alpha: number) {
    const c = this.layers.c
    const g = c.createLinearGradient(a[0], a[1], b[0], b[1])
    const k = new T.Color(colour).getStyle().replace('rgb', 'rgba')
    g.addColorStop(0, k.replace(')', `,${alpha})`))
    g.addColorStop(1, k.replace(')', ',0)'))
    c.strokeStyle = g
    c.lineWidth = w
    c.lineCap = 'butt'
    c.beginPath()
    c.moveTo(a[0], a[1])
    c.lineTo(b[0], b[1])
    c.stroke()
  }
  shade(x0: number, y0: number, x1: number, y1: number, stops: [number, string][], along: 'u' | 'v') {
    const c = this.layers.c
    const g = along === 'u' ? c.createLinearGradient(x0, 0, x1, 0) : c.createLinearGradient(0, y0, 0, y1)
    for (const [t, k] of stops) g.addColorStop(t, k)
    c.fillStyle = g
    c.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0))
  }
  /** Friendly mark: small white chevron over a teal bar. `up` is the direction of the point along v. */
  friendly(x: number, y: number, s: number, up = 1) {
    const u = up * s
    this.path(
      [
        [x - s, y - u * 0.1],
        [x, y + u * 0.7],
        [x + s, y - u * 0.1],
        [x + s, y - u * 0.5],
        [x, y + u * 0.28],
        [x - s, y - u * 0.5],
      ],
      { c: '#e9ecea' },
    )
    this.rect(x - s, y - u * 0.72, x + s, y - u * 1.02, { c: '#1f8e8b' })
  }
  /** Rival mark: hollow amber triangle. */
  rival(x: number, y: number, s: number, up = 1) {
    this.path(
      [
        [x - s, y - up * s * 0.7],
        [x, y + up * s],
        [x + s, y - up * s * 0.7],
      ],
      { c: '#d98a1c', w: s * 0.24 },
    )
  }
}

export class Sheet {
  readonly views: Record<string, View> = {}
  readonly plain: P2
  private c: C
  private d: C
  private e?: C
  private q: number
  constructor(
    readonly w: number,
    readonly h: number,
    readonly dataScale = 0.5,
    glow = 0,
    base = '#ffffff',
  ) {
    const make = (k: number) => {
      const el = document.createElement('canvas')
      el.width = Math.round(w * k)
      el.height = Math.round(h * k)
      return el.getContext('2d')!
    }
    this.c = make(1)
    this.d = make(dataScale)
    if (glow) this.e = make(glow)
    this.q = glow
    this.c.fillStyle = base
    this.c.fillRect(0, 0, w, h)
    this.d.fillStyle = css([0.5, 1, 1])
    this.d.fillRect(0, 0, w, h)
    if (this.e) {
      this.e.fillStyle = '#000'
      this.e.fillRect(0, 0, w, h)
    }
    // Neutral corner used by every part that has no picture.
    this.c.fillStyle = '#fff'
    this.c.fillRect(w - 24, h - 24, 24, 24)
    this.plain = [1 - 12 / w, 12 / h]
  }
  view(name: string, v: View, draw: (p: Pen) => void) {
    this.views[name] = v
    const layers = { c: this.c, d: this.d, e: this.e }
    const each = (f: (c: C, k: number) => void) => {
      f(this.c, 1)
      f(this.d, this.dataScale)
      if (this.e) f(this.e, this.q)
    }
    each((c, k) => {
      c.save()
      c.setTransform(k, 0, 0, k, 0, 0)
      c.beginPath()
      c.rect(v.x, v.y, v.w, v.h)
      c.clip()
      c.transform(v.u[2] * v.s, 0, 0, v.v[2] * v.s, v.x - v.u[1] * v.u[2] * v.s, v.y - v.v[1] * v.v[2] * v.s)
    })
    draw(new Pen(layers, v.s, v.u[2], v.v[2]))
    each((c) => c.restore())
  }
  /** Texture coordinate of a model point in a view. */
  at(v: View, p: P3): P2 {
    const one = (a: Axis) => (v.fold && a === 0 ? Math.abs(p[0]) : p[a])
    const x = v.x + Math.min(v.w - 1, Math.max(1, (one(v.u[0]) - v.u[1]) * v.u[2] * v.s))
    const y = v.y + Math.min(v.h - 1, Math.max(1, (one(v.v[0]) - v.v[1]) * v.v[2] * v.s))
    return [x / this.w, 1 - y / this.h]
  }
  textures() {
    const wrap = (c: C | undefined, srgb: boolean) =>
      c ? canvasTexture(c.canvas.width, c.canvas.height, (o) => o.drawImage(c.canvas, 0, 0), srgb) : null
    return { map: wrap(this.c, true)!, data: wrap(this.d, false)!, glow: wrap(this.e, true) }
  }
}
export type Skin = ReturnType<Sheet['textures']>
