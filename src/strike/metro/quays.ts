/** Stone quay walls and the paved edge behind them, wherever the built-up city meets the water. */
import * as T from 'three'
import type { Context } from '../contract'
import { clamp, lerp, smooth } from '../util'
import { GROUND_GLSL, lamplight, LAMPS, layers, lean, tones } from './ground'
import { CELL, type Layout } from './plan'

const TOP = 2.75,
  STEP = 4,
  DEEP = 9

type Point = [number, number]

/** Lines along the shore with land on one fixed side, joined up from the terrain grid. */
function shoreLines(plan: Layout) {
  const { n, d, urban } = plan.grid,
    half = plan.extent / 2
  const near = (i: number, j: number) => {
    for (let b = -3; b <= 3; b++)
      for (let a = -3; a <= 3; a++) if (urban[clamp(j + b, 0, n) * (n + 1) + clamp(i + a, 0, n)]) return true
    return false
  }
  const key = ([x, z]: Point) => `${x.toFixed(2)},${z.toFixed(2)}`
  const next = new Map<string, { a: Point; b: Point }>(),
    ends = new Set<string>()
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * (n + 1) + i,
        v = [d[k], d[k + 1], d[k + n + 2], d[k + n + 1]]
      if (v.every((q) => q >= 0) || v.every((q) => q < 0) || !near(i, j)) continue
      const x = i * CELL - half,
        z = j * CELL - half
      const corner: Point[] = [
        [x, z],
        [x + CELL, z],
        [x + CELL, z + CELL],
        [x, z + CELL],
      ]
      const cross: Point[] = []
      for (let e = 0; e < 4; e++) {
        const a = v[e],
          b = v[(e + 1) % 4]
        if (a >= 0 === b >= 0) continue
        const t = a / (a - b),
          p = corner[e],
          q = corner[(e + 1) % 4]
        cross.push([lerp(p[0], q[0], t), lerp(p[1], q[1], t)])
      }
      for (let c = 0; c + 1 < cross.length; c += 2) {
        let a = cross[c],
          b = cross[c + 1]
        const len = Math.hypot(b[0] - a[0], b[1] - a[1])
        if (len < 0.01) continue
        // Land lies towards (tz, -tx) of the direction of travel.
        const ox = ((b[1] - a[1]) / len) * 4,
          oz = (-(b[0] - a[0]) / len) * 4,
          mx = (a[0] + b[0]) / 2,
          mz = (a[1] + b[1]) / 2
        if (plan.water(mx + ox, mz + oz) < plan.water(mx - ox, mz - oz)) [a, b] = [b, a]
        next.set(key(a), { a, b })
        ends.add(key(b))
      }
    }
  const lines: { points: Point[]; closed: boolean }[] = []
  const walk = (from: string) => {
    const points: Point[] = []
    let at = from
    for (let s = next.get(at); s; s = next.get(at)) {
      next.delete(at)
      if (!points.length) points.push(s.a)
      points.push(s.b)
      at = key(s.b)
    }
    if (points.length > 1) lines.push({ points, closed: at === from && points.length > 3 })
  }
  // Open lines from their first point, then whatever is left goes round in circles.
  for (const k of [...next.keys()]) if (!ends.has(k)) walk(k)
  for (const k of [...next.keys()]) if (next.has(k)) walk(k)
  return lines
}

/** Even spacing with the corners of the grid rounded off. */
function even(points: Point[], closed: boolean): Point[] {
  const run = [0]
  for (let i = 1; i < points.length; i++)
    run.push(run[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]))
  const total = run[run.length - 1],
    m = Math.max(2, Math.round(total / STEP))
  let out: Point[] = []
  for (let i = 0, k = 0; i <= m; i++) {
    const s = (i / m) * total
    while (k < points.length - 2 && s > run[k + 1]) k++
    const f = clamp((s - run[k]) / Math.max(1e-6, run[k + 1] - run[k]))
    out.push([lerp(points[k][0], points[k + 1][0], f), lerp(points[k][1], points[k + 1][1], f)])
  }
  if (closed) out.pop()
  for (let pass = 0; pass < 3; pass++) {
    const l = out.length
    out = out.map((p, i) => {
      let x = 0,
        z = 0,
        w = 0
      const r = closed ? 2 : Math.min(2, i, l - 1 - i)
      for (let k = -r; k <= r; k++) {
        const q = out[(i + k + l) % l]
        x += q[0]
        z += q[1]
        w++
      }
      return w ? [x / w, z / w] : p
    })
  }
  if (closed) out.push(out[0])
  return out
}

