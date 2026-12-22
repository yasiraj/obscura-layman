import * as T from 'three'
import type { Craft, CraftName } from '../../src/strike/contract'
import { makeCrafts } from '../../src/strike/craft'
import { makeWeather, type Weather } from '../../src/strike/weather'
import { loadAssets } from '../../src/strike/assets'

const r = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
r.setSize(1600, 900)
r.shadowMap.enabled = true
r.toneMapping = T.ACESFilmicToneMapping
document.body.append(r.domElement)
const s = new T.Scene()
const cam = new T.PerspectiveCamera(30, 16 / 9, 0.1, 4000)
const assets = await loadAssets(() => {})
const weather = makeWeather(r, s, assets)
const make = makeCrafts({ renderer: r, assets, sky: weather })
const ground = new T.Mesh(new T.PlaneGeometry(1200, 1200), new T.MeshStandardMaterial({ map: assets.material.asphalt_02_col, roughness: 0.92 }))
assets.material.asphalt_02_col.repeat.set(300, 300)
ground.rotation.x = -Math.PI / 2
ground.receiveShadow = true
const water = new T.Mesh(new T.PlaneGeometry(4000, 4000), new T.MeshStandardMaterial({ color: '#0b2c3c', roughness: 0.18 }))
water.rotation.x = -Math.PI / 2
s.add(ground, water)

