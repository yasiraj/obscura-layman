/**
 * ASTERIA / SKYLARK 04 — civilian maritime survey drone.
 *
 * Twin-boom pusher UAS, procedurally modelled for three.js r18x.
 * Units are metres. +X starboard, +Y up, nose toward -Z, origin at the CG.
 *
 * Every static part is batched into one mesh per material. Only the propeller
 * and the two gimbal axes are separate transforms, and animate() only writes
 * rotations and a few material scalars, so it allocates nothing per frame.
 */
import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

export interface DroneModel {
  root: THREE.Group
  animate: (seconds: number, azimuth: number, depression: number) => void
}

type Geo = THREE.BufferGeometry
type V2 = [number, number]
type C2D = CanvasRenderingContext2D

// ---------------------------------------------------------------------------
// Airframe dimensions
// ---------------------------------------------------------------------------

const rad = (d: number) => (d * Math.PI) / 180
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)
const smooth = (t: number) => t * t * (3 - 2 * t)
const lerp = (a: number, b: number, t: number) => a + (b - a) * t

// Wing: constant-chord centre section between the booms, tapered outer panels
// with dihedral and washout. Unswept quarter-chord line through the CG.
const WING_Y = 0.27
const WING_QC = -0.025
const WING_CENTRE = 1.25
const WING_TIP = 4.17
const WING_ROOT_C = 0.62
const WING_TIP_C = 0.3
const WING_U = 4.25 // half span covered by the wing texture strip
const DIHEDRAL = Math.tan(rad(2.5))

function wingChord(ax: number): number {
  return ax <= WING_CENTRE
    ? WING_ROOT_C
    : lerp(WING_ROOT_C, WING_TIP_C, clamp01((ax - WING_CENTRE) / (WING_TIP - WING_CENTRE)))
}
function wingY(ax: number): number {
  return WING_Y + (ax > WING_CENTRE ? DIHEDRAL * (ax - WING_CENTRE) : 0)
}
function wingLE(ax: number): number {
  return WING_QC - 0.25 * wingChord(ax)
}

// Fuselage pod
const FZ_NOSE = -2.05
const FZ_B0 = -1.35
const FZ_B1 = -0.15
const FZ_END = 0.8
const FZ_U0 = -2.06
const FZ_U1 = 0.84

interface Section {
  w: number
  h: number
  yc: number
  n: number
}
function fusProfile(z: number): Section {
  if (z <= FZ_B0) {
    const t = clamp01((z - FZ_NOSE) / (FZ_B0 - FZ_NOSE))
    const f = Math.pow(1 - Math.pow(1 - t, 2.2), 1 / 2.2)
    return { w: 0.42 * f, h: 0.46 * f, yc: -0.035 * (1 - smooth(t)), n: 2.0 + 0.4 * t }
  }
  if (z <= FZ_B1) return { w: 0.42, h: 0.46, yc: 0, n: 2.4 }
  const s = smooth(clamp01((z - FZ_B1) / (FZ_END - FZ_B1)))
  return { w: 0.42 - 0.21 * s, h: 0.46 - 0.23 * s, yc: 0.058 * s, n: 2.4 - 0.3 * s }
}
const fusTop = (z: number) => {
  const p = fusProfile(z)
  return p.yc + p.h / 2
}
const fusBottom = (z: number) => {
  const p = fusProfile(z)
  return p.yc - p.h / 2
}
const PROP_Y = 0.058
const PROP_Z = 0.895
const PROP_R = 0.465

// Tail booms
const BOOM_X = 1.25
const BOOM_Y = 0.16
const BZ0 = -0.63
const BZ1 = 2.26
function boomR(z: number): number {
  if (z < -0.5) {
    const t = clamp01((z + 0.62) / 0.12)
    return 0.062 * Math.sqrt(Math.max(0, 1 - (1 - t) * (1 - t)))
  }
  if (z < 1.55) return 0.062
  if (z < 2.2) return lerp(0.062, 0.048, (z - 1.55) / 0.65)
  const t = clamp01((z - 2.2) / 0.05)
  return 0.048 * Math.sqrt(Math.max(0, 1 - t * t))
}

// Empennage
const FIN_H = 0.66
const FIN_Y0 = BOOM_Y + 0.035
const finChord = (h: number) => lerp(0.5, 0.27, clamp01(h / FIN_H))
const finLE = (h: number) => 1.7 + 0.26 * clamp01(h / FIN_H)
const VFIN_H = 0.2
const vfinChord = (h: number) => lerp(0.34, 0.2, clamp01(h / VFIN_H))
const vfinLE = (h: number) => 1.84 + 0.11 * clamp01(h / VFIN_H)
const STAB_LE = 1.8
const STAB_C = 0.4
const STAB_Y = 0.17

// ---------------------------------------------------------------------------
// Texture atlas layout (one colour atlas + half-resolution bump atlas)
// ---------------------------------------------------------------------------

const AW = 4096
const AH = 2048
const PAD = 6
interface Rect {
  x: number
  y: number
  w: number
  h: number
}
const R = {
  wing: { x: 0, y: 0, w: 4096, h: 768 },
  fus: { x: 0, y: 768, w: 2048, h: 768 },
  stab: { x: 2048, y: 768, w: 1024, h: 384 },
  finP: { x: 2048, y: 1152, w: 512, h: 384 },
  finS: { x: 2560, y: 1152, w: 512, h: 384 },
  vfin: { x: 3072, y: 768, w: 1024, h: 192 },
  prop: { x: 3072, y: 960, w: 1024, h: 192 },
  boomP: { x: 0, y: 1536, w: 2048, h: 256 },
  boomS: { x: 2048, y: 1536, w: 2048, h: 256 },
} satisfies Record<string, Rect>

const px = (r: Rect, u: number) => r.x + PAD + u * (r.w - 2 * PAD)
const py = (r: Rect, v: number) => r.y + PAD + v * (r.h - 2 * PAD)
const uvIn = (r: Rect, u: number, v: number): V2 => [px(r, u) / AW, py(r, v) / AH]
// Airfoil surfaces: v runs trailing edge (upper) -> leading edge -> trailing edge (lower)
const foilV = (cf: number, up: boolean) => (up ? (1 - cf) * 0.5 : 0.5 + cf * 0.5)

// ---------------------------------------------------------------------------
// Geometry builders
// ---------------------------------------------------------------------------

const ringCache = new Map<string, Float64Array>()
/** Superellipse ring with arc-length parameterisation. a=0 bottom, .25 starboard, .5 top, .75 port. */
function ringPoints(w: number, h: number, n: number, seg: number): Float64Array {
  const key = `${w.toFixed(5)}|${h.toFixed(5)}|${n.toFixed(3)}|${seg}`
  const hit = ringCache.get(key)
  if (hit) return hit
  const out = new Float64Array((seg + 1) * 2)
  if (w < 1e-6 && h < 1e-6) {
    ringCache.set(key, out)
    return out
  }
  const M = 256
  const sx = new Float64Array(M + 1),
    sy = new Float64Array(M + 1),
    L = new Float64Array(M + 1)
  const e = 2 / n
  for (let k = 0; k <= M; k++) {
    const th = (k / M) * Math.PI * 2
    const s = Math.sin(th),
      c = Math.cos(th)
    sx[k] = 0.5 * w * Math.sign(s) * Math.pow(Math.abs(s), e)
    sy[k] = -0.5 * h * Math.sign(c) * Math.pow(Math.abs(c), e)
    if (k > 0) L[k] = L[k - 1] + Math.hypot(sx[k] - sx[k - 1], sy[k] - sy[k - 1])
  }
  let k = 0
  for (let j = 0; j <= seg; j++) {
    const target = (L[M] * j) / seg
    while (k < M - 1 && L[k + 1] < target) k++
    const span = L[k + 1] - L[k] || 1
    const t = clamp01((target - L[k]) / span)
    out[j * 2] = lerp(sx[k], sx[k + 1], t)
    out[j * 2 + 1] = lerp(sy[k], sy[k + 1], t)
  }
  ringCache.set(key, out)
  return out
}
function perimeter(s: Section): number {
  const p = ringPoints(s.w, s.h, s.n, 64)
  let l = 0
  for (let j = 1; j <= 64; j++) l += Math.hypot(p[j * 2] - p[j * 2 - 2], p[j * 2 + 1] - p[j * 2 - 1])
  return l || 1e-3
}

