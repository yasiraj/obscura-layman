import * as T from 'three'
import pack from '../../src/strike/assets/people.json'
import bin from '../../src/strike/assets/people.bin?url'
import { makeCrowd, type Actor, type ClipName } from '../../src/strike/crowd'
const art = import.meta.glob('../../src/strike/assets/people/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<string, string>
const r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
r.setSize(1600, 900); r.shadowMap.enabled = true; r.toneMapping = T.ACESFilmicToneMapping
document.body.append(r.domElement)
const s = new T.Scene(); s.background = new T.Color('#9db4c6')
s.add(new T.HemisphereLight('#dfeeff', '#8a7f70', 1.6))
const sun = new T.DirectionalLight('#fff0d8', 3); sun.position.set(12, 22, 14); sun.castShadow = true
Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16 }); sun.shadow.mapSize.set(2048, 2048); s.add(sun)
const g = new T.Mesh(new T.PlaneGeometry(200, 200), new T.MeshStandardMaterial({ color: '#8e8b84' })); g.rotation.x = -Math.PI / 2; g.receiveShadow = true; s.add(g)
const data = await (await fetch(bin)).arrayBuffer()
const maps = await Promise.all(pack.people.map((p) => new T.TextureLoader().loadAsync(Object.entries(art).find(([k]) => k.endsWith('/' + p.name + '.webp'))![1])))
const crowd = makeCrowd(pack as any, data, maps); s.add(crowd.root)
const cam = new T.PerspectiveCamera(32, 16 / 9, 0.1, 2000)
const line = (clip: ClipName, z: number, phase: number, wound = 0): Actor[] => pack.people.map((_, i) => ({ model: i, x: (i - 7) * 1.15, y: 0, z, heading: 0, clip, phase, scale: 1, wound, heat: 1 }))
;(window as any).shot = (mode: string) => {
  let a: Actor[] = []
  if (mode === 'line') { a = [...line('idle', 3, 0), ...line('walk', 0, 0.3), ...line('run', -3, 0.2)]; cam.position.set(0, 3.2, 17) }
  if (mode === 'other') { a = [...line('phone', 3, 0.5), ...line('crouch', 0.5, 0.5), ...line('fallBack', -2.5, 0.85, 0.8), ...line('fallFront', -6, 0.45, 0.4)]; cam.position.set(0, 5.5, 17) }
  if (mode === 'crowd') { a = Array.from({ length: 200 }, (_, i) => ({ model: i % 15, x: ((i * 37) % 60) - 30, y: 0, z: ((i * 53) % 60) - 30, heading: i, clip: (['walk', 'talk', 'idle', 'run'] as const)[i % 4], phase: i * 0.13, scale: 1, wound: 0, heat: 1 })); cam.position.set(20, 40, 60) }
  cam.lookAt(0, mode === 'crowd' ? 0 : 0.7, 0); cam.updateMatrixWorld(); crowd.update(a, cam.position)
  const t = performance.now(); r.render(s, cam); r.getContext().finish()
  return { ms: performance.now() - t, calls: r.info.render.calls, tris: r.info.render.triangles }
}
;(window as any).ready = true
