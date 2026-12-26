/** Sky, sun, fog and exposure presets shared by both cockpits. */
import * as T from 'three'
import type { Assets } from './assets'
import { makeHeld } from './steady'
import { clamp, lerp, random, smooth } from './util'
export type Weather = 'day' | 'dusk' | 'night' | 'storm'
type Preset = {
  sky: string
  /** compass bearing of the sun in the scene, and its height, in degrees */
  sun: [number, number]
  colour: string
  power: number
  env: number
  sky_: number
  fog: string
  haze: number
  exposure: number
  deep: string
  shallow: string
  wind: number
  lamps: number
  rain: number
}
export const presets: Record<Weather, Preset> = {
  day: {
    sky: 'kloofendal_48d_partly_cloudy_puresky',
    sun: [128, 47],
    colour: '#fff0d6',
    power: 4.1,
    env: 0.62,
    sky_: 1,
    fog: '#a9c3d8',
    haze: 0.000055,
    exposure: 0.86,
    deep: '#06304a',
    shallow: '#1b6a72',
    wind: 1,
    lamps: 0,
    rain: 0,
  },
  dusk: {
    sky: 'belfast_sunset_puresky',
    sun: [110, 9],
    colour: '#ffb271',
    power: 3.1,
    env: 0.56,
    sky_: 0.9,
    fog: '#a39397',
    haze: 0.00009,
    exposure: 0.92,
    deep: '#0a2334',
    shallow: '#1d4852',
    wind: 0.8,
    lamps: 0.75,
    rain: 0,
  },
  night: {
    sky: 'qwantani_moonrise_puresky',
    sun: [150, 24],
    colour: '#a9c2f2',
    power: 0.34,
    env: 0.16,
    sky_: 0.17,
    fog: '#2f4152',
    haze: 0.0001,
    exposure: 1.15,
    deep: '#08243a',
    shallow: '#0f4250',
    wind: 0.8,
    lamps: 1,
    rain: 0,
  },
  storm: {
    sky: 'kloofendal_overcast_puresky',
    sun: [140, 38],
    colour: '#cad5df',
    power: 0.75,
    env: 0.6,
    sky_: 0.62,
    fog: '#6d7a83',
    haze: 0.00017,
    exposure: 0.84,
    deep: '#0b2029',
    shallow: '#285359',
    wind: 2.1,
    lamps: 0.45,
    rain: 1,
  },
}
// Air scatters blue first: distance turns cool before it turns pale.
T.ShaderChunk.fog_fragment = T.ShaderChunk.fog_fragment.replace(
  'gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );',
  'gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, 1. - pow( vec3( 1. - fogFactor ), vec3( .8, 1., 1.26 ) ) );',
)
/** Tiling smooth noise for the storm's cloud layers. */
function cloudNoise() {
  const n = 256,
    r = random(77),
    sum = new Float32Array(n * n),
    out = new Uint8Array(n * n * 4)
  for (const [cells, gain] of [
    [4, 0.42],
    [8, 0.27],
    [16, 0.17],
    [32, 0.09],
    [64, 0.05],
  ]) {
    const g = Float32Array.from({ length: cells * cells }, r),
      step = cells / n
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const i = Math.floor(x * step),
          j = Math.floor(y * step),
          i1 = (i + 1) % cells,
          j1 = (j + 1) % cells,
          a = smooth(0, 1, x * step - i),
          b = smooth(0, 1, y * step - j)
        sum[y * n + x] +=
          gain *
          lerp(lerp(g[j * cells + i], g[j * cells + i1], a), lerp(g[j1 * cells + i], g[j1 * cells + i1], a), b)
      }
  }
  for (let i = 0; i < n * n; i++) out.fill(clamp(sum[i]) * 255, i * 4, i * 4 + 4)
  const t = new T.DataTexture(out, n, n)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}
