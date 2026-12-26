/** Parked cars up close: a rounded body with glass, wheels and lights, for the few nearest the camera. */
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

const NEAR = 150,
  MOST = 48

const tinted = (g: T.BufferGeometry, colour: string) => {
  const flat = g.index ? g.toNonIndexed() : g
  if (flat !== g) g.dispose()
  flat.deleteAttribute('uv')
  const c = new T.Color(colour),
    n = flat.getAttribute('position').count,
    data = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) data.set([c.r, c.g, c.b], i * 3)
  flat.setAttribute('color', new T.BufferAttribute(data, 3))
  return flat
}

/** A smooth skin through cross-sections: [z, half width at the bottom, half width at the top, bottom, top]. */
function loft(rows: number[][], colour: string, round = 0.16) {
  const pos: number[] = [],
    index: number[] = [],
    ring = 14
  for (const [z, low, high, base, top] of rows)
    for (let i = 0; i < ring; i++) {
      // Half an outline from one sill over the roof to the other, shoulders rounded off
      const t = i / (ring - 1),
        a = Math.PI * (1 - t),
        k = round * 2.2
      const cx = Math.sign(Math.cos(a)) * Math.abs(Math.cos(a)) ** k,
        cy = Math.abs(Math.sin(a)) ** k
      const w = low + (high - low) * cy
      pos.push(cx * w, base + (top - base) * cy, z)
    }
  for (let r = 0; r < rows.length - 1; r++)
    for (let i = 0; i < ring - 1; i++) {
      const p = r * ring + i,
        q = p + ring
      index.push(p, q, p + 1, p + 1, q, q + 1)
    }
  // Closed at both ends
  for (const [r, flip] of [
    [0, false],
    [rows.length - 1, true],
  ] as const)
    for (let i = 1; i < ring - 1; i++) {
      const o = r * ring
      index.push(...(flip ? [o, o + i + 1, o + i] : [o, o + i, o + i + 1]))
    }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  return tinted(g, colour)
}

/** The front looks towards -z; white parts take the colour of the car. */
function carShape() {
  const box = (x: number, y: number, z: number, w: number, h: number, d: number, c: string) =>
    tinted(new T.BoxGeometry(w, h, d).translate(x, y, z), c)
  const parts = [
    loft(
      [
        [-2.2, 0.7, 0.62, 0.34, 0.6],
        [-2.1, 0.84, 0.74, 0.26, 0.74],
        [-1.7, 0.9, 0.8, 0.24, 0.84],
        [-0.95, 0.91, 0.84, 0.24, 0.94],
        [0.4, 0.92, 0.85, 0.24, 0.97],
        [1.5, 0.91, 0.83, 0.24, 1.0],
        [2.0, 0.86, 0.76, 0.28, 0.97],
        [2.2, 0.76, 0.68, 0.36, 0.86],
      ],
      '#ffffff',
    ),
    loft(
      [
        [-1.12, 0.74, 0.7, 0.86, 0.95],
        [-0.42, 0.78, 0.6, 0.88, 1.41],
        [0.3, 0.79, 0.61, 0.9, 1.46],
        [1.0, 0.78, 0.58, 0.9, 1.4],
        [1.75, 0.72, 0.66, 0.9, 1.0],
      ],
      '#10161b',
      0.2,
    ),
    loft(
      [
        [-0.42, 0.58, 0.5, 1.36, 1.43],
        [0.3, 0.6, 0.52, 1.38, 1.48],
        [1.0, 0.57, 0.5, 1.35, 1.42],
      ],
      '#ffffff',
    ),
    box(0, 0.42, -2.17, 1.0, 0.16, 0.1, '#15171a'),
    box(0, 0.62, 2.19, 0.5, 0.12, 0.04, '#c9c9c0'),
    box(0, 0.22, 0, 1.6, 0.16, 3.9, '#0b0c0d'),
    tinted(new T.PlaneGeometry(2.15, 4.65).rotateX(-Math.PI / 2).translate(0.12, 0.035, 0.1), '#17181a'),
  ]
  for (const s of [-1, 1]) {
    parts.push(
      box(s * 0.56, 0.62, -2.08, 0.34, 0.13, 0.14, '#cfd6da'),
      box(s * 0.6, 0.78, 2.1, 0.3, 0.15, 0.12, '#5a0d0c'),
      box(s * 0.97, 0.99, -0.72, 0.16, 0.12, 0.1, '#17191b'),
      // Pillar between the doors
      box(s * 0.715, 1.12, 0.32, 0.03, 0.46, 0.08, '#1a1d20'),
    )
    for (const z of [-1.36, 1.34])
      parts.push(
        tinted(
          new T.CylinderGeometry(0.33, 0.33, 0.24, 14).rotateZ(Math.PI / 2).translate(s * 0.82, 0.33, z),
          '#0d0e0f',
        ),
        tinted(
          new T.CylinderGeometry(0.2, 0.2, 0.02, 10).rotateZ(Math.PI / 2).translate(s * 0.945, 0.33, z),
          '#8d9296',
        ),
      )
  }
  const out = mergeGeometries(parts)!
  parts.forEach((g) => g.dispose())
  return out
}