interface Ring extends Section {
  z: number
  xc: number
}
/** Lofts superellipse rings along +Z. Degenerate rings close the ends with axial normals. */
function loft(rings: Ring[], seg: number, uvOf: (z: number, a: number) => V2): Geo {
  const cols = seg + 1
  const pos = new Float32Array(rings.length * cols * 3)
  const uv = new Float32Array(rings.length * cols * 2)
  rings.forEach((r, i) => {
    const pts = ringPoints(r.w, r.h, r.n, seg)
    for (let j = 0; j <= seg; j++) {
      const o = i * cols + j
      pos[o * 3] = r.xc + pts[j * 2]
      pos[o * 3 + 1] = r.yc + pts[j * 2 + 1]
      pos[o * 3 + 2] = r.z
      const t = uvOf(r.z, j / seg)
      uv[o * 2] = t[0]
      uv[o * 2 + 1] = t[1]
    }
  })
  const idx: number[] = []
  for (let i = 0; i < rings.length - 1; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * cols + j,
        b = (i + 1) * cols + j,
        c = b + 1,
        d = a + 1
      idx.push(a, d, b, b, d, c)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  const nr = g.getAttribute('normal') as THREE.BufferAttribute
  rings.forEach((r, i) => {
    const o = i * cols
    if (r.w < 1e-6 && r.h < 1e-6) {
      const s = i === 0 ? -1 : 1
      for (let j = 0; j <= seg; j++) nr.setXYZ(o + j, 0, 0, s)
    } else {
      const x = nr.getX(o) + nr.getX(o + seg),
        y = nr.getY(o) + nr.getY(o + seg),
        z = nr.getZ(o) + nr.getZ(o + seg)
      const l = Math.hypot(x, y, z) || 1
      nr.setXYZ(o, x / l, y / l, z / l)
      nr.setXYZ(o + seg, x / l, y / l, z / l)
    }
  })
  return g
}

interface Station {
  s: number // span coordinate (local +X)
  le: number // leading edge (local +Z is aft along the chord)
  c: number // chord
  y: number // chord-line offset (local +Y)
  tw: number // twist about quarter chord, positive = leading edge up
  t: number // thickness ratio
  m: number // camber ratio
  cap?: -1 | 1 // closes the surface; normals point along span
}
/** NACA-style four digit section lofted along local +X. Upper surface faces +Y. */
function airfoilLoft(st: Station[], n: number, uvOf: (s: number, cf: number, up: boolean) => V2): Geo {
  const K = 2 * n + 1
  const pos = new Float32Array(st.length * K * 3)
  const uv = new Float32Array(st.length * K * 2)
  st.forEach((S, i) => {
    const cw = Math.cos(S.tw),
      sw = Math.sin(S.tw)
    for (let k = 0; k < K; k++) {
      const up = k <= n
      const cf = up ? 0.5 * (1 + Math.cos((Math.PI * k) / n)) : 0.5 * (1 - Math.cos((Math.PI * (k - n)) / n))
      const x = cf
      const yt =
        5 *
        S.t *
        (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x * x * x - 0.1036 * x * x * x * x)
      const p = 0.4
      const yc =
        x < p
          ? (S.m / (p * p)) * (2 * p * x - x * x)
          : (S.m / ((1 - p) * (1 - p))) * (1 - 2 * p + 2 * p * x - x * x)
      const yl = (yc + (up ? yt : -yt)) * S.c
      const dz = cf * S.c - 0.25 * S.c
      const o = i * K + k
      pos[o * 3] = S.s
      pos[o * 3 + 1] = S.y + yl * cw - dz * sw
      pos[o * 3 + 2] = S.le + 0.25 * S.c + dz * cw + yl * sw
      const t = uvOf(S.s, cf, up)
      uv[o * 2] = t[0]
      uv[o * 2 + 1] = t[1]
    }
  })
  const idx: number[] = []
  for (let i = 0; i < st.length - 1; i++) {
    for (let k = 0; k < K - 1; k++) {
      const a = i * K + k,
        b = (i + 1) * K + k,
        c = b + 1,
        d = a + 1
      idx.push(a, b, d, b, c, d)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  const nr = g.getAttribute('normal') as THREE.BufferAttribute
  st.forEach((S, i) => {
    if (!S.cap) return
    for (let k = 0; k < K; k++) nr.setXYZ(i * K + k, S.cap, 0, 0)
  })
  return g
}

/** Rounded tip stations appended after the last full station. */
function tipStations(base: Station, dir: 1 | -1, cap: boolean): Station[] {
  const out: Station[] = []
  const steps: [number, number, number][] = [
    [0.018, 0.78, 0.97],
    [0.032, 0.5, 0.92],
    [0.042, 0.0, 0.84],
  ]
  for (const [ds, tf, cf] of steps) {
    const c = base.c * cf
    out.push({
      ...base,
      s: base.s + dir * ds,
      c,
      le: base.le + (base.c - c) * 0.5,
      t: base.t * tf + 1e-4,
      cap: undefined,
    })
  }
  if (cap) out[out.length - 1].cap = dir
  return out
}

function mirrorX(src: Geo): Geo {
  const g = src.clone()
  const p = g.getAttribute('position') as THREE.BufferAttribute
  const n = g.getAttribute('normal') as THREE.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    p.setX(i, -p.getX(i))
    n.setX(i, -n.getX(i))
  }
  const idx = g.getIndex()!
  for (let i = 0; i < idx.count; i += 3) {
    const b = idx.getX(i + 1)
    idx.setX(i + 1, idx.getX(i + 2))
    idx.setX(i + 2, b)
  }
  return g
}

const _m = new THREE.Matrix4()
const _q = new THREE.Quaternion()
const _e = new THREE.Euler()
const _p = new THREE.Vector3()
const _s = new THREE.Vector3()
function M(
  x: number,
  y: number,
  z: number,
  rx = 0,
  ry = 0,
  rz = 0,
  sx = 1,
  sy = 1,
  sz = 1,
  order: THREE.EulerOrder = 'XYZ',
): THREE.Matrix4 {
  return _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz, order)), _s.set(sx, sy, sz))
}

/** Normalises attributes so every geometry in a bucket can be merged. */
function prep(g: Geo): Geo {
  if (!g.getIndex()) {
    const n = g.getAttribute('position').count
    const a = new Uint32Array(n)
    for (let i = 0; i < n; i++) a[i] = i
    g.setIndex(new THREE.BufferAttribute(a, 1))
  }
  for (const k of Object.keys(g.attributes))
    if (k !== 'position' && k !== 'normal' && k !== 'uv') g.deleteAttribute(k)
  if (!g.getAttribute('normal')) g.computeVertexNormals()
  if (!g.getAttribute('uv'))
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.getAttribute('position').count * 2), 2))
  g.clearGroups()
  return g
}

class Batch {
  private lists = new Map<string, Geo[]>()
  add(key: string, g: Geo, m?: THREE.Matrix4): void {
    if (m) g.applyMatrix4(m)
    const l = this.lists.get(key) ?? []
    l.push(prep(g))
    this.lists.set(key, l)
  }
  build(key: string): Geo | null {
    const l = this.lists.get(key)
    if (!l || !l.length) return null
    const g = l.length === 1 ? l[0] : mergeGeometries(l, false)
    for (const x of l) if (x !== g) x.dispose()
    if (!g) throw new Error(`aircraft: could not merge ${key}`)
    g.computeBoundingSphere()
    g.computeBoundingBox()
    return g
  }
  keys(): string[] {
    return [...this.lists.keys()]
  }
}

// ---------------------------------------------------------------------------
// Procedural livery
// ---------------------------------------------------------------------------

const COL = {
  white: '#e3e5e2',
  grey: '#c6cacd',
  radome: '#d8dad5',
  orange: '#ee5a24',
  ink: '#27303a',
  line: 'rgba(46,52,60,0.62)',
  fast: 'rgba(70,78,88,0.55)',
  red: '#c42a26',
  carbon: '#1d2024',
}
const FONT = 'Arial, "Helvetica Neue", Helvetica, sans-serif'

function makeCanvas(w: number, h: number): HTMLCanvasElement | OffscreenCanvas {
  if (typeof document !== 'undefined') {
    const c = document.createElement('canvas')
    c.width = w
    c.height = h
    return c
  }
  return new OffscreenCanvas(w, h)
}

