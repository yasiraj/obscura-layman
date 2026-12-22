import * as T from 'three'
import { loadAssets } from '../../src/strike/assets'
import { makeWeather, type Weather } from '../../src/strike/weather'
import { makeSea } from '../../src/strike/sea'
import { makePost } from '../../src/strike/post'
const r = new T.WebGLRenderer({ preserveDrawingBuffer: true }); r.setSize(1600, 900); document.body.append(r.domElement)
const s = new T.Scene(), cam = new T.PerspectiveCamera(50, 16 / 9, 1, 90000)
const assets = await loadAssets(() => {}), sky = makeWeather(r, s, assets), post = makePost(r); post.resize(1600, 900, 'medium')
const n = 512, px = new Uint8Array(n * n * 4), ext = 2400
const edge = (a: number) => 520 + 90 * Math.sin(a * 3 + 1) + 40 * Math.sin(a * 7) + 15 * Math.sin(a * 19)
for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const X = ((x + 0.5) / n - 0.5) * ext, Z = ((y + 0.5) / n - 0.5) * ext; px[(y * n + x) * 4] = Math.max(0, Math.min(1, (Math.hypot(X, Z) - edge(Math.atan2(Z, X))) / 90)) * 255 }
const shore = new T.DataTexture(px, n, n); shore.minFilter = shore.magFilter = T.LinearFilter; shore.needsUpdate = true
const sea = makeSea(assets, shore, ext); s.add(sea.mesh)
const shape = new T.Shape(Array.from({ length: 200 }, (_, i) => { const a = (i / 200) * Math.PI * 2; return new T.Vector2(Math.cos(a) * edge(a), Math.sin(a) * edge(a)) }))
const land = new T.Mesh(new T.ShapeGeometry(shape), new T.MeshStandardMaterial({ color: '#a59a78', roughness: 1, side: T.DoubleSide })); land.rotation.x = Math.PI / 2; land.position.y = 0.6; s.add(land)
let now = ''
;(window as any).shot = async (m: string) => {
  const [w, view] = m.split('_')
  if (w !== now) { await sky.set(w as Weather); now = w }
  if (view === 'low') { cam.position.set(0, 45, 3500); cam.lookAt(0, 90, 0) } else { cam.position.set(900, 620, 1100); cam.lookAt(0, 0, 100) }
  cam.updateMatrixWorld(); sea.update(40, cam.position, sky); sky.follow(new T.Vector3(), 500)
  const t = performance.now()
  for (let i = 0; i < 20; i++) post.render(s, cam, { exposure: sky.state.preset.exposure, sensor: 'colour', seconds: 1, damage: 0, g: 1, noise: 0, drops: w === 'storm' && view === 'low' ? 0.8 : 0 })
  r.getContext().readPixels(0, 0, 1, 1, 6408, 5121, new Uint8Array(4))
  return { msPerFrame: (performance.now() - t) / 20 }
}
;(window as any).ready = true