/** Swaps the simple cars of `meshes` for good ones round the camera. */
export function makeNearCars(meshes: T.InstancedMesh[]) {
  const geometry = carShape(),
    material = new T.MeshPhysicalMaterial({
      vertexColors: true,
      roughness: 0.42,
      metalness: 0.15,
      clearcoat: 0.7,
      clearcoatRoughness: 0.12,
    })
  // Only the white parts are painted.
  material.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace(
      '#include <color_vertex>',
      '#include <color_vertex>\nif(min(color.r,min(color.g,color.b))<.99)vColor.rgb=color.rgb;',
    )
  }
  material.customProgramCacheKey = () => 'parked-near'
  const mesh = new T.InstancedMesh(geometry, material, MOST)
  mesh.name = 'parked near'
  mesh.count = 0
  mesh.castShadow = mesh.receiveShadow = true
  mesh.frustumCulled = false
  mesh.renderOrder = -12
  mesh.setColorAt(0, new T.Color())
  const all = meshes.map((o) => (o.instanceMatrix.array as Float32Array).slice()),
    gone = new T.Matrix4().makeScale(0, 0, 0),
    from = new T.Vector3(1e9, 0, 0),
    m4 = new T.Matrix4(),
    tone = new T.Color()
  let hidden: [number, number][] = []
  return {
    mesh,
    update(eye: T.Vector3) {
      if (from.distanceToSquared(eye) < 64) return
      from.copy(eye)
      const found: { d: number; k: number; i: number }[] = []
      all.forEach((a, k) => {
        const s = meshes[k].boundingSphere!
        if (s.center.distanceTo(eye) > s.radius + NEAR) return
        for (let i = 0; i < a.length; i += 16) {
          const d = Math.hypot(a[i + 12] - eye.x, a[i + 13] - eye.y, a[i + 14] - eye.z)
          if (d < NEAR) found.push({ d, k, i: i / 16 })
        }
      })
      if (!found.length && !hidden.length) return
      found.sort((a, b) => a.d - b.d).splice(MOST)
      const touched = new Set<number>()
      for (const [k, i] of hidden) {
        meshes[k].setMatrixAt(i, m4.fromArray(all[k], i * 16))
        touched.add(k)
      }
      hidden = found.map(({ k, i }, n) => {
        mesh.setMatrixAt(n, m4.fromArray(all[k], i * 16))
        meshes[k].getColorAt(i, tone)
        mesh.setColorAt(n, tone)
        meshes[k].setMatrixAt(i, gone)
        touched.add(k)
        return [k, i]
      })
      mesh.count = found.length
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true
      for (const k of touched) meshes[k].instanceMatrix.needsUpdate = true
    },
    dispose() {
      mesh.dispose()
      geometry.dispose()
      material.dispose()
    },
  }
}