const PAINT = `
// quay: metres along, metres in from the edge, part (0 wall, 1 coping, 2 deck)
float along=vQuay.x,inward=vQuay.y,part=vQuay.z,rough=.9;vec2 p=vW.xz;vec3 c;
float pw=max(length(fwidth(vW))*.6,.003),close=1.-smoothstep(.1,.6,pw);
float big=gn(p/19.),blot=gn(p/3.7);
if(part<.5){
 vec2 q=vec2(along,vW.y+4.);float row=floor(q.y/.55);
 vec2 b=vec2(q.x/1.45+mod(row,2.)*.5+.13*gh(vec2(row,3.)),q.y/.55);vec2 id=floor(b),f=fract(b);float t=gh(id);
 vec2 j=min(f,1.-f)*vec2(1.45,.55);
 c=surf(tone[11]*.8,ratio(11,q,3.1).rgb,.3)*(.78+.4*t);
 c=mix(c,c*vec3(1.08,.98,.86),step(.6,fract(t*7.)));
 c*=1.-.5*(1.-smoothstep(.012,.03+pw,min(j.x,j.y)))*close;
 // rust and rain below the coping, weed and wet up to the high-water mark
 float runs=smoothstep(.5,.85,gn(vec2(along*1.7,3.))*.7+.3*gn(vec2(along*.35,vW.y*.4)));
 c*=1.-.34*runs*smoothstep(.4,2.6,vW.y);
 float tide=1.15+(gn(vec2(along*.6,7.))-.5)*.5;
 float weed=smoothstep(tide+.12,tide-.35,vW.y);
 c=mix(c,vec3(.028,.036,.02)*(.6+.9*gn(vec2(along*2.3,vW.y*3.))),weed*.88);
 c=mix(c,c*1.35+.015,smoothstep(.12,.0,abs(vW.y-tide-.14))*.5);
 rough=mix(.92,.35,weed);
}else if(part<1.5){
 float s=along/1.6;float t=gh(vec2(floor(s),5.));float j=min(fract(s),1.-fract(s))*1.6;
 c=surf(tone[11]*1.12,ratio(11,p,2.3).rgb,.25)*(.86+.24*t)*(1.-.18*blot);
 c*=1.-.45*(1.-smoothstep(.01,.022+pw,j))*close;
}else{
 vec2 q=vec2(along,inward);vec2 g=q/vec2(1.2,.8);g.x+=mod(floor(g.y),2.)*.5;vec2 id=floor(g),f=fract(g);float t=gh(id+9.);
 c=surf(tone[6]*1.2,ratio(6,p,3.4).rgb,.3)*(.88+.2*t*close)*(.86+.26*big);
 vec2 j=min(f,1.-f)*vec2(1.2,.8);
 c*=1.-.3*(1.-smoothstep(.008,.02+pw,min(j.x,j.y)))*close;
 c*=1.-.26*smoothstep(.55,.8,blot)-.12*step(.9,t)*close;
 // earth and grass creep in from the land side
 float edge=smoothstep(5.6,8.6,inward+(gn(p/2.1)-.5)*3.4+(blot-.5)*2.);
 vec3 earth=surf(mix(tone[2],tone[1],smoothstep(.35,.7,big)),ratio(2,p,3.7).rgb,.6);
 c=mix(c,earth,edge);
}
c*=1.-wet*.3;rough=mix(rough,.35,wet);
diffuseColor.rgb=c;
`

