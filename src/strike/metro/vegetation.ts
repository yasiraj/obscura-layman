/** Six kinds of low-polygon tree, instanced in tiles, with a plainer crown in the distance. */
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { random } from '../util'
import type { Layout } from './plan'

const TILE = 700,
  NEAR = 1100

/** Colours a part, darker underneath so crowns read as round without extra light. */
function part(g: T.BufferGeometry, colour: [number, number, number], shade = 0.45) {
  const flat = g.index ? g.toNonIndexed() : g
  flat.deleteAttribute('uv')
  flat.computeBoundingBox()
  const { min, max } = flat.boundingBox!,
    p = flat.getAttribute('position'),
    c = new Float32Array(p.count * 3)
  for (let i = 0; i < p.count; i++) {
    const k = 1 - shade + (shade * (p.getY(i) - min.y)) / Math.max(0.01, max.y - min.y)
    c.set([colour[0] * k, colour[1] * k, colour[2] * k], i * 3)
  }
  flat.setAttribute('color', new T.BufferAttribute(c, 3))
  return flat
}
/** A lumpy ball */
function clump(r: number, x: number, y: number, z: number, seed: number, squash = 1) {
  const g = new T.IcosahedronGeometry(r, 0),
    p = g.getAttribute('position'),
    rnd = random(seed),
    bumps = new Map<string, number>()
  for (let i = 0; i < p.count; i++) {
    const key = `${p.getX(i).toFixed(2)},${p.getY(i).toFixed(2)},${p.getZ(i).toFixed(2)}`
    const k = bumps.get(key) ?? 0.8 + rnd() * 0.42
    bumps.set(key, k)
    p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * squash, p.getZ(i) * k)
  }
  g.translate(x, y, z)
  g.computeVertexNormals()
  return g
}
const trunk = (h: number, r: number) => {
  const g = new T.CylinderGeometry(r * 0.6, r, h, 5, 1, true)
  g.translate(0, h / 2, 0)
  return part(g, [0.95, 0.5, 0.34], 0.3)
}
const white: [number, number, number] = [1, 1, 1]
const cone = (r: number, h: number, y: number, sides = 7) => {
  const g = new T.ConeGeometry(r, h, sides, 1, true)
  g.translate(0, y + h / 2, 0)
  return part(g, white, 0.55)
}
function palm() {
  const out = [trunk(8.4, 0.32)],
    pos: number[] = []
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.3,
      c = Math.cos(a),
      s = Math.sin(a),
      rise = i % 2 ? 1.1 : 0.4
    const at = (r: number, y: number, side: number) => [c * r - s * side, y, s * r + c * side]
    const base = [0, 8.4, 0],
      midL = at(2.1, 8.4 + rise, 0.75),
      midR = at(2.1, 8.4 + rise, -0.75),
      tip = at(4.3, 7.5 + rise * 0.4, 0)
    pos.push(...base, ...midR, ...midL, ...midL, ...midR, ...tip)
  }
  const leaves = new T.BufferGeometry()
  leaves.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  leaves.computeVertexNormals()
  out.push(part(leaves, white, 0.25))
  return out
}
/** Index matches Species in plan.ts: broad, pine, palm, cypress, blossom, scrub. */
function shapes(): { near: T.BufferGeometry; far: T.BufferGeometry }[] {
  const broad = (seed: number) => [
    trunk(3.4, 0.36),
    part(clump(2.9, 0, 5.3, 0, seed, 0.85), white),
    part(clump(2.1, 1.7, 4.4, 0.7, seed + 1), white),
    part(clump(1.9, -1.3, 4.6, -1.2, seed + 2), white),
    part(clump(1.6, -0.4, 6.9, 0.6, seed + 3), white, 0.25),
  ]
  const lists = [
    broad(3),
    [trunk(2.6, 0.32), cone(2.9, 4.4, 1.9), cone(2.3, 3.8, 3.9), cone(1.6, 3.4, 5.9)],
    palm(),
    [trunk(1.4, 0.22), part(clump(1.3, 0, 4.9, 0, 9, 3.1), white, 0.5)],
    broad(21),
    [part(clump(1.6, 0, 1, 0, 11, 0.7), white), part(clump(1, 1.3, 0.7, 0.4, 12, 0.7), white)],
  ]
  const far = [
    part(clump(3.4, 0, 4.8, 0, 3, 0.9), white),
    cone(2.8, 8, 1.4, 5),
    part(clump(2.8, 0, 8.4, 0, 5, 0.35), white, 0.2),
    part(clump(1.3, 0, 4.9, 0, 9, 3.1), white, 0.5),
    part(clump(3.4, 0, 4.8, 0, 21, 0.9), white),
    part(clump(1.9, 0, 0.9, 0, 11, 0.7), white),
  ]
  return lists.map((list, i) => {
    const near = mergeGeometries(list)!
    list.forEach((g) => g.dispose())
    return { near, far: far[i] }
  })
}

