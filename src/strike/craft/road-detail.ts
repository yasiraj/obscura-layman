/** What road vehicles have beyond a painted shell: lamps laid on the body, signals, and light on the road. */
import * as T from 'three'
import { clamp, smooth } from '../util'
import type { Rig, State, Style } from './rig'

/**
 * Finds the skin of a shell's nose (`end` -1) or tail (+1), and lays small panels on it.
 * `from` is how far along the body that skin starts.
 */
export function endSkin(body: T.BufferGeometry, end: -1 | 1, from: number) {
  const p = body.attributes.position,
    ix = body.index!
  const tris: number[] = []
  for (let i = 0; i < ix.count; i += 3) {
    const [a, b, c] = [ix.getX(i), ix.getX(i + 1), ix.getX(i + 2)]
    if (Math.max(p.getZ(a) * end, p.getZ(b) * end, p.getZ(c) * end) < from) continue
    for (const v of [a, b, c]) tris.push(p.getX(v), p.getY(v), p.getZ(v))
  }
  /** The outermost z of the skin over the point (x, y). */
  function at(x: number, y: number) {
    let best = -Infinity
    for (let i = 0; i < tris.length; i += 9) {
      const ax = tris[i],
        ay = tris[i + 1],
        bx = tris[i + 3],
        by = tris[i + 4],
        cx = tris[i + 6],
        cy = tris[i + 7]
      const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy)
      if (Math.abs(d) < 1e-9) continue
      const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d,
        v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue
      best = Math.max(best, (u * tris[i + 2] + v * tris[i + 5] + (1 - u - v) * tris[i + 8]) * end)
    }
    return best === -Infinity ? null : best * end
  }
  /** A panel from x0 to x1 and y0 to y1, just proud of the body. Corners past the edge are drawn in to it. */
  return (x0: number, x1: number, y0: number, y1: number, nx = 2, ny = 2, lift = 0.01) => {
    const pos: number[] = [],
      index: number[] = []
    const [dx, dy] = [(x1 - x0) / nx / 2, (y1 - y0) / ny / 2]
    for (let j = 0; j <= ny; j++)
      for (let i = 0; i <= nx; i++) {
        let x = x0 + ((x1 - x0) * i) / nx
        const y = y0 + ((y1 - y0) * j) / ny
        let z = at(x, y)
        for (let k = 0; z === null && k < 24; k++) z = at((x *= 0.975), y)
        // The outermost skin round each corner, so that no crest between corners pokes through the panel.
        let out = (z ?? end * from) * end
        for (let k = 0; k < 4; k++) {
          const near = at(x + (k & 1 ? dx : -dx) * 0.8, y + (k & 2 ? dy : -dy) * 0.8)
          if (near !== null) out = Math.max(out, Math.min(near * end, (z ?? end * from) * end + 0.035))
        }
        pos.push(x, y, (out + lift) * end)
        if (i === nx || j === ny) continue
        const a = j * (nx + 1) + i,
          b = a + 1,
          c = a + nx + 1,
          d = c + 1
        index.push(...(end > 0 ? [a, b, c, b, d, c] : [a, c, b, b, c, d]))
      }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.setIndex(index)
    return g
  }
}

/**
 * Brake lamps and turn signals, read from how the vehicle is being driven. Lamp channels on road vehicles:
 * 2 tail and brake, 3 left signal, 5 right signal. Channel 4 is jet heat: it glows orange whatever colour
 * the part is, so no lamp goes on it. `clock[0]` belongs to the wheels.
 */
export function signals(drive: NonNullable<Style['animate']>) {
  return (rig: Rig, dt: number, s: State) => {
    drive(rig, dt, s)
    const c = rig.clock,
      l = rig.uniforms.uLamp.value
    // Throttle 1 means 25 m/s; reversing is negative.
    const speed = Math.abs(s.throttle) * 25
    if (dt > 0) {
      c[2] = (c[1] - speed) / dt > 0.9 ? 0.45 : Math.max(0, c[2] - dt)
      c[1] = speed
      if (speed > 1) c[5] = 1
      const steer = s.roll ?? 0
      // Only a junction needs this much lock. The signal stays on a moment after the wheel comes back.
      if (Math.abs(steer) > 0.13 && speed > 0.3 && speed < 12) c[3] = Math.sign(steer) * 1.2
      else c[3] = Math.sign(c[3]) * Math.max(0, Math.abs(c[3]) - dt)
      c[4] = (c[4] + dt) % 0.72
    }
    const alive = s.damage < 0.7
    // A vehicle that has driven and now stands keeps its foot on the brake; a parked one never drove.
    const braking = alive && (c[2] > 0 || (c[5] === 1 && speed < 0.2))
    // The lenses are a dark red, so it takes this much to light one without it turning orange.
    // Running lamps have to read from the drone at night; braking is well over twice as strong.
    l[2] = braking ? 14 : l[2] * 2
    const blink = alive && c[4] < 0.4
    l[3] = blink && c[3] < 0 ? 4 : 0
    l[5] = blink && c[3] > 0 ? 4 : 0
  }
}