export function makeQuays(ctx: Context, plan: Layout) {
  const root = new T.Group()
  root.name = 'quays'
  const pos: number[] = [],
    quay: number[] = [],
    index: number[] = []
  const posts: T.Matrix4[] = []
  for (const { points, closed } of shoreLines(plan)) {
    const line = even(points, closed),
      m = line.length
    if (m < 4) continue
    const rows = line.map((p, i) => {
      const a = line[i ? i - 1 : closed ? m - 2 : 0],
        b = line[i < m - 1 ? i + 1 : closed ? 1 : m - 1]
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1
      return { x: p[0], z: p[1], nx: (b[1] - a[1]) / len, nz: -(b[0] - a[0]) / len }
    })
    const strips = rows.map((r, i) => {
      const a = rows[i ? i - 1 : closed ? m - 2 : 0],
        b = rows[i < m - 1 ? i + 1 : closed ? 1 : m - 1]
      // Bending towards the land, the deck must stay inside the bend.
      const bend = Math.hypot(b.nx - a.nx, b.nz - a.nz) / (2 * STEP)
      const into = (b.nx - a.nx) * (b.x - a.x) + (b.nz - a.nz) * (b.z - a.z) < 0
      const room = into && bend > 1e-4 ? Math.max(1.5, 0.8 / bend) : DEEP
      // An open end runs down into the beach like a slipway.
      const end = closed ? 1 : smooth(0, 5, Math.min(i, m - 1 - i))
      const top = lerp(-0.8, TOP, end),
        deep = Math.min(room, lerp(4, DEEP, end))
      if (end === 1 && i % 4 === 2) {
        const turn = Math.atan2(r.nx, r.nz)
        posts.push(new T.Matrix4().makeRotationY(turn).setPosition(r.x + r.nx * -0.1, TOP, r.z + r.nz * -0.1))
      }
      const at = (out: number, y: number, part: number) => {
        pos.push(r.x - r.nx * out, y, r.z - r.nz * out)
        quay.push(i * STEP, 1 - out, part)
      }
      const o = 1
      return {
        first: (() => {
          const first = pos.length / 3
          at(o + 1, -3.2, 0)
          at(o + 0.55, 0.4 + (top - TOP), 0)
          at(o + 0.55, 0.4 + (top - TOP), 0)
          at(o + 0.15, top - 0.32, 0)
          at(o + 0.35, top - 0.32, 1)
          at(o + 0.35, top, 1)
          at(o + 0.35, top, 1)
          at(o - 0.45, top, 1)
          at(o - 0.45, top - 0.015, 2)
          at(o - deep, top - 0.05, 2)
          at(o - deep, top - 0.05, 2)
          at(o - deep - 0.25, top - 1.6, 2)
          return first
        })(),
      }
    })
    for (let i = 0; i < m - 1; i++)
      for (let k = 0; k < 12; k += 2) {
        const p = strips[i].first + k,
          q = strips[i + 1].first + k
        index.push(p, q, q + 1, p, q + 1, p + 1)
      }
  }
  if (!index.length) return root

  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  g.setAttribute('quay', new T.Float32BufferAttribute(quay, 3))
  g.setIndex(index)
  g.computeVertexNormals()
  g.computeBoundingSphere()
  const pictures = layers(ctx.assets.material),
    tone = tones(plan),
    wet = ctx.sky.state.rain ?? { value: ctx.sky.state.preset?.rain ?? 0 }
  const material = new T.MeshStandardMaterial({ roughness: 0.9 })
  material.customProgramCacheKey = () => 'strike-quay'
  material.onBeforeCompile = (s) => {
    s.uniforms.layers = { value: pictures.texture }
    s.uniforms.grain = { value: pictures.noise }
    s.uniforms.mean = { value: pictures.mean }
    s.uniforms.tone = { value: tone }
    s.uniforms.wet = wet
    s.uniforms.lean = lean
    Object.assign(s.uniforms, lamplight)
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec3 quay;varying vec3 vQuay;varying vec3 vW;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvQuay=quay;vW=position;')
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>\n${GROUND_GLSL}\nuniform vec3 tone[12];varying vec3 vQuay;varying vec3 vW;`,
      )
      .replace('#include <map_fragment>', `float quayRough=.9;{${PAINT}quayRough=rough;}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=quayRough;')
      .replace('#include <emissivemap_fragment>', LAMPS)
  }
  const wall = new T.Mesh(g, material)
  wall.receiveShadow = true
  root.add(wall)

  const outline = [
    [0.27, 0],
    [0.27, 0.05],
    [0.15, 0.08],
    [0.13, 0.38],
    [0.21, 0.46],
    [0.21, 0.52],
    [0.12, 0.6],
    [0, 0.62],
  ].map(([x, y]) => new T.Vector2(x, y))
  const bollards = new T.InstancedMesh(
    new T.LatheGeometry(outline, 8),
    new T.MeshStandardMaterial({ color: '#23262a', roughness: 0.55, metalness: 0.5 }),
    posts.length,
  )
  posts.forEach((q, i) => bollards.setMatrixAt(i, q))
  bollards.computeBoundingSphere()
  root.add(bollards)
  return root
}
