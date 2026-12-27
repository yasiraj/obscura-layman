/**
 * The air of a raid: rain, snow, dust, mist and sunbeams, and everything a shot or a stun knocks loose.
 *
 * Particles are written once and then moved by the graphics card. Nothing here adds lights, casts shadows or touches
 * other objects. One mesh per effect, twelve at the very most, and the ones with nothing to show are switched off.
 */
import * as T from 'three'
import { clamp, lerp, random } from '../util'
import type { Equipment } from './art'
import type { Ground, RaidEvent } from './simulation'
import type { Block, XYZ } from './layout'
import { bay } from './layout'
import { cover, findShafts, makeField, top, type Shaft } from './air/field'
import * as glsl from './air/glsl'
import { lookAt } from './air/impact'
import { markPicture, marks, noisePicture } from './air/pictures'
import { makePool, type Pool, type V3 } from './air/pool'

type Quality = 'low' | 'medium' | 'high'
const tiers = {
  low: { rain: 1300, splash: 180, motes: 170, beamMotes: 80, layers: 2, steps: 2, beams: 14, parts: 0.5 },
  medium: { rain: 3000, splash: 420, motes: 330, beamMotes: 180, layers: 3, steps: 2, beams: 28, parts: 0.8 },
  high: { rain: 5400, splash: 800, motes: 520, beamMotes: 320, layers: 4, steps: 3, beams: 44, parts: 1 },
} as const
const most = tiers.high
/** Mist near the ground, dust indoors, dust outdoors. */
const scenes: Record<string, [mist: number, dust: number, outside: number]> = {
  dock: [0.012, 0.9, 0.2],
  surgery: [0.014, 0.4, 0],
  cold: [0.014, 1.15, 0],
  rail: [0.013, 1, 0.45],
  ridge: [0.03, 0.7, 0],
  refuge: [0.019, 1.1, 0.5],
  estate: [0.014, 0.8, 0.45],
  archive: [0, 1.4, 0],
  pumps: [0.018, 0.3, 0],
  departures: [0.01, 0.5, 0],
  pier: [0.02, 0.5, 0],
  glass: [0.014, 0.75, 0.3],
}
const cases: Record<Equipment, [width: number, length: number]> = {
  carbine: [0.0049, 0.045],
  compact: [0.005, 0.0195],
  sidearm: [0.005, 0.0195],
}
const brass: V3 = [0.78, 0.5, 0.17]
const stay = 1e7

const quad = () => {
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  return g
}
const axisOf = (n: number): V3 => {
  const v: [number, number, number] = [0, 0, 0]
  if (n) v[Math.abs(n) - 1] = Math.sign(n)
  return v
}

