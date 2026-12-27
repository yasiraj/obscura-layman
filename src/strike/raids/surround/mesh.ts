/** Lights the finished store with its own lamps and cuts it into meshes that leave the picture whole. */
import * as T from 'three'
import { Kind, layerNames, type Kit, type LayerName } from './kit'

/** Near things by eighths of a turn, far ones by sixths: turning away from a side drops it. */
const sector = (k: Kit, x: number, z: number) => {
  const gap = Math.hypot(Math.max(-x, 0, x - k.width), Math.max(-z, 0, z - k.depth))
  const near = gap < 34
  const n = near ? 8 : 6
  const a = Math.atan2(z - k.depth / 2, x - k.width / 2) / (Math.PI * 2) + 1
  return (near ? 0 : 8) + (Math.floor(a * n) % n)
}

function lampAt(k: Kit, p: ArrayLike<number>, i: number, n: ArrayLike<number>, wrap: number, out: number[]) {
  out[0] = out[1] = out[2] = 0
  for (const l of k.lamps) {
    const x = l.x - p[i],
      z = l.z - p[i + 2]
    if (Math.abs(x) > l.reach || Math.abs(z) > l.reach) continue
    const y = l.y - p[i + 1],
      d2 = x * x + y * y + z * z,
      d = Math.sqrt(d2) + 1e-4
    if (d > l.reach) continue
    const facing = Math.max(0, ((x * n[i] + y * n[i + 1] + z * n[i + 2]) / d + wrap) / (1 + wrap))
    const v = ((l.power * facing) / (1 + d2 * 0.045)) * (1 - d / l.reach) ** 2
    for (let q = 0; q < 3; q++) out[q] += v * (l.tint[q] / 255) ** 2.2
  }
  for (let q = 0; q < 3; q++) out[q] = Math.min(255, Math.sqrt(Math.min(1, out[q])) * 255)
}

/** Casters whose shadow would fall inside the playable rooms stay out of the shadow pass: the rooms' light is baked without them. */
function castsClear(box: T.Box3, k: Kit, sun: T.Vector3) {
  if (sun.y < 0.05) return false
  const reach = box.max.y / sun.y
  const x = -sun.x * reach,
    z = -sun.z * reach
  return (
    Math.max(box.max.x, box.max.x + x) < 0.5 ||
    Math.min(box.min.x, box.min.x + x) > k.width - 0.5 ||
    Math.max(box.max.z, box.max.z + z) < 0.5 ||
    Math.min(box.min.z, box.min.z + z) > k.depth - 0.5
  )
}

export function solidMeshes(k: Kit, slot: Map<LayerName, number>, material: T.Material, sun: T.Vector3) {
  const groups = new Map<number, number[]>()
  for (let t = 0; t < k.idx.length; t += 3) {
    let x = 0,
      z = 0
    for (let q = 0; q < 3; q++) {
      x += k.pos[k.idx[t + q] * 3] / 3
      z += k.pos[k.idx[t + q] * 3 + 2] / 3
    }
    const s = sector(k, x, z)
    let list = groups.get(s)
    if (!list) groups.set(s, (list = []))
    list.push(k.idx[t], k.idx[t + 1], k.idx[t + 2])
  }
  const real = layerNames.map((n) => slot.get(n) ?? 0)
  const lit = [0, 0, 0]
  return [...groups].map(([s, list]) => {
    const seen = new Map<number, number>()
    const index = list.map((v) => {
      let i = seen.get(v)
      if (i === undefined) seen.set(v, (i = seen.size))
      return i
    })
    const n = seen.size
    const pos = new Float32Array(n * 3),
      nor = new Int8Array(n * 4),
      uv = new Float32Array(n * 2),
      tint = new Uint8Array(n * 4),
      data = new Uint8Array(n * 4),
      glow = new Uint8Array(n * 4)
    for (const [v, i] of seen) {
      for (let q = 0; q < 3; q++) {
        pos[i * 3 + q] = k.pos[v * 3 + q]
        nor[i * 4 + q] = Math.round(k.nor[v * 3 + q] * 127)
        tint[i * 4 + q] = Math.min(255, k.tint[v * 4 + q])
      }
      uv[i * 2] = k.uv[v * 2]
      uv[i * 2 + 1] = k.uv[v * 2 + 1]
      tint[i * 4 + 3] = Math.max(0, Math.min(255, k.tint[v * 4 + 3]))
      const kind = k.data[v * 4 + 3]
      data[i * 4] = real[k.data[v * 4]]
      data[i * 4 + 1] = k.data[v * 4 + 1]
      data[i * 4 + 2] = kind === Kind.ground ? real[Math.round(k.data[v * 4 + 2])] : k.data[v * 4 + 2]
      data[i * 4 + 3] = kind
      if (kind === Kind.plain || kind >= Kind.facade) {
        lampAt(k, k.pos, v * 3, k.nor, 0.15, lit)
        glow.set(lit, i * 4)
      }
      glow[i * 4 + 3] = Math.max(0, Math.min(255, k.extra[v]))
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.BufferAttribute(pos, 3))
    g.setAttribute('normal', new T.BufferAttribute(nor, 4, true))
    g.setAttribute('aUv', new T.BufferAttribute(uv, 2))
    g.setAttribute('aTint', new T.BufferAttribute(tint, 4, true))
    g.setAttribute('aData', new T.BufferAttribute(data, 4, true))
    g.setAttribute('aGlow', new T.BufferAttribute(glow, 4, true))
    g.setIndex(new T.BufferAttribute(n > 65535 ? new Uint32Array(index) : new Uint16Array(index), 1))
    g.computeBoundingBox()
    g.computeBoundingSphere()
    const mesh = new T.Mesh(g, material)
    mesh.name = `surround ${s < 8 ? 'near' : 'far'} ${s % 8}`
    mesh.receiveShadow = s < 8
    mesh.castShadow = s < 8 && castsClear(g.boundingBox!, k, sun)
    mesh.matrixAutoUpdate = false
    return mesh
  })
}

