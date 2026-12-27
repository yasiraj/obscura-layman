/**
 * First-person picture: scene light in, finished film out.
 *
 * scene (HDR, depth) → contact shade → near blur when aiming → glow → colour → edges → canvas
 *
 * No lens distortion and nothing drawn over the centre, so sights and on-screen markers stay true.
 */
import * as T from 'three'
import * as glsl from './lens/glsl'

export type LensFrame = {
  time: number
  dt: number
  quality: 'low' | 'medium' | 'high'
  /** Size of the scene against the canvas, .55 to 1. Rounded to steps of .05, so small changes cost nothing. */
  scale: number
  /** 1 shows a surface of .18 as middle grey. */
  exposure: number
  /** Night vision worn. */
  night: boolean
  rain: number
  injury: number
  flash: number
  aim: number
  sprint: number
  /** Metres to what the player looks at. */
  focus: number
  reduced: boolean
}

const tiers = {
  low: { samples: 0, rays: [0, 0], taps: 0, glow: 180 },
  medium: { samples: 2, rays: [2, 3], taps: 12, glow: 270 },
  high: { samples: 4, rays: [3, 4], taps: 16, glow: 270 },
} as const
/** Above this many pixels four samples cost more memory than they are worth. */
const large = 2.8e6
const finite = (x: number, or: number) => (Number.isFinite(x) ? x : or)
const clamp = (x: number, a: number, b: number, or = a) => Math.min(b, Math.max(a, finite(x, or)))
const part = (x: number) => clamp(x, 0, 1)