function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Draws into the colour atlas and (for relief) the half-resolution bump atlas with shared coordinates. */
class Painter {
  readonly rand = rng(0x5ca1ab1e)
  constructor(
    readonly c: C2D,
    readonly b: C2D,
  ) {
    b.setTransform(0.5, 0, 0, 0.5, 0, 0)
    b.fillStyle = 'rgb(128,128,128)'
    b.fillRect(0, 0, AW, AH)
  }
  rect(color: string, x0: number, y0: number, x1: number, y1: number): void {
    this.c.fillStyle = color
    this.c.fillRect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0))
  }
  path(pts: V2[], close = false): void {
    for (const ctx of [this.c, this.b]) {
      ctx.beginPath()
      ctx.moveTo(pts[0][0], pts[0][1])
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1])
      if (close) ctx.closePath()
      if (ctx === this.c) {
        ctx.strokeStyle = COL.line
        ctx.lineWidth = 2.4
      } else {
        ctx.strokeStyle = 'rgb(40,40,40)'
        ctx.lineWidth = 2.6
      }
      ctx.lineJoin = 'round'
      ctx.stroke()
    }
  }
  line(a: V2, b: V2): void {
    this.path([a, b])
  }
  box(a: V2, b: V2, r = 6): void {
    for (const ctx of [this.c, this.b]) {
      const x = Math.min(a[0], b[0]),
        y = Math.min(a[1], b[1]),
        w = Math.abs(b[0] - a[0]),
        h = Math.abs(b[1] - a[1])
      ctx.beginPath()
      ctx.roundRect(x, y, w, h, Math.min(r, w / 2, h / 2))
      if (ctx === this.c) {
        ctx.strokeStyle = COL.line
        ctx.lineWidth = 2.2
      } else {
        ctx.strokeStyle = 'rgb(48,48,48)'
        ctx.lineWidth = 2.4
      }
      ctx.stroke()
    }
  }
  dot(p: V2, r = 1.7): void {
    this.c.fillStyle = COL.fast
    this.c.beginPath()
    this.c.arc(p[0], p[1], r, 0, Math.PI * 2)
    this.c.fill()
    this.b.fillStyle = 'rgb(92,92,92)'
    this.b.beginPath()
    this.b.arc(p[0], p[1], r * 1.1, 0, Math.PI * 2)
    this.b.fill()
  }
  fasteners(a: V2, b: V2, spacing: number, r = 1.7): void {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1])
    const n = Math.max(1, Math.round(l / spacing))
    for (let i = 0; i <= n; i++) this.dot([lerp(a[0], b[0], i / n), lerp(a[1], b[1], i / n)], r)
  }
  /** Quarter-turn fastener: ring with a slot. */
  qturn(p: V2, r = 4.5): void {
    const c = this.c
    c.strokeStyle = 'rgba(70,78,88,0.7)'
    c.lineWidth = 1.6
    c.beginPath()
    c.arc(p[0], p[1], r, 0, Math.PI * 2)
    c.stroke()
    c.beginPath()
    c.moveTo(p[0] - r * 0.6, p[1] - r * 0.6)
    c.lineTo(p[0] + r * 0.6, p[1] + r * 0.6)
    c.stroke()
    this.b.fillStyle = 'rgb(100,100,100)'
    this.b.beginPath()
    this.b.arc(p[0], p[1], r, 0, Math.PI * 2)
    this.b.fill()
  }
  /** Low-contrast mottling so large panels are not perfectly flat in colour. */
  mottle(r: Rect, size: number, alpha: number): void {
    // Two octaves of value noise, generated at low resolution and upscaled with
    // bilinear filtering: soft, cheap, and deterministic.
    const c = this.c
    c.save()
    c.imageSmoothingEnabled = true
    c.imageSmoothingQuality = 'high'
    for (const [cell, a] of [
      [size * 2.2, alpha],
      [size * 0.7, alpha * 0.6],
    ] as const) {
      const w = Math.max(2, Math.round(r.w / cell)),
        h = Math.max(2, Math.round(r.h / cell))
      const cv = makeCanvas(w, h)
      const n = cv.getContext('2d') as unknown as C2D
      const img = n.createImageData(w, h)
      for (let i = 0; i < w * h; i++) {
        const v = this.rand()
        const g = v < 0.5 ? 0 : 255
        img.data[i * 4] = img.data[i * 4 + 1] = img.data[i * 4 + 2] = g
        img.data[i * 4 + 3] = Math.round(255 * a * Math.abs(v - 0.5) * 2)
      }
      n.putImageData(img, 0, 0)
      c.drawImage(cv as HTMLCanvasElement, r.x, r.y, r.w, r.h)
    }
    c.restore()
  }
  /**
   * Text in a local frame. (ax,ay) is the canvas vector for +1 mm of text "right",
   * (bx,by) the canvas vector for +1 mm of text "down". Font size is in mm.
   */
  text(
    str: string,
    at: V2,
    ax: number,
    ay: number,
    bx: number,
    by: number,
    capMM: number,
    color: string,
    weight = 700,
    spacingMM = 0,
  ): void {
    const c = this.c
    c.save()
    c.setTransform(ax, ay, bx, by, at[0], at[1])
    c.font = `${weight} ${capMM / 0.716}px ${FONT}`
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillStyle = color
    if ('letterSpacing' in c) (c as C2D & { letterSpacing: string }).letterSpacing = `${spacingMM}px`
    // Arial's middle baseline sits slightly above the cap centre.
    c.fillText(str, spacingMM / 2, capMM * 0.04)
    c.restore()
  }
  measure(str: string, capMM: number, weight = 700): number {
    const c = this.c
    c.save()
    c.setTransform(1, 0, 0, 1, 0, 0)
    c.font = `${weight} ${capMM / 0.716}px ${FONT}`
    if ('letterSpacing' in c) (c as C2D & { letterSpacing: string }).letterSpacing = '0px'
    const w = c.measureText(str).width
    c.restore()
    return w
  }
}

// --- wing ------------------------------------------------------------------

const WP = (x: number, cf: number, up: boolean): V2 => [
  px(R.wing, (x + WING_U) / (2 * WING_U)),
  py(R.wing, foilV(cf, up)),
]
const wingKx = (R.wing.w - 2 * PAD) / (2 * WING_U) // px per metre span
const wingKy = (x: number) => (0.5 * (R.wing.h - 2 * PAD)) / wingChord(Math.abs(x)) // px per metre chord

/**
 * Letter-by-letter text on a wing surface so the taper does not distort it.
 * Upper surface text reads from behind (tops toward the leading edge);
 * lower surface text reads from below, also with tops toward the leading edge.
 */
function wingText(
  P: Painter,
  str: string,
  xc: number,
  cfc: number,
  capM: number,
  up: boolean,
  color: string,
  gapM: number,
): void {
  const capMM = capM * 1000
  const widths = [...str].map((ch) => (P.measure(ch, capMM) / 1000) * 1.0)
  const total = widths.reduce((a, b) => a + b, 0) + gapM * (str.length - 1)
  const dir = up ? 1 : -1 // reading direction along +X (upper, seen from behind) or -X (lower, seen from below)
  let run = -total / 2
  ;[...str].forEach((ch, i) => {
    const x = xc + dir * (run + widths[i] / 2)
    run += widths[i] + gapM
    if (ch === ' ') return
    const kx = wingKx / 1000,
      ky = wingKy(x) / 1000
    const at = WP(x, cfc, up)
    if (up) P.text(ch, at, kx, 0, 0, -ky, capMM, color)
    else P.text(ch, at, -kx, 0, 0, ky, capMM, color)
  })
}

function paintWing(P: Painter): void {
  const r = R.wing
  P.rect(COL.white, r.x, r.y, r.x + r.w, py(r, 0.5))
  P.rect(COL.grey, r.x, py(r, 0.5), r.x + r.w, r.y + r.h)
  P.mottle(r, 60, 0.03)
  // leading-edge erosion tape
  P.rect('rgba(150,156,160,0.28)', r.x, py(r, foilV(0.035, true)), r.x + r.w, py(r, foilV(0.02, false)))

  for (const sd of [-1, 1]) {
    // hi-vis tips: solid orange, white gap, thin orange pinstripe
    for (const [a, b] of [
      [3.62, WING_U],
      [3.5, 3.565],
    ] as const) {
      P.rect(COL.orange, WP(sd * a, 0, true)[0], r.y, WP(sd * b, 0, true)[0], r.y + r.h)
    }
    for (const up of [true, false]) {
      // control surfaces: inboard flap, outboard flap, aileron
      const surfaces: [number, number, number][] = [
        [0.26, 1.17, 0.74],
        [1.38, 2.5, 0.74],
        [2.56, 3.88, 0.72],
      ]
      surfaces.forEach(([x0, x1, cf], si) => {
        const A = WP(sd * x0, cf, up),
          B = WP(sd * x1, cf, up)
        // slightly different tone for each moving surface
        P.rect(si === 2 ? 'rgba(0,0,0,0.035)' : 'rgba(0,0,0,0.022)', A[0], A[1], B[0], WP(0, 1, up)[1])
        P.line(A, B)
        P.line(A, WP(sd * x0, 1, up))
        P.line(B, WP(sd * x1, 1, up))
        // hinge-line fasteners and gap shadow
        P.fasteners(WP(sd * (x0 + 0.03), cf - 0.04, up), WP(sd * (x1 - 0.03), cf - 0.04, up), 34, 1.4)
      })
      // outer panel joint
      P.line(WP(sd * 1.32, 0, up), WP(sd * 1.32, 1, up))
      P.fasteners(WP(sd * 1.3, 0.06, up), WP(sd * 1.3, 0.7, up), 24)
      P.fasteners(WP(sd * 1.34, 0.06, up), WP(sd * 1.34, 0.7, up), 24)
      // main spar fastener rows
      P.fasteners(WP(sd * 0.25, 0.28, up), WP(sd * 3.6, 0.28, up), 40, 1.3)
      P.fasteners(WP(sd * 0.25, 0.66, up), WP(sd * 3.6, 0.66, up), 40, 1.3)
      // leading edge joint line
      P.line(WP(sd * 0.22, 0.12, up), WP(sd * 4.1, 0.12, up))
    }
    // upper surface access panels
    for (const [x0, x1] of [
      [0.55, 0.85],
      [1.75, 2.05],
      [3.0, 3.25],
    ]) {
      const a = WP(sd * x0, 0.36, true),
        b = WP(sd * x1, 0.56, true)
      P.box(a, b, 8)
      for (const cf of [0.38, 0.54])
        for (const x of [x0 + 0.02, (x0 + x1) / 2, x1 - 0.02]) P.dot(WP(sd * x, cf, true), 1.8)
    }
    // lower surface servo hatches + drain holes
    for (const [x0, x1] of [
      [0.62, 0.86],
      [1.82, 2.06],
      [3.05, 3.27],
    ]) {
      const a = WP(sd * x0, 0.52, false),
        b = WP(sd * x1, 0.68, false)
      P.box(a, b, 6)
      for (const cf of [0.54, 0.66]) for (const x of [x0 + 0.02, x1 - 0.02]) P.dot(WP(sd * x, cf, false), 1.8)
      P.dot(WP(sd * (x1 + 0.08), 0.6, false), 2.6)
    }
    // walkway warnings near the root
    wingText(P, 'NO STEP', sd * 0.72, 0.66, 0.028, true, 'rgba(39,48,58,0.85)', 0.006)
    wingText(P, 'NO STEP', sd * 1.9, 0.66, 0.028, true, 'rgba(39,48,58,0.85)', 0.006)
    wingText(P, 'NO PUSH', sd * 3.2, 0.86, 0.022, true, 'rgba(39,48,58,0.85)', 0.005)
    // tip boundary line
    P.line(WP(sd * 3.62, 0, true), WP(sd * 3.62, 1, true))
    P.line(WP(sd * 3.62, 0, false), WP(sd * 3.62, 1, false))
  }
  // Markings: operator on the upper port wing, registration on upper starboard,
  // repeated under the wings for observers below.
  wingText(P, 'ASTERIA', -2.47, 0.4, 0.23, true, COL.ink, 0.045)
  wingText(P, 'SKYLARK 04', 2.47, 0.4, 0.17, true, COL.ink, 0.028)
  wingText(P, 'SKYLARK 04', 2.47, 0.38, 0.17, false, COL.ink, 0.028)
  wingText(P, 'ASTERIA', -2.47, 0.38, 0.2, false, COL.ink, 0.04)
}

