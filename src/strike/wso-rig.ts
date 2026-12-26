/** The rear cockpit around the crew member's head: pilot, seat, canopy bows and instruments. */
import * as T from 'three'
import { fighterPoints } from './craft'

/** Where the back seat's eyes are, in the jet's own frame. Raised to see over the nose and spine. */
export const rearEye = new T.Vector3(0, 1.93, fighterPoints.eye[2] + 1.55)

export function makeRig(layer: number) {
  const group = new T.Group()
  group.name = 'rear-cockpit'
  const disposables: { dispose(): void }[] = []
  const paint = (colour: string, roughness: number, metalness = 0.1) => {
    const m = new T.MeshStandardMaterial({ color: colour, roughness, metalness })
    disposables.push(m)
    return m
  }
  const glow = (colour: string) => {
    const m = new T.MeshBasicMaterial({ color: colour, toneMapped: false })
    disposables.push(m)
    return m
  }
  const frame = paint('#1b2125', 0.55, 0.5),
    black = paint('#0d1012', 0.85),
    cloth = paint('#3c4436', 0.95),
    helmet = paint('#b9beb8', 0.35, 0.25),
    visor = paint('#11161c', 0.12, 0.8)
  const add = (g: T.BufferGeometry, m: T.Material, x: number, y: number, z: number) => {
    const mesh = new T.Mesh(g, m)
    mesh.position.set(x, y, z)
    group.add(mesh)
    disposables.push(g)
    return mesh
  }
  const tube = (points: [number, number, number][], radius: number, m: T.Material) =>
    add(
      new T.TubeGeometry(new T.CatmullRomCurve3(points.map((p) => new T.Vector3(...p))), 32, radius, 8),
      m,
      0,
      0,
      0,
    )
  const { x: ex, y: ey, z: ez } = rearEye
  // The pilot, seen from behind: shoulders, helmet and the top of the ejection seat.
  const fz = fighterPoints.eye[2]
  const head = ey - 0.34,
    front = fz + 0.42
  add(new T.SphereGeometry(0.135, 24, 16), helmet, ex, head, front)
  add(new T.TorusGeometry(0.136, 0.011, 6, 32), visor, ex, head, front).rotation.y = Math.PI / 2
  add(new T.TorusGeometry(0.11, 0.02, 6, 24, Math.PI), visor, ex, head - 0.04, front + 0.075)
  add(new T.CapsuleGeometry(0.1, 0.3, 4, 12), cloth, ex, head - 0.24, front + 0.05).rotation.z = Math.PI / 2
  add(new T.BoxGeometry(0.28, 0.3, 0.07), black, ex, head - 0.3, front + 0.19)
  add(new T.BoxGeometry(0.13, 0.08, 0.06), black, ex, head - 0.11, front + 0.2)
  // The tub the back seat sits in
  add(new T.BoxGeometry(1.08, 0.08, 1.9), black, ex, ey - 0.62, ez + 0.05)
  add(new T.BoxGeometry(0.56, 0.06, 0.62), frame, ex, ey - 0.62, fz + 0.45)
  for (const side of [-1, 1]) {
    tube(
      [
        [side * 0.05, head - 0.08, front + 0.2],
        [side * 0.06, head + 0.0, front + 0.19],
        [side * 0.018, head + 0.025, front + 0.19],
      ],
      0.012,
      paint('#c9a227', 0.6),
    )
    // Sills run the length of both cockpits.
    tube(
      [
        [side * 0.42, ey - 0.62, fz - 0.3],
        [side * 0.55, ey - 0.54, fz + 0.6],
        [side * 0.58, ey - 0.5, ez],
        [side * 0.52, ey - 0.52, ez + 0.9],
      ],
      0.032,
      frame,
    )
    // Side consoles under the crew member's arms
    add(new T.BoxGeometry(0.17, 0.06, 0.8), frame, side * 0.42, ey - 0.56, ez - 0.2)
    for (let i = 0; i < 5; i++)
      add(
        new T.BoxGeometry(0.028, 0.012, 0.028),
        glow(i === 2 ? '#f8bc56' : '#3f7d66'),
        side * 0.4,
        ey - 0.525,
        ez - 0.52 + i * 0.1,
      )
  }
  // Canopy bows: one between the seats, one behind.
  const bow = (z: number, high: number, wide: number, thick: number) =>
    tube(
      [
        [-wide, ey - 0.52, z],
        [-wide * 0.86, ey + high * 0.45, z],
        [-wide * 0.45, ey + high * 0.9, z],
        [0, ey + high, z],
        [wide * 0.45, ey + high * 0.9, z],
        [wide * 0.86, ey + high * 0.45, z],
        [wide, ey - 0.52, z],
      ],
      thick,
      frame,
    )
  bow(ez - 0.86, 0.3, 0.55, 0.022)
  bow(ez + 0.75, 0.3, 0.54, 0.038)
  // The rear instrument panel: a hood, and two small screens with their symbols lit.
  const pz = ez - 0.64,
    py = ey - 0.41
  add(new T.BoxGeometry(0.62, 0.22, 0.05), black, ex, py - 0.015, pz - 0.03)
  add(new T.BoxGeometry(0.66, 0.025, 0.14), frame, ex, py + 0.105, pz)
  const screen = glow('#0f2a22'),
    mark = glow('#7fd9b2')
  for (const side of [-1, 1]) {
    add(new T.PlaneGeometry(0.2, 0.15), screen, side * 0.16, py, pz)
    add(new T.RingGeometry(0.035, 0.039, 32), mark, side * 0.16, py, pz + 0.001)
    add(new T.PlaneGeometry(0.12, 0.002), mark, side * 0.16, py, pz + 0.002)
    add(new T.PlaneGeometry(0.002, 0.1), mark, side * 0.16, py, pz + 0.002)
  }
  group.traverse((o) => o.layers.set(layer))
  return {
    group,
    dispose() {
      group.removeFromParent()
      for (const d of disposables) d.dispose()
    },
  }
}