export function makeLens(renderer: T.WebGLRenderer) {
  const flat = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const sheet = new T.BufferGeometry()
  sheet.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
  const mesh = new T.Mesh<T.BufferGeometry, T.Material>(sheet)
  mesh.frustumCulled = false
  const stage = new T.Scene()
  stage.matrixWorldAutoUpdate = false
  stage.add(mesh)

  const materials: T.RawShaderMaterial[] = []
  const pass = <U extends Record<string, unknown>>(
    name: string,
    code: string,
    values: U,
    vertex = glsl.cover,
  ) => {
    const uniforms = {} as { [K in keyof U]: T.IUniform<U[K]> }
    for (const k in values) uniforms[k] = { value: values[k] }
    const material = new T.RawShaderMaterial({
      name: 'lens-' + name,
      glslVersion: T.GLSL3,
      vertexShader: vertex,
      fragmentShader: code,
      uniforms,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
      blending: T.NoBlending,
    })
    materials.push(material)
    return { material, u: uniforms }
  }
  const none = null as T.Texture | null
  const shade = pass('shade', glsl.shade, {
    depth: none,
    lens: new T.Vector4(1, 1, 0, 0),
    range: new T.Vector2(0.035, 260),
    focal: 1,
    reach: 0.6,
    rays: [2, 3] as readonly number[],
  })
  const soften = pass('soften', glsl.soften, { map: none })
  const near = pass('near', glsl.near, {
    map: none,
    shadeMap: none,
    focus: 0.1,
    most: 1,
    aim: 0,
    aspect: 1,
    taps: 12,
  })
  const down = pass('down', glsl.down, {
    map: none,
    px: new T.Vector2(),
    exposure: 1,
    first: true,
    quick: false,
  })
  const up = pass('up', glsl.up, {
    map: none,
    px: new T.Vector2(),
    keep: new T.Vector4(0.86, 0.86, 0.86, 0.62),
  })
  up.material.blending = T.CustomBlending
  up.material.blendSrc = up.material.blendDst = T.OneFactor
  up.material.transparent = true
  const water = pass('water', glsl.water, { time: 0, rain: 0, aim: 0, aspect: 1 })
  const tone = pass(
    'tone',
    glsl.tone,
    {
      map: none,
      depth: none,
      shadeMap: none,
      nearMap: none,
      bloom: none,
      wide: none,
      tiny: none,
      waterMap: none,
      shaded: false,
      blurred: false,
      wet: false,
      still: false,
      range: shade.u.range.value,
      norm: new T.Vector2(1, 1),
      fog: new T.Vector4(0, 1e6, 2e6, 0),
      exposure: 1,
      time: 0,
      aspect: 1,
      night: 0,
      injury: 0,
      flash: 0,
      aim: 0,
      sprint: 0,
      rain: 0,
      frame: 0,
    },
    glsl.coverLit,
  )
  const edges = pass('edges', glsl.edges, { map: none, last: false, sharp: 0.7, grain: 0, fringe: 0, frame: 0 })
  const finish = pass('finish', glsl.finish, { map: none, sharp: 0.5, grain: 0, fringe: 0, frame: 0 })

  type Set = {
    main: T.WebGLRenderTarget
    toned: T.WebGLRenderTarget
    smooth: T.WebGLRenderTarget | null
    shade: [T.WebGLRenderTarget, T.WebGLRenderTarget] | null
    near: T.WebGLRenderTarget | null
    water: T.WebGLRenderTarget
    glow: T.WebGLRenderTarget[]
    wide: T.WebGLRenderTarget
  }
  let set: Set | null = null
  let key = ''
  /** The next frame runs every pass once, so the first aim or first rain does not wait for the driver. */
  let fresh = true
  let gone = false
  let worn = -1
  let sight = 0.1
  let frames = 0
  const canvas = new T.Vector2()
  const port = new T.Vector4()
  const box = new T.Vector4()

  function clear() {
    if (!set) return
    set.main.depthTexture?.dispose()
    for (const x of [set.main, set.toned, set.smooth, ...(set.shade ?? []), set.near, set.water, ...set.glow])
      x?.dispose()
    set = null
    key = ''
  }
  function prepare(frame: LensFrame) {
    const quality = frame.quality in tiers ? frame.quality : 'medium'
    const tier = tiers[quality]
    const scale = Math.round(clamp(frame.scale, 0.55, 1, 1) * 20) / 20
    const w = Math.max(2, Math.round(canvas.x * scale))
    const h = Math.max(2, Math.round(canvas.y * scale))
    const now = `${quality} ${w} ${h}`
    if (set && key === now) return tier
    clear()
    const target = (name: string, width: number, height: number, options: T.RenderTargetOptions) => {
      const x = new T.WebGLRenderTarget(width, height, { depthBuffer: false, ...options })
      x.texture.name = 'lens-' + name
      return x
    }
    const light = { type: T.HalfFloatType } as const
    const exact = {
      ...light,
      format: T.RGFormat,
      minFilter: T.NearestFilter,
      magFilter: T.NearestFilter,
    } as const
    const w2 = Math.ceil(w / 2)
    const h2 = Math.ceil(h / 2)
    const deep = tier.samples > 0
    const main = target('scene', w, h, {
      ...light,
      depthBuffer: true,
      samples: tier.samples && w * h > large ? 2 : tier.samples,
    })
    if (deep) main.depthTexture = new T.DepthTexture(w, h, T.UnsignedIntType)
    // The glow has the same steps at every size, so it always spreads equally far.
    const glow: T.WebGLRenderTarget[] = []
    for (let y: number = tier.glow; y > 7; y = Math.round(y / 2))
      glow.push(target('glow', Math.max(2, Math.round((y * w) / h)), y, light))
    set = {
      main,
      toned: target('toned', w, h, {}),
      smooth: deep ? target('smooth', w, h, {}) : null,
      shade: deep ? [target('shade', w2, h2, exact), target('soft', w2, h2, exact)] : null,
      near: deep ? target('near', w2, h2, light) : null,
      water: target('water', Math.max(2, Math.round((270 * w) / h)), 270, light),
      glow,
      wide: glow.find((x) => x.height < 48) ?? glow[glow.length - 1],
    }
    key = now
    fresh = true
    const sum = (k: number) => (1 - k) / (1 - k ** glow.length)
    tone.u.norm.value.set(sum(up.u.keep.value.x), sum(up.u.keep.value.w))
    shade.u.rays.value = tier.rays
    near.u.taps.value = tier.taps
    near.u.most.value = h2 / 900
    near.u.aspect.value = water.u.aspect.value = tone.u.aspect.value = w / h
    down.u.quick.value = !deep
    finish.u.sharp.value = scale < 1 ? 0.85 : 0.5
    return tier
  }
  function draw(material: T.Material, target: T.WebGLRenderTarget | null) {
    mesh.material = material
    // Clearing first spares tile-based chips from loading what is about to be covered.
    renderer.autoClear = material !== up.material
    renderer.setRenderTarget(target)
    renderer.render(stage, flat)
  }

  function develop(scene: T.Scene, camera: T.PerspectiveCamera, frame: LensFrame) {
    const tier = prepare(frame)
    const s = set!
    const { main } = s
    const dt = clamp(frame.dt, 0, 0.1)
    const time = finite(frame.time, 0) % 3600
    const aim = part(frame.aim)
    const rain = part(frame.rain)
    const exposure = clamp(frame.exposure, 0.05, 16, 1)
    const still = !!frame.reduced
    const goal = frame.night ? 1 : 0
    worn = worn < 0 ? goal : worn + clamp(goal - worn, -dt / 0.32, dt / 0.32)
    const wanted = 1 / clamp(frame.focus, 0.3, 260, 8)
    sight = fresh ? wanted : sight + (wanted - sight) * (1 - Math.exp(-dt * 9))
    frames = still ? 0 : (frames + 1) % 4096

    renderer.autoClear = renderer.autoClearColor = renderer.autoClearDepth = true
    renderer.setRenderTarget(main)
    renderer.render(scene, camera)
    renderer.shadowMap.autoUpdate = false

    if (s.shade) {
      const p = camera.projectionMatrix.elements
      const u = shade.u
      u.depth.value = main.depthTexture
      u.lens.value.set(p[0], p[5], p[8], p[9])
      u.range.value.set(camera.near, camera.far)
      u.focal.value = (main.height * p[5]) / 2
      draw(shade.material, s.shade[0])
      soften.u.map.value = s.shade[0].texture
      draw(soften.material, s.shade[1])
    }
    const blurred = !!s.near && !!s.shade && (aim > 0.02 || fresh) && worn < 1
    if (blurred) {
      const u = near.u
      u.map.value = main.texture
      u.shadeMap.value = s.shade![1].texture
      u.focus.value = sight
      u.aim.value = aim
      draw(near.material, s.near)
    }
    let from = main
    down.u.exposure.value = exposure
    s.glow.forEach((to, i) => {
      down.u.map.value = from.texture
      down.u.px.value.set(1 / to.width, 1 / to.height)
      down.u.first.value = i === 0
      draw(down.material, to)
      from = to
    })
    for (let i = s.glow.length - 1; i > 0; i--) {
      up.u.map.value = s.glow[i].texture
      up.u.px.value.set(1 / s.glow[i].width, 1 / s.glow[i].height)
      draw(up.material, s.glow[i - 1])
    }
    const wet = rain > 0.01 || fresh
    if (wet) {
      water.u.time.value = still ? 40 : time
      water.u.rain.value = rain
      water.u.aim.value = aim
      draw(water.material, s.water)
    }
    const u = tone.u
    u.map.value = main.texture
    u.depth.value = main.depthTexture
    u.shadeMap.value = s.shade?.[1].texture ?? null
    u.nearMap.value = s.near?.texture ?? null
    u.bloom.value = s.glow[0].texture
    u.wide.value = s.wide.texture
    u.tiny.value = s.glow[s.glow.length - 1].texture
    u.waterMap.value = s.water.texture
    u.shaded.value = !!s.shade
    u.blurred.value = blurred
    u.wet.value = wet
    u.still.value = still
    const fog = scene.fog
    if (fog instanceof T.FogExp2) u.fog.value.set(fog.density, 0, 1, 0)
    else if (fog instanceof T.Fog) u.fog.value.set(0, fog.near, Math.max(fog.far, fog.near + 0.01), 0)
    else u.fog.value.set(0, 1e6, 2e6, 0)
    u.exposure.value = exposure
    u.time.value = time
    u.night.value = worn
    u.injury.value = part(frame.injury)
    u.flash.value = part(frame.flash)
    u.aim.value = aim
    u.sprint.value = still ? 0 : part(frame.sprint)
    u.rain.value = rain
    u.frame.value = frames
    draw(tone.material, s.toned)

    const last = s.smooth ? finish : edges
    if (s.smooth) {
      edges.u.map.value = s.toned.texture
      edges.u.last.value = false
      draw(edges.material, s.smooth)
    } else edges.u.last.value = true
    last.u.map.value = (s.smooth ?? s.toned).texture
    last.u.grain.value = 0.016 * (1 - worn)
    last.u.fringe.value = tier.samples ? 0.003 * (1 - 0.7 * aim) : 0
    last.u.frame.value = frames
    renderer.setRenderTarget(null)
    renderer.getViewport(port)
    renderer.getScissor(box)
    const cut = renderer.getScissorTest()
    renderer.getSize(canvas)
    renderer.setScissorTest(false)
    renderer.setViewport(0, 0, canvas.x, canvas.y)
    try {
      draw(last.material, null)
    } finally {
      renderer.setViewport(port)
      renderer.setScissor(box)
      renderer.setScissorTest(cut)
    }
    fresh = false
  }

  /** Draws the scene to the canvas and leaves the renderer as it was found. */
  function render(scene: T.Scene, camera: T.PerspectiveCamera, frame: LensFrame) {
    if (gone) return
    renderer.getDrawingBufferSize(canvas)
    if (canvas.x < 2 || canvas.y < 2) return
    const { toneMapping, autoClear, autoClearColor, autoClearDepth, shadowMap, info } = renderer
    const target = renderer.getRenderTarget()
    const face = renderer.getActiveCubeFace()
    const level = renderer.getActiveMipmapLevel()
    const shadows = shadowMap.autoUpdate
    const counts = info.autoReset
    // The counters then cover the whole frame, not only the last pass.
    if (counts) info.reset()
    info.autoReset = false
    renderer.toneMapping = T.NoToneMapping
    try {
      develop(scene, camera, frame)
    } finally {
      shadowMap.autoUpdate = shadows
      info.autoReset = counts
      renderer.toneMapping = toneMapping
      renderer.autoClear = autoClear
      renderer.autoClearColor = autoClearColor
      renderer.autoClearDepth = autoClearDepth
      renderer.setRenderTarget(target, face, level)
    }
  }
  function dispose() {
    if (gone) return
    gone = true
    clear()
    for (const x of materials) x.dispose()
    sheet.dispose()
  }
  // Start compiling now: the driver works on it while the level loads.
  for (const x of materials) {
    mesh.material = x
    renderer.compile(stage, flat)
  }
  return { render, dispose }
}
export type Lens = ReturnType<typeof makeLens>