export function leafMeshes(k: Kit, material: T.Material) {
  const groups = new Map<number, Kit['sprays']>()
  for (const s of k.sprays) {
    const key = sector(k, s.p[0], s.p[2])
    const list = groups.get(key)
    if (list) list.push(s)
    else groups.set(key, [s])
  }
  const lit = [0, 0, 0]
  return [...groups].map(([key, list]) => {
    const n = list.length * 4
    const pos = new Float32Array(n * 3),
      card = new Float32Array(n * 2),
      nor = new Int8Array(n * 4),
      uv = new Float32Array(n * 2),
      tint = new Uint8Array(n * 4),
      info = new Uint8Array(n * 4),
      glow = new Uint8Array(n * 4),
      index = new Uint32Array(list.length * 6)
    let big = 0
    list.forEach((s, j) => {
      const c = (Math.cos(s.roll) * s.size) / 2,
        q = (Math.sin(s.roll) * s.size) / 2,
        flat = s.squat
      big = Math.max(big, s.size * 0.75)
      lampAt(k, s.p, 0, s.n, 0.9, lit)
      const own = k.rnd() * 255
      for (let v = 0; v < 4; v++) {
        const i = j * 4 + v,
          x = v === 1 || v === 2 ? 1 : -1,
          y = v > 1 ? 1 : -1,
          e = y * flat
        pos.set(s.p, i * 3)
        card[i * 2] = x * c - e * q
        card[i * 2 + 1] = x * q + e * c
        for (let a = 0; a < 3; a++) nor[i * 4 + a] = s.n[a] * 127
        uv[i * 2] = (s.cell[0] + 0.5 + x * 0.496) / 8
        uv[i * 2 + 1] = 1 - (s.cell[1] + 0.5 - y * 0.496) / 4
        tint.set(s.tone, i * 4)
        info.set([s.shade * 255, s.wind * 255, own, 0], i * 4)
        glow.set(lit, i * 4)
      }
      index.set(
        [0, 1, 2, 0, 2, 3].map((v) => v + j * 4),
        j * 6,
      )
    })
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.BufferAttribute(pos, 3))
    g.setAttribute('normal', new T.BufferAttribute(nor, 4, true))
    g.setAttribute('uv', new T.BufferAttribute(uv, 2))
    g.setAttribute('aCard', new T.BufferAttribute(card, 2))
    g.setAttribute('aTint', new T.BufferAttribute(tint, 4, true))
    g.setAttribute('aInfo', new T.BufferAttribute(info, 4, true))
    g.setAttribute('aGlow', new T.BufferAttribute(glow, 4, true))
    g.setIndex(new T.BufferAttribute(index, 1))
    g.computeBoundingBox()
    g.computeBoundingSphere()
    g.boundingSphere!.radius += big
    g.boundingBox!.expandByScalar(big)
    const mesh = new T.Mesh(g, material)
    mesh.name = `surround leaves ${key}`
    mesh.receiveShadow = false
    mesh.matrixAutoUpdate = false
    return mesh
  })
}

export function haloMesh(k: Kit, material: T.Material) {
  const lamps = k.lamps.filter((l) => l.halo > 0)
  const pos: number[] = [],
    card: number[] = [],
    tint: number[] = [],
    index: number[] = []
  lamps.forEach((l, j) => {
    for (const [x, y] of [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ]) {
      pos.push(l.x, l.y, l.z)
      card.push(x * l.halo * 1.9, y * l.halo * 1.9)
      tint.push(...l.tint.map((v) => v / 255))
    }
    index.push(...[0, 1, 2, 0, 2, 3].map((v) => v + j * 4))
  })
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('aCard', new T.Float32BufferAttribute(card, 2))
  g.setAttribute('aTint', new T.Float32BufferAttribute(tint, 3))
  g.setIndex(index)
  g.computeBoundingSphere()
  g.boundingSphere!.radius += 3
  const mesh = new T.Mesh(g, material)
  mesh.name = 'surround halos'
  mesh.renderOrder = 910
  mesh.matrixAutoUpdate = false
  return mesh
}
