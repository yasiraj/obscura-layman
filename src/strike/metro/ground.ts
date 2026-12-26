/** Terrain mesh, the painted ground map, quay walls, the far countryside and the sea's shore map. */
import * as T from 'three'
import type { Context } from '../contract'
import { clamp, lerp, smooth } from '../util'
import { CELL, defs, noise, type Layout } from './plan'

const MAP = 2048
const rgb = (hex: string) => {
  const n = parseInt(hex.slice(1), 16)
  return [n >> 16, (n >> 8) & 255, n & 255]
}
const mixInto = (out: number[], c: number[], t: number) => {
  out[0] += (c[0] - out[0]) * t
  out[1] += (c[1] - out[1]) * t
  out[2] += (c[2] - out[2]) * t
}

/** One pixel of ground about every two metres: land cover from the terrain, then everything people laid on it. */
function paint(plan: Layout) {
  const half = plan.extent / 2,
    px = plan.extent / MAP,
    { n, y, d, urban } = plan.grid,
    def = defs[plan.spec.id],
    pal = plan.palette
  const soil = rgb(pal.soil),
    grass = rgb(pal.grass),
    paving = rgb(pal.paving),
    beach = rgb(pal.beach),
    rock = rgb(pal.rock),
    peak = rgb(pal.peak)
  const desert = plan.spec.id === 'saffron',
    snow = plan.spec.id === 'vesta' || plan.spec.id === 'narrows',
    sandy = plan.spec.id === 'selene' || plan.spec.id === 'caldera' || plan.spec.id === 'delta'
  const data = new Uint8Array(MAP * MAP * 4)
  const c = [0, 0, 0]
  for (let j = 0, o = 0; j < MAP; j++) {
    const z = (j + 0.5) * px - half,
      gz = clamp((z + half) / CELL, 0, n - 0.001),
      j0 = gz | 0,
      fz = gz - j0
    for (let i = 0; i < MAP; i++, o += 4) {
      const x = (i + 0.5) * px - half,
        gx = clamp((x + half) / CELL, 0, n - 0.001),
        i0 = gx | 0,
        fx = gx - i0,
        k = j0 * (n + 1) + i0
      const h = lerp(lerp(y[k], y[k + 1], fx), lerp(y[k + n + 1], y[k + n + 2], fx), fz)
      const wet = lerp(lerp(d[k], d[k + 1], fx), lerp(d[k + n + 1], d[k + n + 2], fx), fz)
      const steep =
        Math.max(
          Math.abs(lerp(y[k + 1] - y[k], y[k + n + 2] - y[k + n + 1], fz)),
          Math.abs(lerp(y[k + n + 1] - y[k], y[k + n + 2] - y[k + 1], fx)),
        ) / CELL
      const big = noise(x / 190, z / 190, 41),
        mid = noise(x / 37, z / 37, 42),
        fine = noise(x / 7, z / 7, 43)
      if (desert) {
        c[0] = soil[0]
        c[1] = soil[1]
        c[2] = soil[2]
        mixInto(c, grass, smooth(0.68, 0.85, big * 0.6 + mid * 0.4) * 0.55)
        mixInto(c, beach, smooth(0.45, 0.75, noise(x / 85, z / 25, 44)) * 0.6)
      } else {
        c[0] = grass[0]
        c[1] = grass[1]
        c[2] = grass[2]
        mixInto(c, soil, smooth(0.55, 0.82, big * 0.55 + mid * 0.45))
      }
      if (urban[k]) {
        mixInto(c, paving, 0.36 + 0.4 * smooth(0.35, 0.65, mid))
        // Allotments, gravel and planting break up the open ground inside blocks.
        const plot = noise(Math.floor(x / 23) * 7.3, Math.floor(z / 19) * 5.1, 49)
        if (plot > 0.6) mixInto(c, plot > 0.8 ? soil : grass, 0.5)
        if (fine > 0.72) mixInto(c, grass, 0.25)
      }
      if (wet < (sandy ? 46 : 16) && (!urban[k] || wet < 8))
        mixInto(c, beach, smooth(sandy ? 46 : 16, sandy ? 26 : 6, wet + (fine - 0.5) * 14))
      mixInto(c, rock, smooth(0.34, 0.72, steep + (mid - 0.5) * 0.22))
      if (h > 120) mixInto(c, rock, smooth(150, 290, h + (big - 0.5) * 140) * (snow ? 0.75 : 0.6))
      if (snow && h > 260)
        mixInto(c, peak, smooth(330, 440, h + (big - 0.5) * 160 + (mid - 0.5) * 50 - steep * 45))
      else if (h > 180) mixInto(c, peak, smooth(200, 330, h) * 0.7)
      const gap = def.gap?.(x, z) ?? 99
      if (gap < 14) {
        // Pale sandy edges, a darker braided bed and boulders
        mixInto(c, beach, smooth(14, 2, gap))
        mixInto(c, [156, 112, 78], smooth(2, -12, gap))
        if (gap < -6) mixInto(c, [214, 182, 138], smooth(0.52, 0.72, noise(x / 95, z / 30, 45)) * 0.65)
        if (gap < -4 && fine > 0.74) mixInto(c, rock, 0.6)
      }
      if (h < 0) mixInto(c, [58, 70, 62], smooth(0, -9, h))
      const shade = 0.87 + big * 0.14 + (mid - 0.5) * 0.12 + (fine - 0.5) * 0.16
      data[o] = Math.min(255, c[0] * shade)
      data[o + 1] = Math.min(255, c[1] * shade)
      data[o + 2] = Math.min(255, c[2] * shade)
      data[o + 3] = 255
    }
  }
  /** Fills a turned rectangle; `tone` gets local metres and returns a colour or nothing. */
  const stamp = (
    cx: number,
    cz: number,
    hw: number,
    hd: number,
    a: number,
    tone: (u: number, v: number, x: number, z: number) => number[] | null,
  ) => {
    const cos = Math.cos(a),
      sin = Math.sin(a),
      r = Math.hypot(hw, hd)
    const i0 = Math.max(0, Math.floor((cx - r + half) / px)),
      i1 = Math.min(MAP - 1, Math.ceil((cx + r + half) / px))
    for (
      let j = Math.max(0, Math.floor((cz - r + half) / px));
      j <= Math.min(MAP - 1, (cz + r + half) / px);
      j++
    )
      for (let i = i0; i <= i1; i++) {
        const x = (i + 0.5) * px - half,
          z = (j + 0.5) * px - half,
          u = (x - cx) * cos + (z - cz) * sin,
          v = (z - cz) * cos - (x - cx) * sin
        if (Math.abs(u) > hw || Math.abs(v) > hd) continue
        const t = tone(u, v, x, z)
        if (!t) continue
        const o = (j * MAP + i) * 4,
          k = 0.9 + noise(x / 4, z / 4, 46) * 0.2
        data[o] = Math.min(255, t[0] * k)
        data[o + 1] = Math.min(255, t[1] * k)
        data[o + 2] = Math.min(255, t[2] * k)
      }
  }
  const mul = (c: number[], k: number) => [c[0] * k, c[1] * k, c[2] * k]
  const lawn = mul(grass, 1.08),
    path = mul(paving, 1.12),
    concrete = [128, 126, 122],
    yardTone = [104, 98, 90]
  // Courtyards, gardens and forecourts
  for (const l of plan.lots) {
    const r = (l.seed % 97) / 97
    const home = l.style === 'home',
      works = l.style === 'factory'
    const tone = home
      ? r < 0.6
        ? mul(grass, 0.9 + r * 0.4)
        : mul(soil, 1.05)
      : works
        ? mul(concrete, 0.8 + r * 0.3)
        : mul(paving, 0.82 + r * 0.3)
    stamp(l.x, l.z, l.w / 2 + 3.5, l.d / 2 + 3.8, l.heading, (u, v) => {
      // A front path to the street
      if (home && Math.abs(u) < 1.2 && v < 0) return path
      if (works && Math.abs(Math.abs(u % 12) - 6) < 0.8 && v > l.d / 2) return [180, 150, 60]
      return tone
    })
  }
  for (const p of plan.parks) {
    const stripe = (u: number) => (Math.floor(u / 11) & 1 ? 1.06 : 0.92)
    stamp(p.x, p.z, p.rx, p.rz, p.angle, (u, v, x, z) => {
      const k = Math.hypot(u / p.rx, v / p.rz)
      if (k > 1) return null
      if (p.kind === 'mall') {
        if (Math.abs(Math.abs(u) - p.rx * 0.52) < 4 || Math.abs((Math.abs(v) % 80) - 40) < 2.5) return path
        if (Math.abs(u) < 14 && Math.abs(v) < p.rz * 0.8) return [72, 122, 146]
        return mul(lawn, stripe(v))
      }
      if (p.kind === 'grove') return mul(lawn, 0.68 + noise(x / 19, z / 19, 47) * 0.3)
      if (k > 0.94) return mul(paving, 0.85)
      if (Math.abs(k - 0.62) < 3.2 / p.rz || Math.abs(u - v * 0.5) < 2.4 || Math.abs(u * 0.4 + v) < 2.2)
        return path
      if (k < 0.2) return [76, 126, 140]
      if (k < 0.24) return path
      return mul(lawn, stripe(u + v) * (0.9 + noise(x / 26, z / 26, 48) * 0.22))
    })
  }
  for (const q of plan.yards)
    stamp(q.x, q.z, q.w / 2, q.d / 2, q.angle, (u, v) => {
      const track = Math.abs(((v + q.d / 2) % 14) - 7)
      if (Math.abs(track - 0.72) < 0.5 * Math.max(1, px * 0.6)) return [176, 170, 158]
      if (track < 1.5 && Math.floor(u / 2.2) & 1) return [66, 52, 40]
      return yardTone
    })
  // The market square, cobbled under its awnings
  {
    const m = plan.places.market,
      cobble = mul(paving, 0.93),
      seam = mul(soil, 0.95)
    stamp(m.x, m.z, 68, 68, 0, (u, v, x, z) => {
      if (Math.hypot(u, v) > 62 + noise(x / 9, z / 9, 53) * 6) return null
      return Math.floor((u + 70) / 4.5) % 4 === 0 || Math.floor((v + 70) / 4.5) % 4 === 0 ? seam : cobble
    })
  }
  // The signature plaza: rings and rays round an open centre.
  const stone = mul(paving, 1.14),
    band = mul(rock, 0.92),
    warm = mul(soil, 1.12)
  stamp(plan.plaza.x, plan.plaza.z, 84, 84, 0, (u, v) => {
    const r = Math.hypot(u, v),
      a = Math.atan2(v, u)
    if (Math.max(Math.abs(u), Math.abs(v)) > 70) return mul(paving, 0.9)
    const ring = clamp(Math.max(3 - Math.abs(r - 58), 2 - Math.abs(r - 36), 1.6 - Math.abs(r - 66)) / px + 0.5)
    if (ring > 0) return stone.map((v, i) => lerp(v, band[i], ring))
    if (r < 36) return Math.floor(r / 7) & 1 ? stone : mul(stone, 0.92)
    if (r < 56 && Math.abs(Math.sin(a * 8)) < 0.18) return warm
    return (Math.floor(u / 6) + Math.floor(v / 6)) & 1 ? stone : mul(stone, 0.94)
  })
  // Soft contact shade survives the switch to distant geometry and shadow-map culling.
  // Baked into the ground only. The rubble left by a collapsed building still sits on it.
  for (const lot of plan.lots) {
    const w = lot.w * 0.5,
      d = lot.d * 0.5,
      span = Math.min(13, 3.5 + 0.26 * lot.h)
    const cos = Math.cos(lot.heading),
      sin = Math.sin(lot.heading)
    const r = Math.hypot(w, d) + span
    const x0 = Math.max(0, Math.floor((lot.x - r + half) / px)),
      x1 = Math.min(MAP - 1, Math.ceil((lot.x + r + half) / px))
    const z0 = Math.max(0, Math.floor((lot.z - r + half) / px)),
      z1 = Math.min(MAP - 1, Math.ceil((lot.z + r + half) / px))
    for (let j = z0; j <= z1; j++) {
      const z = (j + 0.5) * px - half - lot.z
      for (let i = x0; i <= x1; i++) {
        const x = (i + 0.5) * px - half - lot.x
        const u = Math.max(0, Math.abs(x * cos + z * sin) - w)
        const v = Math.max(0, Math.abs(z * cos - x * sin) - d)
        const dist = u * u + v * v
        if (dist > span * span) continue
        const cap = 1 - Math.sqrt(dist) / span
        const k = 1 - 0.33 * cap * cap
        const o = (j * MAP + i) * 4
        data[o] *= k
        data[o + 1] *= k
        data[o + 2] *= k
      }
    }
  }
  const t = new T.DataTexture(data, MAP, MAP)
  t.colorSpace = T.SRGBColorSpace
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.anisotropy = 8
  t.needsUpdate = true
  return t
}

