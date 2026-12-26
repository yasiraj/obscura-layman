/** Look at one city's buildings: shot('<city>-<view>-<day|night>'), views: town, landmark, street, raze. */
import * as T from 'three'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'
import { cities } from '../../src/strike/metro/atlas'
import { makeSkyline } from '../../src/strike/metro/skyline'

const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(innerWidth, innerHeight)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = T.PCFShadowMap
renderer.toneMapping = T.ACESFilmicToneMapping
document.body.append(renderer.domElement)
const env = new T.PMREMGenerator(renderer).fromScene(new RoomEnvironment()).texture
function lots(seed: number) {
  const styles = ['home', 'old', 'office', 'home', 'old', 'home', 'factory']
  const size: Record<string, number[]> = {
    home: [12, 11, 7],
    old: [17, 14, 14],
    office: [28, 21, 28],
    tower: [28, 28, 90],
    factory: [36, 24, 10],
  }
  const out = []
  let s = seed
  const rnd = () => (s = (s * 48271) % 2147483647) / 2147483647
  for (let j = -12; j <= 12; j++)
    for (let i = -12; i <= 12; i++) {
      const x = i * 42 + (rnd() - 0.5) * 4,
        z = j * 38 + (rnd() - 0.5) * 3
      if (Math.abs(x) < 95 && Math.abs(z) < 95) continue
      const core = Math.hypot(x + 260, z + 160) < 190,
        style = core && rnd() < 0.6 ? 'tower' : styles[Math.floor(rnd() * styles.length)],
        [w, d, h] = size[style],
        k = 0.85 + rnd() * 0.3
      out.push({
        x,
        z,
        y: 0,
        w: Math.min(w * k, 36),
        d: Math.min(d * k, 30),
        h: h * (0.75 + rnd() * 0.5),
        heading: rnd() < 0.5 ? 0 : Math.PI,
        style,
        seed: Math.floor(rnd() * 1e6),
      })
    }
  return out
}
const lamps = { value: 0 }
let current: { scene: T.Scene; sky: ReturnType<typeof makeSkyline>; id: string } | null = null
function load(id: string) {
  if (current?.id === id) return current
  current?.sky.dispose()
  const spec = cities.find((c) => c.id === id)!
  const sky = makeSkyline(
    { sky: { state: { lamps, preset: { rain: 0 } } } } as never,
    { spec, lots: lots(spec.seed), plaza: { x: 0, z: 0, y: 0 }, height: () => 0 } as never,
  )
  const scene = new T.Scene()
  const ground = new T.Mesh(
    new T.PlaneGeometry(4000, 4000).rotateX(-Math.PI / 2),
    new T.MeshStandardMaterial({ color: '#77766c', roughness: 1 }),
  )
  ground.receiveShadow = true
  scene.add(sky.root, ground)
  return (current = { scene, sky, id })
}
;(window as any).shot = (mode: string) => {
  const [id, view, time] = mode.split('-')
  const c = load(id),
    night = time === 'night'
  lamps.value = night ? 1 : 0
  c.scene.background = new T.Color(night ? '#1b2638' : '#a9c3d8')
  c.scene.fog = new T.FogExp2(night ? '#1b2638' : '#a9c3d8', 0.00045)
  c.scene.environment = env
  c.scene.environmentIntensity = night ? 0.08 : 0.45
  c.scene.children = c.scene.children.filter((o) => !(o as T.Light).isLight)
  const sun = new T.DirectionalLight(night ? '#a9c2f2' : '#fff0d6', night ? 0.35 : 3.4)
  sun.position.set(-260, 420, -300)
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(2048)
  sun.shadow.bias = -0.0004
  Object.assign(sun.shadow.camera, { left: -450, right: 450, top: 450, bottom: -450, near: 50, far: 1200 })
  c.scene.add(sun, new T.HemisphereLight('#cfe2f5', '#6f6a5e', night ? 0.15 : 0.5))
  const camera = new T.PerspectiveCamera(45, innerWidth / innerHeight, 2, 6000)
  const eye = view === 'landmark' ? [-150, 135, -230] : view === 'street' ? [200, 55, -250] : [-60, 260, -520]
  const look = view === 'landmark' ? [0, 30, 0] : view === 'street' ? [150, 5, -150] : [-110, 0, -90]
  camera.position.set(eye[0], eye[1], eye[2])
  camera.lookAt(look[0], look[1], look[2])
  if (view === 'close') {
    camera.position.set(115, 95, -175)
    camera.lookAt(0, 24, 0)
  }
  if (view === 'raze') {
    camera.position.set(-110, 110, -210)
    camera.lookAt(0, 10, -40)
    const t = c.sky.targets[0]
    t.hp = t.maxHp * 0.45
    t.setDamage(0.55, new T.Vector3(0, 14, -55))
    const near = c.sky.wake(new T.Vector3(-20, 5, -130), 70)
    near.forEach((b, i) => {
      const amount = i % 2 ? 1 : 0.6
      b.hp = b.maxHp * (1 - amount)
      b.setDamage(amount, new T.Vector3(b.position.x, b.position.y, b.position.z - b.half.z))
    })
    for (let i = 0; i < 90; i++) c.sky.update(1 / 30, i / 30, camera.position)
  }
  c.sky.update(0.016, 3, camera.position)
  renderer.render(c.scene, camera)
  return { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles }
}
;(window as any).ready = true
