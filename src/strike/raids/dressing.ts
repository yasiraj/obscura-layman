/** Set dressing for the raids: every prop is built to its given size, then merged into a few meshes. */
import * as T from 'three'
import type { Dressing, Prop, PropKind } from './art'
import { Kit, makeRng, type Mesh } from './dressing/kit'
import { takeLooks } from './dressing/materials'
import { shadeCorners } from './dressing/shade'
import { machines } from './dressing/machines'
import { rooms } from './dressing/rooms'
import { stores } from './dressing/stores'
import { vehicles } from './dressing/vehicles'

export type Builder = (k: Kit, w: number, h: number, d: number, variant: number) => void
const builders: Record<PropKind, Builder> = { ...stores, ...rooms, ...machines, ...vehicles }

/** Most groups a scene is split into; each is at most two draws. */
const maxGroups = 16

/** Stretch the finished prop so it fills exactly the box the level uses for walking and shooting. */
function fit(parts: Mesh[], size: [number, number, number]) {
  const lo = [1e9, 1e9, 1e9],
    hi = [-1e9, -1e9, -1e9]
  for (const m of parts)
    for (let i = 0; i < m.pos.length; i++) {
      const a = i % 3
      if (m.pos[i] < lo[a]) lo[a] = m.pos[i]
      if (m.pos[i] > hi[a]) hi[a] = m.pos[i]
    }
  const scale = size.map((s, a) => s / Math.max(1e-6, hi[a] - lo[a]))
  for (const m of parts) {
    for (let i = 0; i < m.pos.length; i++) {
      const a = i % 3
      m.pos[i] = (m.pos[i] - lo[a]) * scale[a] - (a === 1 ? 0 : size[a] / 2)
    }
    for (let i = 0; i < m.nor.length; i += 3) {
      const x = m.nor[i] / scale[0],
        y = m.nor[i + 1] / scale[1],
        z = m.nor[i + 2] / scale[2],
        l = Math.hypot(x, y, z) || 1
      m.nor[i] = x / l
      m.nor[i + 1] = y / l
      m.nor[i + 2] = z / l
    }
  }
  return scale
}

const hash = (...n: number[]) => {
  let h = 2166136261
  for (const v of n) h = Math.imul(h ^ (Math.round(v * 100) | 0), 16777619) ^ (h >>> 13)
  return h >>> 0
}
const kinds = Object.keys(builders) as PropKind[]

/** One prop in its own frame. Exposed for the size checks in the tests. */
export function buildProp(p: Prop, seed: number) {
  const variant = Math.abs(Math.trunc(p.variant)) || 0
  const kit = new Kit(makeRng(hash(seed, kinds.indexOf(p.kind) + 1, variant, p.x, p.y, p.z)))
  builders[p.kind](kit, p.w, p.h, p.d, variant)
  const scale = fit([kit.solid, kit.marks], [p.w, p.h, p.d])
  shadeCorners(kit.solid, p.w, p.h, p.d)
  return { solid: kit.solid, marks: kit.marks, scale }
}

/** True when another prop is carrying this one, so no floor shadow is drawn under it. */
const carried = (p: Prop, all: readonly Prop[]) =>
  all.some(
    (q) =>
      q !== p &&
      q.y < p.y - 0.05 &&
      Math.abs(q.y + q.h - p.y) < 0.12 &&
      Math.hypot(q.x - p.x, q.z - p.z) < Math.hypot(q.w, q.d) / 2,
  )

