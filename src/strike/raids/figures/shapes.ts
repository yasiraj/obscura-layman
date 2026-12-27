/** Unpacks the sculpted pieces and dresses a person: one skinned geometry per outfit and level of detail. */
import * as T from 'three'
import { unzlibSync } from 'three/addons/libs/fflate.module.js'
import { boneNames, bones, data, materials, table } from './pieces.ts'

export type Slot = (typeof materials)[number]
/** Colour (sRGB hex), surface kind, roughness, metalness, strength of the surface detail */
export type Finish = [colour: number, kind: number, rough: number, metal: number, detail: number]
export type Look = Partial<Record<Slot, Finish>>
export const Kind = { cloth: 0, webbing: 1, leather: 2, skin: 3, hair: 4, knit: 5, hard: 6, eye: 7 }
export const bone = Object.fromEntries(boneNames.map((n, i) => [n, i])) as Record<string, number>
export const rest = bones.map((b) => new T.Vector3(b[0], b[1], b[2]))
export { boneNames }
export const parent = bones.map((b) => b[3])

type Part = {
  position: Float32Array
  normal: Int8Array
  ao: Uint8Array
  tone: Uint8Array
  joint: Uint8Array
  weight: Uint8Array
  index: Uint16Array
}
let raw: Uint8Array | null = null
const starts: Record<string, { at: number[]; row: (typeof table)[number] }> = {}
const parts = new Map<string, Part>()
const mirrored = boneNames.map((n) =>
  /R$/.test(n) ? bone[n.slice(0, -1) + 'L'] : /L$/.test(n) ? bone[n.slice(0, -1) + 'R'] : bone[n],
)

function unpack() {
  const s = atob(data),
    b = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i)
  raw = unzlibSync(b)
  let at = 0
  for (const row of table) {
    starts[row.n] = {
      row,
      at: row.l.map(([v, t]) => {
        const here = at
        at += v * 18 + t * 6
        return here
      }),
    }
  }
}
function part(name: string, level: number): Part {
  const key = name + level,
    had = parts.get(key)
  if (had) return had
  if (!raw) unpack()
  const src = raw!,
    { row, at } = starts[name]
  let p = at[level]
  const [n, tris] = row.l[level]
  const position = new Float32Array(n * 3),
    normal = new Int8Array(n * 3),
    joint = new Uint8Array(n * 4),
    weight = new Uint8Array(n * 4),
    index = new Uint16Array(tris * 3)
  for (let a = 0; a < 3; a++) {
    for (let i = 0, sum = 0; i < n; i++) {
      const z = src[p + i] | (src[p + n + i] << 8)
      sum += (z >>> 1) ^ -(z & 1)
      position[i * 3 + a] = row.o[a] + (sum / 16383) * row.s
    }
    p += n * 2
  }
  for (let i = 0; i < n; i++) {
    let x = ((src[p + i] << 24) >> 24) / 127,
      y = ((src[p + n + i] << 24) >> 24) / 127
    const z = 1 - Math.abs(x) - Math.abs(y)
    if (z < 0) {
      const q = x
      x = (1 - Math.abs(y)) * (x >= 0 ? 1 : -1)
      y = (1 - Math.abs(q)) * (y >= 0 ? 1 : -1)
    }
    const l = 127 / Math.hypot(x, y, z)
    normal[i * 3] = x * l
    normal[i * 3 + 1] = y * l
    normal[i * 3 + 2] = z * l
  }
  p += n * 2
  const ao = src.slice(p, p + n),
    tone = src.slice(p + n, p + 2 * n)
  p += 2 * n
  for (let c = 0; c < 4; c++)
    for (let i = 0; i < n; i++) {
      joint[i * 4 + c] = src[p + c * n + i]
      weight[i * 4 + c] = Math.round(src[p + (c + 4) * n + i] * 4.25)
    }
  // Shares must add up to exactly 1: one step out moves a face by six millimetres.
  for (let i = 0; i < n * 4; i += 4) weight[i] = 255 - weight[i + 1] - weight[i + 2] - weight[i + 3]
  p += 8 * n
  for (let i = 0, high = 0, m = tris * 3; i < m; i++) {
    const v = high - (src[p + i] | (src[p + m + i] << 8))
    index[i] = v
    if (v === high) high++
  }
  const made = { position, normal, ao, tone, joint, weight, index }
  parts.set(key, made)
  return made
}

