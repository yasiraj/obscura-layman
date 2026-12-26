/** The structure under and above each bridge deck. The road surface itself is laid by streets.ts. */
import * as T from 'three'
import type { Bridge, Layout } from './plan'

type Style = 'suspension' | 'stayed' | 'arch' | 'truss' | 'beam' | 'gorge'
const styles: Record<string, Style> = {
  caldera: 'arch',
  narrows: 'suspension',
  saffron: 'arch',
  lumen: 'stayed',
  delta: 'beam',
  vesta: 'beam',
  ferrum: 'truss',
  selene: 'arch',
  cedar: 'gorge',
  axis: 'arch',
}
const paints: Record<Style, [string, string]> = {
  suspension: ['#9b9fa3', '#b4483a'],
  stayed: ['#c5ccd2', '#e8eef2'],
  arch: ['#b9ab92', '#cdc2ac'],
  truss: ['#6e6862', '#8a4a35'],
  beam: ['#a6a398', '#d0cbbd'],
  gorge: ['#8d877a', '#b8552f'],
}

/** A growing mesh of boxes, each between two points. */
function mason() {
  const pos: number[] = [],
    colour: number[] = [],
    index: number[] = []
  const a = new T.Vector3(),
    b = new T.Vector3(),
    side = new T.Vector3(),
    up = new T.Vector3()
  /** A beam from p to q, `w` wide and `h` thick, its top face on the line. */
  function beam(p: number[], q: number[], w: number, h: number, c: T.Color) {
    a.set(p[0], p[1], p[2])
    b.set(q[0], q[1], q[2])
    const dir = b.clone().sub(a)
    if (dir.lengthSq() < 1e-4) return
    dir.normalize()
    side.set(0, 1, 0).cross(dir)
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0)
    side.normalize().multiplyScalar(w / 2)
    up.copy(dir).cross(side).normalize().multiplyScalar(h)
    if (up.y < 0) up.negate()
    const corner = (end: T.Vector3, s: number, v: number) => [
      end.x + side.x * s - up.x * v,
      end.y - up.y * v,
      end.z + side.z * s - up.z * v,
    ]
    const faces = [
      [corner(a, -1, 0), corner(b, -1, 0), corner(b, 1, 0), corner(a, 1, 0)],
      [corner(a, 1, 1), corner(b, 1, 1), corner(b, -1, 1), corner(a, -1, 1)],
      [corner(a, -1, 1), corner(b, -1, 1), corner(b, -1, 0), corner(a, -1, 0)],
      [corner(a, 1, 0), corner(b, 1, 0), corner(b, 1, 1), corner(a, 1, 1)],
      [corner(a, -1, 0), corner(a, 1, 0), corner(a, 1, 1), corner(a, -1, 1)],
      [corner(b, 1, 0), corner(b, -1, 0), corner(b, -1, 1), corner(b, 1, 1)],
    ]
    for (const f of faces) {
      const o = pos.length / 3
      for (const v of f) {
        pos.push(v[0], v[1], v[2])
        colour.push(c.r, c.g, c.b)
      }
      index.push(o, o + 1, o + 2, o, o + 2, o + 3)
    }
  }
  return {
    beam,
    geometry() {
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
      g.setAttribute('color', new T.Float32BufferAttribute(colour, 3))
      g.setIndex(index)
      g.computeVertexNormals()
      g.computeBoundingSphere()
      return g
    },
  }
}

