/** A second camera rides just behind the last safe vehicle, or the rescue quad. It gets a new picture with
 * every frame of the main view, so it draws only what a small picture can show, and reuses the main view's shadows. */
import * as T from 'three'
import type { Target } from '../contract'
import type { MetroCity } from '../metro/atlas'
import type { Stage } from '../stage'
import { angle } from '../util'

type Subject = Pick<Target, 'position' | 'half' | 'heading' | 'kind'>

/** A critically damped pull of `at` towards `goal`, exact for any frame time. Returns the new value and speed. */
function settle(at: number, speed: number, goal: number, rate: number, dt: number): [number, number] {
  const off = at - goal,
    pull = speed + rate * off,
    fade = Math.exp(-rate * dt)
  return [goal + (off + pull * dt) * fade, (speed - rate * pull * dt) * fade]
}

/**
 * Where the escort camera stands. It rides with the vehicle, so speed never leaves it behind; only its
 * bearing and the length of its boom are smoothed. It draws the boom in early, before a wall arrives.
 */
export function makeEscortRig(surface: (x: number, z: number) => number) {
  const position = new T.Vector3(),
    focus = new T.Vector3()
  const probe = new T.Vector3(),
    ahead = new T.Vector3(),
    velocity = new T.Vector3(),
    before = new T.Vector3(),
    carry = new T.Vector3(),
    carryFocus = new T.Vector3()
  let last: Subject | null = null,
    heading = 0,
    bearing = 0,
    turning = 0,
    ratio = 1,
    wanted = 1,
    reeling = 0,
    since = 0
  const shortest = 0.24
  let back = 0,
    height = 0,
    side = 0
  /** The boom's end at a share `a` of its full length, from a vehicle at `from`. */
  function end(from: T.Vector3, a: number, out: T.Vector3, across = 0) {
    const s = Math.sin(heading),
      c = Math.cos(heading),
      aside = side * a + across
    // Forward is (s, -c) and right is (c, s).
    return out.set(from.x - s * back * a + c * aside, from.y + height * a, from.z + c * back * a + s * aside)
  }
  const blocked = (from: T.Vector3, a: number) =>
    [-0.7, 0, 0.7].some((across) => {
      const at = end(from, a, probe, across)
      return surface(at.x, at.z) > at.y - 0.25
    })
  /** The share of the boom that is free, found closely so that it changes smoothly as the vehicle moves. */
  function reach(from: T.Vector3) {
    let clear = 0
    for (let step = 1; step <= 12; step++) {
      let hit = step / 12
      if (!blocked(from, hit)) {
        clear = hit
        continue
      }
      for (let i = 0; i < 5; i++) {
        const mid = (clear + hit) / 2
        if (blocked(from, mid)) hit = mid
        else clear = mid
      }
      return Math.max(shortest, clear - 0.06)
    }
    return 1
  }
  function update(subject: Subject, dt: number, reset = false) {
    const air = subject.kind === 'drone'
    const point = subject.position
    back = air ? 6 : subject.half.z + 9
    height = air ? 1.9 : 4.2
    side = air ? 1 : 2
    const changed = !reset && last !== null && subject !== last
    if (changed) (carry.copy(position), carryFocus.copy(focus))
    const fresh = reset || subject !== last
    if (fresh) {
      heading = bearing = subject.heading
      velocity.set(0, 0, 0)
      turning = reeling = 0
      ratio = wanted = reach(point)
    } else if (dt > 0) {
      probe.subVectors(point, before).divideScalar(dt)
      velocity.lerp(probe, 1 - Math.exp(-dt * 6))
      // The goal is kept unwrapped, so a turn past south does not go the long way round.
      bearing += angle(subject.heading - bearing)
      ;[heading, turning] = settle(heading, turning, bearing, 10, dt)
      let goal = reach(point)
      for (const t of [0.35, 0.7, 1.05])
        goal = Math.min(goal, reach(ahead.copy(point).addScaledVector(velocity, t)))
      // Eased twice over, so that the boom starts moving softly and not with a knock.
      wanted += (goal - wanted) * (1 - Math.exp(-dt * (goal < wanted ? 8 : 3)))
      ;[ratio, reeling] = settle(ratio, reeling, wanted, wanted < ratio ? 6 : 3, dt)
    }
    before.copy(point)
    last = subject
    // Never inside a wall, however suddenly one appears.
    while (ratio > shortest && blocked(point, ratio))
      ((ratio = Math.max(shortest, ratio - 0.04)), (reeling = 0))
    end(point, ratio, position)
    position.y = Math.max(point.y + height, surface(position.x, position.z) + 1.5)
    const look = air ? 1 : 2 + 3 * ratio
    focus.set(point.x + Math.sin(heading) * look, point.y, point.z - Math.cos(heading) * look)
    // Another vehicle takes over: move across to it if it is near, and cut if it is not.
    if (changed) {
      since = 0
      carry.sub(position)
      carryFocus.sub(focus)
      if (carry.length() > 40) (carry.set(0, 0, 0), carryFocus.set(0, 0, 0))
    } else if (reset) (carry.set(0, 0, 0), carryFocus.set(0, 0, 0))
    else since += dt
    const rest = (1 + 5 * since) * Math.exp(-5 * since)
    probe.copy(position).addScaledVector(carry, rest)
    if (surface(probe.x, probe.z) > probe.y - 0.25) (carry.set(0, 0, 0), carryFocus.set(0, 0, 0))
    else position.copy(probe)
    focus.addScaledVector(carryFocus, rest)
  }
  return { position, focus, update }
}

