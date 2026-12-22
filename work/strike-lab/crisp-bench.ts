// Cost of the final image alone, on a plain scene, and proof that the glow spreads equally at every size.
import * as T from 'three'
import { makePost } from '../../src/strike/post'
import { makePost as makeOld } from './post-before'
const look = { exposure: 1, sensor: 'colour', seconds: 1, damage: 0, g: 1, noise: 0, drops: 0 } as const
const W = 2560,
  H = 1600
export function bench() {
  const r = new T.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' })
  const gl = r.getContext(),
    px = new Uint8Array(4)
  const wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
  const scene = new T.Scene(),
    eye = new T.PerspectiveCamera(50, W / H, 0.1, 100)
  eye.position.z = 5
  const lamp = new T.Mesh(
    new T.CircleGeometry(0.12, 40),
    new T.MeshBasicMaterial({ color: new T.Color(12, 12, 12) }),
  )
  lamp.position.x = 0.7
  const dark = new T.Color(0.02, 0.02, 0.02)
  scene.background = dark
  // Small blocks everywhere: the dearest picture for the edge finder.
  const data = new Uint8Array(4 * 512 * 512).map((_, i) => ((i >> 4) * 73 + (i >> 14) * 151) % 200)
  const city = new T.DataTexture(data, 512, 512)
  city.needsUpdate = true
  scene.add(lamp)
  const old = makeOld(r),
    now = makePost(r),
    out: string[] = []
  const time = () => {
    const t: number[] = []
    wait()
    for (let k = 0; k < 9; k++) {
      const a = performance.now()
      for (let i = 0; i < 12; i++) draw()
      wait()
      t.push((performance.now() - a) / 12)
    }
    return t.sort((a, b) => a - b)[4].toFixed(2)
  }
  let draw = () => {}
  // Light 70 output pixels outside the lamp's edge, on the side away from the middle.
  const halo = () => {
    draw()
    const row = new Uint8Array(4 * 400)
    const w = gl.drawingBufferWidth,
      h = gl.drawingBufferHeight,
      k = w / W
    return [30, 70, 150]
      .map((d) => {
        let s = 0
        gl.readPixels(
          Math.round((W / 2 + (0.82 * H) / (2 * 5 * Math.tan((Math.PI * 25) / 180)) + d) * k),
          h >> 1,
          20,
          20,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          row,
        )
        for (let i = 0; i < 1600; i += 4) s += row[i + 1]
        return (s / 400).toFixed(0)
      })
      .join('/')
  }
  for (const q of ['low', 'medium', 'high'] as const)
    for (const s of [0.6, 0.8, 1]) {
      const w = Math.round(W * s),
        h = Math.round(H * s)
      r.setSize(w, h, false)
      old.resize(w, h, q)
      draw = () => old.render(scene, eye, look)
      draw()
      const a = time(),
        ha = halo()
      old.resize(2, 2, q)
      r.setSize(W, H, false)
      const busy = [1, 0]
        .map((detail) => {
          scene.background = detail ? city : dark
          r.setSize(w, h, false)
          now.resize(w, h, q)
          draw = () => now.render(scene, eye, look)
          draw()
          const small = time()
          r.setSize(W, H, false)
          now.resize(w, h, q, W, H)
          draw()
          return `${detail ? 'detailed' : 'even'} ${small} -> ${time()}`
        })
        .join(', ')
      draw = () => now.render(scene, eye, look)
      draw()
      out.push(
        `${q} ${s}: before ${a} ms, after without and with enlarging:; ${busy}; glow before ${ha}, after ${halo()}`,
      )
      now.resize(2, 2, q)
    }
  r.dispose()
  return out.join('\n')
}