// --- fuselage --------------------------------------------------------------

const FP = (z: number, a: number): V2 => [px(R.fus, (z - FZ_U0) / (FZ_U1 - FZ_U0)), py(R.fus, a)]
const fusKz = (R.fus.w - 2 * PAD) / (FZ_U1 - FZ_U0)
const fusKa = (z: number) => (R.fus.h - 2 * PAD) / perimeter(fusProfile(z))
/** a offset for a physical distance around the fuselage at z */
const fda = (z: number, m: number) => m / perimeter(fusProfile(z))

/** Side text: port reads nose-to-tail, starboard rotated 180 so it also reads upright. */
function fusText(
  P: Painter,
  str: string,
  z: number,
  aPort: number,
  capM: number,
  color: string,
  spacing = 0,
  weight = 700,
): void {
  const kz = fusKz / 1000,
    ka = fusKa(z) / 1000
  P.text(str, FP(z, aPort), kz, 0, 0, ka, capM * 1000, color, weight, spacing)
  P.text(str, FP(z, 1 - aPort), -kz, 0, 0, -ka, capM * 1000, color, weight, spacing)
}

function emblem(P: Painter, at: V2, ax: number, by: number, rMM: number, flip: boolean): void {
  const c = P.c
  c.save()
  c.setTransform(flip ? -ax : ax, 0, 0, flip ? -by : by, at[0], at[1])
  c.fillStyle = COL.ink
  c.beginPath()
  c.arc(0, 0, rMM, 0, Math.PI * 2)
  c.fill()
  c.fillStyle = COL.orange
  c.beginPath()
  c.arc(0, 0, rMM * 0.86, 0, Math.PI * 2)
  c.fill()
  // four-point star with a compass ring
  c.strokeStyle = '#f7f4ee'
  c.lineWidth = rMM * 0.05
  c.beginPath()
  c.arc(0, 0, rMM * 0.62, 0, Math.PI * 2)
  c.stroke()
  c.fillStyle = '#f7f4ee'
  c.beginPath()
  for (let i = 0; i < 8; i++) {
    const ang = (i * Math.PI) / 4 - Math.PI / 2
    const rr = i % 2 === 0 ? rMM * 0.78 : rMM * 0.17
    const x = Math.cos(ang) * rr,
      y = Math.sin(ang) * rr
    if (i === 0) c.moveTo(x, y)
    else c.lineTo(x, y)
  }
  c.closePath()
  c.fill()
  c.restore()
}

function paintFuselage(P: Painter): void {
  const r = R.fus
  P.rect(COL.white, r.x, r.y, r.x + r.w, r.y + r.h)
  // light grey belly below the cheatline (a=0 is the bottom centre)
  P.rect(COL.grey, r.x, r.y, r.x + r.w, py(r, 0.225))
  P.rect(COL.grey, r.x, py(r, 0.775), r.x + r.w, r.y + r.h)
  P.mottle(r, 50, 0.035)
  // composite radome
  P.rect(COL.radome, r.x, r.y, FP(-1.8, 0)[0], r.y + r.h)
  // nose hi-vis band
  P.rect(COL.orange, FP(-1.71, 0)[0], r.y, FP(-1.6, 0)[0], r.y + r.h)
  P.rect(COL.orange, FP(-1.575, 0)[0], r.y, FP(-1.56, 0)[0], r.y + r.h)
  // cheatlines (port at a=.775, starboard at a=.225) with a dark keyline
  for (const a of [0.225, 0.775]) {
    const s = a < 0.5 ? -1 : 1
    const ha = fda(-0.8, 0.013)
    const [x0] = FP(-1.6, 0),
      [x1] = FP(0.34, 0)
    P.c.fillStyle = COL.orange
    P.c.beginPath()
    P.c.moveTo(x0, py(r, a - ha))
    P.c.lineTo(x1, py(r, a - ha))
    P.c.lineTo(x1 + 40, py(r, a))
    P.c.lineTo(x1, py(r, a + ha))
    P.c.lineTo(x0, py(r, a + ha))
    P.c.closePath()
    P.c.fill()
    P.rect(COL.ink, x0, py(r, a + s * ha * 1.9), x1 - 10, py(r, a + s * ha * 2.25))
  }
  // structural joints
  for (const z of [-1.8, -1.02, 0.42]) {
    P.line(FP(z, 0), FP(z, 1))
    P.fasteners(FP(z - 0.018, 0.02), FP(z - 0.018, 0.98), 22, 1.5)
  }
  P.fasteners(FP(-0.2, 0.02), FP(-0.2, 0.98), 26, 1.3)
  // forward avionics hatch on top
  {
    const z0 = -1.52,
      z1 = -1.08,
      ha = fda(-1.3, 0.085)
    P.box(FP(z0, 0.5 - ha), FP(z1, 0.5 + ha), 10)
    for (const z of [z0 + 0.03, (z0 + z1) / 2, z1 - 0.03])
      for (const s of [-1, 1]) P.qturn(FP(z, 0.5 + s * (ha - fda(-1.3, 0.016))))
  }
  // payload bay hatches (lower sides)
  for (const [a0, a1] of [
    [0.045, 0.125],
    [0.875, 0.955],
  ]) {
    P.box(FP(-1.18, a0), FP(-0.5, a1), 10)
    for (const z of [-1.15, -0.84, -0.53]) {
      P.qturn(FP(z, a0 + 0.012))
      P.qturn(FP(z, a1 - 0.012))
    }
  }
  // engine cowl: top panel and louvres on each side
  P.box(FP(0.47, 0.5 - fda(0.6, 0.12)), FP(0.76, 0.5 + fda(0.6, 0.12)), 8)
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const z = 0.5 + i * 0.042
      const ac = 0.5 + s * 0.16
      const a0 = ac - fda(z, 0.035),
        a1 = ac + fda(z, 0.035)
      P.c.fillStyle = 'rgba(30,34,40,0.75)'
      const A = FP(z, a0),
        B = FP(z + 0.018, a1)
      P.c.beginPath()
      P.c.roundRect(A[0], Math.min(A[1], B[1]), B[0] - A[0], Math.abs(B[1] - A[1]), 5)
      P.c.fill()
      P.b.fillStyle = 'rgb(30,30,30)'
      P.b.beginPath()
      P.b.roundRect(A[0], Math.min(A[1], B[1]), B[0] - A[0], Math.abs(B[1] - A[1]), 5)
      P.b.fill()
    }
  }
  // exhaust soot streaks behind the stacks
  for (const a of [0.26, 0.74]) {
    const [x0, y0] = FP(0.6, a)
    const [x1] = FP(0.84, a)
    const g = P.c.createLinearGradient(x0, 0, x1, 0)
    g.addColorStop(0, 'rgba(40,36,32,0.45)')
    g.addColorStop(1, 'rgba(40,36,32,0.0)')
    P.c.fillStyle = g
    P.c.beginPath()
    P.c.ellipse((x0 + x1) / 2, y0 + 6, (x1 - x0) / 2, 26, 0, 0, Math.PI * 2)
    P.c.fill()
  }
  // static ports
  for (const a of [0.255, 0.745]) {
    const p = FP(-0.32, a)
    P.c.strokeStyle = COL.red
    P.c.lineWidth = 2.4
    P.c.beginPath()
    P.c.arc(p[0], p[1], 9, 0, Math.PI * 2)
    P.c.stroke()
    P.dot(p, 2.6)
  }
  // laser caution placards near the turret
  for (const a of [0.1, 0.9]) {
    const flip = a < 0.5
    const [cx, cy] = FP(-1.36, a)
    const kz = fusKz / 1000,
      ka = fusKa(-1.36) / 1000
    P.c.save()
    P.c.setTransform(flip ? -kz : kz, 0, 0, flip ? -ka : ka, cx, cy)
    P.c.fillStyle = '#f2c230'
    P.c.fillRect(-64, -13, 128, 26)
    P.c.strokeStyle = '#1b1b1b'
    P.c.lineWidth = 2
    P.c.strokeRect(-62, -11, 124, 22)
    P.c.restore()
    P.text('LASER APERTURE', [cx, cy], flip ? -kz : kz, 0, 0, flip ? -ka : ka, 8, '#1b1b1b', 700, 0.6)
  }
  // emblem + operator name above the cheatline, registration below
  {
    const z = -1.42,
      kz = fusKz / 1000,
      ka = fusKa(z) / 1000
    emblem(P, FP(z, 0.705), kz, ka, 62, false)
    emblem(P, FP(z, 0.295), kz, ka, 62, true)
  }
  fusText(P, 'ASTERIA', -0.86, 0.705, 0.1, COL.ink, 24)
  fusText(P, 'SKYLARK 04', -0.95, 0.815, 0.045, COL.ink, 6)
  fusText(P, 'MARITIME SURVEY  ·  CIVIL UAS', -0.95, 0.85, 0.02, 'rgba(39,48,58,0.9)', 3, 600)
  fusText(P, 'DANGER  PROPELLER', 0.16, 0.7, 0.022, COL.red, 2)
}