const TILE = 64
/** Three tiles stacked: shadow, headlamp pool, tail glow. rgb is light added, alpha is light taken away. */
function atlas() {
  const data = new Uint8Array(TILE * TILE * 3 * 4)
  const srgb = (v: number) =>
    Math.round(255 * clamp(v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055))
  const put = (tile: number, x: number, y: number, r: number, g: number, b: number, a: number) =>
    data.set([srgb(r), srgb(g), srgb(b), Math.round(255 * clamp(a))], ((tile * TILE + y) * TILE + x) * 4)
  for (let y = 0; y < TILE; y++)
    for (let x = 0; x < TILE; x++) {
      const u = ((x + 0.5) / TILE) * 2 - 1,
        t = (y + 0.5) / TILE,
        v = t * 2 - 1
      // Distance outside a rounded rectangle that covers the middle two thirds.
      const out = Math.hypot(Math.max(0, Math.abs(u) - 0.5) / 0.5, Math.max(0, Math.abs(v) - 0.62) / 0.38)
      put(0, x, y, 0, 0, 0, 0.72 * Math.max(0, 1 - out) ** 1.6)
      // Two lamps whose pools run together further out, fading to nothing at every edge.
      const spread = 0.17 + t * 0.34
      const across = Math.min(
        1,
        Math.exp(-(((u - 0.2) / spread) ** 2)) + Math.exp(-(((u + 0.2) / spread) ** 2)),
      )
      const pool = 0.11 * across * smooth(0, 0.14, t) * (1 - t) ** 1.5 * (1 - smooth(0.75, 1, Math.abs(u)))
      put(1, x, y, pool, pool * 0.9, pool * 0.72, 0)
      const red = 0.09 * Math.max(0, 1 - Math.hypot(u, (t - 0.3) / 0.7)) ** 2
      put(2, x, y, red, red * 0.03, red * 0.015, 0)
    }
  const map = new T.DataTexture(data, TILE, TILE * 3)
  map.colorSpace = T.SRGBColorSpace
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.needsUpdate = true
  return map
}

/** Flat panels on the road, each [half width, near z, far z, tile]. */
function panels(list: [number, number, number, number][]) {
  const pos: number[] = [],
    uv: number[] = [],
    index: number[] = []
  for (const [w, near, far, tile] of list) {
    const o = pos.length / 3,
      [v0, v1] = [(tile + 0.5 / TILE) / 3, (tile + 1 - 0.5 / TILE) / 3]
    pos.push(-w, 0, near, w, 0, near, -w, 0, far, w, 0, far)
    uv.push(0, v0, 1, v0, 0, v1, 1, v1)
    // Faces up, whichever way the panel runs.
    index.push(
      ...(far < near ? [o, o + 1, o + 2, o + 1, o + 3, o + 2] : [o, o + 2, o + 1, o + 1, o + 2, o + 3]),
    )
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  g.setIndex(index)
  return g
}

let paint: { material: T.MeshBasicMaterial; users: number } | null = null
/**
 * How much of the lamps' light shows: none under a bright sky, all of it at night. Lamps alone do not say,
 * since a convoy drives with them on at noon. The sky's haze colour does.
 */
const dark = { value: 1 }
function darkness(scene: T.Scene) {
  const c = scene.fog?.color
  return c ? 1 - smooth(0.2, 0.42, 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b) : 1
}
/** day, night with headlamps, night without: somebody else lays the headlamp pool of a dressed convoy. */
type Sizes = { list: [T.BufferGeometry, T.BufferGeometry, T.BufferGeometry]; users: number }
const sizes = new Map<string, Sizes>()

/** The contact shadow of a road vehicle. At night the same draw also lays its lamps' light on the road. */
export function roadGround(half: T.Vector3) {
  if (!paint) {
    const material = new T.MeshBasicMaterial({
      map: atlas(),
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      // Added light and taken light in one pass: premultiplied.
      blending: T.CustomBlending,
      blendSrc: T.OneFactor,
      blendDst: T.OneMinusSrcAlphaFactor,
    })
    material.onBeforeCompile = (s) => {
      // Haze must fade towards nothing where the panel is clear, not paint its own colour there.
      s.uniforms.uDark = dark
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uDark;')
        .replace(
          '#include <fog_fragment>',
          `gl_FragColor.rgb*=uDark;
#ifdef USE_FOG
#ifdef FOG_EXP2
float fogFactor=1.-exp(-fogDensity*fogDensity*vFogDepth*vFogDepth);
#else
float fogFactor=smoothstep(fogNear,fogFar,vFogDepth);
#endif
gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor*gl_FragColor.a,fogFactor);
#endif`,
        )
    }
    material.customProgramCacheKey = () => 'strike-road-ground'
    paint = { material, users: 0 }
  }
  const key = `${half.x.toFixed(2)}:${half.z.toFixed(2)}`
  let size = sizes.get(key)
  if (!size) {
    const { x, z } = half
    const shadow: [number, number, number, number] = [x * 1.55, z * 1.3, -z * 1.3, 0]
    const pool: [number, number, number, number] = [x + 1.8, -z + 0.1, -z - 11.5, 1]
    const tail: [number, number, number, number] = [x + 0.7, z - 0.1, z + 3.2, 2]
    sizes.set(
      key,
      (size = { list: [panels([shadow]), panels([shadow, pool, tail]), panels([shadow, tail])], users: 0 }),
    )
  }
  const held = paint,
    cut = size
  held.users++
  cut.users++
  const mesh = new T.Mesh(cut.list[0], held.material)
  mesh.onBeforeRender = (_, scene) => {
    dark.value = darkness(scene as T.Scene)
  }
  let lit = false
  return {
    mesh,
    night(on: boolean, root: T.Object3D) {
      if (on === lit) return
      lit = on
      mesh.geometry = cut.list[!on ? 0 : root.getObjectByName('headlights') ? 2 : 1]
    },
    release() {
      if (--cut.users === 0) {
        cut.list.forEach((g) => g.dispose())
        sizes.delete(key)
      }
      if (--held.users > 0) return
      held.material.map!.dispose()
      held.material.dispose()
      if (paint === held) paint = null
    },
  }
}