export function makeBridges(plan: Layout) {
  const root = new T.Group()
  const spans: number[] = []
  root.name = 'bridges'
  const style = styles[plan.spec.id],
    stone = new T.Color(paints[style][0]),
    accent = new T.Color(paints[style][1]),
    dark = stone.clone().multiplyScalar(0.6)
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.85,
    flatShading: true,
    side: T.DoubleSide,
  })
  plan.bridges.forEach((o: Bridge) => {
    const k = mason()
    function spanAbove(p: number[], q: number[], w: number, h: number, c: T.Color) {
      k.beam(p, q, w, h, c)
      spans.push(p[0], p[1], p[2], q[0], q[1], q[2], Math.max(w / 2, h))
    }
    const ux = (o.bx - o.ax) / o.length,
      uz = (o.bz - o.az) / o.length,
      half = o.half - 0.6
    const at = (s: number, off: number, drop = 0): number[] => {
      const x = o.ax + ux * s - uz * off,
        z = o.az + uz * s + ux * off
      const u = Math.min(1, Math.max(0, s / o.length))
      return [x, o.ay + (o.by - o.ay) * u + o.rise * Math.sin(Math.PI * u) ** 2 + drop, z]
    }
    const steps = Math.ceil(o.length / 9),
      ds = o.length / steps
    for (let i = 0; i < steps; i++) {
      const s = i * ds,
        t = s + ds
      // Deck slab, edge girders, parapets
      k.beam(at(s, 0, -0.06), at(t, 0, -0.06), half * 2, 0.55, dark)
      for (const side of [-1, 1]) {
        k.beam(at(s, side * half, 0.14), at(t, side * half, 0.14), 0.55, 1.35, stone)
        k.beam(at(s, side * (half - 0.2), 1.25), at(t, side * (half - 0.2), 1.25), 0.16, 0.14, accent)
        k.beam(at(s, side * (half - 0.2), 1.2), at(s, side * (half - 0.2), 0.1), 0.14, 0.14, dark)
      }
    }
    const span = style === 'arch' ? 34 : style === 'gorge' ? o.length : style === 'beam' ? 26 : 58
    const piers = style === 'suspension' || style === 'gorge' ? 0 : Math.max(0, Math.round(o.length / span) - 1)
    for (let i = 1; i <= piers; i++) {
      const s = (o.length * i) / (piers + 1),
        top = at(s, 0, -0.6),
        foot = Math.min(plan.ground(top[0], top[2]) - 1, -3)
      for (const side of style === 'arch' ? [0] : [-0.55, 0.55])
        k.beam(
          at(s - 1.5, side * half, -0.55),
          at(s + 1.5, side * half, -0.55),
          style === 'arch' ? half * 2 : 1.8,
          0.4,
          stone,
        )
      for (const side of [-0.55, 0.55]) {
        const p = at(s, side * half, -0.7)
        k.beam([p[0], p[1], p[2]], [p[0] + 0.01, foot, p[2]], style === 'arch' ? 3 : 1.8, 2.6, stone)
      }
    }
    if (style === 'arch') {
      // Curved soffits between the piers
      const bays = piers + 1
      for (let b = 0; b < bays; b++)
        for (let i = 0; i < 10; i++) {
          const s0 = (o.length * (b + i / 10)) / bays,
            s1 = (o.length * (b + (i + 1) / 10)) / bays
          const drop = (v: number) => -0.7 - Math.max(0.2, o.ay * 0.8 + 1) * Math.pow(Math.abs(v * 2 - 1), 2.4)
          for (const side of [-1, 1])
            k.beam(
              at(s0, side * (half - 0.3), drop(i / 10)),
              at(s1, side * (half - 0.3), drop((i + 1) / 10)),
              0.7,
              0.9,
              accent,
            )
        }
    }
    if (style === 'truss')
      for (const side of [-1, 1]) {
        const bays = Math.max(3, Math.round(o.length / 14))
        for (let i = 0; i < bays; i++) {
          const s = (o.length * i) / bays,
            t = (o.length * (i + 1)) / bays,
            high = (v: number) => 1.4 + 6.5 * Math.min(1, 4 * Math.sin(Math.PI * (v / o.length)))
          spanAbove(at(s, side * half, high(s)), at(t, side * half, high(t)), 0.6, 0.6, accent)
          spanAbove(at(s, side * half, 0.2), at(s, side * half, high(s)), 0.4, 0.4, accent)
          spanAbove(at(s, side * half, 0.2), at(t, side * half, high(t)), 0.35, 0.35, accent)
        }
      }
    if (style === 'gorge') {
      // One great arch springing from the walls
      const mid = o.length / 2,
        depth = Math.min(19, o.ay * 0.82)
      const drop = (s: number) => -1.4 - depth * Math.pow((s - mid) / mid, 2)
      const bays = 16
      for (let i = 0; i < bays; i++) {
        const s = (o.length * i) / bays,
          t = (o.length * (i + 1)) / bays
        for (const side of [-0.7, 0.7]) {
          k.beam(at(s, side * half, drop(s)), at(t, side * half, drop(t)), 1.2, 1.3, accent)
          if (i) k.beam(at(s, side * half, -0.6), at(s, side * half, drop(s)), 0.5, 0.5, stone)
        }
      }
    }
    if (style === 'suspension' || style === 'stayed') {
      const towers = style === 'suspension' ? [0.22, 0.78] : [0.5],
        height = Math.min(78, Math.max(30, o.length * (style === 'stayed' ? 0.2 : 0.14)))
      for (const f of towers) {
        const s = o.length * f
        for (const side of [-1, 1]) {
          const p = at(s, side * (half + 1.2)),
            foot = Math.min(plan.ground(p[0], p[2]) - 1, -4)
          spanAbove([p[0], p[1] + height, p[2]], [p[0] + 0.01, foot, p[2]], 2.4, 2.8, accent)
        }
        for (const h of [height, height * 0.6, -1.4])
          spanAbove(at(s, -half - 1.2, h), at(s, half + 1.2, h), 1.4, 1.8, accent)
        if (style === 'stayed')
          for (const side of [-1, 1])
            for (let i = 1; i <= 7; i++)
              for (const way of [-1, 1])
                spanAbove(
                  at(s, side * (half + 1), height - i * 1.6),
                  at(s + way * i * (o.length * 0.062), side * half, 0.6),
                  0.22,
                  0.22,
                  stone,
                )
      }
      if (style === 'suspension')
        for (const side of [-1, 1]) {
          const off = side * (half + 1.2)
          const cable = (s: number) => {
            const a = o.length * 0.22,
              b = o.length * 0.78
            if (s < a) return 1 + (height - 1) * Math.pow(s / a, 1.5)
            if (s > b) return 1 + (height - 1) * Math.pow(Math.max(0, o.length - s) / (o.length - b), 1.5)
            return 4 + (height - 4) * Math.pow((2 * (s - a)) / (b - a) - 1, 2)
          }
          const links = Math.ceil(o.length / 11)
          for (let i = 0; i < links; i++) {
            const s = (o.length * i) / links,
              t = (o.length * (i + 1)) / links
            spanAbove(at(s, off, cable(s)), at(t, off, cable(t)), 0.55, 0.55, accent)
            if (i) spanAbove(at(s, off, cable(s)), at(s, off, 0.2), 0.18, 0.18, stone)
          }
        }
    }
    const mesh = new T.Mesh(k.geometry(), material)
    mesh.castShadow = mesh.receiveShadow = true
    mesh.name = 'bridge'
    root.add(mesh)
  })
  return {
    root,
    spans,
    dispose() {
      for (const o of root.children) (o as T.Mesh).geometry.dispose()
      material.dispose()
    },
  }
}