// --- booms -----------------------------------------------------------------

function paintBoom(P: Painter, r: Rect, port: boolean): void {
  const BP = (z: number, a: number): V2 => [px(r, (z - BZ0) / (BZ1 - BZ0)), py(r, a)]
  P.rect(COL.white, r.x, r.y, r.x + r.w, r.y + r.h)
  P.rect(COL.grey, r.x, r.y, r.x + r.w, py(r, 0.2))
  P.rect(COL.grey, r.x, py(r, 0.8), r.x + r.w, r.y + r.h)
  P.mottle(r, 30, 0.035)
  P.rect(COL.radome, r.x, r.y, BP(-0.5, 0)[0], r.y + r.h)
  // prop danger band with hazard hatching
  {
    const [x0] = BP(0.78, 0),
      [x1] = BP(1.0, 0)
    P.rect(COL.red, x0, r.y, x1, r.y + r.h)
    P.c.save()
    P.c.beginPath()
    P.c.rect(x0, r.y, x1 - x0, r.h)
    P.c.clip()
    P.c.fillStyle = '#f1efe9'
    for (let x = x0 - r.h; x < x1 + r.h; x += 48) {
      P.c.beginPath()
      P.c.moveTo(x, r.y)
      P.c.lineTo(x + 22, r.y)
      P.c.lineTo(x + 22 + r.h * 0.9, r.y + r.h)
      P.c.lineTo(x + r.h * 0.9, r.y + r.h)
      P.c.closePath()
      P.c.fill()
    }
    P.c.restore()
  }
  // hi-vis band ahead of the tail
  P.rect(COL.orange, BP(1.28, 0)[0], r.y, BP(1.46, 0)[0], r.y + r.h)
  for (const z of [-0.5, 0.56, 1.62]) {
    P.line(BP(z, 0), BP(z, 1))
    P.fasteners(BP(z + 0.02, 0.02), BP(z + 0.02, 0.98), 20, 1.5)
  }
  // inspection hatch on the outboard side
  const aOut = port ? 0.75 : 0.25
  P.box(BP(1.7, aOut - 0.09), BP(2.02, aOut + 0.09), 6)
  const kz = (r.w - 2 * PAD) / (BZ1 - BZ0) / 1000,
    ka = (r.h - 2 * PAD) / (2 * Math.PI * 0.062) / 1000
  if (port) {
    P.text('SKYLARK 04', BP(0.22, 0.75), kz, 0, 0, ka, 40, COL.ink, 700, 5)
    P.text('NO HANDHOLD', BP(1.12, 0.75), kz, 0, 0, ka, 16, 'rgba(39,48,58,0.85)', 700, 2)
  } else {
    P.text('SKYLARK 04', BP(0.22, 0.25), -kz, 0, 0, -ka, 40, COL.ink, 700, 5)
    P.text('NO HANDHOLD', BP(1.12, 0.25), -kz, 0, 0, -ka, 16, 'rgba(39,48,58,0.85)', 700, 2)
  }
}

// --- empennage ---------------------------------------------------------------

function paintStab(P: Painter): void {
  const r = R.stab
  const SP = (x: number, cf: number, up: boolean): V2 => [px(r, (x + 1.3) / 2.6), py(r, foilV(cf, up))]
  P.rect(COL.white, r.x, r.y, r.x + r.w, py(r, 0.5))
  P.rect(COL.grey, r.x, py(r, 0.5), r.x + r.w, r.y + r.h)
  P.mottle(r, 30, 0.035)
  P.rect('rgba(150,156,160,0.28)', r.x, py(r, foilV(0.035, true)), r.x + r.w, py(r, foilV(0.02, false)))
  for (const up of [true, false]) {
    for (const [x0, x1] of [
      [-1.16, -0.03],
      [0.03, 1.16],
    ]) {
      const A = SP(x0, 0.68, up),
        B = SP(x1, 0.68, up)
      P.rect('rgba(0,0,0,0.03)', A[0], A[1], B[0], SP(0, 1, up)[1])
      P.line(A, B)
      P.line(A, SP(x0, 1, up))
      P.line(B, SP(x1, 1, up))
    }
    P.fasteners(SP(-1.15, 0.3, up), SP(1.15, 0.3, up), 30, 1.3)
    for (const x of [-1.14, 1.14]) P.fasteners(SP(x, 0.06, up), SP(x, 0.62, up), 18)
  }
  const kx = (r.w - 2 * PAD) / 2.6 / 1000,
    ky = (0.5 * (r.h - 2 * PAD)) / STAB_C / 1000
  P.text('NO STEP', SP(-0.55, 0.42, true), kx, 0, 0, -ky, 26, 'rgba(39,48,58,0.85)', 700, 5)
  P.text('NO STEP', SP(0.55, 0.42, true), kx, 0, 0, -ky, 26, 'rgba(39,48,58,0.85)', 700, 5)
}

function paintFin(P: Painter, r: Rect, port: boolean): void {
  const FinP = (h: number, cf: number, up: boolean): V2 => [px(r, h / FIN_H), py(r, foilV(cf, up))]
  P.rect(COL.white, r.x, r.y, r.x + r.w, r.y + r.h)
  P.mottle(r, 26, 0.035)
  P.rect(COL.orange, FinP(0.44, 0, true)[0], r.y, r.x + r.w, r.y + r.h)
  P.rect(COL.orange, FinP(0.395, 0, true)[0], r.y, FinP(0.415, 0, true)[0], r.y + r.h)
  P.rect('rgba(150,156,160,0.28)', r.x, py(r, foilV(0.035, true)), r.x + r.w, py(r, foilV(0.02, false)))
  for (const up of [true, false]) {
    const A = FinP(0.06, 0.66, up),
      B = FinP(0.63, 0.66, up)
    P.rect('rgba(0,0,0,0.03)', A[0], A[1], B[0], FinP(0, 1, up)[1])
    P.line(A, B)
    P.line(A, FinP(0.06, 1, up))
    P.line(B, FinP(0.63, 1, up))
    P.fasteners(FinP(0.05, 0.3, up), FinP(0.6, 0.3, up), 26, 1.3)
    P.line(FinP(0.035, 0, up), FinP(0.035, 1, up))
    P.fasteners(FinP(0.05, 0.05, up), FinP(0.05, 0.62, up), 16)
  }
  // Outboard face is the "upper" surface for both fins (starboard is mirrored).
  const h = 0.25,
    kx = (r.w - 2 * PAD) / FIN_H / 1000,
    ky = (0.5 * (r.h - 2 * PAD)) / finChord(h) / 1000
  const ky2 = (0.5 * (r.h - 2 * PAD)) / finChord(0.1) / 1000
  if (port) {
    P.text('04', FinP(h, 0.36, true), 0, -ky, -kx, 0, 150, COL.ink, 700, 10)
    P.text('SKYLARK', FinP(0.1, 0.36, true), 0, -ky2, -kx, 0, 34, COL.ink, 700, 6)
  } else {
    P.text('04', FinP(h, 0.36, true), 0, ky, -kx, 0, 150, COL.ink, 700, 10)
    P.text('SKYLARK', FinP(0.1, 0.36, true), 0, ky2, -kx, 0, 34, COL.ink, 700, 6)
  }
}

function paintVentral(P: Painter): void {
  const r = R.vfin
  P.rect(COL.grey, r.x, r.y, r.x + r.w, r.y + r.h)
  P.mottle(r, 20, 0.04)
  // scuffed tips where they meet the recovery net / ground
  const g = P.c.createLinearGradient(px(r, 0.7), 0, px(r, 1), 0)
  g.addColorStop(0, 'rgba(60,60,60,0)')
  g.addColorStop(1, 'rgba(60,60,60,0.45)')
  P.c.fillStyle = g
  P.c.fillRect(px(r, 0.7), r.y, px(r, 1) - px(r, 0.7) + PAD, r.h)
  P.line([px(r, 0.1), r.y], [px(r, 0.1), r.y + r.h])
}

function paintProp(P: Painter): void {
  const r = R.prop
  P.rect(COL.carbon, r.x, r.y, r.x + r.w, r.y + r.h)
  // faint unidirectional fibre streaks
  P.c.save()
  for (let i = 0; i < 260; i++) {
    const y = r.y + P.rand() * r.h
    P.c.strokeStyle = `rgba(255,255,255,${0.015 + P.rand() * 0.03})`
    P.c.lineWidth = 1 + P.rand() * 2
    P.c.beginPath()
    P.c.moveTo(r.x, y)
    P.c.lineTo(r.x + r.w, y + (P.rand() - 0.5) * 10)
    P.c.stroke()
  }
  P.c.restore()
  P.rect('#8d9298', r.x, r.y, px(r, 0.2), r.y + r.h)
  P.rect('#f3f1ea', px(r, 0.875), r.y, px(r, 0.895), r.y + r.h)
  P.rect(COL.orange, px(r, 0.895), r.y, r.x + r.w, r.y + r.h)
}