/** Where a mesh lies in the world. The city has let go of its corners by now, but kept the bounds. */
function extent(o: T.Mesh) {
  const box = o instanceof T.InstancedMesh ? o : o.geometry
  if (!box.boundingBox) box.computeBoundingBox()
  return new T.Box3().copy(box.boundingBox!).applyMatrix4(o.matrixWorld)
}

/** How far from the camera small things are still worth drawing in a picture this size, in metres. */
function range(name: string) {
  if (name === 'trees') return 170
  if (name.endsWith(' detail')) return 120
  if (name === 'parked') return 190
  return /^(lamps|lampHeads|lampGlow|fences|bins|stalls|seats|benches|planters|boats|jetties|sheds)$/.test(name)
    ? 140
    : 0
}

/** Far enough for the road ahead; the haze closes before it. */
const FAR = 430

/** Culling for actors shared between the two views. Allow for a turn between successive frames. */
export function makeEscortView(camera: T.PerspectiveCamera) {
  const frustum = new T.Frustum()
  const projection = new T.Matrix4()
  const sphere = new T.Sphere()
  function update() {
    camera.updateMatrixWorld()
    frustum.setFromProjectionMatrix(
      projection.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse),
    )
  }
  function visible(x: number, y: number, z: number, radius: number) {
    sphere.center.set(x, y, z)
    if (sphere.center.distanceToSquared(camera.position) > (190 + radius) ** 2) return false
    sphere.radius = radius + 8
    return frustum.intersectsSphere(sphere)
  }
  return { update, visible }
}

