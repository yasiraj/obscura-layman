/** Carriageways with their paint, pavements, lamps and their glow, parked cars, boats and yard gear. */
import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Context } from '../contract'
import { random } from '../util'
import { makeNearCars } from './parked'
import { LIFT, Occ, FINE, type Layout } from './plan'
import { blocks, GROUND_GLSL, lamplight, LAMPS, layers, lean, tones } from './ground'

/** Asphalt, paint and pavement in one shader. `kind` 0 carriageway, 1 junction, 2 pavement, 3 kerb corner. */
function roadMaterial(ctx: Context, plan: Layout, wet: { value: number }) {
  const pictures = layers(ctx.assets.material)
  const material = new T.MeshStandardMaterial({
    roughness: 0.9,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  material.customProgramCacheKey = () => 'strike-road'
  material.onBeforeCompile = (s) => {
    s.uniforms.layers = { value: pictures.texture }
    s.uniforms.grain = { value: pictures.noise }
    s.uniforms.mean = { value: pictures.mean }
    s.uniforms.tone = { value: tones(plan) }
    s.uniforms.wet = wet
    s.uniforms.lean = lean
    Object.assign(s.uniforms, lamplight)
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec4 road;attribute vec4 ends;varying vec4 vRoad;varying vec4 vEnds;varying vec3 vW;',
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad=road;vEnds=ends;vW=position;')
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
${GROUND_GLSL}
uniform vec3 tone[12];varying vec4 vRoad;varying vec4 vEnds;varying vec3 vW;
float line(float d,float h,float w){return clamp((h-abs(d))/w+.5,0.,1.)*min(1.,2.*h/w);}`,
      )
      .replace('#include <map_fragment>', `float roadRough=.9;{${ROAD}roadRough=rough;}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=roadRough;')
      .replace('#include <emissivemap_fragment>', LAMPS)
  }
  return material
}

const ROAD = `
// road: offset across, metres along, edge length, half width. ends: trim at each end, kind, seed
float across=vRoad.x,along=vRoad.y,len=vRoad.z,half_=vRoad.w,side=abs(across),kind=vEnds.z,seed=vEnds.w;
float wa=max(fwidth(across),.002)*.8,wl=max(fwidth(along),.002)*.8;
vec2 p=vW.xz;float pw=max(length(fwidth(p))*.7,.003),close=1.-smoothstep(.12,.7,pw);
float big=gn(p/17.),blot=gn(p/3.1),fine=gn(p*1.9);
vec3 c;float rough=.88;
if(kind<1.5){
 float age=clamp(fract(seed*7.31)*.8+(gn(p/90.)-.5)*.7+.1,0.,1.);
 vec2 q=kind<.5?vec2(across,along):p;
 vec3 base=mix(vec3(.058,.059,.063),vec3(.125,.118,.106),age);
 c=surf(base,one(4,p,6.),.15);
 vec3 old=one(5,q,13.);c*=mix(1.,clamp(dot(old,vec3(.3,.6,.1)),.55,1.5),.25+.5*age);
 c*=.86+.28*big;
 // tar seams along old cracks
 float n=gn(vec2(q.x*1.5,q.y*.075)+seed*53.);
 float seam=(1.-smoothstep(0.,.014+pw*.05,abs(n-.5)))*smoothstep(.56,.72,gn(p/21.+3.))*close*(kind<.5?1.:.4);
 c=mix(c,vec3(.025),seam*.65);
 if(kind<.5){
  float wide=step(8.,half_);
  float lane=wide>.5?(side<4.53?2.3:6.6):half_*.5;
  float off=side-lane;
  c*=1.-.17*smoothstep(.55,0.,abs(abs(off)-.82))-.1*smoothstep(.5,0.,abs(off))*smoothstep(.3,.8,gn(vec2(along/5.,across)));
  // cut-and-fill patches
  float cell=floor(along/9.+seed*5.),h=gh(vec2(cell,floor(across/3.3)+seed*91.));
  if(h>.86){
   vec2 l=vec2(mod(across,3.3)-1.65,mod(along+seed*45.,9.)-4.5);vec2 r=vec2(.6+1.*fract(h*37.),.9+3.*fract(h*71.));
   float d=max(abs(l.x)-r.x,abs(l.y)-r.y);
   c=mix(c,c*(fract(h*13.)<.6?.66:1.3),clamp(.5-d/pw,0.,1.));
   c*=1.-.35*line(d,.05,pw)*close;
  }
  // a crack straight across now and then
  float cy=mod(along+gn(vec2(across*.9,seed*9.))*1.3+seed*71.,23.)-11.;
  c*=1.-.4*line(cy,.03,wl)*step(.4,gh(vec2(floor(along/23.),seed)))*close;
  // covers and gullies
  float mc=floor(along/31.),mh=gh(vec2(mc,seed*17.));
  vec2 md=vec2(across-(mh-.5)*half_*1.2,along-(mc*31.+8.+mh*15.));float mr=length(md);
  float cover=clamp((.42-mr)/pw+.5,0.,1.)*min(1.,.8/pw);
  c=mix(c,vec3(.05,.042,.036)*(.8+.6*step(.5,fract(md.x*7.))*close),cover);c=mix(c,c*1.9,line(mr-.45,.035,pw)*.6);
  float gully=band(side,half_-.48,half_-.14,wa)*band(mod(along+seed*30.,24.),0.,.75,wl);
  c=mix(c,vec3(.012),gully);
  float start=along-vEnds.x,stop=len-along-vEnds.y;
  bool ja=vEnds.x>.5,jb=vEnds.y>.5;
  float inner=step(6.2,ja?start:99.)*step(6.2,jb?stop:99.);
  // oil where engines idle before the lights
  float idle=max(ja?1.-smoothstep(5.,18.,start):0.,jb?1.-smoothstep(5.,18.,stop):0.);
  c*=1.-.3*idle*smoothstep(.45,.8,gn(vec2(across*1.4,along*.35)))*smoothstep(1.,0.,abs(off));
  float wear=smoothstep(.22,.72,gn(p*1.3)*.45+gn(p/4.3)*.55);
  float kept=.25+.75*smoothstep(.2,.45,gn(p/37.+seed*7.));
  float alpha=(.3+.62*wear)*kept;
  vec3 white=vec3(.46,.45,.41),yellow=vec3(.5,.3,.035);
  float dash=band(mod(along,8.),0.,3.,wl);
  float centre=wide>.5?line(side-.18,.06,wa):line(across,.065,wa)*dash;
  c=mix(c,wide>.5&&seed>.35?yellow:white,centre*inner*alpha);
  float lanes=wide>.5?line(side-4.53,.065,wa)*dash:0.;
  float edge=line(side-(half_-.55),.06,wa)*step(.55,fract(seed*3.7));
  c=mix(c,white,max(lanes,edge)*inner*alpha);
  float za=ja&&fract(seed*11.3)<.8?band(start,1.,4.,wl):0.,zb=jb&&fract(seed*23.9)<.8?band(stop,1.,4.,wl):0.;
  float bars=band(mod(across+40.,1.1),0.,.52,wa);bars=mix(bars,.47,smoothstep(.35,.8,wa));
  float zebra=max(za,zb)*bars*step(side,half_-.5)*step(11.,len-vEnds.x-vEnds.y);
  float stopline=max(ja?line(start-5.1,.18,wl)*step(across,-.1):0.,jb?line(stop-5.1,.18,wl)*step(.1,across):0.)*step(side,half_-.4);
  c=mix(c,white,max(zebra,stopline)*alpha);
  // grit washed to the gutter, then the kerb's shadow line
  c=mix(c,tone[3]*(.4+.4*fine),smoothstep(half_-1.3,half_-.25,side)*smoothstep(.4,.75,gn(p/5.+seed))*.55);
  c*=1.-.5*band(side,half_-.16,half_+.1,wa);
 }else{
  // turning tyres and drips in the middle of junctions
  c*=1.-.2*smoothstep(.5,.85,gn(p/2.6))*smoothstep(.3,.7,gn(p/9.));
  float arc=abs(length(mod(p,17.)-8.5)-5.5-gn(p/6.)*2.);c*=1.-.14*smoothstep(1.,0.,arc)*smoothstep(.45,.7,gn(p/13.));
  float mr=length(mod(p+vec2(5.,11.),19.)-9.5);
  c=mix(c,vec3(.05,.042,.036),clamp((.42-mr)/pw+.5,0.,1.)*min(1.,.8/pw));
 }
 float puddle=0.;if(wet>0.)puddle=wet*.8*smoothstep(.54,.68,gn(p/5.)*.7+gn(p/1.3)*.3+.12*smoothstep(half_-2.,half_,side));
 c*=1.-wet*.35-puddle*.3;rough=mix(mix(rough,.32,wet),.04,puddle);
}else{
 float out_=side-half_;
 vec2 q=vec2(along,out_);
 int l=fract(seed*5.7)<.45?6:fract(seed*5.7)<.75?7:11;
 float size=l==11?3.:l==6?1.2:.9;
 vec2 id=floor(q/size);float t=gh(id+seed*31.);
 c=surf(tone[6]*(1.15+.3*fract(seed*3.1)),ratio(l,q,l==11?5.:2.9).rgb,.35)*(.9+.2*t*close);
 vec2 j=abs(fract(q/size)-.5);c*=1.-.3*line((.5-max(j.x,j.y))*size,.02,pw)*close;
 // cracked, sunk and replaced slabs
 vec2 f=fract(q/size)-.5;
 c*=1.-.35*step(.91,t)*line(f.x*(t-.955)*22.+f.y+(gn(q*3.)-.5)*.2,.02/size,pw/size)*close;
 c*=1.-.14*step(.82,fract(t*17.));
 c*=1.-.22*smoothstep(.55,.85,blot)*smoothstep(.4,.7,gn(p/11.))-.08*fine*close;
 if(kind<2.5&&half_<8.5&&fract(seed*3.3)<.34){
  float verge=band(out_,.45,1.75,wa);
  c=mix(c,surf(mix(tone[0],tone[1],smoothstep(.35,.75,gn(p/6.))),ratio(0,p,4.).rgb,.8),verge);
 }
 // the kerb stones and the dirt behind them
 float kerb=band(out_,-.02,.26,wa);
 c=mix(c,surf(tone[11]*1.25,ratio(11,p,2.).rgb,.2)*(1.-.25*line(mod(along,1.)-.5,.015,wl)*close),kerb);
 c*=1.-.22*band(out_,.26,.4,wa);
 c*=1.-wet*.3;rough=mix(rough,.35,wet);
}
diffuseColor.rgb=c;
`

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
  /** A triangle facing up whatever order it is given in. */
  const tri = (a: number, b: number, c: number) => {
    const up =
      (pos[b * 3 + 2] - pos[a * 3 + 2]) * (pos[c * 3] - pos[a * 3]) -
      (pos[b * 3] - pos[a * 3]) * (pos[c * 3 + 2] - pos[a * 3 + 2])
    if (up >= 0) index.push(a, b, c)
    else index.push(a, c, b)
  }
  return {
    /** A strip along a street from `from` to `to` metres; `offs` are positions across, ascending. */
    strip(
      ax: number,
      az: number,
      bx: number,
      bz: number,
      from: number,
      to: number,
      offs: number[],
      lift: number,
      half: number,
      e: number[],
    ) {
      const len = Math.hypot(bx - ax, bz - az),
        ux = (bx - ax) / len,
        uz = (bz - az) / len,
        n = Math.max(1, Math.ceil((to - from) / 7)),
        first = pos.length / 3
      for (let i = 0; i <= n; i++) {
        const s = from + ((to - from) * i) / n
        for (const o of offs) vertex(ax + ux * s - uz * o, az + uz * s + ux * o, lift, [o, s, len, half], e)
      }
      const w = offs.length
      for (let i = 0; i < n; i++)
        for (let j = 0; j < w - 1; j++) {
          const a = first + i * w + j
          tri(a, a + 1, a + w)
          tri(a + 1, a + w + 1, a + w)
        }
    },
    /** A filled outline round (x, z); a big one gets a ring half way out so it follows the ground. */
    fan(x: number, z: number, rim: number[][], lift: number, half: number, e: number[]) {
      const at = ([px, pz]: number[]) => vertex(px, pz, lift, [0, 0, 0, half], e)
      const o = at([x, z]),
        out = rim.map(at),
        wide = rim.some(([px, pz]) => Math.hypot(px - x, pz - z) > 15),
        mid = wide ? rim.map(([px, pz]) => at([(px + x) / 2, (pz + z) / 2])) : null
      for (let i = 0; i < rim.length; i++) {
        const j = (i + 1) % rim.length
        if (!mid) {
          tri(o, out[i], out[j])
          continue
        }
        tri(o, mid[i], mid[j])
        tri(mid[i], out[i], out[j])
        tri(mid[i], out[j], mid[j])
      }
    },
    /** Pavement between two matching lines, the kerb first. */
    ribbon(inner: number[][], outer: number[][], lift: number, half: number, e: number[]) {
      let along = 0
      const first = pos.length / 3
      inner.forEach((a, i) => {
        if (i) along += Math.hypot(a[0] - inner[i - 1][0], a[1] - inner[i - 1][1])
        const b = outer[i]
        vertex(a[0], a[1], lift, [half, along, 0, half], e)
        vertex(b[0], b[1], lift, [half + Math.hypot(b[0] - a[0], b[1] - a[1]), along, 0, half], e)
      })
      for (let i = 0; i < inner.length - 1; i++) {
        const a = first + i * 2
        tri(a, a + 1, a + 2)
        tri(a + 1, a + 3, a + 2)
      }
    },
    geometry() {
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
      const normal = new Float32Array(pos.length)
      for (let i = 1; i < normal.length; i += 3) normal[i] = 1
      g.setAttribute('normal', new T.BufferAttribute(normal, 3))
      g.setAttribute('road', new T.Float32BufferAttribute(road, 4))
      g.setAttribute('ends', new T.Float32BufferAttribute(ends, 4))
      g.setIndex(index)
      g.computeBoundingSphere()
      return g
    },
  }
}

type Arm = { edge: number; dx: number; dz: number; half: number; walk: number; len: number; trim: number }
const curve = (a: number[], c: number[], b: number[], steps: number) =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps,
      u = 1 - t
    return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]
  })