function blurDiscTexture(): THREE.CanvasTexture {
  const S = 256
  const cv = makeCanvas(S, S)
  const c = cv.getContext('2d') as unknown as C2D
  const g = c.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2)
  g.addColorStop(0.0, 'rgba(25,27,30,0)')
  g.addColorStop(0.2, 'rgba(25,27,30,0.55)')
  g.addColorStop(0.7, 'rgba(25,27,30,0.35)')
  g.addColorStop(0.86, 'rgba(25,27,30,0.25)')
  g.addColorStop(0.875, 'rgba(240,238,230,0.25)')
  g.addColorStop(0.9, 'rgba(238,90,36,0.35)')
  g.addColorStop(0.985, 'rgba(238,90,36,0.28)')
  g.addColorStop(1.0, 'rgba(238,90,36,0)')
  c.fillStyle = g
  c.fillRect(0, 0, S, S)
  const t = new THREE.CanvasTexture(cv as HTMLCanvasElement)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

function buildAtlas(): { map: THREE.CanvasTexture; bump: THREE.CanvasTexture } {
  const cc = makeCanvas(AW, AH),
    bc = makeCanvas(AW / 2, AH / 2)
  const c = cc.getContext('2d') as unknown as C2D,
    b = bc.getContext('2d') as unknown as C2D
  const P = new Painter(c, b)
  c.fillStyle = COL.white
  c.fillRect(0, 0, AW, AH)
  paintWing(P)
  paintFuselage(P)
  paintBoom(P, R.boomP, true)
  paintBoom(P, R.boomS, false)
  paintStab(P)
  paintFin(P, R.finP, true)
  paintFin(P, R.finS, false)
  paintVentral(P)
  paintProp(P)
  const map = new THREE.CanvasTexture(cc as HTMLCanvasElement)
  map.colorSpace = THREE.SRGBColorSpace
  map.flipY = false
  map.anisotropy = 8
  const bump = new THREE.CanvasTexture(bc as HTMLCanvasElement)
  bump.flipY = false
  bump.anisotropy = 4
  return { map, bump }
}

// ---------------------------------------------------------------------------
// Model
// ---------------------------------------------------------------------------

function wingGeometry(): Geo {
  const xs: number[] = []
  for (let k = 0; k <= 20; k++) xs.push((k / 20) * WING_CENTRE)
  for (let k = 1; k <= 30; k++) xs.push(WING_CENTRE + (k / 30) * (WING_TIP - WING_CENTRE))
  const st = (ax: number, sd: number): Station => ({
    s: sd * ax,
    le: wingLE(ax),
    c: wingChord(ax),
    y: wingY(ax),
    tw: rad(2.0 - 2.0 * clamp01((ax - WING_CENTRE) / (WING_TIP - WING_CENTRE))),
    t: 0.15 - 0.03 * clamp01((ax - 0.3) / (WING_TIP - 0.3)),
    m: 0.025,
  })
  const right = xs.map((x) => st(x, 1))
  const tipR = tipStations(right[right.length - 1], 1, true)
  const left = xs
    .slice(1)
    .map((x) => st(x, -1))
    .reverse()
  const tipL = tipStations(st(WING_TIP, -1), -1, true).reverse()
  const all = [...tipL, ...left, ...right, ...tipR]
  return airfoilLoft(all, 30, (s, cf, up) => uvIn(R.wing, (s + WING_U) / (2 * WING_U), foilV(cf, up)))
}

function fuselageGeometry(): Geo {
  const zs: number[] = []
  for (let k = 0; k <= 24; k++) zs.push(FZ_NOSE + (FZ_B0 - FZ_NOSE) * Math.pow(k / 24, 1.7))
  for (let z = FZ_B0 + 0.06; z < FZ_B1 - 1e-6; z += 0.06) zs.push(z)
  for (let k = 0; k <= 26; k++) zs.push(FZ_B1 + (FZ_END - FZ_B1) * (k / 26))
  const rings: Ring[] = zs.map((z) => ({ z, xc: 0, ...fusProfile(z) }))
  const end = fusProfile(FZ_END)
  for (const [dz, f] of [
    [0.012, 0.92],
    [0.022, 0.62],
    [0.028, 0],
  ] as const) {
    rings.push({ z: FZ_END + dz, xc: 0, w: end.w * f, h: end.h * f, yc: end.yc, n: end.n })
  }
  return loft(rings, 72, (z, a) => uvIn(R.fus, (z - FZ_U0) / (FZ_U1 - FZ_U0), a))
}

function boomGeometry(port: boolean): Geo {
  const zs: number[] = []
  for (let k = 0; k <= 10; k++) zs.push(-0.62 + 0.12 * Math.pow(k / 10, 1.6))
  for (let z = -0.42; z < 2.2; z += 0.08) zs.push(z)
  for (let k = 0; k <= 6; k++) zs.push(2.2 + 0.05 * Math.pow(k / 6, 0.7))
  const xc = port ? -BOOM_X : BOOM_X
  const rings: Ring[] = zs.map((z) => {
    const r = boomR(z)
    return { z, xc, yc: BOOM_Y, w: 2 * r, h: 2 * r, n: 2 }
  })
  const reg = port ? R.boomP : R.boomS
  return loft(rings, 32, (z, a) => uvIn(reg, (z - BZ0) / (BZ1 - BZ0), a))
}

/** Generic tapered fairing lofted along Z. */
function fairing(
  z0: number,
  z1: number,
  xc: number,
  yc: (z: number) => number,
  w: number,
  h: number,
  n: number,
  seg = 28,
  bluntFront = 0.25,
  bluntBack = 0.35,
): Geo {
  const rings: Ring[] = []
  const N = 24
  for (let k = 0; k <= N; k++) {
    const t = k / N
    const z = lerp(z0, z1, t)
    let f = 1
    if (t < bluntFront) f = Math.sqrt(Math.max(0, 1 - Math.pow(1 - t / bluntFront, 2)))
    else if (t > 1 - bluntBack) f = Math.sqrt(Math.max(0, 1 - Math.pow((t - (1 - bluntBack)) / bluntBack, 2)))
    rings.push({ z, xc, yc: yc(z), w: w * f, h: h * f, n })
  }
  return loft(rings, seg, () => [0, 0])
}

function bladeGeometry(): Geo {
  const st: Station[] = []
  const N = 18
  const r0 = 0.05,
    r1 = PROP_R - 0.012
  const pitch = 0.42
  for (let k = 0; k <= N; k++) {
    const r = lerp(r0, r1, k / N)
    const t = r / PROP_R
    const c = 0.046 + 0.052 * Math.sin(Math.PI * Math.min(1, t * 1.12))
    const beta = Math.atan(pitch / (2 * Math.PI * r))
    st.push({ s: r, le: -0.25 * c, c, y: 0, tw: -(Math.PI / 2 - beta), t: lerp(0.2, 0.08, t), m: 0.04 })
  }
  const tips = tipStations(st[st.length - 1], 1, true)
  return airfoilLoft([...st, ...tips], 12, (s, cf, up) => uvIn(R.prop, s / PROP_R, foilV(cf, up)))
}

function bladeAntenna(h: number, base: number, top: number, sweep: number, thick: number): Geo {
  const sh = new THREE.Shape()
  sh.moveTo(-base / 2, 0)
  sh.lineTo(base / 2, 0)
  sh.lineTo(base / 2 + sweep, h)
  sh.lineTo(base / 2 + sweep - top, h)
  sh.closePath()
  const g = new THREE.ExtrudeGeometry(sh, {
    depth: thick,
    bevelEnabled: true,
    bevelThickness: thick * 0.3,
    bevelSize: thick * 0.3,
    bevelSegments: 1,
    curveSegments: 4,
  })
  g.translate(0, 0, -thick / 2)
  g.rotateY(-Math.PI / 2)
  return g
}