export function makeVegetation(plan: Layout) {
  const root = new T.Group()
  root.name = 'trees'
  const forms = shapes()
  const time = { value: 0 }
  const material = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
  material.onBeforeCompile = (s) => {
    s.uniforms.treeTime = time
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float treeTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
#ifdef USE_INSTANCING
vec3 at=instanceMatrix[3].xyz;float sway=sin(treeTime*1.3+at.x*.07+at.z*.11)*.018+sin(treeTime*2.7+at.x*.23)*.007;transformed.xz+=sway*max(0.,position.y-1.5);
#endif`,
      )
  }
  const tiles = new Map<string, number[]>()
  const data = plan.trees
  for (let i = 0; i < data.length; i += 6) {
    const key = `${data[i + 4]}:${Math.floor(data[i] / TILE)}:${Math.floor(data[i + 2] / TILE)}`
    const list = tiles.get(key)
    list ? list.push(i) : tiles.set(key, [i])
  }
  const colours = plan.palette.trees.map((c) => new T.Color(c))
  const m4 = new T.Matrix4(),
    q = new T.Quaternion(),
    up = new T.Vector3(0, 1, 0),
    pos = new T.Vector3(),
    size = new T.Vector3(),
    tone = new T.Color()
  const groups: { near: T.InstancedMesh; far: T.InstancedMesh; x: number; z: number }[] = []
  for (const [key, list] of tiles) {
    const species = +key.split(':')[0]
    const near = new T.InstancedMesh(forms[species].near, material, list.length)
    let x = 0,
      z = 0
    list.forEach((i, k) => {
      const s = data[i + 3],
        t = data[i + 5]
      pos.set(data[i], data[i + 1] - 0.15, data[i + 2])
      x += pos.x
      z += pos.z
      m4.compose(pos, q.setFromAxisAngle(up, t * 6.283), size.set(s, s * (0.85 + ((t * 7) % 1) * 0.35), s))
      near.setMatrixAt(k, m4)
      tone.copy(colours[species]).offsetHSL(((t * 13) % 1) * 0.04 - 0.02, 0, ((t * 31) % 1) * 0.1 - 0.05)
      near.setColorAt(k, tone)
    })
    const far = new T.InstancedMesh(forms[species].far, material, list.length)
    far.instanceMatrix = near.instanceMatrix
    far.instanceColor = near.instanceColor
    near.computeBoundingSphere()
    far.boundingSphere = near.boundingSphere
    near.castShadow = near.receiveShadow = true
    near.name = far.name = 'trees'
    near.renderOrder = far.renderOrder = -11
    far.visible = false
    root.add(near, far)
    groups.push({ near, far, x: x / list.length, z: z / list.length })
  }
  return {
    root,
    update(seconds: number, eye: T.Vector3) {
      time.value = seconds
      for (const g of groups) {
        const close = Math.hypot(g.x - eye.x, eye.y * 0.8, g.z - eye.z) < NEAR
        g.near.visible = close
        g.far.visible = !close
      }
    },
    dispose() {
      for (const g of groups) (g.near.dispose(), g.far.dispose())
      forms.forEach((f) => (f.near.dispose(), f.far.dispose()))
      material.dispose()
    },
  }
}
