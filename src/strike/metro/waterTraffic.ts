/** Small civilian ferries, pleasure craft and workboats going about their business on a city's water.
 * Scenery only: nothing here is a target, and no mission can see it.
 *
 * The one hook: put `{x, z, r?}` on `world.root.userData.rescueWater` while a rescue is under way and
 * delete it afterwards. No boat comes within `r` metres (150 if not given) of that point. */
import * as T from 'three'
import type { Context } from '../contract'
import { clamp, smooth } from '../util'
import { makeCraftModel, PAINTS, type CraftModel } from './harbourCraft'
import {
  CRAFT,
  makeChart,
  makeFleet,
  planFleet,
  type Bar,
  type Boat,
  type Keep,
  type Waters,
} from './harbourNav'
import type { Layout } from './plan'

/** What stands in the water: bridge decks and, from the built scenery, the jetties and moored boats. */
export function readWaters(plan: Layout, scenery?: T.Object3D): Waters {
  const bars: Bar[] = plan.bridges.map((b) => ({ ax: b.ax, az: b.az, bx: b.bx, bz: b.bz, r: b.half + 6 }))
  const m = new T.Matrix4()
  scenery?.traverse((o) => {
    if (!(o instanceof T.InstancedMesh) || (o.name !== 'jetties' && o.name !== 'boats')) return
    for (let i = 0; i < o.count; i++) {
      o.getMatrixAt(i, m)
      const e = m.elements,
        x = e[12],
        z = e[14],
        // a jetty is one metre long before it is stretched along its own z
        hx = o.name === 'jetties' ? e[8] / 2 : 0,
        hz = o.name === 'jetties' ? e[10] / 2 : 0
      bars.push({ ax: x - hx, az: z - hz, bx: x + hx, bz: z + hz, r: o.name === 'jetties' ? 10 : 5 })
    }
  })
  return {
    extent: plan.extent,
    grid: plan.grid,
    urban: plan.grid.urban,
    water: plan.water,
    bars,
    sights: [plan.places.pier, plan.places.terminal],
  }
}

/** The height of the swell. The same picture, sizes and speeds as sea.ts draws with. */
function readSwell(image: HTMLImageElement) {
  const cv = document.createElement('canvas'),
    w = (cv.width = image.naturalWidth),
    h = (cv.height = image.naturalHeight),
    pen = cv.getContext('2d', { willReadFrequently: true })!
  pen.drawImage(image, 0, 0)
  const rgba = pen.getImageData(0, 0, w, h).data,
    blue = new Uint8Array(w * h)
  for (let i = 0; i < blue.length; i++) blue[i] = rgba[i * 4 + 2]
  const read = (u: number, v: number) => {
    const x = (u - Math.floor(u)) * w - 0.5,
      y = (1 - v + Math.floor(v)) * h - 0.5,
      i = Math.floor(x),
      j = Math.floor(y),
      a = x - i,
      b = y - j,
      i0 = (i + w) % w,
      i1 = (i + 1) % w,
      j0 = ((j + h) % h) * w,
      j1 = ((j + 1) % h) * w
    return (
      ((1 - b) * ((1 - a) * blue[j0 + i0] + a * blue[j0 + i1]) +
        b * ((1 - a) * blue[j1 + i0] + a * blue[j1 + i1])) /
        255 -
      0.5
    )
  }
  return (x: number, z: number, t: number) =>
    2.3 * read((x + t * 3.1) / 330, (z - t * 4.2) / 330) +
    0.95 * read((x - t * 2.4) / 92, (z - t * 1.8) / 92) +
    0.3 * read((x + t * 1.2) / 31, (z + t * 0.9) / 31)
}

