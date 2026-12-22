/** Invented island: open southern bay, sea cliffs, a broad building plateau and two hill shoulders. */
import * as T from 'three'
import type { Assets } from '../assets'
import { canvasTexture, clamp, lerp, random, smooth } from '../util'

export const LAND = 2700 // side of the terrain mesh, metres
export const CELLS = 450
const STEP = LAND / CELLS
export const EXTENT = 4200 // side of the shore texture
const SHORE = 840
export const PLATEAU = 12

const table = (() => {
  const r = random(31)
  return Float32Array.from({ length: 65536 }, r)
})()
/** Smooth value noise, 0..1 */
export function noise(x: number, z: number) {
  const i = Math.floor(x),
    j = Math.floor(z)
  let a = x - i,
    b = z - j
  a = a * a * (3 - 2 * a)
  b = b * b * (3 - 2 * b)
  const p = (i & 255) + ((j & 255) << 8),
    q = ((i + 1) & 255) + ((j & 255) << 8),
    r = (i & 255) + (((j + 1) & 255) << 8),
    s = ((i + 1) & 255) + (((j + 1) & 255) << 8)
  return (table[p] * (1 - a) + table[q] * a) * (1 - b) + (table[r] * (1 - a) + table[s] * a) * b
}
const fbm = (x: number, z: number, n: number) => {
  let v = 0,
    g = 0.5
  for (let i = 0; i < n; i++) {
    v += noise(x, z) * g
    g *= 0.5
    ;[x, z] = [x * 1.72 + z * 1.05 + 17.3, z * 1.72 - x * 1.05 + 9.1]
  }
  return v
}
const ridge = (x: number, z: number) => {
  let v = 0,
    g = 0.55
  for (let i = 0; i < 5; i++) {
    const n = 1 - Math.abs(noise(x, z) * 2 - 1)
    v += n * n * g
    g *= 0.46
    ;[x, z] = [x * 1.7 + z * 1.1 + 31.7, z * 1.7 - x * 1.1 + 5.3]
  }
  return v
}
function raw(x: number, z: number) {
  const wx = x + (fbm(x / 210 + 4, z / 210, 4) - 0.47) * 230,
    wz = z + (fbm(x / 210, z / 210 + 40, 4) - 0.47) * 230
  const inland = Math.min(1060 - Math.hypot(wx * 0.94, wz * 1.05), Math.hypot((wx - 10) * 0.9, wz - 1080) - 610)
  if (inland < 0) return Math.max(-45, inland * 0.17 - 0.3)
  const sandy = smooth(520, 330, Math.abs(x)) * smooth(120, 330, z)
  const px = Math.max(Math.abs(x - 10) - 290, 0),
    pz = Math.max(Math.abs(z - 10) - 290, 0)
  const away = Math.hypot(px, pz)
  const cliff = 12 + 58 * noise(x / 260 + 9, z / 260 + 3)
  const steps =
    smooth(0, 13, inland) * 0.62 + smooth(16, 34, inland + (noise(x / 25, z / 25) - 0.5) * 22) * 0.38
  let h = lerp(
    cliff * steps + (fbm(x / 34, z / 34, 3) - 0.44) * 9 * smooth(2, 20, inland),
    Math.min(inland * 0.085, 13),
    sandy,
  )
  h += ridge(x / 520 + 2.2, z / 520 + 7.7) * 118 * smooth(30, 460, away) * smooth(0, 190, inland) * (1 - sandy)
  h += (fbm(x / 60, z / 60, 4) - 0.47) * 16 * smooth(0, 160, away) * smooth(5, 60, inland)
  return lerp(PLATEAU, h, smooth(0, 170, away))
}