export function makeAir(game: Ground) {
  const { plan, nav, player } = game
  const { raid } = plan
  const root = new T.Group()
  root.name = 'raid air'
  root.matrixAutoUpdate = false
  const rand = random(raid.seed * 31 + 7)
  const spread = (n: number) => (rand() * 2 - 1) * n
  const snowing = raid.id === 'ridge',
    raining = raid.weather === 'storm' && !snowing,
    leafy = raid.id === 'refuge'
  const [mist, dust, outside] = scenes[raid.id] ?? [0.01, 0.8, 0]
  const level = makeField(game)
  const noise = noisePicture(),
    sheet = markPicture()

  const u = {
    uTime: { value: 0 },
    uHeight: { value: 900 },
    uField: { value: level.field },
    uMask: { value: level.mask },
    uClear: { value: level.clear },
    uNoise: { value: noise },
    uMarks: { value: sheet },
    uSpan: { value: new T.Vector3(plan.width, top, plan.depth) },
    uFlashAt: { value: new T.Vector3() },
    uFlash: { value: new T.Vector3() },
    uTorchAt: { value: new T.Vector3() },
    uTorchDir: { value: new T.Vector3(0, 0, -1) },
    uTorch: { value: 0 },
    uBox: {
      value: snowing ? new T.Vector3(17, 7, 17) : leafy ? new T.Vector3(18, 7, 18) : new T.Vector3(24, 9, 24),
    },
    uCentre: { value: new T.Vector3() },
    uDrift: { value: new T.Vector3() },
    uFall: { value: new T.Vector3() },
    uMove: { value: new T.Vector3() },
    uOutside: { value: outside },
    uDust: { value: 0.35 + dust * 0.65 },
    uCalm: { value: 1 },
    uMist: { value: mist },
    uStreak: { value: snowing ? 1 : 0 },
    uSun: { value: new T.Vector3(...level.sun) },
    uSunDir: { value: new T.Vector3(0, 1, 0) },
    uBeam: { value: new T.Vector3() },
    uSteps: { value: 4 },
    uStorm: { value: raid.weather === 'storm' ? 1 : 0 },
  }
  // Moonlight is weak, but eyes and exposure are open wide for it.
  const beam = raid.weather === 'storm' ? level.sky.map((c) => c * 0.5) : level.sun
  u.uBeam.value.fromArray(beam).multiplyScalar((raid.weather === 'night' ? 0.8 : 0.46) * (0.55 + dust * 0.45))

  const own: { dispose(): void }[] = [level, noise, sheet]
  const material = (
    [vertexShader, fragmentShader]: [string, string],
    name: string,
    more: T.ShaderMaterialParameters = {},
  ) => {
    const fog = T.UniformsUtils.clone(T.UniformsLib.fog)
    const m = new T.ShaderMaterial({
      name: 'air-' + name,
      vertexShader,
      fragmentShader,
      uniforms: { ...fog, ...u },
      fog: true,
      transparent: true,
      depthWrite: false,
      premultipliedAlpha: true,
      side: T.DoubleSide,
      forceSinglePass: true,
      ...more,
    })
    own.push(m)
    return m
  }
  const sized = (mesh: T.Object3D) => {
    // Thin things must know how big a pixel is in whatever picture is being drawn.
    mesh.onBeforeRender = (r) => {
      const t = r.getRenderTarget()
      u.uHeight.value = t ? t.height : r.domElement.height || 900
    }
  }
  const fixed = (
    name: string,
    g: T.InstancedBufferGeometry | T.BufferGeometry,
    m: T.ShaderMaterial,
    order: number,
    points = false,
  ) => {
    const mesh = points ? new T.Points(g, m) : new T.Mesh(g, m)
    mesh.name = 'air ' + name
    mesh.frustumCulled = false
    mesh.matrixAutoUpdate = false
    mesh.renderOrder = order
    sized(mesh)
    root.add(mesh)
    own.push(g)
    return mesh
  }
  const many = (base: T.BufferGeometry, n: number, attributes: Record<string, Float32Array>) => {
    const g = new T.InstancedBufferGeometry()
    g.index = base.index
    g.setAttribute('position', base.attributes.position)
    for (const k in attributes) g.setAttribute(k, new T.InstancedBufferAttribute(attributes[k], 4))
    g.instanceCount = n
    return g
  }
  const seeds = (n: number) => Float32Array.from({ length: n * 4 }, () => rand())

  // Weather falling past the player. In a storm, water also runs off above doors and windows.
  const eaves: number[] = []
  if (raining)
    for (const a of plan.apertures) {
      const from = !!plan.byCell.get(a.from)?.inside,
        to = !!plan.byCell.get(a.to)?.inside
      if (from === to) continue
      const inner = plan.byCell.get(from ? a.from : a.to)!
      const out = a.across ? Math.sign(a.z - inner.z) : Math.sign(a.x - inner.x)
      for (let i = 0; i < 7; i++) {
        const along = spread(a.width / 2)
        eaves.push(
          a.x + (a.across ? along : out * 0.17),
          a.z + (a.across ? out * 0.17 : along),
          a.base + a.height,
          1,
        )
      }
    }
  const eaveCount = eaves.length / 4
  let falling: T.InstancedBufferGeometry | undefined
  const fallCount = leafy ? 80 : raining || snowing ? most.rain : 0
  if (fallCount) {
    const extra = new Float32Array((fallCount + eaveCount) * 4)
    extra.set(eaves)
    for (let i = eaveCount; i < fallCount + eaveCount; i++) extra[i * 4] = rand()
    falling = many(quad(), fallCount + eaveCount, { aSeed: seeds(fallCount + eaveCount), aEave: extra })
    fixed(
      snowing ? 'snow' : leafy ? 'leaves' : 'rain',
      falling,
      material(
        snowing ? glsl.snow : leafy ? glsl.leaves : glsl.rain,
        snowing ? 'snow' : leafy ? 'leaves' : 'rain',
      ),
      19,
    )
  }
  let splashes: T.InstancedBufferGeometry | undefined
  if (raining) {
    splashes = many(quad(), most.splash, { aSeed: seeds(most.splash) })
    fixed('splashes', splashes, material(glsl.splash, 'splash'), 13)
  }

  // Mist lies in thin sheets over the open ground, and out over the water beside it.
  const sheets: number[] = []
  let tiles = 0
  if (mist) {
    const wet = new Set<string>()
    const spots: [number, number][] = plan.cells.filter((c) => !c.inside).map((c) => [c.x, c.z])
    for (const [x, z] of [...spots])
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const i = x / bay - 0.5 + dx,
          j = z / bay - 0.5 + dz
        if (raid.layout[j]?.[i] !== '~' || wet.has(i + ' ' + j)) continue
        wet.add(i + ' ' + j)
        spots.push([x + dx * bay, z + dz * bay])
      }
    tiles = spots.length
    const high = [0, 0.55, 1, 0.28]
    for (const h of high) for (const [x, z] of spots) sheets.push(x, z, h, 1)
  }
  let fog: T.InstancedBufferGeometry | undefined
  if (tiles) {
    fog = many(quad(), sheets.length / 4, { aCell: new Float32Array(sheets) })
    fixed('mist', fog, material(glsl.mist, 'mist'), 14)
  }

  // Beams and the dust hanging in them.
  const cutsMost = most.beams
  const box = new T.BoxGeometry(2, 2, 1).translate(0, 0, 0.5)
  const beamData = {
    aAt: new Float32Array(cutsMost * 4),
    aU: new Float32Array(cutsMost * 4),
    aV: new Float32Array(cutsMost * 4),
    aS: new Float32Array(cutsMost * 4),
    aRoom: new Float32Array(cutsMost * 4),
    aCut: new Float32Array(cutsMost * 4),
  }
  const beams = many(box, 0, beamData)
  const beamMesh = fixed('beams', beams, material(glsl.shaft, 'beam', { side: T.BackSide }), 15)
  const moteHome = new Float32Array((most.motes + most.beamMotes) * 4)
  const moteGeometry = new T.BufferGeometry()
  moteGeometry.setAttribute(
    'position',
    new T.BufferAttribute(new Float32Array((most.motes + most.beamMotes) * 3), 3),
  )
  moteGeometry.setAttribute('aSeed', new T.BufferAttribute(seeds(most.motes + most.beamMotes), 4))
  const homes = new T.BufferAttribute(moteHome, 4)
  moteGeometry.setAttribute('aHome', homes)
  fixed('dust', moteGeometry, material(glsl.motes, 'dust'), 16, true)

  // Things that events throw.
  const pools: Pool[] = []
  const pool = (
    name: string,
    g: T.BufferGeometry,
    n: number,
    m: T.ShaderMaterial,
    order: number,
    keep?: number,
  ) => {
    const p = makePool(name, g, n, m, order, keep)
    sized(p.mesh)
    root.add(p.mesh)
    pools.push(p)
    own.push(p)
    return p
  }
  const solid = { transparent: false, depthWrite: true } as const
  const rock = new T.OctahedronGeometry(1, 0).scale(0.5, 0.5, 0.5)
  rock.deleteAttribute('uv')
  // A bottlenecked case, open at the front. The narrow end vanishes at this size on the short ones.
  const shell = new T.LatheGeometry(
    [
      [0.001, -0.5],
      [0.98, -0.5],
      [0.98, -0.46],
      [0.86, -0.44],
      [0.96, -0.4],
      [0.94, 0.24],
      [0.66, 0.34],
      [0.66, 0.5],
      [0.52, 0.5],
      [0.52, 0.1],
    ].map(([x, y]) => new T.Vector2(x, y)),
    9,
  )
  shell.deleteAttribute('uv')
  const scars = pool(
    'marks',
    quad(),
    84,
    material(glsl.scars, 'marks', { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    12,
  )
  const chips = pool('chips', rock, 200, material(glsl.debris, 'chips', solid), 0)
  const spent = pool('cases', shell, 48, material(glsl.debris, 'cases', solid), 0)
  const smoke = pool('smoke', quad(), 110, material(glsl.smoke, 'smoke'), 17)
  const glass = pool('glass', quad(), 1800, material(glsl.shards, 'glass'), 11, stay)
  const sparks = pool('sparks', quad(), 120, material(glsl.sparks, 'sparks'), 20)

  // The stun canister while it is in the air.
  const can = canister()
  can.mesh.matrixAutoUpdate = true
  root.add(can.mesh)
  own.push(can)

  let time = 0,
    frames = 0,
    amount: number = most.parts,
    calm = false,
    blast = 0,
    flare = 0,
    trail = 0
  let shafts: Shaft[] = []
  const lastSun = new T.Vector3(9, 9, 9),
    eye = new T.Vector3(),
    old = new T.Vector3(Infinity, 0, 0),
    ahead = new T.Vector3(),
    right = new T.Vector3(),
    up = new T.Vector3(),
    spin = new T.Quaternion(),
    point = new T.Vector3()
  const shots: Equipment[] = []
  const doorMarks = new Map<number, number[]>()
  const n = (x: number) => Math.max(1, Math.round(x * amount))

  /** How far something can slide before a wall stops it. */
  function room(p: V3, v: V3, far = 6) {
    const l = Math.hypot(v[0], v[2]) || 1
    const hit = nav.cast(
      { x: p[0], y: Math.max(0.05, p[1]), z: p[2] },
      { x: p[0] + (v[0] / l) * far, y: Math.max(0.05, p[1]), z: p[2] + (v[2] / l) * far },
    )
    return Math.max(0, hit.t * far - 0.03)
  }
  function puff(
    at: V3,
    speed: V3,
    size: number,
    grow: number,
    life: number,
    tint: V3,
    alpha: number,
    drag = 4,
    rise = 0.05,
    plane: [number, number] = [0, 0],
    thin = 0,
  ) {
    smoke.add(time, {
      at,
      speed,
      life,
      shape: [size, rand(), drag, rise],
      tint,
      alpha,
      more: [plane[0], plane[1], thin, grow],
    })
  }

  function breakPane(pane: Block, hit: XYZ, from: XYZ) {
    const across = pane.w > pane.d,
      wide = across ? pane.w : pane.d,
      axis = across ? 3 : 1
    const length = Math.hypot(hit.x - from.x, hit.z - from.z) || 1,
      push: V3 = [(hit.x - from.x) / length, 0, (hit.z - from.z) / length]
    const tint: V3 = [1, 1, 1]
    // Loose pieces tile the whole pane first, so it breaks instead of vanishing.
    const count = Math.round(clamp(wide * pane.h * 34, 90, 240) * lerp(0.6, 1, amount))
    const columns = Math.max(4, Math.round(Math.sqrt((count * wide) / pane.h))),
      rows = Math.max(4, Math.round(count / columns))
    const w = wide / columns,
      h = pane.h / rows
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < columns; i++) {
        const a = -wide / 2 + (i + 0.5 + spread(0.24)) * w,
          y = pane.y + (j + 0.5 + spread(0.24)) * h
        const at: V3 = [pane.x + (across ? a : 0), y, pane.z + (across ? 0 : a)]
        const d = Math.hypot(at[0] - hit.x, y - hit.y, at[2] - hit.z),
          kick = 2.6 * Math.exp(-d * 1.5) + 0.12 + rand() * 0.35
        const speed: V3 = [push[0] * kick + spread(0.22), spread(0.35), push[2] * kick + spread(0.22)]
        glass.add(time, {
          at,
          delay: d * 0.028 + rand() * 0.05 * d,
          speed,
          life: 40 + rand() * 25,
          shape: [w * 0.8, h * 0.8, rand(), 0.16 + rand() * 0.14],
          tint,
          alpha: 1,
          more: [room(at, speed, 3), axis, 0, spread(0.6)],
        })
      }
    // Teeth stay in the frame.
    const teeth = Math.round(clamp((wide + pane.h) * 4.2, 18, 44) * lerp(0.7, 1, amount)),
      around = 2 * (wide + pane.h)
    for (let i = 0; i < teeth; i++) {
      let s = ((i + rand() * 0.8) / teeth) * around,
        a = 0,
        y = 0,
        roll = 0
      if (s < wide) [a, y, roll] = [s - wide / 2, 0, 0]
      else if ((s -= wide) < pane.h) [a, y, roll] = [wide / 2, s, Math.PI / 2]
      else if ((s -= pane.h) < wide) [a, y, roll] = [wide / 2 - s, pane.h, Math.PI]
      else [a, y, roll] = [-wide / 2, pane.h - (s - wide), -Math.PI / 2]
      // The picture plane is mirrored on panes that face along x.
      if (!across) roll = -roll
      const big = rand() ** 2
      glass.add(time, {
        at: [pane.x + (across ? a : 0), pane.y + y, pane.z + (across ? 0 : a)],
        life: stay,
        shape: [0.12 + big * 0.3, 0.05 + big * 0.34, rand(), 0],
        tint,
        alpha: 1,
        more: [0, axis, 1, roll + spread(0.24)],
      })
    }
    for (let i = 0; i < n(3); i++)
      puff(
        [hit.x, hit.y, hit.z],
        [push[0] * (0.5 + rand()), spread(0.4), push[2] * (0.5 + rand())],
        0.07,
        3,
        0.5,
        [0.85, 0.95, 0.93],
        0.16,
      )
  }

  function impact(e: Extract<RaidEvent, { kind: 'fire' }>) {
    const { to, from, normal } = e
    if (e.person) {
      // A little cloth dust, nothing more.
      const l = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) || 1
      for (let i = 0; i < 2; i++)
        puff(
          [to.x, to.y, to.z],
          [
            (-(to.x - from.x) / l) * 0.7 + spread(0.3),
            0.2 + spread(0.2),
            (-(to.z - from.z) / l) * 0.7 + spread(0.3),
          ],
          0.035,
          3,
          0.42,
          [0.5, 0.48, 0.44],
          0.26,
          5,
        )
      return
    }
    if (!e.hit && !normal) return
    if (e.hit?.finish === 'glass') return breakPane(e.hit, to, from)
    const look = lookAt(plan, e.hit, to, normal)
    if (!look) return
    const out = axisOf(normal),
      own_: [number, number] = [normal, [to.x, to.y, to.z][Math.abs(normal) - 1] ?? 0]
    const l = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) || 1
    const way: V3 = [(to.x - from.x) / l, (to.y - from.y) / l, (to.z - from.z) / l],
      into = way[0] * out[0] + way[1] * out[1] + way[2] * out[2]
    // Debris leaves between straight out and the mirror of the shot.
    const back: V3 = [0, 1, 2].map((k) => out[k] * 0.8 + (way[k] - 2 * into * out[k]) * 0.45) as unknown as V3
    const throwAt = (speed: number, wide: number): V3 => [
      back[0] * speed + spread(wide),
      back[1] * speed + spread(wide) + 0.25 * speed,
      back[2] * speed + spread(wide),
    ]
    const at: V3 = [to.x + out[0] * 0.012, to.y + out[1] * 0.012, to.z + out[2] * 0.012]
    const near = Math.hypot(to.x - eye.x, to.z - eye.z) < 24
    const core = look.wet ? ([0.62, 0.68, 0.74] as const) : look.core

    // Fresh powder is paler than the wall it came from.
    const pale = core.map((c) => Math.min(1, c * 1.45)) as unknown as V3
    // A quick jet along the normal, then a slower cloud that hangs.
    const thick = look.dust * (calm ? 0.8 : 1)
    if (thick > 0.05) {
      puff(
        at,
        [out[0] * 2.6, out[1] * 2.6 + 0.2, out[2] * 2.6],
        0.08,
        3.4,
        0.32,
        pale,
        Math.min(0.85, thick * 0.85),
        7,
        0,
        own_,
      )
      for (let i = 0; i < n(look.kind === 'metal' ? 1 : 3); i++)
        puff(
          at,
          throwAt(0.55 + rand() * 0.8, 0.35),
          0.09 + rand() * 0.07,
          3.4,
          look.wet ? 0.45 : 0.9 + rand() * 1.1,
          pale,
          Math.min(0.7, thick * 0.5),
          3.4,
          look.wet ? -0.5 : 0.03,
          own_,
        )
    }
    if (near)
      for (let i = 0; i < n(look.chips); i++) {
        const big = rand() ** 3,
          speed = throwAt(1 + rand() * 2.6, 0.95),
          size = look.kind === 'snow' ? 0.007 + big * 0.02 : 0.003 + big * 0.011,
          shade = 0.7 + rand() * 0.5
        chips.add(time, {
          at,
          speed,
          life: 5 + rand() * 7,
          shape: [
            look.long > 3 ? 0.003 + big * 0.004 : size,
            look.long > 3 ? 0.018 + rand() * 0.055 : size * look.long * (0.7 + rand()),
            rand(),
            look.kind === 'leaf' || look.kind === 'cloth' ? 0.02 : 0.3,
          ],
          tint: [core[0] * shade, core[1] * shade, core[2] * shade],
          alpha: 1,
          more: [room(at, speed, 5), 0, 8 + rand() * 24, 0],
        })
      }
    for (let i = 0; i < n(look.sparks * (calm ? 0.5 : 1)) && look.sparks; i++)
      sparks.add(time, {
        at,
        speed: throwAt(2.5 + rand() * 5.5, 2.4),
        life: 0.1 + rand() ** 2 * 0.42,
        shape: [0.0022, 0, 3.2, 0.018],
        tint: [7, 4.4, 1.9],
        alpha: 0.9,
      })
    if (look.sparks > 4 && !calm)
      sparks.add(time, {
        at: [at[0] + out[0] * 0.03, at[1] + out[1] * 0.03, at[2] + out[2] * 0.03],
        life: 0.05,
        shape: [0.1, 1, 1, 0],
        tint: [5, 3.4, 1.7],
        alpha: 0.8,
      })
    if (look.mark !== null) mark(e.hit, to, normal, look.mark, core, look.kind)
  }

  function mark(hit: Block | null, to: XYZ, normal: number, tile: number, core: V3, kind: string) {
    const axis = Math.abs(normal) - 1
    let size =
      kind === 'metal' ? 0.045 + rand() * 0.012 : kind === 'wood' ? 0.07 + rand() * 0.03 : 0.085 + rand() * 0.05
    const p: [number, number, number] = [to.x, to.y, to.z]
    if (hit) {
      // Keep the mark on its own face: slide it in from corners and openings, or shrink it on narrow ones.
      const middle = [hit.x, hit.y + hit.h / 2, hit.z],
        half = [hit.w / 2, hit.h / 2, hit.d / 2]
      for (let k = 0; k < 3; k++) if (k !== axis) size = Math.min(size, half[k] * 0.9)
      // Panels of one wall meet edge to edge, so only half the mark has to stay clear.
      for (let k = 0; k < 3; k++)
        if (k !== axis) p[k] = clamp(p[k], middle[k] - half[k] + size * 0.6, middle[k] + half[k] - size * 0.6)
    }
    const pick = tile === marks.soft || tile === marks.scorch ? tile : tile + (rand() < 0.5 ? 0 : 1)
    const i = scars.add(time, {
      at: p,
      life: stay,
      shape: [size, pick, kind === 'wood' ? spread(0.12) : rand() * 6.28, 0],
      tint: core,
      alpha: kind === 'snow' ? 0.6 : 1,
      more: [normal, kind === 'metal' ? 1 : 0, 0, 0],
    })
    for (const list of doorMarks.values()) {
      const k = list.indexOf(i)
      if (k >= 0) list.splice(k, 1)
    }
    if (hit?.finish === 'door') doorMarks.set(hit.slot!, [...(doorMarks.get(hit.slot!) ?? []), i])
  }

  function burst(p: XYZ) {
    const at: V3 = [p.x, p.y, p.z]
    blast = calm ? 0.12 : 1
    u.uFlashAt.value.set(p.x, p.y + 0.1, p.z)
    sparks.add(time, {
      at,
      life: calm ? 0.3 : 0.13,
      shape: [calm ? 0.35 : 1.6, 1, 1, 0],
      tint: calm ? [0.9, 0.9, 0.95] : [26, 25, 23],
      alpha: 1,
    })
    for (let i = 0; i < n(calm ? 8 : 26); i++) {
      const a = rand() * 6.283,
        y = rand() * 0.9 + 0.05,
        s = 4 + rand() * 9
      sparks.add(time, {
        at,
        speed: [Math.cos(a) * s, y * s * 0.7, Math.sin(a) * s],
        life: 0.16 + rand() ** 2 * 0.55,
        shape: [0.003, 0, 4.2, 0.02],
        tint: [9, 7.6, 5.6],
        alpha: 1,
      })
    }
    // A ring runs out along the floor while the middle climbs.
    const ring = n(9)
    for (let i = 0; i < ring; i++) {
      const a = ((i + rand() * 0.6) / ring) * 6.283,
        s = 2.6 + rand() * 1.5
      const v: V3 = [Math.cos(a) * s, 0.35 + rand() * 0.5, Math.sin(a) * s],
        reach = room([p.x, Math.max(0.15, p.y), p.z], v, 1.6)
      const k = Math.min(1, reach / 1.1)
      puff(
        [p.x, p.y + 0.06, p.z],
        [v[0] * k, v[1], v[2] * k],
        0.2,
        2.3,
        1.7 + rand() * 1.3,
        [0.74, 0.74, 0.73],
        0.3,
        2.8,
        0.06,
      )
    }
    for (let i = 0; i < n(5); i++)
      puff(
        [p.x + spread(0.1), p.y + 0.15, p.z + spread(0.1)],
        [spread(0.5), 1.1 + rand() * 0.8, spread(0.5)],
        0.22,
        2.1,
        2.2 + rand() * 1.4,
        [0.8, 0.8, 0.79],
        0.26,
        1.9,
        0.12,
      )
    const under = nav.cast(p, { x: p.x, y: -0.2, z: p.z })
    const far = under.t * (p.y + 0.2)
    if (
      far < 0.7 &&
      (!under.block || under.block.y < 0) &&
      plan.byCell.has(String.fromCharCode(65 + Math.floor(p.x / bay)) + (Math.floor(p.z / bay) + 1))
    )
      scars.add(time, {
        at: [p.x, 0, p.z],
        life: stay,
        shape: [0.42, marks.scorch, rand() * 6.28, 0],
        tint: [0.12, 0.115, 0.11],
        alpha: 0.8,
        more: [2, 0, 0, 0],
      })
  }

  /** The player's own gun: a wisp at the muzzle and a case out to the right. */
  function shot(weapon: Equipment) {
    const aim = player.aim
    const reach = weapon === 'carbine' ? 0.86 : weapon === 'compact' ? 0.66 : 0.58
    const place = (x: number, y: number, z: number): V3 => {
      point.copy(eye).addScaledVector(right, x).addScaledVector(up, y).addScaledVector(ahead, z)
      return [point.x, point.y, point.z]
    }
    const muzzle = place(lerp(0.13, 0, aim), lerp(-0.13, -0.05, aim), reach)
    flare = calm ? 0.15 : 0.75
    u.uFlashAt.value.set(muzzle[0] + ahead.x * 0.2, muzzle[1] + ahead.y * 0.2, muzzle[2] + ahead.z * 0.2)
    // Thinner when aiming, and it leaves to the side, so the sight stays clear.
    const side = rand() < 0.5 ? -1 : 1
    const drift: V3 = [
      ahead.x * 1.5 + right.x * side * 0.35 + spread(0.1),
      0.25 + ahead.y * 1.5,
      ahead.z * 1.5 + right.z * side * 0.35 + spread(0.1),
    ]
    puff(muzzle, drift, 0.035, 4.2, 0.55 + rand() * 0.35, [0.62, 0.62, 0.64], lerp(0.09, 0.035, aim), 3.6, 0.22)
    const [wide, long] = cases[weapon]
    const port = place(lerp(0.15, 0.035, aim), lerp(-0.115, -0.045, aim), 0.33)
    const s = 1.7 + rand() * 0.7,
      rise = 1.15 + rand() * 0.6,
      kick = 0.15 + rand() * 0.55
    const v: V3 = [
      right.x * s - ahead.x * kick + player.dx * 0.6,
      rise,
      right.z * s - ahead.z * kick + player.dz * 0.6,
    ]
    spent.add(time, {
      at: port,
      speed: v,
      life: 26 + rand() * 12,
      shape: [wide, long, rand(), level.coverAt(player.x, player.z) === cover.roof ? 0.42 : 0.22],
      tint: brass,
      alpha: 1,
      more: [room(port, v, 3), 1, 26 + rand() * 22, 0],
    })
  }

  const placed = { key: '', spot: '' }
  /** Nearest beams first, cut into short boxes so things standing in them cover only what is behind. */
  function chooseBeams(limit: number) {
    const key = [
      Math.round(eye.x / 1.5),
      Math.round(eye.z / 1.5),
      Math.round(ahead.x * 3),
      Math.round(ahead.z * 3),
      limit,
      shafts.map((s) => (s.door < 0 ? '' : plan.doors[s.door].open.toFixed(2))).join(''),
    ].join()
    if (key === placed.key) return
    placed.key = key
    const near = shafts
      .map((s) => {
        const x = s.at.x + s.s.x * 0.45 - eye.x,
          z = s.at.z + s.s.z * 0.45 - eye.z,
          d = Math.hypot(x, z),
          reach = Math.hypot(s.s.x, s.s.z) * 0.6 + 3
        const open = s.door < 0 ? 1 : plan.doors[s.door].open
        return { s, open, d: d - reach, hidden: x * ahead.x + z * ahead.z < -reach }
      })
      .filter((b) => b.open > 0.03 && !b.hidden && b.d < 26)
      .sort((a, b) => a.d - b.d)
    let i = 0
    for (const { s, open, d } of near) {
      const parts = clamp(Math.round(s.s.length() / 2.6), 1, 5)
      if (i + parts > limit) break
      // A door lifts, so its light grows from the floor up.
      const v = s.v.y * open,
        y = s.at.y - s.v.y + v,
        flip = s.u.x * -s.s.z * v + s.u.z * s.s.x * v < 0 ? 1 : -1
      for (let k = 0; k < parts; k++, i++) {
        beamData.aAt.set([s.at.x, y, s.at.z, s.power * clamp((26 - d) / 8)], i * 4)
        beamData.aU.set([s.u.x * flip, 0, s.u.z * flip, s.soft], i * 4)
        beamData.aV.set([0, v, 0, 0], i * 4)
        beamData.aS.set([s.s.x, s.s.y, s.s.z, 0], i * 4)
        beamData.aRoom.set(s.room, i * 4)
        beamData.aCut.set([k / parts, (k + 1) / parts, 0, 0], i * 4)
      }
    }
    beams.instanceCount = i
    beamMesh.visible = i > 0
    if (i) for (const k in beamData) beams.attributes[k].needsUpdate = true
  }
  /** Bright specks live inside the nearest beams. They are only moved when the player has walked on. */
  function placeMotes(shown: number) {
    const spot = [Math.round(eye.x / 4), Math.round(eye.z / 4), shown].join()
    if (spot === placed.spot) return
    placed.spot = spot
    const near = shafts
      .filter((s) => s.door < 0 && raid.weather !== 'storm')
      .map((s) => ({ s, d: Math.hypot(s.at.x + s.s.x * 0.4 - eye.x, s.at.z + s.s.z * 0.4 - eye.z) }))
      .sort((a, b) => a.d - b.d)
      .slice(0, 4)
      .filter((b) => b.d < 15)
    for (let i = 0; i < most.beamMotes; i++) {
      const o = (tiers.high.motes + i) * 4
      moteHome.fill(-1, o, o + 4)
      if (!near.length || i >= shown) continue
      const { s } = near[i % near.length]
      const a = spread(0.92),
        b = spread(0.92),
        c = rand() ** 1.4 * 0.95
      const x = s.at.x + s.u.x * a + s.s.x * c,
        y = s.at.y + s.v.y * b + s.s.y * c,
        z = s.at.z + s.u.z * a + s.s.z * c
      if (y > 0.05 && x > s.room[0] && x < s.room[2] && z > s.room[1] && z < s.room[3])
        moteHome.set([x, y, z, s.power], o)
    }
    homes.needsUpdate = true
  }

  function event(e: RaidEvent) {
    if (e.kind === 'burst') return burst(e.point)
    if (e.kind !== 'fire') return
    if (e.source < 0 && (e.weapon === 'carbine' || e.weapon === 'compact' || e.weapon === 'sidearm')) {
      if (shots.length < 6) shots.push(e.weapon)
    } else {
      const l = Math.hypot(e.to.x - e.from.x, e.to.z - e.from.z) || 1,
        x = (e.to.x - e.from.x) / l,
        z = (e.to.z - e.from.z) / l
      puff(
        [e.from.x + x * 0.62, e.from.y, e.from.z + z * 0.62],
        [x * 1.4, 0.2, z * 1.4],
        0.045,
        3.4,
        0.7,
        [0.62, 0.62, 0.64],
        0.26,
        3.6,
        0.2,
      )
    }
    impact(e)
  }

  function update(
    delta: number,
    camera: T.PerspectiveCamera,
    sun: T.Vector3,
    quality: Quality,
    reduced: boolean,
  ) {
    const dt = Number.isFinite(delta) ? clamp(delta, 0, 0.1) : 0
    const tier = tiers[quality] ?? tiers.medium
    time += dt
    frames++
    amount = tier.parts
    calm = reduced
    u.uTime.value = time
    camera.updateWorldMatrix(true, false)
    const m = camera.matrixWorld.elements
    eye.setFromMatrixPosition(camera.matrixWorld)
    right.set(m[0], m[1], m[2]).normalize()
    up.set(m[4], m[5], m[6]).normalize()
    ahead.set(-m[8], -m[9], -m[10]).normalize()

    // Gusts change the slant slowly; the drift is summed so nothing jumps when they do.
    const gust = 0.75 + 0.25 * Math.sin(time * 0.37) + 0.2 * Math.sin(time * 0.91 + 1)
    const fall = u.uFall.value
    if (snowing) fall.set(-3.1 * gust, -1.5, 1.7 * gust)
    else if (leafy) fall.set(0.5 * gust, -0.75, -0.3 * gust)
    else if (raining) fall.set(-1.5 * gust, -9.2, 0.8 * gust)
    else fall.set(-0.35 * gust, 0, 0.2 * gust)
    u.uDrift.value.addScaledVector(fall, dt)
    const jump = old.distanceTo(eye)
    if (dt > 0 && jump < 1.5 && !reduced) {
      point.copy(eye).sub(old).divideScalar(dt).clampLength(0, 6)
      u.uMove.value.lerp(point, 1 - Math.exp(-dt * 12))
    } else u.uMove.value.set(0, 0, 0)
    old.copy(eye)
    // Most of the box lies in front of the eye, where it is seen.
    const lead = falling ? u.uBox.value.x * 0.27 : 2
    u.uCentre.value.set(eye.x + ahead.x * lead, eye.y + (falling ? 1.1 : 0), eye.z + ahead.z * lead)
    u.uCalm.value = reduced ? 0.5 : 1
    u.uTorch.value = player.torch ? 1 : 0
    u.uTorchAt.value.copy(eye)
    u.uTorchDir.value.copy(ahead)
    u.uSteps.value = tier.steps
    u.uMist.value = mist * (4 / tier.layers) * 0.85

    if (sun.lengthSq() > 0.5 && sun.distanceToSquared(lastSun) > 4e-5) {
      lastSun.copy(sun)
      u.uSunDir.value.copy(sun).normalize()
      shafts = findShafts(plan, u.uSunDir.value)
      placed.key = placed.spot = ''
    }
    chooseBeams(tier.beams)
    placeMotes(tier.beamMotes)

    if (falling)
      falling.instanceCount = leafy ? fallCount : eaveCount + Math.round(tier.rain * (reduced ? 0.6 : 1))
    moteGeometry.setDrawRange(most.motes - tier.motes, tier.motes + tier.beamMotes)
    if (splashes) splashes.instanceCount = tier.splash
    if (fog) fog.instanceCount = tiles * tier.layers

    for (const w of shots.splice(0)) shot(w)
    // Dust, rain and smoke catch the flash for a frame or two.
    flare *= Math.exp(-dt * 42)
    blast *= Math.exp(-dt * 15)
    const bright = blast * 34 + flare * 1.5
    u.uFlash.value.set(bright, bright * 0.93, bright * 0.8)
    if (bright < 0.01) u.uFlash.value.set(0, 0, 0)

    for (const [i, list] of doorMarks) {
      const d = plan.doors[i]
      if (!d.moving && d.open === 0) continue
      for (const k of list) scars.kill(k)
      doorMarks.delete(i)
    }

    const g = game.state.grenade
    can.mesh.visible = !!g || frames < 3
    if (g) {
      can.mesh.scale.setScalar(1)
      can.mesh.position.set(g.pos.x, Math.max(0.033, g.pos.y), g.pos.z)
      const speed = Math.hypot(g.vel.x, g.vel.y, g.vel.z)
      point.set(g.vel.z, 0.15 * speed, -g.vel.x).normalize()
      can.mesh.quaternion
        .premultiply(spin.setFromAxisAngle(point, dt * Math.min(16, 1.5 + speed * 1.7)))
        .normalize()
      trail -= dt
      if (trail <= 0 && dt > 0) {
        trail = 0.045
        puff(
          [g.pos.x, g.pos.y + 0.03, g.pos.z],
          [spread(0.12), 0.12, spread(0.12)],
          0.022,
          2.6,
          0.5,
          [0.7, 0.7, 0.7],
          0.16,
          4,
          0.12,
        )
      }
    } else can.mesh.scale.setScalar(1e-6)
    // Everything is drawn once at the start, empty, so the first shot never waits for a shader.
    for (const p of pools) p.mesh.visible = frames < 3 || p.busy(time)
  }
  let gone = false
  function dispose() {
    if (gone) return
    gone = true
    root.removeFromParent()
    for (const o of own) o.dispose()
    root.clear()
  }
  root.userData.pools = Object.fromEntries(pools.map((p) => [p.mesh.name.slice(4), p]))
  root.userData.level = level
  root.userData.shafts = () => shafts
  root.userData.time = () => time
  return { root, event, update, dispose }
}
export type Air = ReturnType<typeof makeAir>