function craftMaterial(lamps: { value: number }) {
  const material = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05 })
  material.customProgramCacheKey = () => 'strike-harbour-craft'
  material.onBeforeCompile = (s) => {
    s.uniforms.lamps = lamps
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec3 mark;varying vec3 vMark;varying vec3 vBoat;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvMark=mark;vBoat=position;')
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nuniform float lamps;varying vec3 vMark;varying vec3 vBoat;',
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(roughness,.08,vMark.z);')
      // Lit windows after dark. Less than nothing is sailcloth, which lets some daylight through.
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
// some cabins are dark, so a saloon reads as windows and not as one panel
float pane=floor(vBoat.z/1.35)*91.7+floor(vBoat.y/1.2)*37.3+sign(vBoat.x)*13.1;
float shine=.3+.7*step(.3,fract(sin(pane)*437.585));
totalEmissiveRadiance+=vMark.x>0.?vec3(1.,.64,.28)*vMark.x*shine*lamps*.7:-vMark.x*diffuseColor.rgb*(1.-lamps*.85);`,
      )
      // Heat for the infrared camera travels as a negative alpha.
      .replace(
        '#include <dithering_fragment>',
        '#include <dithering_fragment>\nif(vMark.y>0.)gl_FragColor.a=-vMark.y;',
      )
  }
  return material
}

const SAMPLES = 24,
  /** seconds between the remembered places of a stern */
  EVERY = 0.6,
  STRIPS = 3,
  PER_BOAT = SAMPLES * STRIPS * 3
type Trail = { x: number; z: number; heading: number; speed: number; at: number }

/** All the wakes in one mesh: two thin arms of the V and the churned water astern. */
function makeWakes(boats: number) {
  const position = new Float32Array(boats * PER_BOAT * 3),
    colour = new Float32Array(boats * PER_BOAT * 4),
    normal = new Float32Array(boats * PER_BOAT * 3),
    index: number[] = []
  for (let i = 1; i < normal.length; i += 3) normal[i] = 1
  for (let b = 0; b < boats; b++)
    for (let s = 0; s < STRIPS; s++)
      for (let i = 0; i + 1 < SAMPLES; i++) {
        const p = b * PER_BOAT + (s * SAMPLES + i) * 3,
          q = p + 3
        // wound to face the sky, or the sun would light them from underneath
        for (const k of [0, 1]) index.push(p + k, q + k, q + k + 1, p + k, q + k + 1, p + k + 1)
      }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(position, 3).setUsage(T.DynamicDrawUsage))
  geometry.setAttribute('color', new T.BufferAttribute(colour, 4).setUsage(T.DynamicDrawUsage))
  geometry.setAttribute('normal', new T.BufferAttribute(normal, 3))
  geometry.setIndex(index)
  const seconds = { value: 0 }
  const material = new T.MeshLambertMaterial({
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  })
  material.customProgramCacheKey = () => 'strike-harbour-wake'
  material.onBeforeCompile = (s) => {
    s.uniforms.seconds = seconds
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFoam;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFoam=position.xz;')
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\nuniform float seconds;varying vec2 vFoam;
float fh(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float fn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(fh(i),fh(i+vec2(1,0)),f.x),mix(fh(i+vec2(0,1)),fh(i+vec2(1)),f.x),f.y);}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
{float n=fn(vFoam*1.35+vec2(seconds*.5,-seconds*.35))*.65+fn(vFoam*3.9-seconds*.8)*.35;diffuseColor.a*=.45+.85*smoothstep(.25,.75,n);}`,
      )
  }
  const mesh = new T.Mesh(geometry, material)
  mesh.name = 'harbour wakes'
  mesh.frustumCulled = false
  mesh.renderOrder = 1
  return { mesh, position, colour, seconds, perBoat: (SAMPLES - 1) * STRIPS * 12 }
}