function geometry(list: { mesh: Mesh; prop: Prop }[]) {
  const count = list.reduce((n, l) => n + l.mesh.count, 0)
  const total = list.reduce((n, l) => n + l.mesh.idx.length, 0)
  const pos = new Float32Array(count * 3),
    nor = new Int8Array(count * 4),
    uv = new Float32Array(count * 2),
    tint = new Uint8Array(count * 4),
    data = new Uint8Array(count * 4)
  const idx = count > 65535 ? new Uint32Array(total) : new Uint16Array(total)
  let v = 0,
    t = 0
  for (const { mesh: m, prop } of list) {
    const c = Math.cos(prop.yaw),
      s = Math.sin(prop.yaw)
    for (let i = 0; i < m.count; i++) {
      const [x, y, z] = [m.pos[i * 3], m.pos[i * 3 + 1], m.pos[i * 3 + 2]]
      pos[(v + i) * 3] = prop.x + x * c + z * s
      pos[(v + i) * 3 + 1] = prop.y + y
      pos[(v + i) * 3 + 2] = prop.z - x * s + z * c
      const [a, b, e] = [m.nor[i * 3], m.nor[i * 3 + 1], m.nor[i * 3 + 2]]
      nor[(v + i) * 4] = Math.round((a * c + e * s) * 127)
      nor[(v + i) * 4 + 1] = Math.round(b * 127)
      nor[(v + i) * 4 + 2] = Math.round((e * c - a * s) * 127)
    }
    uv.set(m.uv, v * 2)
    tint.set(m.tint, v * 4)
    data.set(m.data, v * 4)
    for (let i = 0; i < m.idx.length; i++) idx[t + i] = m.idx[i] + v
    v += m.count
    t += m.idx.length
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.BufferAttribute(pos, 3))
  g.setAttribute('normal', new T.BufferAttribute(nor, 4, true))
  g.setAttribute('aUv', new T.BufferAttribute(uv, 2))
  g.setAttribute('aTint', new T.BufferAttribute(tint, 4, true))
  g.setAttribute('aData', new T.BufferAttribute(data, 4, true))
  g.setIndex(new T.BufferAttribute(idx, 1))
  g.computeBoundingSphere()
  g.computeBoundingBox()
  return g
}

/** Neighbouring props share a mesh, so whole rooms drop out when they are off screen. */
function group(props: readonly Prop[]) {
  for (let cell = 9; ; cell *= 1.3) {
    const cells = new Map<string, Prop[]>()
    for (const p of props) {
      const key = `${Math.floor(p.x / cell)},${Math.floor(p.z / cell)}`
      const list = cells.get(key)
      if (list) list.push(p)
      else cells.set(key, [p])
    }
    if (cells.size <= maxGroups) return [...cells.values()]
  }
}

/**
 * Builds the props as at most 32 draws with two shared materials. `root` stays at the world origin.
 * `root.userData.ready` resolves once the pictures are in; until then surfaces show plain tones.
 */
export function makeDressing(props: readonly Prop[], seed: number): Dressing {
  const root = new T.Group()
  root.name = 'raid dressing'
  const looks = takeLooks()
  root.userData.ready = looks.ready
  for (const list of group(props)) {
    const built = list.map((prop) => {
      const { solid, marks } = buildProp(prop, seed)
      const floor = new Kit(makeRng(1))
      if (!['pipes'].includes(prop.kind) && !carried(prop, props)) {
        const soft = Math.min(0.3, 0.1 + prop.h * 0.12, prop.w * 0.4)
        // A plant is as wide as its leaves, but only the pot darkens the floor.
        const foot = prop.kind === 'plant' ? 0.7 : 1
        floor.mark('blob', 0, 0.004, 0, prop.w * foot + soft, prop.d * foot + soft, {
          turn: [-Math.PI / 2, 0, 0],
          rough: 1,
          alpha: prop.kind === 'car' || prop.kind === 'truck' ? 0.8 : 0.62,
        })
      }
      return { solid, marks, floor: floor.marks, prop }
    })
    const add = (which: 'solid' | 'marks', material: T.Material) => {
      const parts = built.map((b) => ({ mesh: b[which], prop: b.prop }))
      // Floor shadows come first: they must blend in before any glass in front of them.
      if (which === 'marks') parts.unshift(...built.map((b) => ({ mesh: b.floor, prop: b.prop })))
      if (!parts.some((b) => b.mesh.idx.length)) return
      if (!parts.length) return
      const mesh = new T.Mesh(geometry(parts), material)
      mesh.name = `dressing ${which}`
      mesh.castShadow = which === 'solid'
      mesh.receiveShadow = true
      mesh.matrixAutoUpdate = false
      root.add(mesh)
    }
    add('solid', looks.solid)
    add('marks', looks.marks)
  }
  let gone = false
  return {
    root,
    dispose() {
      if (gone) return
      gone = true
      root.removeFromParent()
      for (const m of root.children) (m as T.Mesh).geometry.dispose()
      root.clear()
      looks.release()
    },
  }
}