export function makeWeather(renderer: T.WebGLRenderer, scene: T.Scene, assets: Assets) {
  const sun = new T.DirectionalLight('#fff', 3)
  const direction = new T.Vector3(0, 1, 0)
  const fill = new T.HemisphereLight('#cfe2f5', '#6f6a5e', 0.35)
  sun.castShadow = true
  sun.shadow.mapSize.setScalar(2048)
  sun.shadow.bias = -0.0004
  scene.add(sun, sun.target, fill)
  const noise = cloudNoise()
  const dome = new T.Mesh(
    new T.SphereGeometry(1, 48, 24),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: {
        map: { value: null },
        turn: { value: 0 },
        power: { value: 1 },
        fog: { value: new T.Color() },
        flash: { value: 0 },
        blend: { value: 0.12 },
        storm: { value: 0 },
        seconds: { value: 0 },
        noise: { value: noise },
        sun: { value: direction },
      },
      vertexShader: `varying vec3 d;void main(){d=position;vec4 p=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);gl_Position=p.xyww;}`,
      fragmentShader: `uniform sampler2D map;uniform sampler2D noise;uniform float turn,power,flash,blend,storm,seconds;uniform vec3 fog,sun;varying vec3 d;
float tap(vec2 p){return texture2D(noise,p).r;}
void main(){vec3 n=normalize(d);float a=atan(n.z,n.x)+turn;vec2 u=vec2(a/6.2831853+.5,clamp(asin(clamp(n.y,0.,1.))/1.5707963,.002,.998));
vec3 c;
if(storm>0.){c=textureLod(map,u,0.).rgb;c=c*c*.35+c*.65;c*=power*1.35;float up=max(n.y,0.);
 // Upper deck, then low torn cloud on a flat layer: its perspective gives the sky depth.
 vec2 h=n.xz/(up+.30)*.15+seconds*.0006;c*=mix(.80,1.24,smoothstep(.30,.68,tap(h)*.68+tap(h*2.7+.3)*.32));
 vec2 q=n.xz/(up+.085)*.115+vec2(seconds*.0016,seconds*.0007),s=normalize(sun.xz)*.03;float k=tap(q)*.62+tap(q*2.7+.3)*.27,torn=tap(q*7.1)*.11+(tap(q*23.)-.5)*.055,m=smoothstep(.46,.66,k+torn);
 float lit=clamp(.5+(k+torn-.055-tap(q+s)*.62-tap((q+s)*2.7+.3)*.27)*3.2,0.,1.);
 c=mix(c,mix(fog*.34,c*1.25+fog*.16,lit),m*.9*smoothstep(.0,.07,up)*(1.-smoothstep(.55,1.,up)*.6));
 // Rain shafts hang from the base; the strip under them stays pale and meets the sea.
 float shaft=tap(vec2(a*.42,up*.16+.2));c=mix(c,fog*mix(.50,1.12,smoothstep(.34,.62,shaft)),exp(-up*11.)*.62);
 c=mix(fog,c,smoothstep(.0,.055,n.y));
}else{
 // One point of the picture covers three on a sharp screen: fray the cloud edges by noise finer than the picture, then sharpen.
 vec2 t=vec2(1./4096.,1./1024.),f=u*vec2(48.,12.);u+=(vec2(tap(f),tap(f.yx*vec2(1.,1.)+.37))-.5)*t*3.6;u.y=min(u.y,.998);
 c=textureLod(map,u,0.).rgb;vec3 c1=textureLod(map,u+t*vec2(1.1,.5),0.).rgb,c2=textureLod(map,u+t*vec2(-.5,1.1),0.).rgb,c3=textureLod(map,u-t*vec2(1.1,.5),0.).rgb,c4=textureLod(map,u-t*vec2(-.5,1.1),0.).rgb;
 // Held within the colours around it, or every cloud would get a dark outline.
 c=clamp(c+(c-(c1+c2+c3+c4)*.25)*1.6,min(min(c1,c2),min(min(c3,c4),c)),max(max(c1,c2),max(max(c3,c4),c))*1.05);c=c*c*.35+c*.65;c*=power*1.35;c=mix(fog,c,smoothstep(-.005,blend,n.y));}c+=flash*vec3(.55,.62,.75)*(.4+.6*c);
float grain=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5;c*=1.+grain*.012;
gl_FragColor=vec4(c,1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`,
    }),
  )
  dome.frustumCulled = false
  // Last of the solid things and at the far end of the depth range, so only open sky is painted.
  dome.renderOrder = 1000
  scene.add(dome)
  let env: T.WebGLRenderTarget | null = null
  let disposed = false,
    request = 0
  const state = {
    name: 'day' as Weather,
    preset: presets.day,
    sun,
    direction,
    flash: 0,
    lamps: { value: 0 },
    rain: { value: 0 },
  }
  async function set(name: Weather) {
    if (disposed) return false
    const version = ++request
    if (env && state.name === name) return false
    const p = presets[name]
    const { view, light } = await assets.sky(p.sky)
    if (disposed || request !== version) {
      view.dispose()
      light.dispose()
      return false
    }
    // Build the replacement before releasing the current sky. Fast key presses and a flight
    // ending during a load must never replace the next city's environment.
    const pmrem = new T.PMREMGenerator(renderer)
    let replacement: T.WebGLRenderTarget
    try {
      replacement = pmrem.fromEquirectangular(light)
    } catch (error) {
      view.dispose()
      light.dispose()
      throw error
    } finally {
      pmrem.dispose()
    }
    // Find the brightest texel, so the painted sun and the real light agree.
    const { data, width, height } = light.image as { data: Uint16Array; width: number; height: number }
    let best = -1,
      at = 0
    for (let y = 0; y < height / 2; y += 2)
      for (let x = 0; x < width; x += 2) {
        const v = data[(y * width + x) * 4 + 1]
        if (v > best) ((best = v), (at = x))
      }
    const painted = (at / width - 0.5) * Math.PI * 2
    const bearing = (p.sun[0] * Math.PI) / 180,
      up = (p.sun[1] * Math.PI) / 180
    direction.set(Math.cos(bearing) * Math.cos(up), Math.sin(up), Math.sin(bearing) * Math.cos(up))
    const u = dome.material.uniforms
    u.map.value?.dispose()
    u.map.value = view
    u.turn.value = painted - bearing
    u.power.value = p.sky_
    ;(u.fog.value as T.Color).set(p.fog)
    u.storm.value = p.rain
    env?.dispose()
    env = replacement
    light.dispose()
    scene.environment = env.texture
    scene.environmentIntensity = p.env
    scene.environmentRotation.y = painted - bearing
    scene.fog = new T.FogExp2(p.fog, p.haze)
    sun.color.set(p.colour)
    sun.intensity = p.power
    fill.intensity = name === 'night' ? 0.1 : 0.32
    renderer.toneMappingExposure = p.exposure
    state.name = name
    state.preset = p
    state.lamps.value = p.lamps
    state.rain.value = p.rain
    state.flash = 0
    return true
  }
  /** The cities need ground haze over several kilometres while keeping the downward sensor clear.
   * Sky light fills the shadow side; the soft shade of the final picture gives it depth. */
  function cityLighting() {
    const name = state.name
    const [light, ambient, layer, fog] = {
      day: [1.32, 0.62, 0.00036, '#a3b9cb'],
      dusk: [1.45, 0.8, 0.00042, '#b3a59b'],
      night: [1.25, 1.1, 0.0004, '#22344a'],
      storm: [1, 0.86, 0.00066, '#7a8890'],
    }[name] as [number, number, number, string]
    scene.environmentIntensity *= ambient
    sun.intensity *= light
    sun.shadow.bias = -0.00013
    // A lower morning sun: longer shadows show the height of every roof from above.
    if (name === 'day') {
      const flat = Math.hypot(direction.x, direction.z),
        up = (35 * Math.PI) / 180
      direction.set((direction.x / flat) * Math.cos(up), Math.sin(up), (direction.z / flat) * Math.cos(up))
    } else if (name === 'dusk') {
      const flat = Math.hypot(direction.x, direction.z),
        up = (15 * Math.PI) / 180
      direction.set((direction.x / flat) * Math.cos(up), Math.sin(up), (direction.z / flat) * Math.cos(up))
    }
    fill.intensity *= 0.9
    const haze = scene.fog as T.FogExp2
    haze.color.set(fog)
    dome.material.uniforms.fog.value.copy(haze.color)
    const forward = new T.Vector3()
    return (camera: T.PerspectiveCamera, colour: boolean) => {
      const down = clamp(-camera.getWorldDirection(forward).y)
      const high = smooth(370, 735, camera.position.y)
      const a = high * smooth(0.16, 0.55, down)
      haze.density = colour ? lerp(layer, layer * 0.29, a) : state.preset.haze * 0.62
    }
  }
  /** Fit the shadow box around what the camera is looking at. */
  const fit = makeHeld()
  const across = new T.Vector3(),
    along = new T.Vector3()
  function follow(centre: T.Vector3, wanted: number) {
    const c = sun.shadow.camera
    // The box keeps its size for a while and moves in whole shadow texels, seen from the sun. Otherwise every edge crawls.
    const span = fit(wanted)
    const texel = (span * 2) / sun.shadow.mapSize.x
    across.set(direction.z, 0, -direction.x).normalize()
    along.crossVectors(direction, across)
    const whole = (axis: T.Vector3, step: number) =>
      Math.round((centre.x * axis.x + centre.z * axis.z) / step) * step
    sun.target.position
      .set(0, 0, 0)
      .addScaledVector(across, whole(across, texel))
      .addScaledVector(along, whole(along, texel))
      .addScaledVector(direction, whole(direction, 4))
    sun.position.copy(sun.target.position).addScaledVector(direction, 900)
    if (c.right !== span) {
      c.left = c.bottom = -span
      c.right = c.top = span
      c.near = 100
      c.far = 1700
      c.updateProjectionMatrix()
    }
    sun.shadow.normalBias = texel * 1.4
  }
  const update = (dt: number) => {
    state.flash = Math.max(0, state.flash - dt * 5)
    dome.material.uniforms.flash.value = state.flash
    dome.material.uniforms.seconds.value += dt
  }
  function dispose() {
    disposed = true
    ++request
    dome.material.uniforms.map.value?.dispose()
    dome.geometry.dispose()
    noise.dispose()
    dome.material.dispose()
    env?.dispose()
    sun.dispose()
    fill.dispose()
  }
  return { state, set, follow, update, dispose, cityLighting }
}
export type Sky = ReturnType<typeof makeWeather>
