/** Puts moving things in the same light as the baked rooms. A small 3D picture of the
 * level's light replaces the open-sky ambient, which would otherwise shine through roofs. */
import * as T from 'three'
import type { Plan } from './layout'
import { lerp } from '../util'
import { top } from './air/field'

export type Probes = ReturnType<typeof makeProbes>
const head = `
uniform highp sampler3D roomLight;uniform sampler2D roomMask;uniform vec3 roomSize;uniform vec3 roomGain;uniform vec3 roomOpen;uniform vec4 roomPure;uniform float roomRoof;
float roomInside(vec3 p){vec2 u=p.xz/roomSize.xz;if(min(u.x,u.y)<0.||max(u.x,u.y)>1.||p.y>roomRoof)return 0.;return smoothstep(.8,.95,texture(roomMask,u).r);}
// Emergency lamps are baked in red alone. When the power returns, only their strength is kept and the lamp gives the colour.
vec3 roomTune(vec3 l,float inside){vec3 g=mix(l*roomGain,max(l.r,max(l.g,l.b))*roomPure.rgb,roomPure.a);return mix(l*roomOpen,g,inside);}
vec3 roomAt(vec3 p){return roomTune(texture(roomLight,clamp(p/roomSize,vec3(.002),vec3(.998)).xzy).rgb,roomInside(p));}
`
/** What replaces the sky light. `baked` surfaces already hold their diffuse light. */
const body = (baked: boolean) => `
#if defined(USE_ENVMAP) && defined(RE_IndirectDiffuse)
 vec3 roomN=normalize(geometryNormal*mat3(viewMatrix)),roomP=cameraPosition+(-vViewPosition)*mat3(viewMatrix);
 vec3 roomFace=roomAt(roomP+roomN*.75);
 float roomIn=roomInside(roomP+roomN*.3);
 ${
   baked
     ? 'iblIrradiance=vec3(0.);'
     : 'iblIrradiance=mix(roomAt(roomP-roomN*.45),roomFace,.78)*(1.+.30*roomN.y)*PI;'
 }
 #if defined(RE_IndirectSpecular)
  // Indoors a shiny thing reflects the room, not the sky.
  vec3 roomR=reflect(-geometryViewDir,geometryNormal)*mat3(viewMatrix);
  radiance=mix(radiance,roomAt(roomP+roomR*2.2)*(.62+.5*roomR.y*roomR.y),roomIn);
 #endif
#endif
`
export function makeProbes(plan: Plan, field: T.Data3DTexture, mask: T.Texture) {
  const shared = {
    roomLight: { value: field },
    roomMask: { value: mask },
    roomSize: { value: new T.Vector3(plan.width, top, plan.depth) },
    roomGain: { value: new T.Vector3(1, 1, 1) },
    roomOpen: { value: new T.Vector3(1, 1, 1) },
    roomPure: { value: new T.Vector4(1, 1, 1, 0) },
    roomRoof: { value: plan.size + 0.05 },
  }
  const seen = new WeakSet<T.Material>()
  function light(material: T.Material, baked = false) {
    if (seen.has(material) || !(material instanceof T.MeshStandardMaterial)) return
    seen.add(material)
    const before = material.onBeforeCompile
    const key = material.customProgramCacheKey
    material.onBeforeCompile = (s, r) => {
      before.call(material, s, r)
      Object.assign(s.uniforms, shared)
      const chunk = T.ShaderChunk.lights_fragment_maps.replace(
        'lightMapTexel.rgb * lightMapIntensity',
        'roomTune(lightMapTexel.rgb, roomInside(cameraPosition+(-vViewPosition)*mat3(viewMatrix)+normalize(geometryNormal*mat3(viewMatrix))*.3)) * lightMapIntensity',
      )
      s.fragmentShader = s.fragmentShader
        .replace('void main() {', head + 'void main() {')
        .replace('#include <lights_fragment_maps>', chunk + body(baked))
    }
    material.customProgramCacheKey = () => key.call(material) + (baked ? '|baked' : '|room')
    material.needsUpdate = true
  }
  const pixels = field.image.data as unknown as Uint16Array
  const { width: nx, height: nz, depth: ny } = field.image
  /** Brightness at a point, for the eye that adapts to it. */
  function level(x: number, y: number, z: number) {
    const at = (v: number, size: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor((v / size) * n)))
    const i = (at(y, top, ny) * nz * nx + at(z, plan.depth, nz) * nx + at(x, plan.width, nx)) * 4
    const inside = plan.byCell.get(
      String.fromCharCode(65 + Math.floor(x / 8)) + (Math.floor(z / 8) + 1),
    )?.inside
    const g = inside ? shared.roomGain.value : shared.roomOpen.value
    const f = T.DataUtils.fromHalfFloat
    const r = f(pixels[i]),
      v = f(pixels[i + 1]),
      b = f(pixels[i + 2])
    const seen = 0.3 * r * g.x + 0.58 * v * g.y + 0.12 * b * g.z
    const p = shared.roomPure.value
    return inside ? lerp(seen, Math.max(r, v, b) * (0.3 * p.x + 0.58 * p.y + 0.12 * p.z), p.w) : seen
  }
  return {
    /** Lamps indoors, light outdoors, and the colour that replaces a baked one (w is how far) */
    gain: shared.roomGain.value,
    open: shared.roomOpen.value,
    pure: shared.roomPure.value,
    light,
    level,
    all(root: T.Object3D, baked = false) {
      root.traverse((o) => {
        const m = (o as T.Mesh).material
        if (m) for (const x of Array.isArray(m) ? m : [m]) light(x, baked)
      })
    },
  }
}
