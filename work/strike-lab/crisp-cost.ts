// Cost of enlarging alone: a real city picture, both variants drawn in turns so other load hits them equally.
import * as T from 'three'
import { makePost } from '../../src/strike/post'
import { makePost as makeOld } from './post-before'
const look = { exposure: 1, sensor: 'colour', seconds: 1, damage: 0, g: 1, noise: 0, drops: 0 } as const
export async function cost(url: string) {
  const r = new T.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' })
  const gl = r.getContext(),
    px = new Uint8Array(4),
    out: string[] = []
  const wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
  const scene = new T.Scene(),
    eye = new T.PerspectiveCamera()
  scene.background = await new T.TextureLoader().loadAsync(url)
  r.setSize(2560, 1600, false)
  for (const q of ['low', 'medium', 'high'] as const)
    for (const s of [0.6, 0.8, 1]) {
      const w = 2560 * s,
        h = 1600 * s
      const posts = [makeOld(r), makePost(r), makePost(r)],
        t: number[][] = [[], [], []]
      posts[0].resize(w, h, q)
      posts[1].resize(w, h, q)
      ;(posts[2] as ReturnType<typeof makePost>).resize(w, h, q, 2560, 1600)
      // The first two would draw to a canvas of the scene's size, so they get a window of it.
      const run = (i: number, n: number) => {
        r.setViewport(0, 0, i < 2 ? w : 2560, i < 2 ? h : 1600)
        for (let k = 0; k < n; k++) posts[i].render(scene, eye, look)
        wait()
      }
      for (let i = 0; i < 3; i++) run(i, 3)
      for (let k = 0; k < 15; k++)
        for (let i = 0; i < 3; i++) {
          const a = performance.now()
          run(i, 8)
          t[i].push((performance.now() - a) / 8)
        }
      const [a, b, c] = t.map((x) => x.sort((m, n) => m - n)[4])
      out.push(
        `${q} ${s}: old ${a.toFixed(2)}, new at scene size ${b.toFixed(2)}, new enlarged ${c.toFixed(2)} ms (extra ${(c - a).toFixed(2)})`,
      )
      for (const p of posts) p.dispose()
    }
  r.dispose()
  return out.join('\n')
}
