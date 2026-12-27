/**
 * Harbour water. The far bank is drawn once, in software, into a small round-about picture; ripples then mirror
 * hulls, cranes and lit windows from it without drawing the scene twice.
 */
import * as T from 'three'
import { Kind, layerPicture, layerNames, type Kit } from './kit'
import type { Shared } from './material'

const W = 1024,
  H = 128
/** Steepest slope the picture holds; most of the skyline is far below it. */
const TOP = 1.1

export function skylinePicture(
  k: Kit,
  x0: number,
  z0: number,
  look: { sky: number; sun: T.Vector3; lamps: number },
) {
  const out = new Uint8Array(W * H * 4),
    depth = new Float32Array(W * H).fill(1e9)
  const lin = (v: number) => (v / 255) ** 2.2
  // Mean tones of the pictures that keep their own colour, in linear light.
  const own: Record<string, number[]> = {
    brick: [0.16, 0.085, 0.07],
    boards: [0.07, 0.055, 0.045],
    ashlar: [0.4, 0.29, 0.18],
    tiles: [0.38, 0.13, 0.05],
    rock: [0.16, 0.14, 0.09],
    grass: [0.19, 0.19, 0.08],
    moss: [0.17, 0.15, 0.02],
    sand: [0.24, 0.18, 0.11],
  }
  const p = new Float32Array(9)
  const put = (tri: number[], colour: number[]) => {
    // Corners as [column, height, distance]
    let lo = 1e9,
      hi = -1e9,
      top = -1e9,
      low = 1e9
    for (let q = 0; q < 3; q++) {
      lo = Math.min(lo, tri[q * 3])
      hi = Math.max(hi, tri[q * 3])
      low = Math.min(low, tri[q * 3 + 1])
      top = Math.max(top, tri[q * 3 + 1])
    }
    if (top < 0 || hi - lo > W * 0.4) return
    const [ax, ay, ad, bx, by, bd, cx, cy, cd] = tri
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay)
    for (let y = Math.max(0, Math.floor(low)); y <= Math.min(H - 1, Math.ceil(top)); y++)
      for (let x = Math.floor(lo); x <= Math.ceil(hi); x++) {
        let d = Math.min(ad, bd, cd)
        // Thin things still leave a mark: anything within half a texel counts.
        if (Math.abs(area) > 1.2) {
          const u = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area,
            v = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area
          if (u < -0.04 || v < -0.04 || u + v > 1.04) continue
          d = ad + (bd - ad) * u + (cd - ad) * v
        }
        const i = y * W + (((x % W) + W) % W)
        if (d >= depth[i]) continue
        depth[i] = d
        for (let q = 0; q < 3; q++) out[i * 4 + q] = Math.min(255, Math.sqrt(Math.min(1, colour[q] / 2)) * 255)
        out[i * 4 + 3] = 255
      }
  }
  const tri = new Array<number>(9)
  for (let t = 0; t < k.idx.length; t += 3) {
    const v = k.idx[t]
    const kind = k.data[v * 4 + 3]
    let far = 0
    for (let q = 0; q < 3; q++) {
      const i = k.idx[t + q] * 3
      p[q * 3] = k.pos[i] - x0
      p[q * 3 + 1] = k.pos[i + 1] + 1.4
      p[q * 3 + 2] = k.pos[i + 2] - z0
      const d = Math.hypot(p[q * 3], p[q * 3 + 2])
      far = Math.max(far, d)
      tri[q * 3] = (Math.atan2(p[q * 3 + 2], p[q * 3]) / (Math.PI * 2) + 0.5) * W
      tri[q * 3 + 1] = (p[q * 3 + 1] / Math.max(d, 1) / TOP) * H
      tri[q * 3 + 2] = d
    }
    if (far < 6) continue
    for (let q = 3; q < 9; q += 3) {
      if (tri[q] - tri[0] > W / 2) tri[q] -= W
      if (tri[q] - tri[0] < -W / 2) tri[q] += W
    }
    const layer = layerNames[k.data[v * 4]]
    const mean = layerPicture(layer).neutral ? [0.5, 0.5, 0.5] : (own[layer] ?? [0.14, 0.13, 0.12])
    const light =
      look.sky * (0.75 + 0.25 * k.nor[v * 3 + 1]) +
      Math.max(0, look.sun.x * k.nor[v * 3] + look.sun.y * k.nor[v * 3 + 1] + look.sun.z * k.nor[v * 3 + 2])
    let c = mean.map((m, q) => m * 2 * lin(k.tint[v * 4 + q]) * light)
    if (kind === Kind.glass) {
      const lit = (k.tint[v * 4 + 3] / 255) * look.lamps
      c = [0.02 + lit * 1.1, 0.024 + lit * 0.72, 0.03 + lit * 0.36]
    } else if (kind === Kind.lamp) c = [0, 1, 2].map((q) => lin(k.tint[v * 4 + q]) * (0.2 + 5 * look.lamps))
    else if (kind === Kind.sign) c = [0, 1, 2].map((q) => lin(k.tint[v * 4 + q]))
    else if (kind === Kind.facade) c = c.map((x, q) => x * 0.8 + look.lamps * [0.12, 0.08, 0.045][q])
    // Air between
    put(tri, c)
  }
  for (const l of k.lamps) {
    const x = l.x - x0,
      z = l.z - z0,
      d = Math.hypot(x, z)
    const u = Math.round((Math.atan2(z, x) / (Math.PI * 2) + 0.5) * W),
      v = Math.round(((l.y + 1.4) / Math.max(d, 1) / TOP) * H)
    if (d < 6 || v < 0 || v >= H - 1 || look.lamps < 0.05) continue
    for (const [a, b] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ]) {
      const i = (v + b) * W + ((u + a) % W)
      if (depth[i] < d - 3) continue
      for (let q = 0; q < 3; q++) out[i * 4 + q] = Math.min(255, l.tint[q] * (0.55 + 0.45 * look.lamps))
      out[i * 4 + 3] = 255
    }
  }
  const t = new T.DataTexture(out, W, H)
  t.wrapS = T.RepeatWrapping
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}