/** A plain training canister: dark body, pale band, vented ends and a lever. */
function canister() {
  const parts: [T.BufferGeometry, number][] = [
    [new T.CylinderGeometry(0.0205, 0.0205, 0.086, 14), 0x23282a],
    [new T.CylinderGeometry(0.0212, 0.0212, 0.013, 14).translate(0, 0.014, 0), 0xb9c1bd],
    [new T.CylinderGeometry(0.0225, 0.0225, 0.012, 6).translate(0, 0.049, 0), 0x6d7376],
    [new T.CylinderGeometry(0.0225, 0.0225, 0.012, 6).translate(0, -0.049, 0), 0x6d7376],
    [new T.CylinderGeometry(0.009, 0.011, 0.022, 10).translate(0, 0.065, 0), 0x565b5d],
    [new T.BoxGeometry(0.011, 0.004, 0.024).translate(0, 0.077, 0.009), 0x8c9294],
    [new T.BoxGeometry(0.011, 0.072, 0.003).translate(0, 0.041, 0.0245), 0x8c9294],
  ]
  const p: number[] = [],
    q: number[] = [],
    c: number[] = [],
    tone = new T.Color()
  for (const [g, hex] of parts) {
    const flat = g.toNonIndexed()
    p.push(...flat.attributes.position.array)
    q.push(...flat.attributes.normal.array)
    tone.setHex(hex)
    for (let i = 0; i < flat.attributes.position.count; i++) c.push(tone.r, tone.g, tone.b)
    g.dispose()
    flat.dispose()
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  geometry.setAttribute('normal', new T.Float32BufferAttribute(q, 3))
  geometry.setAttribute('color', new T.Float32BufferAttribute(c, 3))
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.45 })
  const mesh = new T.Mesh(geometry, material)
  mesh.name = 'air canister'
  mesh.frustumCulled = false
  return {
    mesh,
    dispose() {
      geometry.dispose()
      material.dispose()
    },
  }
}
