/** What a fallen building leaves: one heap per wreck and a shared pool of thrown slabs. Two draw calls. */
import * as T from 'three'
import { clamp, random, smooth } from '../util'

export const FALL = 2.7
const WRECKS = 40,
  CHUNKS = 70

/** Height of the unit heap over -1..1. */
export function mound(x: number, z: number) {
  const r = Math.max(Math.abs(x), Math.abs(z)) * 0.6 + Math.hypot(x, z) * 0.4
  if (r >= 1) return 0
  return Math.max(0, (1 - Math.pow(r, 1.7)) * (0.72 + 0.28 * Math.sin(x * 5.3 + 1) * Math.cos(z * 4.7)))
}
export const heapHeight = (h: number) => clamp(h * 0.2, 1.4, 9)

function heapGeometry() {
  const n = 14,
    rnd = random(77),
    position: number[] = [],
    colour: number[] = []
  const at = (i: number, j: number) => {
    const x = (i / n) * 2 - 1,
      z = (j / n) * 2 - 1
    // jagged, but the rim stays on the ground
    const rough = i > 0 && j > 0 && i < n && j < n ? Math.abs(Math.sin(x * 17 + z * 9)) * 0.12 : 0
    return [x, mound(x, z) * (1 + rough) - 0.03, z]
  }
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++)
      for (const t of [
        [at(i, j), at(i, j + 1), at(i + 1, j + 1)],
        [at(i, j), at(i + 1, j + 1), at(i + 1, j)],
      ]) {
        const g = 0.5 + rnd() * 0.6
        for (const p of t) {
          position.push(...p)
          colour.push(g, g * 0.96, g * 0.9)
        }
      }
  const out = new T.BufferGeometry()
  out.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  out.setAttribute('color', new T.Float32BufferAttribute(colour, 3))
  out.computeVertexNormals()
  return out
}

export type Wreck = {
  x: number
  y: number
  z: number
  w: number
  d: number
  h: number
  heading: number
  seed: number
  colour: string
}

export function makeRubble(capacity: number) {
  const root = new T.Group()
  const heapMaterial = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, flatShading: true }),
    chunkMaterial = new T.MeshStandardMaterial({ roughness: 0.9 })
  const heaps = new T.InstancedMesh(heapGeometry(), heapMaterial, capacity),
    chunks = new T.InstancedMesh(new T.BoxGeometry(1, 1, 1), chunkMaterial, WRECKS * CHUNKS)
  for (const [mesh, name] of [
    [heaps, 'metro rubble'],
    [chunks, 'metro debris'],
  ] as const) {
    mesh.name = name
    mesh.frustumCulled = false
    mesh.castShadow = mesh.receiveShadow = true
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    mesh.count = 0
    mesh.visible = false
    root.add(mesh)
  }
  const m4 = new T.Matrix4(),
    q = new T.Quaternion(),
    e = new T.Euler(),
    pos = new T.Vector3(),
    size = new T.Vector3(),
    colour = new T.Color(),
    zero = new T.Matrix4().makeScale(0, 0, 0)
  let wrecks = 0,
    used = 0

  /** Returns a function laying this wreck's rubble at `time` seconds into the fall, and one clearing it. */
  function wreck(b: Wreck) {
    const rnd = random(b.seed ^ 0x51ab),
      slot = used++,
      turn = wrecks++,
      first = (turn % WRECKS) * CHUNKS,
      high = heapHeight(b.h),
      rx = b.w * 0.62,
      rz = b.d * 0.62,
      c = Math.cos(b.heading),
      s = Math.sin(b.heading)
    const pieces = Array.from({ length: CHUNKS }, (_, i) => {
      const big = i < 14
      return {
        x: (rnd() * 2 - 1) * 1.1,
        z: (rnd() * 2 - 1) * 1.1,
        from: rnd(),
        late: rnd() * 0.5,
        sx: big ? 1.8 + rnd() * 3 : 0.35 + rnd() * 1.1,
        sy: rnd() < 0.45 ? 0.25 : 0.2 + rnd() * 0.6,
        sz: big ? 1.2 + rnd() * 2 : 0.3 + rnd() * 0.8,
        a: (rnd() - 0.5) * (big ? 1.1 : 2.4),
        b: rnd() * 6.3,
        c: (rnd() - 0.5) * (big ? 1.1 : 2.4),
      }
    })
    heaps.count = used
    chunks.count = Math.min(wrecks, WRECKS) * CHUNKS
    heaps.visible = chunks.visible = true
    heaps.setColorAt(slot, colour.set(b.colour).lerp(new T.Color('#77716a'), 0.6).multiplyScalar(0.5))
    heaps.instanceColor!.needsUpdate = true
    const wall = new T.Color(b.colour)
    for (let i = 0; i < CHUNKS; i++) {
      const g = 0.16 + rnd() * 0.22
      if (rnd() < 0.45) colour.copy(wall).multiplyScalar(0.35 + rnd() * 0.45)
      else colour.setRGB(g, g * 0.95, g * 0.87)
      chunks.setColorAt(first + i, colour)
    }
    chunks.instanceColor!.needsUpdate = true
    const owns = () => wrecks - turn <= WRECKS
    return {
      lay(time: number) {
        const rise = smooth(0.35, FALL, time)
        heaps.setMatrixAt(
          slot,
          m4.compose(
            pos.set(b.x, b.y - 0.05, b.z),
            q.setFromEuler(e.set(0, -b.heading, 0)),
            size.set(rx, Math.max(0.001, high * rise), rz),
          ),
        )
        heaps.instanceMatrix.needsUpdate = true
        if (!owns()) return
        for (let i = 0; i < CHUNKS; i++) {
          const p = pieces[i],
            go = clamp((time - p.late) / (FALL - 0.5)),
            out = 1 - (1 - go) ** 2,
            end = mound(p.x, p.z) * high + p.sy * 0.3,
            y = Math.max(end, b.h * (0.25 + 0.75 * p.from) - 5.5 * Math.max(0, time - p.late) ** 2),
            lx = p.x * rx * (0.55 + 0.45 * out),
            lz = p.z * rz * (0.55 + 0.45 * out),
            spin = (1 - out) * 4,
            show = time > p.late * 0.6 ? 1 : 0
          chunks.setMatrixAt(
            first + i,
            m4.compose(
              pos.set(b.x + lx * c - lz * s, b.y + y, b.z + lx * s + lz * c),
              q.setFromEuler(e.set(p.a + spin, p.b, p.c + spin)),
              size.set(p.sx * show, p.sy * show, p.sz * show),
            ),
          )
        }
        chunks.instanceMatrix.needsUpdate = true
      },
      clear() {
        heaps.setMatrixAt(slot, zero)
        heaps.instanceMatrix.needsUpdate = true
        if (!owns()) return
        for (let i = 0; i < CHUNKS; i++) chunks.setMatrixAt(first + i, zero)
        chunks.instanceMatrix.needsUpdate = true
      },
    }
  }
  return {
    root,
    wreck,
    dispose() {
      for (const mesh of [heaps, chunks]) {
        mesh.geometry.dispose()
        mesh.dispose()
      }
      heapMaterial.dispose()
      chunkMaterial.dispose()
    },
  }
}