export type Pad = { x: number; z: number; r: number; y: number }
export type Terrain = ReturnType<typeof makeTerrain>
/** x, z, half width, half length, round? */
type Footprint = [number, number, number, number, boolean?]
/** Pads are flattened circles; when y is negative the natural height is used and written back. */
export function makeTerrain(
  assets: Assets,
  pads: Pad[],
  roads: [number, number][][],
  paint: (c: CanvasRenderingContext2D) => void,
  footprints: Footprint[],
) {
  for (const p of pads) if (p.y < 0) p.y = Math.max(5, raw(p.x, p.z))
  const n = CELLS + 1
  const h = new Float32Array(n * n)
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = i * STEP - LAND / 2,
        z = j * STEP - LAND / 2
      if (Math.hypot(x, z) > 1340) {
        h[j * n + i] = -45
        continue
      }
      let y = raw(x, z)
      for (const p of pads) {
        const d = Math.hypot(x - p.x, z - p.z)
        if (d < p.r * 2.4) y = lerp(p.y, y, smooth(p.r, p.r * 2.4, d))
      }
      h[j * n + i] = y
    }
  function height(x: number, z: number) {
    const u = (x + LAND / 2) / STEP,
      v = (z + LAND / 2) / STEP
    if (u < 0 || v < 0 || u >= CELLS || v >= CELLS) return -45
    const i = u | 0,
      j = v | 0,
      a = u - i,
      b = v - j,
      k = j * n + i
    // Same diagonal as the triangles below.
    return a + b < 1
      ? h[k] + (h[k + 1] - h[k]) * a + (h[k + n] - h[k]) * b
      : h[k + n + 1] + (h[k + n] - h[k + n + 1]) * (1 - a) + (h[k + 1] - h[k + n + 1]) * (1 - b)
  }

  const remap = new Int32Array(n * n).fill(-1)
  const pos: number[] = [],
    nor: number[] = [],
    index: number[] = []
  const vertex = (i: number, j: number) => {
    const k = j * n + i
    if (remap[k] < 0) {
      remap[k] = pos.length / 3
      pos.push(i * STEP - LAND / 2, h[k], j * STEP - LAND / 2)
      const x = h[k - 1] - h[k + 1],
        z = h[k - n] - h[k + n],
        m = Math.hypot(x, 2 * STEP, z)
      nor.push(x / m, (2 * STEP) / m, z / m)
    }
    return remap[k]
  }
  for (let j = 1; j < CELLS - 1; j++)
    for (let i = 1; i < CELLS - 1; i++) {
      const k = j * n + i
      if (Math.max(h[k], h[k + 1], h[k + n], h[k + n + 1]) < -9) continue
      const a = vertex(i, j),
        b = vertex(i + 1, j),
        c = vertex(i, j + 1),
        d = vertex(i + 1, j + 1)
      index.push(a, c, b, b, c, d)
    }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('normal', new T.Float32BufferAttribute(nor, 3))
  geometry.setIndex(index)

  // red = asphalt, green = gravel and concrete yards, blue = trodden earth
  const mask = canvasTexture(
    2048,
    2048,
    (c) => {
      c.fillStyle = '#000'
      c.fillRect(0, 0, 2048, 2048)
      const s = 2048 / LAND
      c.setTransform(s, 0, 0, s, 1024, 1024)
      c.globalCompositeOperation = 'lighter'
      paint(c)
      c.lineCap = c.lineJoin = 'round'
      for (const [w, colour] of [
        [17, '#000070'],
        [8.5, '#ff0000'],
      ] as const) {
        c.strokeStyle = colour
        c.lineWidth = w
        for (const r of roads) {
          c.beginPath()
          r.forEach(([x, z], i) => {
            if (!i) return c.moveTo(x, z)
            if (i === r.length - 1) return c.lineTo(x, z)
            const [a, b] = r[i + 1]
            c.quadraticCurveTo(x, z, (x + a) / 2, (z + b) / 2)
          })
          c.stroke()
        }
      }
    },
    false,
  )
  mask.flipY = false
  const works = worksTexture(roads, footprints)
  const rain = { value: 0 }
  const heights = () => {
    const t = new T.DataTexture(h, n, n, T.RedFormat, T.FloatType)
    t.needsUpdate = true
    return t
  }
  return {
    height,
    heights,
    geometry,
    mask,
    works,
    rain,
    material: landMaterial(assets, mask, works, rain),
    shore: (stacks: Pad[]) => shoreTexture(height, stacks),
  }
}