/** Navigation lights: points that never shrink below a couple of pixels. */
function makeLights(count: number) {
  const position = new Float32Array(count * 3),
    colour = new Float32Array(count * 3)
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.BufferAttribute(position, 3).setUsage(T.DynamicDrawUsage))
  geometry.setAttribute('color', new T.BufferAttribute(colour, 3).setUsage(T.DynamicDrawUsage))
  const uniforms = { power: { value: 0 }, height: { value: 900 } }
  const material = new T.ShaderMaterial({
    uniforms,
    vertexShader: `attribute vec3 color;uniform float height;varying vec3 vColor;
void main(){vec4 mv=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*mv;
gl_PointSize=clamp(height*projectionMatrix[1][1]*.3/-mv.z,3.2,10.);vColor=color*exp(mv.z*.00035);}`,
    fragmentShader: `uniform float power;varying vec3 vColor;
void main(){float a=smoothstep(1.,.2,length(gl_PointCoord-.5)*2.);if(a<.01)discard;gl_FragColor=vec4(vColor*power,a);}`,
    transparent: true,
    depthWrite: false,
    // Adds light, and leaves alone the alpha the thermal camera reads.
    blending: T.CustomBlending,
    blendSrc: T.SrcAlphaFactor,
    blendDst: T.OneFactor,
    blendSrcAlpha: T.ZeroFactor,
    blendDstAlpha: T.OneFactor,
  })
  const points = new T.Points(geometry, material)
  points.name = 'harbour lights'
  points.frustumCulled = false
  points.renderOrder = 2
  return { points, position, colour, uniforms }
}

const GLOW = { port: [11, 0.3, 0.1], starboard: [0.1, 8, 2.6], white: [6, 5.5, 4.6] } as const