export function makeDrone(): DroneModel {
  const root = new THREE.Group()
  root.name = 'ASTERIA SKYLARK 04'
  const B = new Batch()
  const P = new Batch() // propeller (rotating)
  const Gaz = new Batch() // gimbal azimuth stage
  const Gel = new Batch() // gimbal elevation ball

  // ---- primary structure (textured skin) ----
  B.add('skin', wingGeometry())
  B.add('skin', fuselageGeometry())
  B.add('skin', boomGeometry(true))
  B.add('skin', boomGeometry(false))

  // horizontal stabiliser between the booms
  {
    const st: Station[] = []
    for (let k = 0; k <= 16; k++) {
      const x = lerp(-BOOM_X, BOOM_X, k / 16)
      st.push({ s: x, le: STAB_LE, c: STAB_C, y: STAB_Y, tw: rad(-1), t: 0.09, m: 0 })
    }
    B.add(
      'skin',
      airfoilLoft(st, 20, (s, cf, up) => uvIn(R.stab, (s + 1.3) / 2.6, foilV(cf, up))),
    )
  }
  // vertical fins: built span-along-X, rotated up; starboard mirrored so its outer face carries the livery
  {
    const st: Station[] = []
    for (let k = 0; k <= 12; k++) {
      const h = (k / 12) * (FIN_H - 0.045)
      st.push({ s: h, le: finLE(h), c: finChord(h), y: 0, tw: 0, t: 0.1, m: 0 })
    }
    const tip = tipStations(st[st.length - 1], 1, true)
    const mk = (reg: Rect) => {
      const g = airfoilLoft([...st, ...tip], 20, (s, cf, up) => uvIn(reg, s / FIN_H, foilV(cf, up)))
      g.applyMatrix4(M(-BOOM_X, FIN_Y0, 0, 0, 0, Math.PI / 2))
      return g
    }
    B.add('skin', mk(R.finP))
    B.add('skin', mirrorX(mk(R.finS)))
    // ventral fins
    const vs: Station[] = []
    for (let k = 0; k <= 6; k++) {
      const h = (k / 6) * (VFIN_H - 0.04)
      vs.push({ s: h, le: vfinLE(h), c: vfinChord(h), y: 0, tw: 0, t: 0.1, m: 0 })
    }
    const vt = tipStations(vs[vs.length - 1], 1, true)
    const vg = airfoilLoft([...vs, ...vt], 14, (s, cf, up) => uvIn(R.vfin, s / VFIN_H, foilV(cf, up)))
    vg.applyMatrix4(M(-BOOM_X, BOOM_Y - 0.03, 0, 0, 0, -Math.PI / 2))
    B.add('skin', vg)
    B.add('skin', mirrorX(vg))
  }

  // ---- fairings and joints (paint) ----
  // wing/fuselage saddle fillet
  B.add(
    'white',
    fairing(-0.27, 0.5, 0, () => 0.222, 0.34, 0.085, 4, 40, 0.18, 0.3),
  )
  // wing/boom fairings
  for (const sd of [-1, 1]) {
    B.add(
      'white',
      fairing(
        -0.34,
        0.6,
        sd * BOOM_X,
        (z) => lerp(0.2, 0.198, (z + 0.34) / 0.94),
        0.105,
        0.09,
        2.6,
        24,
        0.3,
        0.4,
      ),
    )
    // fin root fillet
    B.add(
      'white',
      fairing(1.66, 2.22, sd * BOOM_X, () => BOOM_Y + 0.045, 0.075, 0.05, 2.2, 16, 0.25, 0.3),
    )
    // stabiliser root fairing
    B.add(
      'white',
      fairing(1.76, 2.22, sd * (BOOM_X - 0.05), () => STAB_Y, 0.06, 0.065, 2.4, 16, 0.25, 0.3),
    )
  }
  // top air intake for the engine bay, mouth facing forward
  {
    const z0 = 0.5,
      z1 = 0.78
    const rings: Ring[] = []
    for (let k = 0; k <= 14; k++) {
      const t = k / 14
      const z = lerp(z0, z1, t)
      const f = t < 0.55 ? 1 - 0.1 * t : Math.sqrt(Math.max(0, 1 - Math.pow((t - 0.55) / 0.45, 2)))
      rings.push({ z, xc: 0, yc: fusTop(z) - 0.006, w: 0.12 * f, h: 0.075 * f, n: 3 })
    }
    B.add(
      'white',
      loft(rings, 24, () => [0, 0]),
    )
    const mouth = new THREE.CircleGeometry(1, 24)
    B.add('black', mouth, M(0, fusTop(z0) - 0.006, z0 + 0.004, 0, Math.PI, 0, 0.056, 0.034, 1))
    // intake lip
    B.add(
      'metal',
      new THREE.TorusGeometry(1, 0.06, 6, 28),
      M(0, fusTop(z0) - 0.006, z0, 0, 0, 0, 0.058, 0.036, 0.6),
    )
  }
  // engine back plate inside the cowl exit
  B.add('dark', new THREE.CircleGeometry(0.1, 32), M(0, PROP_Y, FZ_END + 0.03))

  // ---- radomes and antennas ----
  // SATCOM / LOS datalink dome on the spine ahead of the wing
  B.add(
    'radome',
    new THREE.SphereGeometry(1, 36, 14, 0, Math.PI * 2, 0, Math.PI / 2),
    M(0, fusTop(-0.74) - 0.012, -0.74, 0, 0, 0, 0.12, 0.068, 0.17),
  )
  B.add(
    'grey',
    new THREE.CylinderGeometry(1, 1, 1, 36),
    M(0, fusTop(-0.74) - 0.006, -0.74, 0, 0, 0, 0.124, 0.01, 0.174),
  )
  // GNSS puck on the avionics hatch
  B.add('radome', new THREE.CylinderGeometry(0.042, 0.048, 0.016, 28), M(0, fusTop(-1.24) + 0.002, -1.24))
  // VHF / AIS whip
  {
    const z = -0.42,
      y = fusTop(z)
    B.add('dark', new THREE.CylinderGeometry(0.012, 0.016, 0.03, 14), M(0, y + 0.01, z))
    B.add('black', new THREE.CylinderGeometry(0.0025, 0.0045, 0.42, 8), M(0, y + 0.2, z + 0.055, rad(15)))
    B.add(
      'black',
      new THREE.SphereGeometry(0.005, 8, 6),
      M(0, y + 0.024 + 0.4 * Math.cos(rad(15)), z + 0.004 + 0.4 * Math.sin(rad(15))),
    )
  }
  // ADS-B / C2 blade antennas: spine aft of wing, belly, and booms
  B.add('dark', bladeAntenna(0.075, 0.1, 0.035, 0.05, 0.008), M(0, fusTop(0.47) - 0.004, 0.47))
  B.add('dark', bladeAntenna(0.06, 0.08, 0.03, 0.04, 0.007), M(0, fusBottom(0.2) + 0.004, 0.2, Math.PI))
  for (const sd of [-1, 1])
    B.add('dark', bladeAntenna(0.05, 0.07, 0.026, 0.035, 0.006), M(sd * BOOM_X, BOOM_Y + 0.058, 1.1))
  // maritime search radar under the belly
  B.add(
    'radome',
    new THREE.SphereGeometry(1, 40, 20),
    M(0, fusBottom(-0.42) + 0.006, -0.42, 0, 0, 0, 0.16, 0.075, 0.42),
  )
  B.add(
    'dark',
    new THREE.CylinderGeometry(1, 1, 1, 40),
    M(0, fusBottom(-0.42) + 0.012, -0.42, 0, 0, 0, 0.166, 0.01, 0.426),
  )
  // nadir mapping camera window
  {
    const z = -1.0,
      y = fusBottom(z)
    B.add('dark', new THREE.BoxGeometry(0.15, 0.012, 0.17), M(0, y + 0.002, z))
    B.add('glass', new THREE.BoxGeometry(0.11, 0.008, 0.13), M(0, y - 0.003, z))
  }
  // engine exhaust stacks
  for (const sd of [-1, 1]) {
    const z = 0.6,
      p = fusProfile(z)
    const x = sd * (p.w / 2 - 0.01),
      y = p.yc - 0.035
    B.add(
      'metal',
      new THREE.CylinderGeometry(0.016, 0.018, 0.09, 14, 1, true),
      M(x + sd * 0.03, y - 0.008, z + 0.03, 0, 0, sd * rad(70)),
    )
    B.add(
      'black',
      new THREE.CylinderGeometry(0.014, 0.014, 0.004, 14),
      M(x + sd * 0.064, y - 0.02, z + 0.03, 0, 0, sd * rad(70)),
    )
  }
  // pitot-static probe under the port wing
  {
    const x = -2.25,
      le = wingLE(2.25),
      y = wingY(2.25) - 0.04
    B.add('dark', new THREE.BoxGeometry(0.012, 0.06, 0.05), M(x, y - 0.015, le + 0.06, rad(-20)))
    B.add('metal', new THREE.CylinderGeometry(0.006, 0.006, 0.3, 10), M(x, y - 0.045, le - 0.06, Math.PI / 2))
    B.add('metal', new THREE.ConeGeometry(0.006, 0.03, 10), M(x, y - 0.045, le - 0.225, -Math.PI / 2))
  }
  // static dischargers and control horns
  for (const sd of [-1, 1]) {
    for (const ax of [3.72, 3.95, 4.12]) {
      const c = wingChord(ax),
        te = wingLE(ax) + c,
        y = wingY(ax) - 0.004
      B.add(
        'black',
        new THREE.CylinderGeometry(0.002, 0.003, 0.085, 6),
        M(sd * ax, y, te + 0.03, Math.PI / 2 + rad(-4)),
      )
    }
    for (const [ax, cf] of [
      [0.7, 0.74],
      [1.95, 0.74],
      [3.2, 0.72],
    ]) {
      const c = wingChord(ax),
        le = wingLE(ax),
        y = wingY(ax) - c * 0.045
      B.add('dark', new THREE.BoxGeometry(0.008, 0.035, 0.05), M(sd * ax, y - 0.012, le + c * cf, rad(10)))
      B.add(
        'grey',
        new THREE.SphereGeometry(1, 16, 8),
        M(sd * (ax - 0.05), y - 0.004, le + c * (cf - 0.12), 0, 0, 0, 0.022, 0.012, 0.07),
      )
    }
    // elevator & rudder horns
    B.add(
      'dark',
      new THREE.BoxGeometry(0.006, 0.03, 0.04),
      M(sd * (BOOM_X - 0.18), STAB_Y - 0.03, STAB_LE + STAB_C * 0.68, rad(10)),
    )
    B.add(
      'dark',
      new THREE.BoxGeometry(0.03, 0.006, 0.04),
      M(sd * (BOOM_X - 0.03), FIN_Y0 + 0.12, finLE(0.12) + finChord(0.12) * 0.66),
    )
  }

  // ---- lights ----
  const tipY = wingY(WING_TIP + 0.04)
  for (const sd of [-1, 1]) {
    const x = sd * (WING_TIP + 0.032)
    const le = wingLE(WING_TIP)
    // nav light lens on a small clear fairing
    B.add(
      sd < 0 ? 'navRed' : 'navGreen',
      new THREE.SphereGeometry(0.016, 14, 10),
      M(x, tipY, le + 0.05, 0, 0, 0, 1, 0.8, 1.6),
    )
    B.add(
      'strobe',
      new THREE.SphereGeometry(0.012, 12, 8),
      M(x, tipY, le + WING_TIP_C - 0.06, 0, 0, 0, 1, 0.8, 1.4),
    )
    // tail position light
    B.add('navWhite', new THREE.SphereGeometry(0.014, 12, 8), M(sd * BOOM_X, BOOM_Y, 2.255))
  }
  B.add(
    'beacon',
    new THREE.SphereGeometry(0.022, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2),
    M(0, fusTop(-0.3) - 0.004, -0.3, 0, 0, 0, 1, 0.9, 1.3),
  )
  B.add(
    'dark',
    new THREE.CylinderGeometry(0.026, 0.028, 0.008, 16),
    M(0, fusTop(-0.3) - 0.002, -0.3, 0, 0, 0, 1, 1, 1.3),
  )
  B.add(
    'beacon',
    new THREE.SphereGeometry(0.02, 16, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
    M(0, fusBottom(0.36) + 0.006, 0.36, 0, 0, 0, 1, 0.9, 1.3),
  )

  // ---- propeller ----
  {
    const blade = bladeGeometry()
    P.add('skin', blade.clone(), M(0, 0, 0))
    P.add('skin', blade, M(0, 0, 0, 0, 0, Math.PI))
    const prof: THREE.Vector2[] = []
    const N = 16
    for (let k = 0; k <= N; k++) {
      const t = k / N
      prof.push(new THREE.Vector2(0.088 * Math.pow(Math.max(0, 1 - Math.pow(t, 1.9)), 0.55), -0.06 + 0.2 * t))
    }
    prof.unshift(new THREE.Vector2(0.0, -0.062), new THREE.Vector2(0.086, -0.062))
    P.add('white', new THREE.LatheGeometry(prof, 36), M(0, 0, 0, Math.PI / 2))
  }

  // ---- EO/IR turret ----
  const GZ = -1.45
  const gimbalBaseY = fusBottom(GZ)
  B.add('dark', new THREE.CylinderGeometry(0.106, 0.118, 0.032, 40), M(0, gimbalBaseY - 0.006, GZ))
  B.add('metal', new THREE.TorusGeometry(0.11, 0.004, 6, 40), M(0, gimbalBaseY - 0.022, GZ, Math.PI / 2))
  {
    Gaz.add('dark', new THREE.CylinderGeometry(0.092, 0.098, 0.04, 40), M(0, -0.02, 0))
    Gaz.add('dark', new THREE.BoxGeometry(0.3, 0.024, 0.1), M(0, -0.044, 0))
    for (const s of [-1, 1]) {
      Gaz.add('dark', new THREE.BoxGeometry(0.026, 0.125, 0.11), M(s * 0.142, -0.105, 0))
      Gaz.add(
        'dark',
        new THREE.CylinderGeometry(0.055, 0.055, 0.026, 28),
        M(s * 0.142, -0.165, 0, 0, 0, Math.PI / 2),
      )
    }
    // ball (pitch axis along X at its centre)
    Gel.add('dark', new THREE.SphereGeometry(0.118, 48, 32))
    Gel.add('dark', new THREE.CylinderGeometry(0.088, 0.094, 0.032, 48), M(0, 0, -0.104, Math.PI / 2))
    Gel.add('dark', new THREE.CylinderGeometry(0.03, 0.03, 0.258, 20), M(0, 0, 0, 0, 0, Math.PI / 2))
    Gel.add('metal', new THREE.TorusGeometry(0.118, 0.0025, 6, 64), M(0, 0, 0, 0, Math.PI / 2))
    // sun visor lip over the window
    Gel.add(
      'dark',
      new THREE.CylinderGeometry(0.096, 0.096, 0.03, 32, 1, true, -Math.PI * 0.42, Math.PI * 0.84),
      M(0, 0, -0.123, -Math.PI / 2),
    )
    const lens = (x: number, y: number, r: number, ring: boolean) => {
      Gel.add('glass', new THREE.CylinderGeometry(r, r, 0.006, 32), M(x, y, -0.121, Math.PI / 2))
      if (ring) Gel.add('metal', new THREE.TorusGeometry(r + 0.003, 0.0035, 8, 32), M(x, y, -0.1215))
    }
    lens(-0.032, 0.02, 0.034, true) // EO zoom
    lens(0.036, 0.02, 0.028, true) // MWIR
    lens(-0.022, -0.046, 0.014, true) // laser rangefinder
    lens(0.024, -0.046, 0.011, true) // illuminator
    lens(0.058, -0.04, 0.006, false) // spotter
  }

  // ---- materials ----
  const { map, bump } = buildAtlas()
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(o)
  const mats: Record<string, THREE.MeshStandardMaterial> = {
    skin: std({ name: 'skin', map, bumpMap: bump, bumpScale: 1.2, roughness: 0.42, metalness: 0.04 }),
    white: std({ name: 'paint', color: COL.white, roughness: 0.42, metalness: 0.04 }),
    grey: std({ name: 'paintGrey', color: COL.grey, roughness: 0.45, metalness: 0.04 }),
    radome: std({ name: 'radome', color: COL.radome, roughness: 0.55, metalness: 0.0 }),
    dark: std({ name: 'gunmetal', color: '#353a41', roughness: 0.4, metalness: 0.35 }),
    black: std({ name: 'rubber', color: '#15171a', roughness: 0.7, metalness: 0.0 }),
    metal: std({ name: 'metal', color: '#a7acb1', roughness: 0.3, metalness: 0.9 }),
    glass: std({
      name: 'lens',
      color: '#0c1220',
      roughness: 0.05,
      metalness: 0.6,
      emissive: '#06101c',
      emissiveIntensity: 1,
    }),
    navRed: std({
      name: 'navRed',
      color: '#5a0a08',
      emissive: '#ff2414',
      emissiveIntensity: 2.2,
      roughness: 0.2,
    }),
    navGreen: std({
      name: 'navGreen',
      color: '#073a14',
      emissive: '#18ff5a',
      emissiveIntensity: 2.0,
      roughness: 0.2,
    }),
    navWhite: std({
      name: 'navWhite',
      color: '#bfc4c8',
      emissive: '#fff8ea',
      emissiveIntensity: 1.4,
      roughness: 0.2,
    }),
    strobe: std({
      name: 'strobe',
      color: '#c9ccd0',
      emissive: '#ffffff',
      emissiveIntensity: 0.2,
      roughness: 0.2,
    }),
    beacon: std({
      name: 'beacon',
      color: '#5a0a08',
      emissive: '#ff1a10',
      emissiveIntensity: 0.4,
      roughness: 0.25,
    }),
  }
  const emissive = new Set(['navRed', 'navGreen', 'navWhite', 'strobe', 'beacon'])

  const fill = (batch: Batch, parent: THREE.Object3D, tag: string) => {
    for (const key of batch.keys()) {
      const g = batch.build(key)
      if (!g) continue
      const mesh = new THREE.Mesh(g, mats[key])
      mesh.name = `${tag}:${key}`
      mesh.castShadow = !emissive.has(key)
      mesh.receiveShadow = !emissive.has(key)
      mesh.matrixAutoUpdate = false
      mesh.updateMatrix()
      parent.add(mesh)
    }
  }

  const airframe = new THREE.Group()
  airframe.name = 'airframe'
  fill(B, airframe, 'airframe')
  root.add(airframe)

  const prop = new THREE.Group()
  prop.name = 'propeller'
  prop.position.set(0, PROP_Y, PROP_Z)
  fill(P, prop, 'prop')
  root.add(prop)

  const disc = new THREE.Mesh(
    new THREE.RingGeometry(0.09, PROP_R + 0.004, 72, 1),
    std({
      name: 'propDisc',
      map: blurDiscTexture(),
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
      roughness: 0.6,
      metalness: 0,
    }),
  )
  disc.name = 'prop:disc'
  disc.position.set(0, PROP_Y, PROP_Z + 0.004)
  disc.renderOrder = 2
  root.add(disc)

  const az = new THREE.Group()
  az.name = 'gimbal:azimuth'
  az.position.set(0, gimbalBaseY - 0.02, GZ)
  fill(Gaz, az, 'gimbal')
  const el = new THREE.Group()
  el.name = 'gimbal:elevation'
  el.position.set(0, -0.165, 0)
  fill(Gel, el, 'gimbal')
  az.add(el)
  root.add(az)

  const strobe = mats.strobe,
    beacon = mats.beacon
  const OMEGA = Math.PI * 2 * 11.5 // visual prop rate, below strobing threshold at 60 Hz

  const animate = (seconds: number, azimuth: number, depression: number): void => {
    const t = Number.isFinite(seconds) ? seconds : 0
    prop.rotation.z = -((t * OMEGA) % (Math.PI * 2))
    az.rotation.y = -(Number.isFinite(azimuth) ? azimuth : 0)
    const d = Number.isFinite(depression) ? depression : 0
    el.rotation.x = -(d < -0.35 ? -0.35 : d > 1.65 ? 1.65 : d)
    // double-flash wingtip strobes (1.2 s cycle), pulsing red anti-collision beacons (1 Hz)
    const sp = t % 1.2
    strobe.emissiveIntensity = sp < 0.045 || (sp > 0.13 && sp < 0.175) ? 9 : 0.2
    const bp = (t + 0.3) % 1
    beacon.emissiveIntensity = 0.35 + 6 * Math.pow(Math.max(0, Math.sin(bp * Math.PI * 2)), 6)
  }
  animate(0, 0, 0.35)

  return { root, animate }
}