/** Fine wear on the building plateau. red = tyre marks and oil, green = laid concrete, blue = pale dust. */
const WORKS = 700
function worksTexture(roads: [number, number][][], footprints: Footprint[]) {
  const rnd = random(64)
  const span = (a: number, b: number) => a + (b - a) * rnd()
  const t = canvasTexture(
    2048,
    2048,
    (c) => {
      c.fillStyle = '#000'
      c.fillRect(0, 0, 2048, 2048)
      const s = 2048 / WORKS
      c.setTransform(s, 0, 0, s, 1024, 1024)
      c.globalCompositeOperation = 'lighter'
      // Laid slabs: bays of slightly different age, with some never poured.
      for (const [x, z, w, l] of [
        [-60, -170, 130, 120],
        [62, -185, 26, 170],
        [82, 100, 90, 60],
        [-205, 105, 95, 14],
        [-205, 165, 100, 40],
        [150, 120, 70, 40],
        [195, -80, 44, 150],
        [-100, 25, 150, 24],
        [120, -20, 90, 34],
        [150, 330, 60, 40],
        [-300, 240, 130, 16],
        [-50, 200, 90, 26],
      ])
        for (let i = 0; i < w; i += 7.5)
          for (let j = 0; j < l; j += 7.5)
            if (rnd() < 0.86) {
              c.fillStyle = `rgb(0,${span(120, 250) | 0},0)`
              c.fillRect(x + i + 0.12, z + j + 0.12, 7.26, 7.26)
            }
      // Dust drifts and spills
      for (let i = 0; i < 420; i++) {
        const x = span(-330, 330),
          z = span(-330, 330),
          r = span(3, 22),
          g = c.createRadialGradient(x, z, 0, x, z, r),
          dark = i % 3 === 0
        g.addColorStop(0, dark ? `rgba(${span(50, 120) | 0},0,0,1)` : `rgba(0,0,${span(30, 85) | 0},1)`)
        g.addColorStop(1, 'rgba(0,0,0,1)')
        c.fillStyle = g
        c.beginPath()
        c.ellipse(x, z, r, r * span(0.3, 1), rnd() * 3, 0, 7)
        c.fill()
      }
      // Soft shade and run-off dirt where walls meet the ground
      for (const [blur, grow, k] of [
        [26, 2.5, 90],
        [9, 0.8, 120],
      ] as const) {
        c.filter = `blur(${blur}px)`
        c.fillStyle = `rgb(${k},0,0)`
        for (const [x, z, w, l, round] of footprints) {
          c.beginPath()
          if (round) c.ellipse(x, z, w + grow, l + grow, 0, 0, 7)
          else c.rect(x - w - grow, z - l - grow, (w + grow) * 2, (l + grow) * 2)
          c.fill()
        }
      }
      c.filter = 'none'
      // Tyre tracks: pairs of narrow curved lines, many leaving the roads
      const ends = roads.flat().filter(([x, z]) => Math.abs(x) < 320 && Math.abs(z) < 330)
      const yards = [
        [-20, 60],
        [-60, -20],
        [30, -30],
        [-240, 40],
        [90, 90],
        [-160, 170],
        [195, 200],
        [60, -190],
        [-20, 250],
        [240, 70],
        [-110, -240],
        [110, 280],
        [-240, 150],
      ]
      for (let i = 0; i < 260; i++) {
        const a = ends[(rnd() * ends.length) | 0],
          b = i % 3 ? yards[(rnd() * yards.length) | 0] : ends[(rnd() * ends.length) | 0]
        const x0 = a[0] + span(-9, 9),
          z0 = a[1] + span(-9, 9),
          x1 = b[0] + span(-34, 34),
          z1 = b[1] + span(-34, 34),
          mx = (x0 + x1) / 2 + span(-40, 40),
          mz = (z0 + z1) / 2 + span(-40, 40)
        const m = Math.hypot(x1 - x0, z1 - z0) || 1,
          nx = -(z1 - z0) / m,
          nz = (x1 - x0) / m
        c.lineWidth = span(0.35, 0.65)
        c.strokeStyle = i % 4 ? `rgb(${span(35, 100) | 0},0,0)` : `rgb(0,0,${span(50, 120) | 0})`
        for (const o of [-1, 1]) {
          c.beginPath()
          c.moveTo(x0 + nx * o, z0 + nz * o)
          c.quadraticCurveTo(mx + nx * o, mz + nz * o, x1 + nx * o, z1 + nz * o)
          c.stroke()
        }
      }
    },
    false,
  )
  t.flipY = false
  return t
}

