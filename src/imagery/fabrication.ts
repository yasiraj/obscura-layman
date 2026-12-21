import * as T from 'three'
type V = [number, number, number]
type Part = { matrix: T.Matrix4; color: T.Color }
type Primitive = 'block' | 'bar' | 'pipe' | 'ball' | 'cargo' | 'glass' | 'rubber'
const unitY = new T.Vector3(0, 1, 0)
type Tint = string | T.Color

function containerPaint() {
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 256
  const g = c.getContext('2d')!
  g.fillStyle = '#dfdfdf'
  g.fillRect(0, 0, 1024, 256)
  for (let i = 0; i < 46; i++) {
    const x = i * 21.8 + 11
    g.fillStyle = '#bdbdbd'
    g.fillRect(x, 8, 10, 239)
    g.fillStyle = '#ffffff'
    g.fillRect(x + 10, 9, 4, 237)
    g.fillStyle = '#a7a7a7'
    g.fillRect(x, 10, 4, 233)
  }
  g.lineWidth = 13
  g.strokeStyle = '#eee'
  g.strokeRect(7, 7, 1010, 242)
  g.lineWidth = 5
  g.strokeStyle = '#555'
  g.strokeRect(1, 1, 1020, 252)
  for (const x of [9, 1015])
    for (const y of [10, 246]) {
      g.fillStyle = '#484848'
      g.fillRect(x - 6, y - 4, 12, 8)
    }
  for (let i = 0; i < 7; i++) {
    g.fillStyle = i % 3 === 0 ? '#fff' : '#969696'
    g.fillRect(922, 30 + i * 6, i % 2 ? 54 : 36, 4)
  }
  const map = new T.CanvasTexture(c)
  map.colorSpace = T.SRGBColorSpace
  map.anisotropy = 8
  return map
}

/** Repeated deck fittings and hull equipment are drawn once per primitive type. */
export class Fabricator {
  root = new T.Group()
  parts = new Map<Primitive, Part[]>()
  constructor(public seed = 37) {}
  rand() {
    this.seed = (Math.imul(1664525, this.seed) + 1013904223) >>> 0
    return this.seed / 4294967296
  }
  add(shape: Primitive, p: V, scale: V, color: Tint, q?: T.Quaternion) {
    let parts = this.parts.get(shape)
    if (!parts) {
      parts = []
      this.parts.set(shape, parts)
    }
    const m = new T.Matrix4().compose(new T.Vector3(...p), q ?? new T.Quaternion(), new T.Vector3(...scale))
    parts.push({ matrix: m, color: new T.Color(color) })
  }
  box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    col: Tint,
    shape: Primitive = 'block',
    rot?: V,
  ) {
    this.add(
      shape,
      [x, y, z],
      [w, h, d],
      col,
      rot ? new T.Quaternion().setFromEuler(new T.Euler(...rot)) : undefined,
    )
  }
  pipe(x: number, y: number, z: number, r: number, h: number, col: Tint) {
    this.add('pipe', [x, y, z], [r, h, r], col)
  }
  oval(x: number, y: number, z: number, w: number, h: number, d: number, col: Tint) {
    this.add('ball', [x, y, z], [w, h, d], col)
  }
  beam(a: V, b: V, r: number, color: Tint) {
    const pos = new T.Vector3(...a),
      delta = new T.Vector3(...b).sub(pos)
    const len = delta.length()
    if (len < 0.0001) return
    const mid = pos.addScaledVector(delta, 0.5)
    this.add(
      'bar',
      [mid.x, mid.y, mid.z],
      [r, len, r],
      color,
      new T.Quaternion().setFromUnitVectors(unitY, delta.normalize()),
    )
  }
  rail(a: V, b: V, height: number, color: Tint, posts = 4) {
    this.beam([a[0], a[1] + height, a[2]], [b[0], b[1] + height, b[2]], height * 0.036, color)
    this.beam([a[0], a[1] + height * 0.49, a[2]], [b[0], b[1] + height * 0.49, b[2]], height * 0.022, color)
    for (let i = 0; i <= posts; i++) {
      const k = i / posts
      this.pipe(
        a[0] * (1 - k) + b[0] * k,
        a[1] * (1 - k) + b[1] * k + height * 0.5,
        a[2] * (1 - k) + b[2] * k,
        height * 0.041,
        height,
        color,
      )
    }
  }
  label(
    text: string,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    axis: 'right' | 'left' | 'top' | 'aft',
  ) {
    const c = document.createElement('canvas')
    c.width = 512
    c.height = 100
    const g = c.getContext('2d')!
    g.fillStyle = '#fcf6ea'
    g.textAlign = 'center'
    g.font = 'bold 82px Arial, sans-serif'
    g.fillText(text.toUpperCase(), 256, 81, 500)
    const map = new T.CanvasTexture(c)
    map.colorSpace = T.SRGBColorSpace
    map.anisotropy = 8
    const material = new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false })
    const plane = new T.Mesh(new T.PlaneGeometry(w, h), material)
    plane.position.set(x, y, z)
    if (axis === 'top') plane.rotation.x = -Math.PI * 0.5
    else if (axis !== 'aft') plane.rotation.y = axis === 'right' ? Math.PI * 0.5 : -Math.PI * 0.5
    this.root.add(plane)
  }
  finish() {
    for (const [shape, items] of this.parts) {
      const geo =
        shape === 'pipe' || shape === 'bar'
          ? new T.CylinderGeometry(1, 1, 1, shape === 'pipe' ? 14 : 6)
          : shape === 'ball'
            ? new T.SphereGeometry(0.5, 16, 10)
            : new T.BoxGeometry()
      const mat = new T.MeshStandardMaterial({
        map: shape === 'cargo' ? containerPaint() : null,
        roughness: shape === 'glass' ? 0.22 : shape === 'rubber' ? 0.94 : 0.73,
        metalness: shape === 'glass' ? 0.28 : 0.07,
      })
      const m = new T.InstancedMesh(geo, mat, items.length)
      for (let i = 0; i < items.length; i++) {
        m.setMatrixAt(i, items[i].matrix)
        m.setColorAt(i, items[i].color)
      }
      m.receiveShadow = true
      m.castShadow = shape !== 'glass'
      m.name = shape
      this.root.add(m)
    }
    this.parts.clear()
    return this.root
  }
}
export function disposeObject(object: T.Object3D) {
  const used = new Set<T.Material>()
  object.traverse((o) => {
    if (o instanceof T.Mesh || o instanceof T.Line || o instanceof T.Points) {
      o.geometry.dispose()
      if (o instanceof T.InstancedMesh) o.dispose()
      for (const mat of Array.isArray(o.material) ? o.material : [o.material]) used.add(mat)
    }
  })
  for (const m of used) {
    for (const texture of Object.values(m)) if (texture instanceof T.Texture) texture.dispose()
    m.dispose()
  }
  object.removeFromParent()
}
