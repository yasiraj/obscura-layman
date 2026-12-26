/** Carriageways with their paint, pavements, lamps and their glow, parked cars, boats and yard gear. */
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Context } from '../contract'
import { random } from '../util'
import { LIFT, Occ, FINE, type Layout } from './plan'

/** Asphalt, paint and pavement in one shader. `kind` 0 carriageway, 1 junction, 2 pavement. */
function roadMaterial(ctx: Context, plan: Layout) {
  const m = ctx.assets.material
  const material = new T.MeshStandardMaterial({
    roughness: 0.9,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  material.onBeforeCompile = (s) => {
    s.uniforms.asphaltMap = { value: m.asphalt_02_col }
    s.uniforms.paverMap = { value: m.concrete_pavers_col }
    s.uniforms.tarTone = { value: new T.Color(plan.palette.asphalt) }
    s.uniforms.walkTone = { value: new T.Color(plan.palette.walk) }
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec4 road;attribute vec3 ends;varying vec4 vRoad;varying vec3 vEnds;varying vec3 vW;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad=road;vEnds=ends;vW=position;')
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D asphaltMap,paverMap;uniform vec3 tarTone,walkTone;varying vec4 vRoad;varying vec3 vEnds;varying vec3 vW;
float band(float x,float a,float b,float w){return clamp((x-a)/w+.5,0.,1.)*clamp((b-x)/w+.5,0.,1.);}
float grain(sampler2D t,vec2 p,float s){return clamp(dot(texture2D(t,p/s).rgb,vec3(1.))/max(.02,dot(textureLod(t,p/s,12.).rgb,vec3(1.))),.5,1.6);}`,
      )
      .replace(
        '#include <map_fragment>',
        `{
// road: offset across, metres along, edge length, half width. ends: junction radius at each end, kind
float across=vRoad.x,along=vRoad.y,len=vRoad.z,half_=vRoad.w,side=abs(across),w=max(fwidth(across)+fwidth(along),.001)*.7;
vec2 p=vW.xz;float far=length(cameraPosition-vW),close=1.-smoothstep(90.,500.,far);
float patchy=grain(asphaltMap,p,57.);
vec3 c;
if(vEnds.z<1.5){
 c=tarTone*mix(1.,grain(asphaltMap,p,4.5),.25+.6*close)*mix(1.,patchy,.45);
 if(vEnds.z<.5){
  float track=min(abs(side-1.45),abs(side-3.35));c*=1.-.16*smoothstep(.7,0.,track);
  bool wide=half_>8.;float dash=band(mod(along,7.),0.,3.6,w);
  float start=along-vEnds.x,stop=len-along-vEnds.y,inner=step(5.6,start)*step(5.6,stop);
  vec3 white=vec3(.72,.71,.66),yellow=vec3(.78,.52,.08);
  float centre=wide?band(side,.1,.26,w):band(across,-.08,.08,w)*dash;
  c=mix(c,wide?yellow:white,centre*inner*.9);
  float lane=wide?band(side,4.45,4.62,w)*dash:0.;
  float edge=band(half_-side,.35,.52,w);
  c=mix(c,white,max(lane,edge)*inner*.75);
  float zebra=max(step(.5,vEnds.x)*band(start,1.3,4.3,w),step(.5,vEnds.y)*band(stop,1.3,4.3,w))*band(mod(across+40.,1.15),0.,.58,w)*step(side,half_-.5)*step(14.,len-vEnds.x-vEnds.y);
  float line=max(step(.5,vEnds.x)*band(start,5.,5.4,w)*step(across,0.),step(.5,vEnds.y)*band(stop,5.,5.4,w)*step(0.,across))*step(side,half_-.4);
  c=mix(c,white,max(zebra,line)*.85);
  c=mix(c,c*.6,smoothstep(half_-.9,half_-.05,side));
 }
}else{
 float det=grain(paverMap,p,2.6);c=walkTone*mix(1.,det,.35+.55*close)*mix(1.,patchy,.25);
 vec2 slab=abs(fract(p/1.8)-.5);c*=1.-.16*close*band(max(slab.x,slab.y),.475,.6,w/1.8);
 if(vEnds.z<2.5){float curb=band(side,half_,half_+.32,w);c=mix(c,walkTone*1.35,curb);c*=1.-.25*band(side,half_+.32,half_+.46,w);}
}
diffuseColor.rgb=c;}`,
      )
  }
  return material
}

/** Accumulates road triangles. */
function paver(plan: Layout) {
  const pos: number[] = [],
    road: number[] = [],
    ends: number[] = [],
    index: number[] = []
  const vertex = (x: number, z: number, lift: number, r: number[], e: number[]) => {
    pos.push(x, plan.surface(x, z) + lift, z)
    road.push(...r)
    ends.push(...e)
    return pos.length / 3 - 1
  }
  return {
    /** A strip along a street; `offs` are positions across, ascending. */
    strip(
      ax: number,
      az: number,
      bx: number,
      bz: number,
      offs: number[],
      lift: number,
      half: number,
      e: number[],
    ) {
      const len = Math.hypot(bx - ax, bz - az),
        ux = (bx - ax) / len,
        uz = (bz - az) / len,
        n = Math.max(1, Math.ceil(len / 7)),
        first = pos.length / 3
      for (let i = 0; i <= n; i++) {
        const s = (len * i) / n
        for (const o of offs) vertex(ax + ux * s - uz * o, az + uz * s + ux * o, lift, [o, s, len, half], e)
      }
      const w = offs.length
      for (let i = 0; i < n; i++)
        for (let j = 0; j < w - 1; j++) {
          const a = first + i * w + j,
            b = a + 1,
            c = a + w,
            d = c + 1
          index.push(a, b, c, b, d, c)
        }
    },
    disc(x: number, z: number, r: number, lift: number, kind: number) {
      const sides = 14,
        o = vertex(x, z, lift, [0, 0, 0, r], [0, 0, kind])
      for (let i = 0; i < sides; i++) {
        const a = (i / sides) * Math.PI * 2
        vertex(x + Math.cos(a) * r, z + Math.sin(a) * r, lift, [0, 0, 0, r], [0, 0, kind])
      }
      for (let i = 0; i < sides; i++) index.push(o, o + 1 + ((i + 1) % sides), o + 1 + i)
    },
    geometry() {
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
      const normal = new Float32Array(pos.length)
      for (let i = 1; i < normal.length; i += 3) normal[i] = 1
      g.setAttribute('normal', new T.BufferAttribute(normal, 3))
      g.setAttribute('road', new T.Float32BufferAttribute(road, 4))
      g.setAttribute('ends', new T.Float32BufferAttribute(ends, 3))
      g.setIndex(index)
      g.computeBoundingSphere()
      return g
    },
  }
}

const paint = (g: T.BufferGeometry, colour: string) => {
  const flat = g.index ? g.toNonIndexed() : g
  flat.deleteAttribute('uv')
  const c = new T.Color(colour),
    n = flat.getAttribute('position').count
  flat.setAttribute(
    'color',
    new T.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3),
  )
  return flat
}
const cube = (x: number, y: number, z: number, w: number, h: number, d: number, colour: string) =>
  paint(new T.BoxGeometry(w, h, d).translate(x, y, z), colour)
const merge = (list: T.BufferGeometry[]) => {
  const out = mergeGeometries(list)!
  list.forEach((g) => g.dispose())
  return out
}

type Spot = {
  x: number
  y: number
  z: number
  heading: number
  colour?: string
  scale?: [number, number, number]
}

export function makeStreets(ctx: Context, plan: Layout) {
  const root = new T.Group()
  root.name = 'streets'
  const geometries: T.BufferGeometry[] = [],
    materials: T.Material[] = [],
    textures: T.Texture[] = []
  const rnd = random(plan.spec.seed + 404)
  const tar = roadMaterial(ctx, plan)
  materials.push(tar)
  const { roads, edges } = plan
  const widest = roads.nodes.map(() => 0),
    degree = roads.nodes.map((_, i) => roads.links[i].length)
  for (const e of edges) {
    widest[e.a] = Math.max(widest[e.a], e.half)
    widest[e.b] = Math.max(widest[e.b], e.half)
  }

  // ---- surfaces, in tiles so only what is in view is drawn
  const tiles = new Map<string, ReturnType<typeof paver>>()
  const tile = (x: number, z: number) => {
    const key = `${Math.floor(x / 900)}:${Math.floor(z / 900)}`
    let t = tiles.get(key)
    if (!t) tiles.set(key, (t = paver(plan)))
    return t
  }
  for (const e of edges) {
    const a = roads.nodes[e.a],
      b = roads.nodes[e.b],
      p = tile(a.x, a.z),
      h = e.half,
      junction = (i: number) => (degree[i] > 2 ? widest[i] : 0)
    p.strip(a.x, a.z, b.x, b.z, [-h, -h * 0.5, 0, h * 0.5, h], 0.125, h, [junction(e.a), junction(e.b), 0])
    const walk = e.bridge >= 0 ? 2.6 : 3.6
    for (const side of [-1, 1]) {
      const offs = [h, h + walk].map((v) => v * side).sort((x, y) => x - y)
      p.strip(a.x, a.z, b.x, b.z, offs, 0.075, h, [0, 0, 2])
    }
  }
  roads.nodes.forEach((n, i) => {
    if (!degree[i]) return
    const p = tile(n.x, n.z)
    if (degree[i] === 2) {
      const [a, b] = roads.links[i].map((j) => roads.nodes[j])
      const turn = Math.abs(
        Math.atan2(
          (a.x - n.x) * (b.z - n.z) - (a.z - n.z) * (b.x - n.x),
          (a.x - n.x) * (b.x - n.x) + (a.z - n.z) * (b.z - n.z),
        ),
      )
      if (Math.PI - turn < 0.07) return
    }
    p.disc(n.x, n.z, widest[i], degree[i] > 2 ? 0.14 : 0.118, 1)
    // Outer corners of the pavement
    p.disc(n.x, n.z, widest[i] + 3.6, 0.06, 3)
  })
  for (const t of tiles.values()) {
    const g = t.geometry()
    geometries.push(g)
    const mesh = new T.Mesh(g, tar)
    mesh.receiveShadow = true
    mesh.name = 'road'
    mesh.renderOrder = -13
    root.add(mesh)
  }

  // ---- instanced furniture, again tiled
  const solid = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.1 })
  materials.push(solid)
  const m4 = new T.Matrix4(),
    q = new T.Quaternion(),
    up = new T.Vector3(0, 1, 0),
    pos = new T.Vector3(),
    size = new T.Vector3(),
    tone = new T.Color()
  const culled: { mesh: T.InstancedMesh; x: number; z: number; far: number }[] = []
  function scatter(
    name: string,
    geometry: T.BufferGeometry,
    material: T.Material,
    spots: Spot[],
    o: { far?: number; shadow?: boolean; order?: number } = {},
  ) {
    geometries.push(geometry)
    const groups = new Map<string, Spot[]>()
    for (const s of spots) {
      const key = `${Math.floor(s.x / 800)}:${Math.floor(s.z / 800)}`
      const list = groups.get(key)
      list ? list.push(s) : groups.set(key, [s])
    }
    for (const list of groups.values()) {
      const mesh = new T.InstancedMesh(geometry, material, list.length)
      let x = 0,
        z = 0
      list.forEach((s, i) => {
        x += s.x
        z += s.z
        mesh.setMatrixAt(
          i,
          m4.compose(
            pos.set(s.x, s.y, s.z),
            q.setFromAxisAngle(up, -s.heading),
            size.set(...(s.scale ?? [1, 1, 1])),
          ),
        )
        if (s.colour) mesh.setColorAt(i, tone.set(s.colour))
      })
      mesh.computeBoundingSphere()
      mesh.name = name
      mesh.castShadow = o.shadow ?? false
      mesh.receiveShadow = true
      mesh.renderOrder = o.order ?? -12
      root.add(mesh)
      culled.push({ mesh, x: x / list.length, z: z / list.length, far: o.far ?? 1e9 })
    }
  }
  const { m, bits } = plan.occ,
    half = plan.extent / 2
  const open = (x: number, z: number, block: number) => {
    const i = Math.floor((x + half) / FINE),
      j = Math.floor((z + half) / FINE)
    return i >= 0 && j >= 0 && i < m && j < m && !(bits[j * m + i] & block)
  }

  // ---- lamps, benches and bins along the pavements
  const lamps: Spot[] = [],
    pools: Spot[] = [],
    benches: Spot[] = []
  let along = 0
  for (const e of edges) {
    const a = roads.nodes[e.a],
      b = roads.nodes[e.b],
      len = Math.hypot(b.x - a.x, b.z - a.z),
      ux = (b.x - a.x) / len,
      uz = (b.z - a.z) / len
    for (; along < len; along += 38) {
      const s = along,
        side = Math.floor(s / 38 + e.a) & 1 ? 1 : -1,
        off = e.half + 0.75,
        x = a.x + ux * s - uz * off * side,
        z = a.z + uz * s + ux * off * side
      if (e.bridge < 0 && !open(x, z, Occ.lane | Occ.lot)) continue
      const inward = Math.atan2(uz * side, ux * side)
      lamps.push({ x, y: plan.surface(x, z), z, heading: inward })
      const px = x + uz * side * 2.2,
        pz = z - ux * side * 2.2
      pools.push({ x: px, y: plan.surface(px, pz) + 0.24, z: pz, heading: inward })
      if (e.bridge < 0 && rnd() < 0.22) {
        const back = e.half + 2.9,
          bx = a.x + ux * (s + 4) - uz * back * side,
          bz = a.z + uz * (s + 4) + ux * back * side
        if (open(bx, bz, Occ.lane | Occ.lot))
          benches.push({
            x: bx,
            y: plan.surface(bx, bz) + LIFT,
            z: bz,
            heading: Math.atan2(ux, -uz) + Math.PI / 2,
          })
      }
    }
    along -= len
  }
  const lampHead = new T.MeshStandardMaterial({ color: '#d8d2c4', emissive: '#ffb765', emissiveIntensity: 0 })
  materials.push(lampHead)
  // The arm reaches toward -Z, turned to point over the road.
  scatter(
    'lamps',
    merge([cube(0, 3.6, 0, 0.2, 7.2, 0.2, '#3a4045'), cube(0, 7.1, -0.9, 0.14, 0.14, 1.8, '#3a4045')]),
    solid,
    lamps,
    { far: 1500 },
  )
  scatter('lampHeads', new T.BoxGeometry(0.5, 0.22, 0.85).translate(0, 7.02, -1.75), lampHead, lamps, {
    far: 2600,
  })
  const glow = new Uint8Array(32 * 32 * 4)
  for (let j = 0, i = 0; j < 32; j++)
    for (let k = 0; k < 32; k++, i += 4) {
      const d = Math.hypot(k - 15.5, j - 15.5) / 15.5
      glow[i] = glow[i + 1] = glow[i + 2] = 255 * Math.pow(Math.max(0, 1 - d), 1.8)
      glow[i + 3] = 255
    }
  const halo = new T.DataTexture(glow, 32, 32)
  halo.magFilter = halo.minFilter = T.LinearFilter
  halo.needsUpdate = true
  textures.push(halo)
  const pool = new T.MeshBasicMaterial({
    map: halo,
    color: '#ffa550',
    blending: T.AdditiveBlending,
    transparent: true,
    depthWrite: false,
    opacity: 0,
    fog: false,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
  })
  materials.push(pool)
  scatter('lampGlow', new T.PlaneGeometry(17, 17).rotateX(-Math.PI / 2), pool, pools, { far: 4200, order: 920 })
  scatter(
    'benches',
    merge([
      cube(0, 0.45, 0, 2, 0.12, 0.6, '#8a5f3c'),
      cube(0, 0.85, 0.3, 2, 0.45, 0.1, '#8a5f3c'),
      cube(-0.8, 0.22, 0, 0.1, 0.44, 0.5, '#33383c'),
      cube(0.8, 0.22, 0, 0.1, 0.44, 0.5, '#33383c'),
    ]),
    solid,
    benches,
    { far: 420 },
  )

  // The same lamp light as a map, so people on the pavements stand in it.
  const side = 1024,
    lit = new Uint8Array(side * side * 4)
  for (const s of pools) {
    const cx = ((s.x + half) / plan.extent) * side,
      cz = ((s.z + half) / plan.extent) * side,
      r = (11 / plan.extent) * side
    for (let j = Math.max(0, Math.floor(cz - r)); j <= Math.min(side - 1, cz + r); j++)
      for (let i = Math.max(0, Math.floor(cx - r)); i <= Math.min(side - 1, cx + r); i++) {
        const d = Math.hypot(i + 0.5 - cx, j + 0.5 - cz) / r
        if (d < 1) lit[(j * side + i) * 4] = Math.max(lit[(j * side + i) * 4], 150 * (1 - d))
      }
  }
  const light = new T.DataTexture(lit, side, side)
  light.magFilter = light.minFilter = T.LinearFilter
  light.needsUpdate = true
  textures.push(light)

  // ---- cars at the kerb
  const paints = ['#b9bcc0', '#2b2e33', '#8b2f2a', '#2f4f79', '#d9d6cd', '#4c6b55', '#c8913a', '#6a6f76']
  const carBody = merge([
    cube(0, 0.62, 0, 1.84, 0.62, 4.35, '#ffffff'),
    cube(0, 1.15, 0.25, 1.68, 0.52, 2.2, '#57636d'),
    cube(0, 1.45, 0.3, 1.6, 0.1, 1.75, '#ffffff'),
    ...[-0.85, 0.85].flatMap((x) => [-1.4, 1.4].map((z) => cube(x, 0.34, z, 0.24, 0.68, 0.68, '#141416'))),
  ])
  scatter(
    'parked',
    carBody,
    solid,
    plan.parked.map((c) => ({
      x: c.x,
      z: c.z,
      y: plan.surface(c.x, c.z) + LIFT,
      heading: c.heading,
      colour: paints[Math.floor(rnd() * paints.length)],
    })),
    { far: 1100, shadow: true },
  )

  // ---- jetties and moored boats along city waterfronts
  const piers: Spot[] = [],
    boats: Spot[] = []
  const placed: [number, number][] = []
  for (const e of edges) {
    if (e.bridge >= 0) continue
    const a = roads.nodes[e.a]
    if (plan.water(a.x, a.z) > 120 || rnd() > 0.4) continue
    // Walk toward the water from the street.
    const gx = plan.water(a.x + 6, a.z) - plan.water(a.x - 6, a.z),
      gz = plan.water(a.x, a.z + 6) - plan.water(a.x, a.z - 6),
      g = Math.hypot(gx, gz)
    if (g < 4) continue
    const ux = -gx / g,
      uz = -gz / g,
      reach = plan.water(a.x, a.z),
      sx = a.x + ux * reach,
      sz = a.z + uz * reach
    if (Math.abs(sx) > half - 60 || Math.abs(sz) > half - 60 || plan.water(sx + ux * 34, sz + uz * 34) > -20)
      continue
    if (placed.some(([x, z]) => Math.hypot(x - sx, z - sz) < 55)) continue
    if (
      plan.bridges.some((o) => Math.hypot((o.ax + o.bx) / 2 - sx, (o.az + o.bz) / 2 - sz) < o.length / 2 + 30)
    )
      continue
    placed.push([sx, sz])
    const heading = Math.atan2(ux, -uz),
      length = 16 + rnd() * 16
    piers.push({ x: sx + (ux * length) / 2, y: 0, z: sz + (uz * length) / 2, heading, scale: [1, 1, length] })
    for (let s = 8; s < length; s += 9)
      for (const side of [-1, 1])
        if (rnd() < 0.55)
          boats.push({
            x: sx + ux * s - uz * side * 4,
            y: -0.1,
            z: sz + uz * s + ux * side * 4,
            heading: heading + Math.PI / 2 + (rnd() - 0.5) * 0.2,
            colour: rnd() < 0.6 ? '#f1eee6' : paints[Math.floor(rnd() * paints.length)],
          })
  }
  scatter(
    'jetties',
    merge([
      cube(0, 1.35, 0, 3.4, 0.35, 1, '#8d7a60'),
      cube(-1.4, 0, 0.4, 0.4, 3, 0.02, '#4c4033'),
      cube(1.4, 0, -0.4, 0.4, 3, 0.02, '#4c4033'),
    ]),
    solid,
    piers,
    { far: 2500 },
  )
  scatter(
    'boats',
    merge([
      cube(0, 0.45, 0.4, 2.2, 0.8, 5.2, '#ffffff'),
      paint(
        new T.ConeGeometry(1.1, 2, 4)
          .rotateX(-Math.PI / 2)
          .rotateZ(Math.PI / 4)
          .scale(1, 0.5, 1)
          .translate(0, 0.45, -3.2),
        '#ffffff',
      ),
      cube(0, 1.15, 1, 1.5, 0.7, 2, '#b9c4cc'),
    ]),
    solid,
    boats,
    { far: 1600, shadow: true },
  )

  // ---- Ferrum's working yards: container stacks, cranes and tanks
  if (plan.spec.id === 'ferrum') {
    const stacks: Spot[] = [],
      cranes: Spot[] = [],
      tanks: Spot[] = []
    const tones = ['#a4432e', '#2f5d78', '#b98b2c', '#4f6b45', '#8c8f94', '#7a3b56']
    for (const q of plan.yards) {
      const c = Math.cos(q.angle),
        s = Math.sin(q.angle)
      for (let u = -q.w / 2 + 12; u < q.w / 2 - 12; u += 15)
        for (let v = -q.d / 2 + 14; v < q.d / 2 - 8; v += 28) {
          const x = q.x + u * c - v * s,
            z = q.z + u * s + v * c
          if (plan.water(x, z) < 12 || !open(x, z, Occ.road) || rnd() < 0.3) continue
          for (let k = 0, high = 1 + Math.floor(rnd() * 3); k < high; k++)
            stacks.push({
              x,
              y: plan.ground(x, z) + k * 2.65,
              z,
              heading: q.angle,
              colour: tones[Math.floor(rnd() * tones.length)],
            })
        }
    }
    // Cranes stand on the lips of the basins and along the quays.
    for (let x = -700; x < 1700; x += 60)
      for (let z = -420; z < 1000; z += 12) {
        const d = plan.water(x, z)
        if (d < 8 || d > 20 || !open(x, z, Occ.road | Occ.lot) || rnd() > 0.35) continue
        if (cranes.some((o) => Math.hypot(o.x - x, o.z - z) < 75)) continue
        const gx = plan.water(x + 6, z) - plan.water(x - 6, z),
          gz = plan.water(x, z + 6) - plan.water(x, z - 6)
        cranes.push({ x, y: plan.ground(x, z), z, heading: Math.atan2(-gx, gz) })
      }
    for (let i = 0; i < 400 && tanks.length < 40; i++) {
      const x = 700 + rnd() * 1500,
        z = 250 + rnd() * 900 - 600
      if (
        plan.water(x, z) < 30 ||
        !open(x, z, 15) ||
        !open(x + 14, z, 15) ||
        !open(x - 14, z, 15) ||
        !open(x, z + 14, 15)
      )
        continue
      if (tanks.some((o) => Math.hypot(o.x - x, o.z - z) < 34)) continue
      const r = 0.7 + rnd() * 0.6
      tanks.push({ x, y: plan.ground(x, z), z, heading: 0, scale: [r, r, r] })
    }
    scatter('containers', cube(0, 1.3, 0, 12.2, 2.6, 2.5, '#ffffff'), solid, stacks, { shadow: true })
    scatter(
      'cranes',
      merge([
        ...[-7, 7].flatMap((x) => [-6, 6].map((z) => cube(x, 17, z, 1.4, 34, 1.4, '#c56a2c'))),
        cube(0, 34.5, 0, 17, 2.4, 14, '#c56a2c'),
        cube(0, 37, -12, 3, 1.8, 52, '#d9822f'),
        cube(0, 40, 6, 5, 4, 7, '#d9d3c4'),
        cube(0, 46, 0, 1.2, 14, 1.2, '#c56a2c'),
        cube(0, 27, -30, 0.3, 19, 0.3, '#222629'),
      ]),
      solid,
      cranes,
      { shadow: true },
    )
    scatter(
      'tanks',
      merge([
        paint(new T.CylinderGeometry(12, 12, 14, 20).translate(0, 7, 0), '#c9c6bd'),
        paint(
          new T.SphereGeometry(12, 20, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.25, 1).translate(0, 14, 0),
          '#b4ada0',
        ),
      ]),
      solid,
      tanks,
      { shadow: true },
    )
  }

  // ---- market awnings around the market square
  const stalls: Spot[] = []
  const market = plan.places.market
  for (let i = 0; i < 700 && stalls.length < 46; i++) {
    const x = market.x + (rnd() - 0.5) * 130,
      z = market.z + (rnd() - 0.5) * 130
    if (!open(x, z, 15) || !open(x + 3, z + 3, 15) || !open(x - 3, z - 3, 15) || plan.water(x, z) < 8) continue
    if (stalls.some((o) => Math.hypot(o.x - x, o.z - z) < 6)) continue
    stalls.push({
      x,
      y: plan.ground(x, z),
      z,
      heading: (Math.floor(rnd() * 4) * Math.PI) / 2,
      colour: ['#c84b35', '#e0a93a', '#2f7d8c', '#e8e2d2', '#8a4a7d'][Math.floor(rnd() * 5)],
    })
  }
  scatter(
    'stalls',
    merge([
      paint(new T.ConeGeometry(2.7, 1.1, 4).rotateY(Math.PI / 4).translate(0, 3, 0), '#ffffff'),
      cube(0, 0.6, 0, 2.6, 1, 1.4, '#9b7a52'),
      cube(1.7, 1.3, 1.7, 0.1, 2.6, 0.1, '#55483a'),
      cube(-1.7, 1.3, -1.7, 0.1, 2.6, 0.1, '#55483a'),
    ]),
    solid,
    stalls,
    { far: 900, shadow: true },
  )

  return {
    root,
    light,
    update(eye: T.Vector3) {
      const lit = ctx.sky.state.lamps.value
      lampHead.emissiveIntensity = lit * 5
      pool.opacity = lit * 0.5
      for (const c of culled) {
        c.mesh.visible = Math.hypot(c.x - eye.x, eye.y, c.z - eye.z) < c.far + 500
        if (c.mesh.name === 'lampGlow') c.mesh.visible &&= lit > 0.05
      }
    },
    dispose() {
      for (const c of culled) c.mesh.dispose()
      geometries.forEach((g) => g.dispose())
      materials.forEach((x) => x.dispose())
      textures.forEach((x) => x.dispose())
    },
  }
}