type Item = [CraftName, number, number, number, number, Partial<Parameters<Craft['update']>[1]>?] // name, variant, x, z, heading
type Shot = { items: Item[]; eye: [number, number, number]; look: [number, number, number]; fov?: number; base?: 'ground' | 'water' | 'none'; y?: number; sky?: Weather; span?: number }
const road: Item[] = [['car', 0, -13.5, 0, 0.5], ['car', 1, -10.6, 0, 0.5], ['car', 2, -7.7, 0, 0.5], ['van', 0, -4.6, 0, 0.5], ['pickup', 0, -1.3, 0, 0.5], ['scooter', 0, 1.2, 0, 0.5], ['truck', 0, 4.4, 0, 0.5], ['launcher', 0, 9.2, 0, 0.5], ['radar', 0, 14, 0, 0.5]]
const back = road.map(([n, v, x, z]) => [n, v + 3, -x, z, Math.PI + 0.5] as Item)
const jet = (n: CraftName, st = {}): Item[] => [[n, 0, 0, 0, 0, { throttle: 0.4, ...st }]]
const ships: Item[] = [['freighter', 0, 0, -70, 1.25], ['corvette', 0, -26, 10, 1.25], ['ferry', 0, 34, 26, 1.25], ['skiff', 0, 6, 66, 1.25]]
const hurt = (list: Item[], d: number) => list.map((i) => [i[0], i[1], i[2], i[3], i[4], { ...i[5], damage: d }] as Item)
const shots: Record<string, Shot> = {
  front: { items: jet('fighter'), eye: [-11, 4.2, -19], look: [0, 0, -0.6], fov: 29, base: 'none', y: 0 },
  rear: { items: jet('fighter', { throttle: 1, pitch: 0.6, roll: 0.7 }), eye: [9.5, 4.2, 21], look: [0, 0, 1.5], fov: 31, base: 'none', y: 0, sky: 'dusk' },
  chase: { items: jet('fighter', { throttle: 0.7 }), eye: [0, 5.2, 27], look: [0, 1, -4], fov: 34, base: 'none', y: 0 },
  top: { items: jet('fighter'), eye: [0.01, 33, 0.02], look: [0, 0, 0], fov: 30, base: 'none', y: 0 },
  under: { items: jet('fighter'), eye: [-13, -11, -15], look: [0, -0.2, 0], fov: 31, base: 'none', y: 0 },
  pilot: { items: jet('fighter'), eye: [-4.2, 2.6, -9.6], look: [0, 0.5, -4.6], fov: 26, base: 'none', y: 0 },
  rival: { items: jet('interceptor'), eye: [-11, 5, -16], look: [0, 0, -0.4], fov: 30, base: 'none', y: 0 },
  rivalRear: { items: jet('interceptor', { throttle: 1 }), eye: [10, 5.5, 17], look: [0, 0.2, 0.5], fov: 32, base: 'none', y: 0, sky: 'dusk' },
  warden: { items: [['warden', 0, 0, 0, 0, { throttle: 0.5 }]], eye: [-9, 3.4, -13], look: [0, 0, 0], fov: 38, base: 'none', y: 0 },
  drones: { items: [['quad', 0, -1.3, 0, 0.4, { throttle: 0.6 }], ['raider', 0, 1.6, 0.4, 0.5, { throttle: 0.6 }]], eye: [-1.6, 1.9, -6], look: [0.3, 0, 0], fov: 33, base: 'none', y: 0 },
  road: { items: road, eye: [-6, 5.2, -29], look: [0.4, 1.1, 0], fov: 31, base: 'ground' },
  roadBack: { items: back, eye: [4, 6.5, -31], look: [0, 1.1, 0], fov: 32, base: 'ground' },
  cars: { items: road.slice(0, 5).map(([n, v, x, z, h]) => [n, v, x + 7.4, z, h] as Item), eye: [-3.5, 2.3, -11.5], look: [0, 0.75, 0], fov: 46, base: 'ground' },
  side: { items: [['car', 0, 0, 0, Math.PI / 2], ['car', 1, 0, 3.4, Math.PI / 2], ['car', 2, 0, 6.8, Math.PI / 2]], eye: [1.5, 2.6, -12], look: [0, 1.2, 0], fov: 30, base: 'ground' },
  heavy: { items: [['launcher', 0, -6, 0, 0.7, { throttle: 0.4 }], ['radar', 0, 0.5, 0, 0.7, { throttle: 0.4 }], ['truck', 1, 6.5, 0, 0.7]], eye: [-3, 4.2, -21], look: [0.2, 1.7, 0], fov: 36, base: 'ground' },
  gun: { items: [['gun', 0, 0, 0, 0.4, { roll: 0.5, pitch: 0.7 }]], eye: [-4.5, 2.8, -6.2], look: [0, 0.9, 0], fov: 38, base: 'ground' },
  ships: { items: ships, eye: [-60, 34, 170], look: [0, 4, -10], fov: 44, base: 'water', span: 130 },
  freighter: { items: [['freighter', 0, 0, 0, 0]], eye: [-95, 34, -120], look: [0, 8, 5], fov: 38, base: 'water', span: 100 },
  corvette: { items: [['corvette', 0, 0, 0, 0]], eye: [-62, 17, -66], look: [0, 6, 0], fov: 38, base: 'water', span: 60 },
  ferry: { items: [['ferry', 0, 0, 0, 0], ['skiff', 0, -17, -4, 0.2]], eye: [-38, 10, -36], look: [-2, 4, 0], fov: 38, base: 'water', span: 40 },
  skiff: { items: [['skiff', 0, 0, 0, 0]], eye: [-7, 3.4, -7.6], look: [0, 0.7, 0], fov: 34, base: 'water', span: 8 },
  night: { items: [...road.slice(0, 6), ['ferry', 0, 6, 60, 1.4]], eye: [-14, 3.4, -26], look: [-2, 2.4, 0], fov: 38, base: 'ground', sky: 'night' },
}
shots.half = { ...shots.road, items: hurt(road, 0.5) }
shots.bad = { ...shots.road, items: hurt(road, 0.8) }
shots.wreck = { ...shots.road, items: hurt(road, 1) }
shots.jetHurt = { ...shots.front, items: [['fighter', 0, -7, 0, 0.5, { throttle: 0.5, damage: 0.45 }], ['fighter', 0, 8, 6, 0.5, { damage: 0.85 }]], eye: [-13, 9, -30], look: [0, 0, 2], fov: 34 }
shots.shipHurt = { ...shots.ships, items: hurt(ships, 0.8) }
let live: Craft[] = []
let sky: Weather | null = null
;(window as any).shot = async (mode: string) => {
  live.forEach((c) => c.dispose())
  live = []
  const [name, only] = mode.split(':')
  const q = shots[name]
  const want = q.sky ?? 'day'
  if (sky !== want) await weather.set((sky = want))
  const t0 = performance.now()
  const stats: Record<string, number[]> = {}
  for (const [n, v, x, z, h, st] of q.items) {
    if (only && n !== only) continue
    const c = make(n, v)
    c.root.position.set(x, q.y ?? 0, z)
    c.root.rotation.y = -h
    s.add(c.root)
    const state = { throttle: 0.3, damage: 0, lamps: want === 'night' ? 1 : 0, ...st }
    for (let i = 0; i < 40; i++) c.update(0.033, state)
    live.push(c)
    let tris = 0, calls = 0
    c.root.traverseVisible((o) => {
      const m = o as T.Mesh
      if (m.isMesh) (tris += m.geometry.index!.count / 3), calls++
    })
    stats[n + v] = [tris, calls]
  }
  const build = performance.now() - t0
  ground.visible = q.base === 'ground'
  water.visible = q.base === 'water'
  cam.fov = q.fov ?? 30
  cam.position.set(...q.eye)
  cam.up.set(0, name === 'top' ? 0 : 1, name === 'top' ? -1 : 0)
  cam.lookAt(...q.look)
  cam.updateProjectionMatrix()
  cam.updateMatrixWorld()
  weather.follow(new T.Vector3(q.look[0], 0, q.look[2]), q.span ?? 24)
  const t = performance.now()
  r.render(s, cam)
  r.getContext().finish()
  const first = performance.now() - t
  const t2 = performance.now()
  r.render(s, cam)
  r.getContext().finish()
  return { build: Math.round(build), first: Math.round(first), ms: +(performance.now() - t2).toFixed(1), calls: r.info.render.calls, tris: r.info.render.triangles, programs: r.info.programs!.length, textures: r.info.memory.textures, stats }
}
;(window as any).ready = true