const cache = new Map<string, { geometry: T.BufferGeometry; users: number }>()
/** Shared by everyone in the same outfit. Call the returned release once. */
export function dress(names: string[], look: Look, level: number) {
  const key = level + names.join() + JSON.stringify(look)
  let made = cache.get(key)
  if (!made) cache.set(key, (made = { geometry: merge(names, look, level), users: 0 }))
  made.users++
  let held = true
  return {
    geometry: made.geometry,
    release() {
      if (!held) return
      held = false
      if (--made.users) return
      made.geometry.dispose()
      cache.delete(key)
      if (!cache.size) parts.clear()
    },
  }
}
export const outfits = () => cache.size

/** Bare arms under a long sleeve: only the hand and wrist are kept, so no skin shows through the cloth. */
function trim(p: Part) {
  const wrist = rest[bone.handR].x - 0.05,
    keep: number[] = []
  for (let i = 0; i < p.index.length; i += 3)
    if (p.position[p.index[i] * 3] > wrist) keep.push(p.index[i], p.index[i + 1], p.index[i + 2])
  return Uint16Array.from(keep)
}
function merge(names: string[], look: Look, level: number) {
  const list = names.flatMap((name) => {
    const [n, cut] = name.split(':'),
      whole = part(n, level),
      p = cut ? { ...whole, index: trim(whole) } : whole,
      row = starts[n].row
    return row.r
      ? [
          { p, row, flip: false },
          { p, row, flip: true },
        ]
      : [{ p, row, flip: false }]
  })
  const count = list.reduce((s, l) => s + l.p.ao.length, 0),
    corners = list.reduce((s, l) => s + l.p.index.length, 0)
  const position = new Float32Array(count * 3),
    normal = new Int8Array(count * 4),
    tint = new Uint8Array(count * 4),
    surf = new Uint8Array(count * 4),
    joint = new Uint8Array(count * 4),
    weight = new Uint8Array(count * 4)
  const index = count > 65535 ? new Uint32Array(corners) : new Uint16Array(corners)
  let v = 0,
    t = 0
  for (const { p, row, flip } of list) {
    const [colour, kind, rough, metal, detail] = look[materials[row.m]] ?? [0x808080, 0, 0.8, 0, 0.5]
    const n = p.ao.length,
      s = flip ? -1 : 1
    for (let i = 0; i < n; i++) {
      const o = v + i
      position[o * 3] = p.position[i * 3] * s
      position[o * 3 + 1] = p.position[i * 3 + 1]
      position[o * 3 + 2] = p.position[i * 3 + 2]
      normal[o * 4] = p.normal[i * 3] * s
      normal[o * 4 + 1] = p.normal[i * 3 + 1]
      normal[o * 4 + 2] = p.normal[i * 3 + 2]
      const k = p.tone[i] / 128
      tint[o * 4] = Math.min(255, (colour >> 16) * k)
      tint[o * 4 + 1] = Math.min(255, ((colour >> 8) & 255) * k)
      tint[o * 4 + 2] = Math.min(255, (colour & 255) * k)
      tint[o * 4 + 3] = p.ao[i]
      surf[o * 4] = kind
      surf[o * 4 + 1] = rough * 255
      surf[o * 4 + 2] = metal * 255
      surf[o * 4 + 3] = detail * 255
      for (let c = 0; c < 4; c++) {
        const j = p.joint[i * 4 + c]
        joint[o * 4 + c] = flip ? mirrored[j] : j
        weight[o * 4 + c] = p.weight[i * 4 + c]
      }
    }
    for (let i = 0; i < p.index.length; i += 3) {
      index[t++] = v + p.index[i]
      index[t++] = v + p.index[i + (flip ? 2 : 1)]
      index[t++] = v + p.index[i + (flip ? 1 : 2)]
    }
    v += n
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(position, 3))
  g.setAttribute('normal', new T.BufferAttribute(normal, 4, true))
  g.setAttribute('tint', new T.BufferAttribute(tint, 4, true))
  g.setAttribute('surf', new T.BufferAttribute(surf, 4))
  g.setAttribute('skinIndex', new T.BufferAttribute(joint, 4))
  g.setAttribute('skinWeight', new T.BufferAttribute(weight, 4, true))
  g.setIndex(new T.BufferAttribute(index, 1))
  g.boundingSphere = new T.Sphere(new T.Vector3(0, 0.9, 0), 1.45)
  g.boundingBox = new T.Box3(new T.Vector3(-1, 0, -1.1), new T.Vector3(1, 1.95, 1.1))
  return g
}
