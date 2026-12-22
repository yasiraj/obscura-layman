import * as T from 'three'
export function random(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a))
  return t * t * (3 - 2 * t)
}
export const angle = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
export function canvasTexture(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void, srgb = true) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d')!)
  const t = new T.CanvasTexture(c)
  if (srgb) t.colorSpace = T.SRGBColorSpace
  t.anisotropy = 8
  return t
}

/** Shortest way along a network of nodes. */
export function findPath(
  net: { nodes: { x: number; z: number }[]; links: number[][] },
  from: number,
  to: number,
) {
  const cost = new Map([[from, 0]]),
    prev = new Map<number, number>(),
    open = new Set([from])
  while (open.size) {
    let u = -1,
      c = Infinity
    for (const i of open) if (cost.get(i)! < c) ((c = cost.get(i)!), (u = i))
    if (u === to) break
    open.delete(u)
    for (const v of net.links[u] ?? []) {
      const a = net.nodes[u],
        b = net.nodes[v],
        n = c + Math.hypot(a.x - b.x, a.z - b.z)
      if (n < (cost.get(v) ?? Infinity)) (cost.set(v, n), prev.set(v, u), open.add(v))
    }
  }
  const out = [to]
  while (out[0] !== from) {
    const p = prev.get(out[0])
    if (p === undefined) return [from]
    out.unshift(p)
  }
  return out
}