/** Where the edge of arm `i` (its right-hand side as angles grow) meets that of the next arm `j`. */
function meet(x: number, z: number, i: Arm, j: Arm, ri: number, rj: number) {
  const nix = -i.dz,
    niz = i.dx,
    njx = -j.dz,
    njz = j.dx
  const det = -i.dx * j.dz + j.dx * i.dz
  if (Math.abs(det) < 0.22) {
    // Nearly one straight kerb, or two streets leaving almost together.
    const along = i.dx * j.dx + i.dz * j.dz > 0 ? 22 : 0
    return {
      t: along,
      s: along,
      x: x + (nix * ri - njx * rj) / 2 + i.dx * along,
      z: z + (niz * ri - njz * rj) / 2 + i.dz * along,
    }
  }
  const rx = -njx * rj - nix * ri,
    rz = -njz * rj - niz * ri,
    t = (-rx * j.dz + j.dx * rz) / det,
    s = (i.dx * rz - i.dz * rx) / det
  return { t, s, x: x + nix * ri + i.dx * t, z: z + niz * ri + i.dz * t }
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
  const wet = { value: ctx.sky.state.preset?.rain ?? 0 }
  const tar = roadMaterial(ctx, plan, wet)
  materials.push(tar)
  const { roads, edges } = plan

  // ---- surfaces, in tiles so only what is in view is drawn
  const tiles = new Map<string, ReturnType<typeof paver>>()
  const tile = (x: number, z: number) => {
    const key = `${Math.floor(x / 900)}:${Math.floor(z / 900)}`
    let t = tiles.get(key)
    if (!t) tiles.set(key, (t = paver(plan)))
    return t
  }
  // Every street stops short of its junctions, which are then drawn once, so nothing overlaps.
  const arms: Arm[][] = roads.nodes.map(() => [])
  const trims = edges.map(() => [0, 0]),
    crowded = edges.map(() => [false, false])
  edges.forEach((e, k) => {
    for (const [from, to] of [
      [e.a, e.b],
      [e.b, e.a],
    ]) {
      const a = roads.nodes[from],
        b = roads.nodes[to],
        len = Math.hypot(b.x - a.x, b.z - a.z)
      arms[from].push({
        edge: k,
        dx: (b.x - a.x) / len,
        dz: (b.z - a.z) / len,
        half: e.half,
        walk: e.bridge >= 0 ? 2.6 : 3.6,
        len,
        trim: 0,
      })
    }
  })
  roads.nodes.forEach((p, n) => {
    const list = arms[n].sort((a, b) => Math.atan2(a.dz, a.dx) - Math.atan2(b.dz, b.dx))
    if (list.length < 2) return
    list.forEach((i, k) => {
      const j = list[(k + 1) % list.length],
        m = meet(p.x, p.z, i, j, i.half + i.walk, j.half + j.walk)
      i.trim = Math.max(i.trim, m.t)
      j.trim = Math.max(j.trim, m.s)
    })
    for (const a of list) {
      const room = Math.min(30, a.len * 0.47),
        end = edges[a.edge].a === n ? 0 : 1
      // Where there is no room to stop short, the street runs into its neighbour: leave that end unpainted.
      crowded[a.edge][end] = a.trim > room + 1
      a.trim = Math.min(a.trim, room)
      trims[a.edge][end] = a.trim
    }
  })
  const seedOf = (k: number) => ((k * 0.61803) % 1) + 0.0001
  edges.forEach((e, k) => {
    const a = roads.nodes[e.a],
      b = roads.nodes[e.b],
      p = tile(a.x, a.z),
      h = e.half,
      len = Math.hypot(b.x - a.x, b.z - a.z),
      [from, end] = trims[k],
      to = len - end
    if (to - from < 0.2) return
    // Only real crossroads get stop lines and crossings; the paint is told where each end lies.
    const mark = (n: number, trim: number, tight: boolean) =>
      arms[n].length > 2 && !tight ? Math.max(0.6, trim) : 0
    // Streets that overlap are stacked in a fixed order, so their paint never flickers through.
    const lift = 0.122 + (k % 5) * 0.0035
    p.strip(a.x, a.z, b.x, b.z, from, to, [-h, -h * 0.5, 0, h * 0.5, h], lift, h, [
      mark(e.a, from, crowded[k][0]),
      mark(e.b, end, crowded[k][1]),
      0,
      seedOf(k),
    ])
    const walk = e.bridge >= 0 ? 2.6 : 3.6
    for (const side of [-1, 1]) {
      const offs = [h, h + walk].map((v) => v * side).sort((x, y) => x - y)
      p.strip(a.x, a.z, b.x, b.z, from, to, offs, 0.075, h, [0, 0, 2, seedOf(k)])
    }
  })
  const { m, bits } = plan.occ,
    half = plan.extent / 2
  const open = (x: number, z: number, block: number) => {
    const i = Math.floor((x + half) / FINE),
      j = Math.floor((z + half) / FINE)
    return i >= 0 && j >= 0 && i < m && j < m && !(bits[j * m + i] & block)
  }
  roads.nodes.forEach((n, index) => {
    const list = arms[index]
    if (!list.length) return
    const p = tile(n.x, n.z),
      seed = seedOf(list[0].edge)
    if (list.length === 1) {
      // A dead end widens into a turning circle where there is room, or just rounds off.
      const a = list[0],
        room = a.half * 1.6
      const roomy = Array.from({ length: 8 }, (_, i) => (i / 8) * Math.PI * 2).every((q) =>
        open(n.x + Math.cos(q) * (room + 2), n.z + Math.sin(q) * (room + 2), Occ.lot | Occ.water),
      )
      const r = roomy ? room : a.half,
        out = Math.atan2(-a.dz, -a.dx),
        span = roomy ? Math.PI : Math.PI / 2,
        rim = (radius: number) =>
          Array.from({ length: 17 }, (_, i) => {
            const q = out - span + (i / 16) * span * 2
            return [n.x + Math.cos(q) * radius, n.z + Math.sin(q) * radius]
          })
      p.fan(n.x, n.z, rim(r), 0.122, r, [0, 0, 1, seed])
      p.ribbon(rim(r), rim(r + a.walk), 0.07, r, [0, 0, 3, seed])
      return
    }
    const rim: number[][] = []
    list.forEach((i, k) => {
      const j = list[(k + 1) % list.length]
      const at = (a: Arm, off: number) => [n.x + a.dx * a.trim - a.dz * off, n.z + a.dz * a.trim + a.dx * off]
      const kerb = meet(n.x, n.z, i, j, i.half, j.half),
        outer = meet(n.x, n.z, i, j, i.half + i.walk, j.half + j.walk)
      // Past this the corner of two nearly parallel streets runs off; cut it straight.
      const control = (c: { x: number; z: number }, a: number[], b: number[]) =>
        Math.hypot(c.x - n.x, c.z - n.z) > 45 ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : [c.x, c.z]
      const a = at(i, i.half),
        b = at(j, -j.half),
        // A straight run past a side street needs no rounding.
        steps = i.dx * j.dx + i.dz * j.dz < -0.93 ? 1 : 3,
        inner = curve(a, control(kerb, a, b), b, steps)
      const c = at(i, i.half + i.walk),
        d = at(j, -j.half - j.walk)
      rim.push(at(i, -i.half), ...inner.slice(0, -1))
      p.ribbon(inner, curve(c, control(outer, c, d), d, steps), 0.072, Math.min(i.half, j.half), [
        0,
        0,
        3,
        seed,
      ])
    })
    p.fan(n.x, n.z, rim, 0.141, list[0].half, [0, 0, 1, seed])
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
    o: { far?: number; shadow?: boolean; order?: number; tile?: number } = {},
  ) {
    geometries.push(geometry)
    const groups = new Map<string, Spot[]>()
    for (const s of spots) {
      const key = `${Math.floor(s.x / (o.tile ?? 800))}:${Math.floor(s.z / (o.tile ?? 800))}`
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
      // Longer along the street than across it, so neighbouring lamps read as one lit road.
      pools.push({ x: px, y: plan.surface(px, pz) + 0.24, z: pz, heading: inward, scale: [1.9, 1, 0.8] })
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
      // A soft bell of light that fades out well before the edge of its square.
      glow[i] = glow[i + 1] = glow[i + 2] = 255 * Math.max(0, (Math.exp(-3.2 * d * d) - 0.041) / 0.959)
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
  scatter('lampGlow', new T.PlaneGeometry(19, 19).rotateX(-Math.PI / 2), pool, pools, { far: 4200, order: 920 })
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
    // Green: what falls on the ground, wide enough that one lamp's light runs into the next
    const wide = (27 / plan.extent) * side
    for (let j = Math.max(0, Math.floor(cz - wide)); j <= Math.min(side - 1, cz + wide); j++)
      for (let i = Math.max(0, Math.floor(cx - wide)); i <= Math.min(side - 1, cx + wide); i++) {
        const d = Math.hypot(i + 0.5 - cx, j + 0.5 - cz) / wide,
          o = (j * side + i) * 4 + 1
        if (d < 1) lit[o] = Math.min(255, lit[o] + 190 * (1 - d * d) ** 2)
      }
  }
  const light = new T.DataTexture(lit, side, side)
  light.magFilter = light.minFilter = T.LinearFilter
  light.needsUpdate = true
  textures.push(light)
  lamplight.lampMap.value = light
  lamplight.lampSize.value = plan.extent

  // ---- cars: at the kerb, in the yards and car parks
  // Mostly white, grey, black and silver, as on any real street.
  const paints = [
    ...['#e4e5e3', '#e4e5e3', '#e4e5e3', '#d9dbd8', '#a9adb1', '#a9adb1', '#a9adb1'],
    ...['#6b6f74', '#6b6f74', '#44484d', '#1b1d20', '#1b1d20', '#1b1d20', '#27405f', '#7c2a26', '#9a917f'],
  ]
  const profile = (points: number[][], width: number, colour: string) => {
    const shape = new T.Shape(points.map(([z, y]) => new T.Vector2(z, y)))
    return paint(
      new T.ExtrudeGeometry(shape, { depth: width, bevelEnabled: false })
        .rotateY(-Math.PI / 2)
        .translate(width / 2, 0, 0),
      colour,
    )
  }
  const carBody = merge([
    profile(
      [
        [-2.22, 0.36],
        [2.2, 0.36],
        [2.2, 0.98],
        [-1.05, 0.95],
        [-2.2, 0.72],
      ],
      1.82,
      '#ffffff',
    ),
    profile(
      [
        [-1.1, 0.95],
        [1.72, 0.98],
        [1.15, 1.45],
        [-0.45, 1.45],
      ],
      1.64,
      '#1d252c',
    ),
    paint(new T.PlaneGeometry(1.62, 1.55).rotateX(-Math.PI / 2).translate(0, 1.47, 0.35), '#ffffff'),
    // Sills and wheels as one dark block, and the dark patch every car stands on.
    cube(0, 0.24, 0, 1.86, 0.44, 3.5, '#101012'),
    paint(new T.PlaneGeometry(2.15, 4.65).rotateX(-Math.PI / 2).translate(0.12, 0.035, 0.1), '#17181a'),
  ])
  type Car = { x: number; z: number; heading: number; seed: number }
  const kerb: Car[] = plan.parked.map((c) => ({ x: c.x, z: c.z, heading: c.heading, seed: rnd() }))
  // More along the avenues, between the ones the game already knows.
  const taken = new Set(plan.parked.map((c) => `${Math.floor(c.x / 9)}:${Math.floor(c.z / 9)}`))
  edges.forEach((e, k) => {
    if (e.bridge >= 0 || e.half < 8) return
    const a = roads.nodes[e.a],
      b = roads.nodes[e.b],
      len = Math.hypot(b.x - a.x, b.z - a.z),
      ux = (b.x - a.x) / len,
      uz = (b.z - a.z) / len
    for (const side of [-1, 1])
      for (let s = trims[k][0] + 7; s < len - trims[k][1] - 7; s += 6.2 + rnd() * 9) {
        const off = e.half - 1.25,
          x = a.x + ux * s - uz * off * side,
          z = a.z + uz * s + ux * off * side
        if (rnd() > 0.6 || taken.has(`${Math.floor(x / 9)}:${Math.floor(z / 9)}`)) continue
        kerb.push({ x, z, heading: Math.atan2(ux * side, -uz * side), seed: rnd() })
      }
  })
  const block = blocks(plan)
  const yardCars: Car[] = block.cars.map((c) => ({ x: c.x, z: c.z, heading: c.a, seed: c.seed }))
  // No two cars in one another's place: the first to park keeps the spot.
  const spots = new Map<string, Car[]>()
  const roomFor = (c: Car) => {
    const i = Math.floor(c.x / 6),
      j = Math.floor(c.z / 6)
    for (let a = -1; a <= 1; a++)
      for (let b = -1; b <= 1; b++)
        for (const o of spots.get(`${i + a}:${j + b}`) ?? []) {
          // Side by side in a bay is fine, nose to tail needs a car's length.
          const dx = o.x - c.x,
            dz = o.z - c.z,
            along = Math.abs(dx * Math.sin(c.heading) - dz * Math.cos(c.heading)),
            across = Math.abs(dx * Math.cos(c.heading) + dz * Math.sin(c.heading)),
            turned = Math.abs(Math.sin(o.heading - c.heading)) > 0.3
          if (along < 4.9 && across < (turned ? 3.4 : 2.1)) return false
        }
    const k = `${i}:${j}`
    spots.set(k, [...(spots.get(k) ?? []), c])
    return true
  }
  const car = (c: Car): Spot => ({
    x: c.x,
    z: c.z,
    y: plan.surface(c.x, c.z) + LIFT,
    heading: c.heading,
    colour: paints[Math.floor(c.seed * paints.length)],
    scale: [1, 0.92 + ((c.seed * 37) % 1) * 0.2, 0.9 + ((c.seed * 71) % 1) * 0.14],
  })
  scatter('parked', carBody, solid, [...kerb, ...yardCars].filter(roomFor).map(car), { far: 1500, tile: 700 })
  const nearCars = makeNearCars(culled.filter((c) => c.mesh.name === 'parked').map((c) => c.mesh))
  root.add(nearCars.mesh)

  // ---- what stands in the yards
  const pick = (list: string[], seed: number) => list[Math.floor(seed * list.length) % list.length]
  const stand = (i: { x: number; z: number; a: number }): Spot => ({
    x: i.x,
    z: i.z,
    y: plan.ground(i.x, i.z),
    heading: i.a,
  })
  scatter(
    'sheds',
    merge([
      cube(0, 1.05, 0, 2.8, 2.1, 2.3, '#c9c2b4'),
      profile(
        [
          [-1.35, 2.05],
          [1.35, 2.05],
          [0, 2.75],
        ],
        3.05,
        '#6d6660',
      ),
      cube(0.6, 0.9, -1.17, 0.8, 1.7, 0.05, '#4a3f36'),
    ]),
    solid,
    block.sheds.map((i) => ({
      ...stand(i),
      colour: pick(['#ffffff', '#c7a98a', '#9fb09a', '#aab4bd', '#e8d8c0', '#b98d7a'], i.seed),
      scale: [0.8 + i.seed * 0.5, 1, 0.8 + ((i.seed * 13) % 1) * 0.4],
    })),
    { far: 1300, tile: 1100 },
  )
  scatter(
    'fences',
    merge([cube(0, 0.62, 0, 1, 1.15, 0.07, '#ffffff'), cube(0, 1.22, 0, 1, 0.08, 0.14, '#ffffff')]),
    solid,
    block.fences.map((i) => ({
      ...stand(i),
      scale: [i.len!, 1, 1],
      colour: pick(['#6f5a45', '#8a7a66', '#5c5f5b', '#b0a898'], i.seed),
    })),
    { far: 800, tile: 1100 },
  )
  scatter(
    'bins',
    merge([cube(-0.55, 0.6, 0, 0.8, 1.1, 0.75, '#ffffff'), cube(0.4, 0.45, 0.05, 0.7, 0.9, 0.7, '#8d8d8d')]),
    solid,
    block.bins.map((i) => ({
      ...stand(i),
      colour: pick(['#3f6b4a', '#4b5560', '#2e5f86', '#8a8f86', '#a5712f', '#d5d2c8'], i.seed),
      scale: [0.7 + i.seed * 0.7, 0.7 + ((i.seed * 7) % 1) * 0.5, 0.8 + ((i.seed * 3) % 1) * 0.6],
    })),
    { far: 620, tile: 1100 },
  )

  // ---- the plaza's planters and benches
  const planters: Spot[] = [],
    seats: Spot[] = []
  for (let side = 0; side < 4; side++) {
    const a = (side * Math.PI) / 2,
      c = Math.cos(a),
      s = Math.sin(a)
    for (let u = -63; u <= 63; u += 9) {
      const x = plan.plaza.x + u * c - 68 * s,
        z = plan.plaza.z + u * s + 68 * c
      const spot = { x, z, y: plan.ground(x, z), heading: a }
      if (Math.round((u + 63) / 9) % 2) seats.push(spot)
      else planters.push(spot)
    }
  }
  scatter(
    'planters',
    merge([
      cube(0, 0.35, 0, 2.4, 0.7, 2.4, '#a39d90'),
      paint(new T.IcosahedronGeometry(1.15, 0).scale(1, 0.75, 1).translate(0, 1.2, 0), '#41592c'),
    ]),
    solid,
    planters,
    { far: 1300, shadow: true },
  )
  scatter(
    'seats',
    merge([
      cube(0, 0.45, 0, 2.6, 0.12, 0.65, '#77583c'),
      cube(0, 0.2, 0, 2.3, 0.4, 0.4, '#6e6c67'),
      cube(0, 0.8, 0.3, 2.6, 0.4, 0.08, '#77583c'),
    ]),
    solid,
    seats,
    { far: 700 },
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

  // ---- market stalls in rows, their canvas faded by the sun
  const canvas = (colour: string, x: number) =>
    profile(
      [
        [-1.45, 2.15],
        [0, 2.75],
        [1.45, 2.15],
        [1.45, 2.05],
        [0, 2.62],
        [-1.45, 2.05],
      ],
      0.64,
      colour,
    ).translate(x, 0, 0)
  scatter(
    'stalls',
    merge([
      ...[-2, -1, 0, 1, 2].map((i) => canvas(i & 1 ? '#c4c1ba' : '#ffffff', i * 0.64)),
      cube(0, 0.55, 0.2, 2.7, 0.9, 1.3, '#6f5a43'),
      cube(-0.6, 1.1, 0.2, 1, 0.2, 1, '#8a6a3c'),
      cube(0.7, 1.1, 0.2, 0.9, 0.2, 1, '#5d6b3a'),
      ...[-1.5, 1.5].flatMap((x) => [-1.3, 1.3].map((z) => cube(x, 1.05, z, 0.08, 2.1, 0.08, '#4d4339'))),
    ]),
    solid,
    block.stalls.map((i) => ({
      ...stand(i),
      colour: pick(['#b4786a', '#c2aa77', '#7d979b', '#d6cfbe', '#d6cfbe', '#9a9c8c', '#8f7f92'], i.seed),
      scale: [
        0.75 + ((i.seed * 17) % 1) * 0.5,
        0.9 + ((i.seed * 5) % 1) * 0.2,
        0.8 + ((i.seed * 29) % 1) * 0.45,
      ],
    })),
    { far: 1300, shadow: true, tile: 1100 },
  )

  return {
    root,
    light,
    update(eye: T.Vector3, spare = false) {
      const lit = ctx.sky.state.lamps.value
      lampHead.emissiveIntensity = lit * 5
      // Pools show only as much as the sky is dark.
      const name = ctx.sky.state.name
      pool.opacity = lit * (name === 'night' ? 0.045 : name === 'storm' ? 0.04 : 0.03)
      lamplight.lampPower.value = lit * (name === 'night' ? 1.5 : name === 'storm' ? 0.8 : 0.5)
      wet.value = ctx.sky.state.preset?.rain ?? 0
      nearCars.update(eye)
      for (const c of culled) {
        c.mesh.visible = Math.hypot(c.x - eye.x, eye.y, c.z - eye.z) < (spare ? c.far * 0.55 : c.far) + 500
        if (c.mesh.name === 'lampGlow') c.mesh.visible &&= lit > 0.05
      }
    },
    dispose() {
      for (const c of culled) c.mesh.dispose()
      nearCars.dispose()
      geometries.forEach((g) => g.dispose())
      materials.forEach((x) => x.dispose())
      textures.forEach((x) => x.dispose())
    },
  }
}