/** Sky light on the ground: dry soil mirrors the sky as softly as it scatters it, so one lookup serves for both. */
export const SKYLIGHT = `#if defined(USE_ENVMAP)&&defined(ENVMAP_TYPE_PMREM)
iblIrradiance+=getIBLIrradiance(geometryNormal);
if(material.roughness>.8)radiance+=iblIrradiance*RECIPROCAL_PI;else radiance+=getIBLRadiance(geometryViewDir,geometryNormal,material.roughness);
#endif`

/** Splat of grass, rock, sand, gravel and asphalt, chosen by slope, height and the painted mask. */
function landMaterial(assets: Assets, mask: T.Texture, works: T.Texture, rain: { value: number }) {
  const m = new T.MeshStandardMaterial({ roughness: 1 })
  // Clones share the uploaded image; full anisotropy nearly doubles the cost of soil.
  const t = Object.fromEntries(
    [
      'aerial_grass_rock_col',
      'aerial_grass_rock_nor',
      'aerial_rocks_02_col',
      'aerial_rocks_02_nor',
      'coast_sand_01_col',
      'asphalt_02_col',
      'concrete_floor_worn_001_col',
    ].map((n) => {
      const c = assets.material[n].clone()
      c.anisotropy = n === 'aerial_grass_rock_col' ? 8 : 4
      return [n, c]
    }),
  )
  m.addEventListener('dispose', () => Object.values(t).forEach((c) => c.dispose()))
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, {
      grassC: { value: t.aerial_grass_rock_col },
      grassN: { value: t.aerial_grass_rock_nor },
      rockC: { value: t.aerial_rocks_02_col },
      rockN: { value: t.aerial_rocks_02_nor },
      sandC: { value: t.coast_sand_01_col },
      tarC: { value: t.asphalt_02_col },
      mask: { value: mask },
      works: { value: works },
      slabC: { value: t.concrete_floor_worn_001_col },
      rain,
    })
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt,vUp;')
      .replace(
        '#include <begin_vertex>',
        'vec3 transformed=position;vAt=(modelMatrix*vec4(position,1.)).xyz;vUp=normal;',
      )
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vAt,vUp;uniform sampler2D grassC,grassN,rockC,rockN,sandC,tarC,mask,works,slabC;uniform float rain;vec3 bent;float wet,pool;
vec3 calm(vec3 c,float k){return mix(c,vec3(dot(c,vec3(.3,.55,.15))),k);}
// Lookups that only some places need, kept a little sharper than the card would choose.
vec2 sx,sy;vec3 see(sampler2D m,vec2 p,float d){return textureGrad(m,p/d,sx/d*.8,sy/d*.8).rgb;}
// Broad tints need no stretch filtering, so one plain lookup does.
float foot;vec3 tint(sampler2D m,vec2 p,float d){return textureLod(m,p/d,foot-log2(d)).rgb;}`,
      )
      .replace(
        '#include <color_fragment>',
        `vec3 U=normalize(vUp);vec2 g=vAt.xz;float dist=length(cameraPosition-vAt),far=smoothstep(250.,1500.,dist),fade=smoothstep(1500.,900.,dist);sx=dFdx(g);sy=dFdy(g);foot=9.7+.25*log2(max(dot(sx,sx),1e-8)*max(dot(sy,sy),1e-8));