export function makeWaterTraffic(ctx: Context, plan: Layout, scenery?: T.Object3D, shore?: T.Texture) {
  const root = new T.Group()
  root.name = 'harbour traffic'
  // A dry city costs one look at its grid and nothing after.
  const waters = plan.grid.d.some((v) => v < -16) ? readWaters(plan, scenery) : null,
    chart = waters && makeChart(waters)
  const routes = chart ? planFleet(waters!, chart, plan.spec.seed + 9001) : []
  if (!routes.length) return { root, boats: [] as Boat[], rescueClear: () => true, update() {}, dispose() {} }

  const fleet = makeFleet(routes, plan.spec.seed)
  const lamps = { value: 0 },
    material = craftMaterial(lamps)
  const models = new Map<string, CraftModel>()
  const model = (boat: Boat, paint: string, detail: boolean, tack = 1) => {
    const key = `${boat.kind} ${paint} ${detail} ${tack}`
    let m = models.get(key)
    if (!m) models.set(key, (m = makeCraftModel(boat.kind, paint, detail, tack)))
    return m
  }
  const painted = new Map<string, number>()
  const craft = fleet.boats.map((boat) => {
    const nth = painted.get(boat.kind) ?? 0,
      paint = PAINTS[boat.kind][(nth + (plan.spec.seed % 3)) % PAINTS[boat.kind].length]
    painted.set(boat.kind, nth + 1)
    const simple = model(boat, paint, false)
    const mesh = new T.Mesh(simple.geometry, material)
    mesh.name = 'harbour ' + boat.kind
    mesh.receiveShadow = true
    mesh.rotation.order = 'YXZ'
    mesh.visible = false
    root.add(mesh)
    return { boat, paint, mesh, lamps: simple.lamps, trail: [] as Trail[], tack: 1 }
  })
  const wakes = makeWakes(craft.length),
    lights = makeLights(craft.length * 4)
  root.add(wakes.mesh, lights.points)

  // ---- the water under them
  let swell: ReturnType<typeof readSwell> | null | undefined
  const bed = shore?.image as { data: Uint8Array; width: number; height: number } | undefined
  const eyeAt = new T.Vector2()
  let wind = 0.5,
    seconds = 0
  function surface(x: number, z: number) {
    if (!swell) return -0.4
    let deep = 1
    if (bed) {
      const i = Math.floor((x / plan.extent + 0.5) * bed.width),
        j = Math.floor((z / plan.extent + 0.5) * bed.height)
      if (i >= 0 && j >= 0 && i < bed.width && j < bed.height)
        deep = smooth(0.02, 0.4, bed.data[(j * bed.width + i) * 4] / 255)
    }
    // the sea flattens with distance from the camera, so must whatever rides on it
    const far = 1 - smooth(300, 1800, Math.hypot(x - eyeAt.x, z - eyeAt.y))
    return far * deep > 0.001 ? -0.4 + wind * deep * far * swell(x, z, seconds) : -0.4
  }

  const breeze = (plan.spec.seed % 628) / 100
  const at = new T.Vector3()
  const size = new T.Vector2()
  function pose(c: (typeof craft)[number]) {
    const { boat, mesh } = c,
      spec = CRAFT[boat.kind],
      fx = Math.sin(boat.heading),
      fz = -Math.cos(boat.heading),
      a = spec.length * 0.38,
      w = spec.beam * 0.5
    const mid = surface(boat.x, boat.z),
      bow = surface(boat.x + fx * a, boat.z + fz * a),
      aft = surface(boat.x - fx * a, boat.z - fz * a),
      port = surface(boat.x + fz * w, boat.z - fx * w),
      starboard = surface(boat.x - fz * w, boat.z + fx * w)
    // A long, heavy hull bridges the short waves.
    const give = boat.kind === 'ferry' ? 0.55 : boat.kind === 'tug' ? 0.8 : 1
    const y = (mid * 2 + bow + aft + port + starboard) / 6 + Math.sin(seconds * 1.6 + boat.phase) * 0.025 * give
    let roll =
      Math.atan2(starboard - port, w * 2) * give + Math.sin(seconds * 1.15 + boat.phase * 2) * 0.012 * give
    // Turning to starboard, a slow hull leans out to port and a planing one leans in.
    roll += boat.turning * boat.speed * (boat.kind === 'cruiser' ? -0.05 : 0.018)
    // Under sail she heels away from the wind.
    if (boat.kind === 'yacht') roll -= Math.sin(breeze - boat.heading) * 0.17
    const pitch =
      Math.atan2(bow - aft, a * 2) * give + (boat.kind === 'cruiser' ? smooth(3, 8, boat.speed) * 0.035 : 0)
    mesh.position.set(boat.x, y, boat.z)
    mesh.rotation.set(pitch, -boat.heading, roll)
    mesh.updateMatrix()
  }

  /** Notes where her stern is. Kept up out of sight too, so the wake is already there on arrival. */
  function track({ boat, trail }: (typeof craft)[number]) {
    const aft = CRAFT[boat.kind].length * 0.47,
      now: Trail = {
        x: boat.x - Math.sin(boat.heading) * aft,
        z: boat.z + Math.cos(boat.heading) * aft,
        heading: boat.heading,
        speed: boat.speed,
        at: seconds,
      }
    if (!trail.length || seconds - trail[0].at >= EVERY) {
      trail.unshift({ ...now })
      if (trail.length > SAMPLES - 1) trail.pop()
    }
    return now
  }

  function drawWake(c: (typeof craft)[number], now: Trail, slot: number, long: number) {
    const { boat, trail } = c,
      spec = CRAFT[boat.kind]
    for (let i = 0; i < SAMPLES; i++) {
      const p = i ? trail[Math.min(i - 1, trail.length - 1)] : now,
        age = seconds - p.at,
        way = clamp((p.speed - 0.5) / 4.5),
        fx = Math.sin(p.heading),
        fz = -Math.cos(p.heading),
        // rightward
        rx = -fz,
        rz = fx
      const last = i >= Math.min(trail.length, SAMPLES - 1) ? 0 : 1
      for (let s = 0; s < STRIPS; s++) {
        const arm = s - 1
        // The arms leave the bow and spread; the wash leaves the stern and widens.
        const lead = arm ? spec.length * 0.86 : 0,
          off = arm * Math.min(13, spec.beam * 0.3 + age * p.speed * 0.27),
          half = arm ? Math.min(2.6, 0.35 + age * 0.25) : Math.min(4, spec.beam * 0.34 + age * 0.22),
          fade = arm
            ? 0.23 * Math.max(0, 1 - age / long) ** 1.5 * clamp(age * 1.5)
            : 0.46 * Math.max(0, 1 - age / (long * 0.65)) ** 2,
          alpha = fade * way * last,
          // one look at the swell for the whole width: the strip is far narrower than the shortest wave
          level = surface(p.x + fx * lead + rx * off, p.z + fz * lead + rz * off) + (arm ? 0.12 : 0.14)
        for (let k = 0; k < 3; k++) {
          const v = slot * PER_BOAT + (s * SAMPLES + i) * 3 + k,
            x = p.x + fx * lead + rx * (off + (k - 1) * half),
            z = p.z + fz * lead + rz * (off + (k - 1) * half)
          wakes.position[v * 3] = x
          wakes.position[v * 3 + 1] = level
          wakes.position[v * 3 + 2] = z
          wakes.colour[v * 4] = 0.72
          wakes.colour[v * 4 + 1] = 0.79
          wakes.colour[v * 4 + 2] = 0.8
          wakes.colour[v * 4 + 3] = k === 1 ? alpha : 0
        }
      }
    }
  }

  let eyeKnown = false
  const eyeWas = new T.Vector3()
  const unseen = (b: Boat) => eyeKnown && Math.hypot(b.x - eyeWas.x, eyeWas.y, b.z - eyeWas.z) > 650
  let gone = false
  function update(dt: number, time: number, eye: T.Vector3, spare = false, rescue?: Keep | null) {
    if (gone) return
    seconds = time
    eyeWas.copy(eye)
    eyeKnown = true
    eyeAt.set(Math.round(eye.x / 4) * 4, Math.round(eye.z / 4) * 4)
    wind = (ctx.sky.state.preset?.wind ?? 1) * 0.5
    fleet.update(dt, rescue, unseen)
    const lit = ctx.sky.state.lamps.value
    lamps.value = smooth(0.2, 0.9, lit)
    lights.uniforms.power.value = smooth(0.15, 0.7, lit)
    if (swell === undefined) {
      const image = ctx.assets.spectrum?.image as HTMLImageElement | undefined
      swell = typeof document !== 'undefined' && image?.naturalWidth ? readSwell(image) : null
    }
    let wake = 0,
      lamp = 0
    craft.forEach((c, i) => {
      const { boat, mesh } = c
      const far = Math.hypot(boat.x - eye.x, eye.y, boat.z - eye.z)
      // Low quality keeps half the fleet, in the plain model.
      mesh.visible = !boat.away && far < (spare ? 1600 : 3200) && (!spare || i < 6)
      // Stood down for a rescue, she leaves nothing behind.
      if (boat.away) c.trail.length = 0
      const stern = boat.away ? null : track(c)
      if (!mesh.visible || !stern) return
      const near = !spare && far < 340
      // The sails cross over only once the wind is well on the other side.
      if (boat.kind === 'yacht') {
        const across = Math.sin(breeze - boat.heading)
        if (Math.abs(across) > 0.2) c.tack = Math.sign(across)
      }
      const m = model(boat, c.paint, near, c.tack)
      if (mesh.geometry !== m.geometry) {
        mesh.geometry = m.geometry
        c.lamps = m.lamps
      }
      mesh.castShadow = near
      pose(c)
      if (far < (spare ? 700 : 1800)) drawWake(c, stern, wake++, spare ? 8 : 13)
      if (lights.uniforms.power.value > 0.01)
        for (const l of c.lamps) {
          at.fromArray(l.at).applyMatrix4(mesh.matrix)
          at.toArray(lights.position, lamp * 3)
          lights.colour.set(GLOW[l.colour], lamp * 3)
          lamp++
        }
    })
    wakes.seconds.value = seconds
    wakes.mesh.visible = wake > 0
    wakes.mesh.geometry.setDrawRange(0, wake * wakes.perBoat)
    lights.points.visible = lamp > 0
    lights.points.geometry.setDrawRange(0, lamp)
    ctx.renderer.getDrawingBufferSize?.(size)
    if (size.y) lights.uniforms.height.value = size.y
    for (const o of [wakes.mesh, lights.points])
      for (const key of ['position', 'color']) {
        const a = o.geometry.getAttribute(key) as T.BufferAttribute
        a.needsUpdate = true
      }
  }

  return {
    root,
    boats: fleet.boats,
    rescueClear: fleet.rescueClear,
    update,
    dispose() {
      if (gone) return
      gone = true
      for (const m of models.values()) m.geometry.dispose()
      models.clear()
      material.dispose()
      for (const o of [wakes.mesh, lights.points]) {
        o.geometry.dispose()
        ;(o.material as T.Material).dispose()
      }
      root.removeFromParent()
      root.clear()
    },
  }
}