export type Water = {
  x0: number
  x1: number
  z0: number
  z1: number
  level: number
  /** Where the skyline picture was taken, and how far off its banks are */
  eye: [number, number, number]
  chop: number
  deep: string
}

export function makeWater(o: Water, waves: T.Texture | undefined, skyline: T.Texture, shared: Shared) {
  const g = new T.PlaneGeometry(1, 1)
  g.rotateX(-Math.PI / 2)
  g.scale(o.x1 - o.x0, 1, o.z1 - o.z0)
  g.translate((o.x0 + o.x1) / 2, o.level, (o.z0 + o.z1) / 2)
  g.computeBoundingSphere()
  const m = new T.MeshStandardMaterial({ color: o.deep, roughness: 0.09, metalness: 0, envMapIntensity: 1 })
  m.name = 'surround water'
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared, {
      uWaves: { value: waves ?? null },
      uLine: { value: skyline },
      uEye: { value: new T.Vector3(...o.eye) },
      uChop: { value: o.chop },
    })
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vSea;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSea=(modelMatrix*vec4(position,1.)).xyz;')
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D uWaves,uLine;uniform vec3 uEye;uniform float uTime,uChop,uWet;varying vec3 vSea;
vec3 wv(vec2 p,float d,vec2 v){return texture2D(uWaves,(p+v*uTime)/d).rgb-.5;}
/** The far bank as seen along r: the ray meets a drum round the water, then that spot is looked up. */
vec4 bank(vec3 r,float blur){
  vec2 p=vSea.xz-uEye.xy,d=r.xz;float a=max(dot(d,d),1e-5),b=dot(p,d),c=dot(p,p)-uEye.z*uEye.z;
  float t=(-b+sqrt(max(0.,b*b-a*c)))/a;vec2 q=p+d*t;float y=r.y*t/max(length(q),1.);
  vec2 u=vec2(atan(q.y,q.x)/6.2831853+.5,y/${TOP.toFixed(2)});
  if(u.y>.99)return vec4(0.);
  // Mirrored light smears up and down far more than sideways.
  vec4 e=vec4(0.);for(int i=0;i<4;i++){float k=(float(i)-1.5)*blur;vec4 s=textureLod(uLine,vec2(u.x,clamp(u.y+k,.002,.99)),1.);e+=vec4(s.rgb*s.rgb*2.*s.a,s.a);}
  return e*.25;
}
float froth;`,
      )
      .replace(
        '#include <color_fragment>',
        `float dist=length(cameraPosition-vSea);
vec3 a=wv(vSea.xz,37.,vec2(.9,-.6)),b=wv(vSea.xz,11.3,vec2(-.55,.7)),c=wv(vSea.xz.yx,3.7,vec2(.35,.28)),d=wv(vSea.xz,1.3,vec2(-.22,.3));
float near=1.-smoothstep(14.,60.,dist);
froth=smoothstep(.5,.95,(a.b+b.b*.9+c.b*.7)*uChop+d.b*.25)*.3*(.4+d.g+.5);
diffuseColor.rgb=mix(diffuseColor.rgb*(1.+a.b*.8),vec3(.42,.46,.46),clamp(froth,0.,1.));`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        'float roughnessFactor=mix(.07+.1*smoothstep(20.,120.,dist),.7,clamp(froth,0.,1.));',
      )
      .replace(
        '#include <normal_fragment_maps>',
        `vec2 tilt=(a.rg*.16+b.rg*.2+c.rg*.2*(.35+.65*near)+d.rg*.16*near)*uChop;
vec3 toEye=normalize(cameraPosition-vSea);tilt*=clamp(toEye.y*3.+.16,.16,1.);
vec3 waveN=normalize(vec3(-tilt.x,1.,-tilt.y));normal=normalize((viewMatrix*vec4(waveN,0.)).xyz);`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
{ vec3 r=reflect(-toEye,waveN);r.y=max(r.y,.004);
  vec4 e=bank(normalize(r),.012+.03*uChop);
  float f=.02+.98*pow(1.-clamp(dot(toEye,waveN),0.,1.),5.);
  reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,vec3(0.),e.a)+e.rgb*f*(1.-clamp(froth,0.,1.));
  reflectedLight.directSpecular*=1.-e.a;reflectedLight.directSpecular=min(reflectedLight.directSpecular,vec3(6.)); }`,
      )
  }
  m.customProgramCacheKey = () => 'raid-surround-water'
  const mesh = new T.Mesh(g, m)
  mesh.name = 'surround water'
  mesh.receiveShadow = true
  mesh.matrixAutoUpdate = false
  mesh.renderOrder = 900
  return mesh
}