vec3 big=tint(grassC,g,390.);float patchy=tint(rockC,g+159.,530.).g*2.2;
vec3 k=vec3(0.);vec3 bl=pow(abs(U),vec3(4.));bl/=bl.x+bl.y+bl.z;
float steep=smoothstep(.86,.66,U.y+(patchy-.24)*.5),stony=smoothstep(.27,.42,patchy)*.6;
vec3 grass=vec3(0.);if(steep<.996){grass=textureGrad(grassC,g.yx/97.+.4,sx.yx/121.,sy.yx/121.).rgb;if(far<1.)grass=mix(see(grassC,g,23.),grass,.2+.8*far);}
float lush=smoothstep(.20,.34,patchy+big.g*.6-.06);grass=calm(grass,.30)*mix(vec3(1.02,.95,.95),vec3(.50,.68,.50),lush)*(.62+big.g*1.5);
vec3 low=vec3(0.);if(steep+stony>.004)low=calm(see(rockC,g,41.),.25);
vec2 gx=vec2(vAt.z,vAt.y)/36.,gz=vec2(vAt.x,vAt.y)/36.,ax=dFdx(gx),ay=dFdy(gx),bx=dFdx(gz),by=dFdy(gz);vec3 rx=vec3(0.),rz=vec3(0.),nx=vec3(0.),nz=vec3(0.);
if(steep>.004){if(bl.x>.04){rx=textureGrad(rockC,gx,ax*.8,ay*.8).rgb;nx=textureGrad(rockN,gx,ax,ay).rgb-.5;}if(bl.z>.04){rz=textureGrad(rockC,gz,bx*.8,by*.8).rgb;nz=textureGrad(rockN,gz,bx,by).rgb-.5;}}
vec3 rock=calm(rx*bl.x+rz*bl.z+low*bl.y,.68)*vec3(1.12,1.04,.98);
if(steep>.004)rock*=.62+1.5*textureGrad(rockC,vec2((g.x+g.y)/260.,vAt.y/19.+big.r),vec2((sx.x+sx.y)/260.,ax.y*36./19.),vec2((sy.x+sy.y)/260.,ay.y*36./19.)).r;
vec3 c=mix(mix(grass,low*vec3(.95,.95,1.),stony),rock,steep);
float beach=smoothstep(4.6,2.4,vAt.y+(patchy-.24)*7.)*(1.-steep*.8);
vec2 q=g/${LAND.toFixed(1)}+.5;vec3 man=(q.x>0.&&q.y>0.&&q.x<1.&&q.y<1.)?textureLod(mask,q,0.).rgb:vec3(0.);bool built=man.r+man.g+man.b>.004;
vec3 grit=vec3(0.);if(beach>.002||built)grit=calm(see(sandC,g,13.),.3);c=mix(c,grit*vec3(1.55,1.5,1.42),beach);
float worn=0.;vec2 grain=vec2(0.);pool=0.;
if(built){worn=tint(sandC,g,71.).r;vec2 wq=g/700.+.5;vec3 use=(wq.x>0.&&wq.y>0.&&wq.x<1.&&wq.y<1.)?textureGrad(works,wq,sx/700.,sy/700.).rgb:vec3(0.);
float edge=(textureGrad(rockC,g/29.,sx/29.,sy/29.).g+textureGrad(grassC,g/17.,sx/17.,sy/17.).g-.23)*2.4;
float bare=smoothstep(.22,.55,man.b*1.6+edge*.8+use.r*.5+use.b*.4);
c=mix(c,calm(grit,.2)*vec3(.92,.86,.80)*(.55+1.5*worn+.6*edge),bare*.92);
float lane=textureGrad(rockC,g/47.,sx/47.,sy/47.).g,slabs=step(.985,max(fract(g.x/6.),fract(g.y/6.)));vec3 yard=calm(grit,.75)*vec3(.98,.98,1.)*(.34+1.5*worn)*(.72+1.1*lane)*(1.-.3*slabs*(1.-far));
c=mix(c,yard,smoothstep(.2,.42,man.g+edge*.35));
float onSlab=smoothstep(.3,.45,use.g-max(edge-.25,0.)*.5)*(1.-.35*bare*edge),onTar=smoothstep(.4,.6,man.r+edge*.12);
if(onSlab>.004){vec3 slab=calm(textureGrad(slabC,g/7.5,sx/7.5,sy/7.5).rgb,.4)*vec3(1.55,1.5,1.42)*(.45+1.1*lane+.45*use.g);
c=mix(c,slab,onSlab);}
if(onTar>.004)c=mix(c,textureGrad(tarC,g/9.,sx/9.,sy/9.).rgb*(.8+worn*.8),onTar);
c*=1.-.62*smoothstep(.05,.75,use.r);c=mix(c,calm(grit,.2)*1.5,min(use.b*.75,.6));
// Stones, ruts and grit close by; without them the yards look smeared.
float near=smoothstep(420.,60.,length(cameraPosition-vAt));if(near>.01){mat2 T1=mat2(.083,.031,-.031,.083),T2=mat2(.21,-.27,.27,.21);vec2 f1=textureGrad(rockN,T1*g,T1*sx,T1*sy).rg-.5;float f2=textureGrad(sandC,T2*g,T2*sx,T2*sy).g;near*=1.-.65*smoothstep(.4,.6,man.r);grain=f1*2.*near;
c*=mix(1.,clamp((1.+1.1*f1.x-.8*f1.y)*(.42+2.*f2),.45,1.6),near);}
pool=rain*smoothstep(.163,.152,worn+(lane-.1)*.10)*smoothstep(.004,.3,man.r+man.g+man.b)*smoothstep(.985,.999,U.y);c*=1.-rain*.22-pool*.45;grain*=1.-pool;}
c*=1.-rain*.12;
wet=smoothstep(1.7,.2,vAt.y);c*=1.-.55*wet;c=mix(c,vec3(.03,.035,.02),smoothstep(.9,-.5,vAt.y)*steep);
diffuseColor.rgb=c;
vec2 tn=vec2(0.);if(fade>0.&&steep<.996)tn=(see(grassN,g,23.).rg-.5)*2.*(1.-steep)*(1.-max(man.r,man.g))*.8*fade;
bent=normalize(U+vec3(tn.x+grain.x*.8,0.,-tn.y-grain.y*.8)+steep*2.*(vec3(0.,nx.y,nx.x)*bl.x+vec3(nz.x,nz.y,0.)*bl.z));`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        'float roughnessFactor=mix(mix(.96,.62,rain),.42,wet);roughnessFactor=mix(roughnessFactor,.07,pool);',
      )
      .replace('#include <normal_fragment_maps>', 'normal=normalize(mat3(viewMatrix)*bent);')
      .replace('#include <lights_fragment_maps>', SKYLIGHT)
  }
  return m
}

/** Exact distance to the waterline, by two passes of a squared distance transform. */
function shoreTexture(height: (x: number, z: number) => number, stacks: Pad[]) {
  const n = SHORE,
    step = EXTENT / n
  const big = 1e9
  const f = new Float32Array(n * n)
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++)
      f[j * n + i] = height((i + 0.5) * step - EXTENT / 2, (j + 0.5) * step - EXTENT / 2) > -0.4 ? 0 : big
  for (const s of stacks)
    for (let z = s.z - s.r; z <= s.z + s.r; z += step)
      for (let x = s.x - s.r; x <= s.x + s.r; x += step) {
        const i = Math.floor((x + EXTENT / 2) / step),
          j = Math.floor((z + EXTENT / 2) / step)
        if (i >= 0 && j >= 0 && i < n && j < n && Math.hypot(x - s.x, z - s.z) <= s.r) f[j * n + i] = 0
      }
  const line = new Float32Array(n),
    v = new Int32Array(n),
    edge = new Float32Array(n + 1)
  const pass = (start: number, stride: number) => {
    for (let q = 0; q < n; q++) line[q] = f[start + q * stride]
    let k = 0
    v[0] = 0
    edge[0] = -big
    edge[1] = big
    for (let q = 1; q < n; q++) {
      let s = 0
      for (;;) {
        s = (line[q] + q * q - line[v[k]] - v[k] * v[k]) / (2 * (q - v[k]))
        if (s > edge[k] || k === 0) break
        k--
      }
      if (s <= edge[k]) k = -1
      k++
      v[k] = q
      edge[k] = k ? s : -big
      edge[k + 1] = big
    }
    k = 0
    for (let q = 0; q < n; q++) {
      while (edge[k + 1] < q) k++
      f[start + q * stride] = (q - v[k]) ** 2 + line[v[k]]
    }
  }
  for (let i = 0; i < n; i++) pass(i, n)
  for (let j = 0; j < n; j++) pass(j * n, 1)
  const out = new Uint8Array(n * n * 4)
  for (let i = 0; i < n * n; i++) {
    out[i * 4] = clamp((Math.sqrt(f[i]) * step) / 90) * 255
    out[i * 4 + 3] = 255
  }
  const t = new T.DataTexture(out, n, n)
  t.minFilter = t.magFilter = T.LinearFilter
  // Row 0 is the northern edge (v = 0), so nothing may be flipped on upload.
  t.flipY = false
  t.needsUpdate = true
  return t
}
