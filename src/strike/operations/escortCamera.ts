/** A second camera rides just behind the last safe vehicle, or the rescue quad.
 * Keep this feed on the same GPU and reuse the main view's shadows. */
import * as T from 'three'
import type { Target } from '../contract'
import type { MetroCity } from '../metro/atlas'
import type { Stage } from '../stage'
import { angle } from '../util'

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
  const camera = new T.PerspectiveCamera(48, 16 / 9, 0.35, 1550)
  const focus = new T.Vector3()
  const wanted = new T.Vector3()
  const direction = new T.Vector3()
  const right = new T.Vector3()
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
  const resize = new ResizeObserver(() => {
    area = null
  })
  let area: DOMRect | null = null
  resize.observe(left)
  resize.observe(glass)
  let shown = true,
    elapsed = 0,
    last: Target | null = null,
    heading = 0
  /** Keep a short boom. Retract it over ramps and round tight, high-sided corners. */
  function follow(subject: Target, dt: number, reset: boolean) {
    const air = subject.kind === 'drone'
    heading = reset ? subject.heading : heading + angle(subject.heading - heading) * (1 - Math.exp(-dt * 8))
    direction.set(Math.sin(heading), 0, -Math.cos(heading))
    right.set(-direction.z, 0, direction.x)
    const back = air ? 6 : subject.half.z + 9
    const height = air ? 1.9 : 4.2
    const point = subject.position
    let ratio = 1
    for (let step = 1; step <= 10; step++) {
      const a = step / 10
      wanted
        .copy(point)
        .addScaledVector(direction, -back * a)
        .addScaledVector(right, (air ? 1 : 2) * a)
      if (stage.surface(wanted.x, wanted.z) > point.y + height * a - 0.25) {
        ratio = Math.max(0.24, a - 0.1)
        break
      }
    }
    wanted
      .copy(point)
      .addScaledVector(direction, -back * ratio)
      .addScaledVector(right, (air ? 1 : 2) * ratio)
    wanted.y += height
    wanted.y = Math.max(wanted.y, stage.surface(wanted.x, wanted.z) + 1.5)
    if (reset) camera.position.copy(wanted)
    else camera.position.lerp(wanted, 1 - Math.exp(-dt * 15))
    if (stage.surface(camera.position.x, camera.position.z) > camera.position.y - 0.25)
      camera.position.copy(wanted)
    focus.copy(point).addScaledVector(direction, air ? 1 : 5)
    camera.lookAt(focus)
  }
  function record() {
    const auto = renderer.shadowMap.autoUpdate
    const fog = stage.scene.fog as T.FogExp2
    const density = fog.density
    const map = renderer.toneMapping
    const clear = renderer.autoClear
    const target = renderer.getRenderTarget()
    try {
      fog.density = stage.sky.state.name === 'storm' ? 0.00195 : 0.00118
      renderer.shadowMap.autoUpdate = false
      renderer.toneMapping = T.NoToneMapping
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
      fog.density = density
    }
  }
  function draw(dt: number, subject?: Target) {
    if (input.hit('KeyF')) shown = !shown
    if (!subject || !shown || innerWidth < 820 || innerHeight < 555) {
      glass.hidden = true
      last = null
      return
    }
    const fresh = last !== subject
    if (fresh) {
      glass.hidden = false
      caption.textContent = subject.kind === 'drone' ? 'Air escort' : 'Convoy rear'
      area = null
    }
    last = subject
    area ??= glass.getBoundingClientRect()
    if (!area.width || !area.height) return
    follow(subject, dt, fresh)
    elapsed += dt
    const period = 1 / (post.quality === 'low' ? 8 : post.quality === 'high' ? 24 : 16)
    if (fresh || elapsed >= period) {
      record()
      // The panel above grows and shrinks with its objectives.
      area = glass.getBoundingClientRect()
      elapsed = fresh ? 0 : elapsed % period
    }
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
  }
  return {
    draw,
    dispose() {
      resize.disconnect()
      glass.remove()
      source.dispose()
      material.dispose()
      plane.geometry.dispose()
    },
  }
}