export function makeEscortCamera(stage: Stage<MetroCity>, left: Element) {
  const { renderer, input, post } = stage.tools
  const glass = document.createElement('div')
  glass.className = 'mr-monitor'
  const tag = document.createElement('span'),
    caption = document.createElement('span')
  tag.textContent = 'F'
  glass.append(caption, tag)
  glass.hidden = true
  left.append(glass)
  const size = new T.Vector2()
  const camera = new T.PerspectiveCamera(48, 16 / 9, 0.35, FAR)
  const view = makeEscortView(camera)
  const rig = makeEscortRig(stage.surface)
  const quad = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const screen = new T.Scene()
  const source = new T.WebGLRenderTarget(512, 288, { type: T.HalfFloatType, depthBuffer: true })
  const material = new T.ShaderMaterial({
    uniforms: { pic: { value: source.texture }, gain: { value: 1 } },
    vertexShader: 'varying vec2 v;void main(){v=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader: `varying vec2 v;uniform sampler2D pic;uniform float gain;
   void main(){
     vec3 x=texture2D(pic,v).rgb*gain;
     vec3 a=clamp((x*(1.73*x+.17))/(x*(1.55*x+.63)+.23),0.,1.);
     a=mix(vec3(dot(a,vec3(.21,.71,.08))),a,.79);
     a*=1.-.58*dot(v-.5,v-.5);
     gl_FragColor=vec4(pow(max(a,vec3(.0001)),vec3(.45455)),1.);
   }`,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  })
  const plane = new T.Mesh(new T.PlaneGeometry(2, 2), material)
  plane.frustumCulled = false
  screen.add(plane)
  const previousViewport = new T.Vector4()
  // The panel above grows and shrinks with its objectives. Read the place only when something has changed,
  // while the layout is already settled.
  let area: DOMRect | null = null
  const resize = new ResizeObserver(() => void (area = glass.getBoundingClientRect()))
  resize.observe(left)
  resize.observe(glass)
  const moved = () => void (area = null)
  addEventListener('resize', moved)
  let shown = true,
    last: Target | null = null

  // ---- what the small picture leaves out, looked up once
  const small: { o: T.Object3D; box: T.Box3; limit: number }[] = []
  /** Other traffic, and the lettering on the cars ahead, which is too small to read from any way off. */
  const moving: { o: T.Object3D; limit: number }[] = []
  const at = new T.Vector3()
  /** Meshes that learn the lens of whoever draws them; the main view must not learn this one. */
  const hooked: { o: T.Object3D; main: T.Object3D['onBeforeRender']; rear: T.Object3D['onBeforeRender'] }[] = []
  const plain = T.Object3D.prototype.onBeforeRender
  // All the tiles, the crowd, the convoy and the traffic exist at launch. Missiles and effects
  // come and go frequently and don't change any of these lists.
  let measured = false
  const lens = { getDrawingBufferSize: (v: T.Vector2) => v.set(source.width, source.height) }
  function survey() {
    measured = true
    stage.scene.traverse((o) => {
      if (Object.hasOwn(o, 'onBeforeRender')) {
        const main = o.onBeforeRender
        const rear: T.Object3D['onBeforeRender'] = o.name.startsWith('tile')
          ? (_, ...rest) => main.call(o, lens as unknown as T.WebGLRenderer, ...rest)
          : plain
        hooked.push({ o, main, rear })
      }
      if (o.name === 'livery') moving.push({ o, limit: 22 })
      else if (o.name.startsWith('traffic-') && o.parent === stage.scene) moving.push({ o, limit: 130 })
      const limit = o instanceof T.Mesh ? range(o.name) : 0
      if (!limit) return
      small.push({ o, box: extent(o as T.Mesh), limit })
    })
  }
  const hidden: T.Object3D[] = []
  function record() {
    const auto = renderer.shadowMap.autoUpdate
    const fog = stage.scene.fog as T.FogExp2
    const density = fog.density
    const map = renderer.toneMapping
    const clear = renderer.autoClear
    const target = renderer.getRenderTarget()
    const matrices = stage.scene.matrixWorldAutoUpdate
    if (!measured) survey()
    for (const h of hooked) h.o.onBeforeRender = h.rear
    hidden.length = 0
    for (const s of small)
      if (s.o.visible && s.box.distanceToPoint(camera.position) > s.limit) {
        s.o.visible = false
        hidden.push(s.o)
      }
    // These move, so they are judged by where they are now.
    for (const m of moving)
      if (m.o.visible && at.setFromMatrixPosition(m.o.matrixWorld).distanceTo(camera.position) > m.limit) {
        m.o.visible = false
        hidden.push(m.o)
      }
    try {
      // Thick enough to swallow the short far edge.
      fog.density = Math.max(density, stage.sky.state.name === 'storm' ? 0.0048 : 0.0042)
      renderer.shadowMap.autoUpdate = false
      renderer.toneMapping = T.NoToneMapping
      // Everything has just been placed for the main picture.
      stage.scene.matrixWorldAutoUpdate = false
      renderer.setRenderTarget(source)
      renderer.autoClear = true
      renderer.render(stage.scene, camera)
      material.uniforms.gain.value =
        stage.sky.state.preset.exposure * (stage.sky.state.name === 'night' ? 2.05 : 1.02)
    } finally {
      renderer.setRenderTarget(target)
      renderer.shadowMap.autoUpdate = auto
      renderer.toneMapping = map
      renderer.autoClear = clear
      stage.scene.matrixWorldAutoUpdate = matrices
      fog.density = density
      for (const o of hidden) o.visible = true
      for (const h of hooked) h.o.onBeforeRender = h.main
    }
  }
  function hide() {
    glass.hidden = true
    last = null
    stage.state.escortVisible = null
  }
  function draw(dt: number, subject?: Target, load?: T.Vector3, sea = false) {
    if (input.hit('KeyF')) shown = !shown
    if (!subject || !shown || innerWidth < 820 || innerHeight < 555) {
      hide()
      return
    }
    // Shown again after a break, the camera starts in place; a change of vehicle it travels.
    const reset = last === null
    const fresh = last !== subject
    if (fresh) {
      glass.hidden = false
      caption.textContent = sea
        ? 'Rescue camera'
        : load
          ? 'Winch camera'
          : subject.kind === 'drone'
            ? 'Air escort'
            : 'Convoy rear'
      area = null
    }
    last = subject
    area ??= glass.getBoundingClientRect()
    if (!area.width || !area.height) {
      hide()
      return
    }
    if (load && sea) {
      // A stabilised gimbal under the lifter, following the parcel during descent.
      const p = subject.position
      // Stay below the skids. On long approaches the camera looks out toward
      // the horizon, while the north-up frame stays level during the drop.
      camera.position.set(p.x, p.y - 1.45, p.z + 0.06)
      camera.up.set(0, 0, -1)
      camera.lookAt(load.x, Math.min(load.y, p.y - 4.6), load.z)
    } else if (load) {
      camera.up.set(0, 1, 0)
      // A boom mounted outboard looks past the rotor arms, along the cable to the crate.
      const p = subject.position
      camera.position.set(p.x + 3.5, p.y + 0.65, p.z + 3.8)
      camera.lookAt(load.x, load.y - 0.38, load.z)
    } else {
      camera.up.set(0, 1, 0)
      rig.update(subject, dt, reset)
      camera.position.copy(rig.position)
      camera.lookAt(rig.focus)
    }
    view.update()
    stage.state.escortVisible = view.visible
    const low = post.quality === 'low'
    const width = low ? 384 : 512
    const resized = source.width !== width
    if (resized) source.setSize(width, (width * 9) / 16)
    // On Low the new pictures take turns with the shadows, which the game redraws every second frame.
    if (!low || fresh || resized || !renderer.shadowMap.autoUpdate) record()
    renderer.getDrawingBufferSize(size)
    const x = size.x / innerWidth,
      y = size.y / innerHeight
    const clear = renderer.autoClear
    renderer.getViewport(previousViewport)
    renderer.autoClear = false
    renderer.setViewport(
      Math.round(area.left * x),
      Math.round((innerHeight - area.bottom) * y),
      Math.round(area.width * x),
      Math.round(area.height * y),
    )
    renderer.render(screen, quad)
    renderer.autoClear = clear
    renderer.setViewport(previousViewport)
    return camera
  }
  return {
    draw,
    hide,
    dispose() {
      hide()
      resize.disconnect()
      removeEventListener('resize', moved)
      glass.remove()
      source.dispose()
      material.dispose()
      plane.geometry.dispose()
    },
  }
}