export function shoreTexture(plan: Layout) {
  const size = 512,
    step = plan.extent / size,
    half = plan.extent / 2,
    out = new Uint8Array(size * size * 4),
    reach = plan.spec.id === 'selene' ? 240 : plan.spec.id === 'delta' ? 110 : 70
  for (let j = 0, o = 0; j < size; j++)
    for (let i = 0; i < size; i++, o += 4) {
      const d = plan.water((i + 0.5) * step - half, (j + 0.5) * step - half)
      out[o] = 255 * clamp((2 - d) / reach)
      out[o + 3] = 255
    }
  const t = new T.DataTexture(out, size, size)
  t.magFilter = t.minFilter = T.LinearFilter
  t.needsUpdate = true
  return t
}

function geometry(pos: number[], index: number[], extra: Record<string, [number[], number]> = {}) {
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  for (const [name, [data, size]] of Object.entries(extra))
    g.setAttribute(name, new T.Float32BufferAttribute(data, size))
  g.setIndex(index)
  g.computeVertexNormals()
  g.computeBoundingSphere()
  return g
}

export function makeGround(ctx: Context, plan: Layout) {
  const root = new T.Group()
  root.name = 'ground'
  const half = plan.extent / 2,
    { n, y } = plan.grid
  const map = paint(plan)
  const material = new T.MeshStandardMaterial({ map, roughness: 0.95, metalness: 0 })
  const assets = ctx.assets.material
  material.onBeforeCompile = (s) => {
    s.uniforms.grassDetail = { value: assets.aerial_grass_rock_col }
    s.uniforms.paveDetail = { value: assets.concrete_pavers_col }
    s.uniforms.rockDetail = { value: assets.aerial_rocks_02_col }
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW;varying float vUp;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;vUp=normal.y;')
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D grassDetail,paveDetail,rockDetail;varying vec3 vW;varying float vUp;
// A repeated picture divided by its own mean only adds grain, never colour.
float grain(sampler2D t,vec2 p,float s){return clamp(dot(texture2D(t,p/s).rgb,vec3(1.))/max(.02,dot(textureLod(t,p/s,12.).rgb,vec3(1.))),.45,1.7);}`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
vec2 p=vW.xz;float green=smoothstep(.0,.035,diffuseColor.g-max(diffuseColor.r*.96,diffuseColor.b));
float near=1.-smoothstep(150.,650.,length(cameraPosition-vW));
float det=mix(grain(paveDetail,p,3.2),grain(grassDetail,p,7.),green);
diffuseColor.rgb*=mix(1.,det,.75*near+.15)*mix(1.,grain(grassDetail,p,61.),.35+.25*green);
float cliff=smoothstep(.86,.62,vUp);
if(cliff>.001){vec2 q=vec2(p.x+p.y,vW.y*2.2);diffuseColor.rgb*=mix(1.,grain(rockDetail,q,37.),cliff);diffuseColor.rgb*=1.-.22*cliff*step(.5,fract(vW.y/9.+dot(texture2D(rockDetail,p/190.).rgb,vec3(.5))));}`,
      )
  }
  // Chunks, so what is behind the camera is never drawn.
  const span = Math.ceil(n / 6)
  for (let cz = 0; cz < n; cz += span)
    for (let cx = 0; cx < n; cx += span) {
      const w = Math.min(span, n - cx),
        h = Math.min(span, n - cz),
        pos: number[] = [],
        uv: number[] = [],
        normal: number[] = [],
        index: number[] = []
      let top = -100
      const at = (i: number, j: number) =>
        y[Math.min(n, Math.max(0, j)) * (n + 1) + Math.min(n, Math.max(0, i))]
      for (let j = cz; j <= cz + h; j++)
        for (let i = cx; i <= cx + w; i++) {
          const x = i * CELL - half,
            z = j * CELL - half,
            v = at(i, j)
          top = Math.max(top, v)
          pos.push(x, v, z)
          uv.push((x + half) / plan.extent, (z + half) / plan.extent)
          const nx = at(i - 1, j) - at(i + 1, j),
            nz = at(i, j - 1) - at(i, j + 1),
            len = Math.hypot(nx, 2 * CELL, nz)
          normal.push(nx / len, (2 * CELL) / len, nz / len)
        }
      if (top < -5) continue
      for (let j = 0; j < h; j++)
        for (let i = 0; i < w; i++) {
          const a = j * (w + 1) + i,
            b = a + 1,
            c = a + w + 1
          // The same diagonal as the height lookup, so wheels stand exactly on what is drawn.
          index.push(a, c, b, b, c, c + 1)
        }
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
      g.setAttribute('normal', new T.Float32BufferAttribute(normal, 3))
      g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
      g.setIndex(index)
      g.computeBoundingSphere()
      const mesh = new T.Mesh(g, material)
      mesh.receiveShadow = true
      mesh.name = 'terrain'
      mesh.renderOrder = -12
      root.add(mesh)
    }

  // ---- countryside beyond the map, so no city stands on a tray
  const cell = 64,
    reach = Math.ceil((half * 2.3) / cell) * cell,
    cells = Math.round((reach * 2) / cell)
  {
    const pos: number[] = [],
      colour: number[] = [],
      index: number[] = []
    // The colour the painted map ends in, so the join does not show.
    const edge = [0, 0, 0],
      texels = map.image.data as Uint8Array
    let count = 0
    for (let i = 0; i < MAP; i += 7)
      for (const o of [i, i * MAP, i * MAP + MAP - 1, (MAP - 1) * MAP + i]) {
        const x = ((o % MAP) + 0.5) / MAP - 0.5,
          z = (Math.floor(o / MAP) + 0.5) / MAP - 0.5,
          v = plan.ground(x * plan.extent, z * plan.extent)
        if (v < 6 || v > 90) continue
        for (let k = 0; k < 3; k++) edge[k] += texels[o * 4 + k]
        count++
      }
    const grass = count
        ? new T.Color().setRGB(
            edge[0] / count / 255,
            edge[1] / count / 255,
            edge[2] / count / 255,
            T.SRGBColorSpace,
          )
        : new T.Color(plan.palette.grass),
      rock = new T.Color(plan.palette.rock),
      peak = new T.Color(plan.palette.peak),
      sand = new T.Color(plan.palette.beach),
      tone = new T.Color()
    const heights: number[] = []
    for (let j = 0; j <= cells; j++)
      for (let i = 0; i <= cells; i++) {
        const x = i * cell - reach,
          z = j * cell - reach
        const v = plan.ground(x, z)
        heights.push(v)
        // Tuck the inner rim under the detailed ground.
        const inner = Math.max(Math.abs(x), Math.abs(z)) < half
        pos.push(x, inner ? v - 14 : v - 0.2, z)
        tone.copy(grass).multiplyScalar(0.9 + 0.2 * noise(x / 420, z / 420, 51))
        if (v < 6 && plan.water(x, z) < 45) tone.lerp(sand, 0.55)
        tone.lerp(rock, smooth(70, 200, v))
        tone.lerp(peak, smooth(360, 470, v + 160 * (noise(x / 230, z / 230, 52) - 0.5)))
        colour.push(tone.r, tone.g, tone.b)
      }
    for (let j = 0; j < cells; j++)
      for (let i = 0; i < cells; i++) {
        const a = j * (cells + 1) + i,
          b = a + 1,
          c = a + cells + 1,
          x = (i + 0.5) * cell - reach,
          z = (j + 0.5) * cell - reach
        if (Math.max(Math.abs(x), Math.abs(z)) < half - cell) continue
        if (Math.max(heights[a], heights[b], heights[c], heights[c + 1]) < -4) continue
        index.push(a, c, b, b, c, c + 1)
      }
    const g = geometry(pos, index, { color: [colour, 3] })
    // Fields, hedges and woodland, drawn in the shader so no city stands on a bare table.
    const farm = new T.MeshStandardMaterial({ vertexColors: true, roughness: 1 })
    farm.onBeforeCompile = (s) => {
      s.uniforms.grassDetail = { value: assets.aerial_grass_rock_col }
      s.uniforms.woods = { value: plan.spec.id === 'saffron' ? 0 : 1 }
      s.uniforms.fieldTone = { value: new T.Color(plan.palette.soil) }
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vW;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvW=position;')
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform sampler2D grassDetail;uniform float woods;uniform vec3 fieldTone;varying vec3 vW;
float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
vec2 p=vW.xz;vec2 q=mat2(.92,.39,-.39,.92)*p/vec2(150.,105.);float pick=h(floor(q));
float low=(1.-smoothstep(30.,110.,vW.y))*woods;
q+=vec2(vn(p/70.),vn(p/55.))*.18;
diffuseColor.rgb*=mix(1.,.84+.32*h(floor(q)+7.),low*.6);
diffuseColor.rgb=mix(diffuseColor.rgb,fieldTone*.9,low*step(.78,pick)*.5);
float wood=smoothstep(.52,.62,vn(p/310.)*.65+vn(p/90.)*.35)*woods;
float crowns=smoothstep(.3,.75,vn(p/13.));
diffuseColor.rgb*=1.-wood*(.28+.34*crowns);
diffuseColor.rgb*=.9+.2*vn(p/27.);
diffuseColor.rgb*=mix(1.,clamp(dot(texture2D(grassDetail,mat2(.8,.6,-.6,.8)*p/137.).rgb,vec3(1.))/max(.02,dot(textureLod(grassDetail,p/137.,12.).rgb,vec3(1.))),.6,1.5),.25+.4*woods);`,
        )
    }
    const far = new T.Mesh(g, farm)
    far.name = 'countryside'
    far.renderOrder = -11
    root.add(far)
  }

  // ---- stone quays where the city meets the water; Cedar's gorge keeps its own rock
  if (plan.spec.id !== 'cedar') {
    const { d, urban } = plan.grid,
      pos: number[] = [],
      colour: number[] = [],
      index: number[] = []
    const near = (i: number, j: number) => {
      for (let b = -3; b <= 3; b++)
        for (let a = -3; a <= 3; a++) if (urban[clamp(j + b, 0, n) * (n + 1) + clamp(i + a, 0, n)]) return true
      return false
    }
    const stone = new T.Color(plan.palette.walk),
      dark = stone.clone().multiplyScalar(0.45),
      cap = stone.clone().multiplyScalar(1.12)
    const quad = (p: number[][], c: T.Color) => {
      const o = pos.length / 3
      for (const q of p) {
        pos.push(...q)
        colour.push(c.r, c.g, c.b)
      }
      index.push(o, o + 1, o + 2, o, o + 2, o + 3)
    }
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        const k = j * (n + 1) + i,
          v = [d[k], d[k + 1], d[k + n + 2], d[k + n + 1]]
        if (v.every((q) => q >= 0) || v.every((q) => q < 0)) continue
        const x = i * CELL - half,
          z = j * CELL - half
        const corner = [
          [x, z],
          [x + CELL, z],
          [x + CELL, z + CELL],
          [x, z + CELL],
        ]
        const cross: number[][] = []
        for (let e = 0; e < 4; e++) {
          const a = v[e],
            b = v[(e + 1) % 4]
          if (a >= 0 === b >= 0) continue
          const t = a / (a - b),
            p = corner[e],
            q = corner[(e + 1) % 4]
          cross.push([lerp(p[0], q[0], t), lerp(p[1], q[1], t)])
        }
        if (cross.length < 2 || !near(i, j)) continue
        const [[ax, az], [bx, bz]] = cross
        // Which side is land
        const len = Math.hypot(bx - ax, bz - az)
        if (len < 0.5) continue
        let ox = -(bz - az) / len,
          oz = (bx - ax) / len
        const mx = (ax + bx) / 2,
          mz = (az + bz) / 2
        if (plan.water(mx + ox * 4, mz + oz * 4) > plan.water(mx - ox * 4, mz - oz * 4))
          ((ox = -ox), (oz = -oz))
        const top = 2.75,
          face = (px: number, pz: number, h: number, out: number) => [px + ox * out, h, pz + oz * out]
        quad(
          [face(ax, az, -3, 1.4), face(bx, bz, -3, 1.4), face(bx, bz, 0.5, 0.9), face(ax, az, 0.5, 0.9)],
          dark,
        )
        quad(
          [face(ax, az, 0.5, 0.9), face(bx, bz, 0.5, 0.9), face(bx, bz, top, 0.4), face(ax, az, top, 0.4)],
          stone,
        )
        quad(
          [face(ax, az, top, 0.4), face(bx, bz, top, 0.4), face(bx, bz, top, -9), face(ax, az, top, -9)],
          cap,
        )
      }
    if (index.length) {
      const g = geometry(pos, index, { color: [colour, 3] })
      const quays = new T.Mesh(
        g,
        new T.MeshStandardMaterial({
          vertexColors: true,
          roughness: 0.9,
          side: T.DoubleSide,
          flatShading: true,
        }),
      )
      quays.receiveShadow = true
      quays.name = 'quays'
      root.add(quays)
    }
  }

  // ---- the falls at Cedar
  const seconds = { value: 0 }
  if (plan.spec.id === 'cedar') {
    const g = new T.PlaneGeometry(1, 1, 8, 24)
    const fall = new T.ShaderMaterial({
      uniforms: { seconds },
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      vertexShader:
        'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
      fragmentShader: `uniform float seconds;varying vec2 vUv;
float h(vec2 p){return fract(sin(dot(p,vec2(12.9,78.2)))*43758.5);}
float nz(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
void main(){float s=nz(vec2(vUv.x*26.,vUv.y*5.+seconds*2.4))*.6+nz(vec2(vUv.x*60.,vUv.y*11.+seconds*4.))*.4;
float edge=smoothstep(0.,.2,vUv.x)*smoothstep(1.,.8,vUv.x);gl_FragColor=vec4(vec3(.72,.85,.9)*(.7+s*.5),edge*(.45+.55*s+smoothstep(.25,0.,vUv.y)*.5));}`,
    })
    // Where the side creek drops into the gorge, from both ends of its bed.
    for (let z = -700; z < 900; z += 8) {
      const x = 560 + 40 * Math.sin(z / 130)
      const here = plan.water(x, z),
        next = plan.water(x, z + 8)
      if (here < 0 === next < 0) continue
      const sign = here >= 0 ? 1 : -1
      const lipZ = z + 4 - sign * 9,
        top = plan.ground(x, lipZ - sign * 10)
      if (top < 9) continue
      const mesh = new T.Mesh(g, fall)
      mesh.scale.set(30, top + 1, 1)
      mesh.position.set(x, top / 2, z + 4)
      mesh.rotation.x = -sign * 0.32
      mesh.name = 'waterfall'
      mesh.renderOrder = 950
      root.add(mesh)
    }
  }
  const shore = shoreTexture(plan)
  return {
    root,
    shore,
    map,
    update: (t: number) => void (seconds.value = t),
    dispose() {
      const seen = new Set<T.Material>()
      root.traverse((o) => {
        if (!(o instanceof T.Mesh)) return
        o.geometry.dispose()
        seen.add(o.material as T.Material)
      })
      seen.forEach((m) => m.dispose())
      map.dispose()
      shore.dispose()
    },
  }
}
