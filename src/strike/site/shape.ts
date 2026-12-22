/** Merged geometry made of loose pieces that can fall apart in the vertex shader. */
import * as T from 'three'

export type V = [number, number, number]
type Tone = [number, number, number]
/** stage 0 never falls; 1, 2 and 3 fall at 30, 60 and 100 % damage; 4 topples as one body at 100 %; 5, 6 and 7 are rubble, unseen until 100, 30 and 60 %. */
type Piece = {
  pivot: V
  rest: number
  stage: number
  delay: number
  seed: number
  /** sideways throw; negative marks a piece of a larger slab that stays rigid */ out: number
}

export class Shape {
  private pos: number[] = []
  private nor: number[] = []
  private uv: number[] = []
  private tones: number[] = []
  private pivots: number[] = []
  private falls: number[] = []
  private index: number[] = []
  /** place on a slab's face in metres, and how thick the slab is; zeros elsewhere */
  private faces: number[] = []
  tone: Tone = [1, 1, 1]
  /** 0..1 how brightly this part glows when the site lamps are on */
  lit = 0
  target = 0
  /** Shared piece for the next calls, or null for one piece per slab. */
  piece: Piece | null = null
  /** Picks how a slab made at this point behaves. */
  rule: (x: number, y: number, z: number) => Piece = (x, y, z) => ({
    pivot: [x, y, z],
    rest: y,
    stage: 0,
    delay: 0,
    seed: 0,
    out: 0,
  })

  private vertex(
    x: number,
    y: number,
    z: number,
    nx: number,
    ny: number,
    nz: number,
    u: number,
    v: number,
    p: Piece,
    fx = 0,
    fy = 0,
    thick = 0,
  ) {
    this.pos.push(x, y, z)
    this.nor.push(nx, ny, nz)
    this.uv.push(u, v)
    this.tones.push(this.tone[0], this.tone[1], this.tone[2], this.lit)
    this.pivots.push(p.pivot[0], p.pivot[1], p.pivot[2], p.rest)
    this.falls.push(this.target * 8 + p.stage, p.delay, p.seed, p.out)
    this.faces.push(fx, fy, thick)
  }
  /** Box from a centre and three half-edge vectors. `round` = axis x/z: faces across d are shaded as part of a curved shell. */
  slab(c: V, a: V, b: V, d: V, round?: [number, number], open = false) {
    const p = this.piece ?? this.rule(c[0], c[1], c[2])
    const e = [a, b, d]
    const len = e.map((v) => Math.hypot(v[0], v[1], v[2]) || 1e-6)
    const thick = [...len].sort((x, y) => x - y)[1]
    const det =
      a[0] * (b[1] * d[2] - b[2] * d[1]) -
      a[1] * (b[0] * d[2] - b[2] * d[0]) +
      a[2] * (b[0] * d[1] - b[1] * d[0])
    const hand = det < 0 ? -1 : 1
    // Thin bars skip their end faces, which nobody can see.
    for (let i = open ? 1 : 0; i < 3; i++)
      for (const s of [1, -1]) {
        const n = e[i],
          u = e[(i + 1) % 3],
          v = e[(i + 2) % 3],
          lu = len[(i + 1) % 3],
          lv = len[(i + 2) % 3]
        const o = this.pos.length / 3
        // Texture runs along whichever edge is closer to level, so formwork lines stay horizontal.
        const swap = Math.abs(u[1]) / lu > Math.abs(v[1]) / lv
        const off = c[0] + c[2]
        for (const [x, y] of [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ]) {
          const tu = x * lu,
            tv = y * lv
          this.vertex(
            c[0] + n[0] * s + u[0] * x + v[0] * y,
            c[1] + n[1] * s + u[1] * x + v[1] * y,
            c[2] + n[2] * s + u[2] * x + v[2] * y,
            (n[0] / len[i]) * s,
            (n[1] / len[i]) * s,
            (n[2] / len[i]) * s,
            (swap ? tv : tu) + off,
            (swap ? tu : tv) + c[1],
            p,
            tu,
            tv,
            thick,
          )
          if (round && i === 2) {
            const k = this.nor.length - 3,
              px = this.pos[k] - round[0],
              pz = this.pos[k + 2] - round[1],
              m = Math.hypot(px, pz) || 1,
              flat =
                Math.sqrt(Math.max(0, 1 - this.nor[k + 1] ** 2)) *
                Math.sign(this.nor[k] * px + this.nor[k + 2] * pz || 1)
            this.nor[k] = (px / m) * flat
            this.nor[k + 2] = (pz / m) * flat
            // One continuous wrap round the shell, so stains cross panel joints.
            this.uv[this.uv.length - 2] = Math.atan2(this.pos[k + 2] - round[1], this.pos[k] - round[0]) * 30
            this.uv[this.uv.length - 1] = this.pos[k + 1]
          }
        }
        if (s * hand > 0) this.index.push(o, o + 1, o + 2, o, o + 2, o + 3)
        else this.index.push(o, o + 2, o + 1, o, o + 3, o + 2)
      }
  }
  /** Upright box: centre x/z, bottom y, full sizes, turned by yaw. */
  box(x: number, y: number, z: number, w: number, h: number, l: number, yaw = 0) {
    const c = Math.cos(yaw),
      s = Math.sin(yaw)
    this.slab([x, y + h / 2, z], [(c * w) / 2, 0, (s * w) / 2], [0, h / 2, 0], [(-s * l) / 2, 0, (c * l) / 2])
  }
  beam(p: V, q: V, w: number, d = w) {
    const a: V = [(q[0] - p[0]) / 2, (q[1] - p[1]) / 2, (q[2] - p[2]) / 2]
    const m = Math.hypot(...a) || 1
    let s: V = [a[2] / m, 0, -a[0] / m]
    const k = Math.hypot(...s)
    s = k < 1e-3 ? [1, 0, 0] : [s[0] / k, 0, s[2] / k]
    const t: V = [
      (a[1] * s[2] - a[2] * s[1]) / m,
      (a[2] * s[0] - a[0] * s[2]) / m,
      (a[0] * s[1] - a[1] * s[0]) / m,
    ]
    this.slab(
      [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2],
      a,
      [(s[0] * w) / 2, (s[1] * w) / 2, (s[2] * w) / 2],
      [(t[0] * d) / 2, (t[1] * d) / 2, (t[2] * d) / 2],
      undefined,
      w < 0.3,
    )
  }
  /** Surface of revolution about a vertical axis; one piece unless `cut` sectors are asked for. */
  lathe(x: number, z: number, profile: [number, number][], sides: number, solid = true) {
    const p = this.piece ?? this.rule(x, (profile[0][1] + profile[profile.length - 1][1]) / 2, z)
    for (let j = 0; j + 1 < profile.length; j++) {
      const [r0, y0] = profile[j],
        [r1, y1] = profile[j + 1]
      const l = Math.hypot(r1 - r0, y1 - y0) || 1,
        nr = (y1 - y0) / l,
        ny = -(r1 - r0) / l
      const o = this.pos.length / 3
      for (let i = 0; i <= sides; i++) {
        const a = (i / sides) * Math.PI * 2,
          c = Math.cos(a),
          s = Math.sin(a),
          u = a * Math.max(r0, r1)
        const level = Math.abs(nr) < 0.2
        this.vertex(x + c * r0, y0, z + s * r0, c * nr, ny, s * nr, level ? c * r0 : u, level ? s * r0 : y0, p)
        this.vertex(x + c * r1, y1, z + s * r1, c * nr, ny, s * nr, level ? c * r1 : u, level ? s * r1 : y1, p)
      }
      for (let i = 0; i < sides; i++) {
        const k = o + i * 2
        this.index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2)
        if (!solid) this.index.push(k, k + 2, k + 1, k + 1, k + 2, k + 3)
      }
    }
  }
  /** Round pipe or wheel between two points. */
  tube(p: V, q: V, r: number, sides = 8, caps = true) {
    const a = [q[0] - p[0], q[1] - p[1], q[2] - p[2]],
      m = Math.hypot(a[0], a[1], a[2]) || 1
    const d = a.map((v) => v / m)
    const s =
      Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [d[2] / Math.hypot(d[0], d[2]), 0, -d[0] / Math.hypot(d[0], d[2])]
    const t = [d[1] * s[2] - d[2] * s[1], d[2] * s[0] - d[0] * s[2], d[0] * s[1] - d[1] * s[0]]
    const w = this.piece ?? this.rule((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2)
    const o = this.pos.length / 3
    for (let i = 0; i <= sides; i++) {
      const k = (i / sides) * Math.PI * 2,
        c = Math.cos(k),
        e = Math.sin(k),
        n = [0, 1, 2].map((j) => s[j] * c + t[j] * e)
      for (const [b, v] of [
        [p, 0],
        [q, m],
      ] as const)
        this.vertex(b[0] + n[0] * r, b[1] + n[1] * r, b[2] + n[2] * r, n[0], n[1], n[2], k * r, v, w)
      if (i < sides)
        this.index.push(o + i * 2, o + i * 2 + 2, o + i * 2 + 1, o + i * 2 + 1, o + i * 2 + 2, o + i * 2 + 3)
    }
    if (caps)
      for (const [b, f] of [
        [p, -1],
        [q, 1],
      ] as const) {
        const c0 = this.pos.length / 3
        for (let i = 0; i < sides; i++) {
          const k = (i / sides) * Math.PI * 2,
            c = Math.cos(k),
            e = Math.sin(k)
          this.vertex(
            b[0] + (s[0] * c + t[0] * e) * r,
            b[1] + (s[1] * c + t[1] * e) * r,
            b[2] + (s[2] * c + t[2] * e) * r,
            d[0] * f,
            d[1] * f,
            d[2] * f,
            c * r,
            e * r,
            w,
          )
        }
        for (let i = 1; i + 1 < sides; i++)
          if (f > 0) this.index.push(c0, c0 + i, c0 + i + 1)
          else this.index.push(c0, c0 + i + 1, c0 + i)
      }
  }
  /** Irregular heap of loose material. */
  mound(x: number, y: number, z: number, r: number, h: number, seed: number) {
    const w = this.piece ?? this.rule(x, y, z),
      N = 18,
      M = 6,
      o = this.pos.length / 3
    const at = (i: number, j: number): V => {
      const a = (i / N) * Math.PI * 2,
        k = j / M,
        R = r * k * (0.8 + 0.22 * Math.sin(a * 2 + seed) + 0.12 * Math.sin(a * 5 + seed * 3))
      return [
        x + Math.cos(a) * R,
        y - 0.3 + h * (Math.pow(1 - k, 1.15) + 0.07 * Math.sin(a * 4 + k * 9 + seed) * k * (1 - k) * 4),
        z + Math.sin(a) * R * (0.7 + 0.25 * Math.sin(seed)),
      ]
    }
    for (let j = 0; j <= M; j++)
      for (let i = 0; i <= N; i++) {
        const p = at(i, j),
          a = at(i + 0.3, Math.max(j, 0.4)),
          b = at(i - 0.3, Math.max(j, 0.4)),
          c = at(i, Math.min(M, j + 0.4)),
          d = at(i, Math.max(0.05, j - 0.4))
        const u = [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
          v = [c[0] - d[0], c[1] - d[1], c[2] - d[2]]
        let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
        const m = (Math.hypot(n[0], n[1], n[2]) || 1) * (n[1] < 0 ? -1 : 1)
        n = n.map((q) => q / m)
        this.vertex(p[0], p[1], p[2], n[0], n[1], n[2], p[0], p[2], w)
        if (j < M && i < N) {
          const k = o + j * (N + 1) + i
          this.index.push(k, k + 1, k + N + 1, k + 1, k + N + 2, k + N + 1)
        }
      }
  }
  /** Square lattice mast or jib between two points. */
  truss(p: V, q: V, w: number, bays: number, bar: number) {
    const a: V = [q[0] - p[0], q[1] - p[1], q[2] - p[2]],
      m = Math.hypot(...a)
    const up = Math.abs(a[1]) / m > 0.8
    const s: V = up ? [1, 0, 0] : [a[2] / Math.hypot(a[0], a[2]), 0, -a[0] / Math.hypot(a[0], a[2])]
    const t: V = up ? [0, 0, 1] : [0, 1, 0]
    const at = (k: number, i: number): V => {
      const u = ((i === 0 || i === 3 ? -1 : 1) * w) / 2,
        v = ((i < 2 ? -1 : 1) * w) / 2
      return [
        p[0] + a[0] * k + s[0] * u + t[0] * v,
        p[1] + a[1] * k + s[1] * u + t[1] * v,
        p[2] + a[2] * k + s[2] * u + t[2] * v,
      ]
    }
    for (let i = 0; i < 4; i++) {
      this.beam(at(0, i), at(1, i), bar * 1.5)
      for (let b = 0; b < bays; b++) {
        const j = (i + 1) % 4
        this.beam(at(b / bays, b % 2 ? i : j), at((b + 1) / bays, b % 2 ? j : i), bar)
      }
    }
  }
  geometry() {
    const g = new T.BufferGeometry()
    const set = (n: string, d: number[], k: number) => g.setAttribute(n, new T.Float32BufferAttribute(d, k))
    set('position', this.pos, 3)
    set('normal', this.nor, 3)
    set('uv', this.uv, 2)
    set('tone', this.tones, 4)
    set('pivot', this.pivots, 4)
    set('fall', this.falls, 4)
    // 2 mm steps are plenty, at half the size of floats.
    g.setAttribute(
      'face',
      new T.Int16BufferAttribute(
        this.faces.map((v) => Math.max(-32000, Math.min(32000, Math.round(v * 500)))),
        3,
      ),
    )
    g.setIndex(this.index)
    return g
  }
}

export const SLOTS = 12
/** Per-target state read by the shader: seconds since each stage began, and soot. */
export type Clocks = { value: T.Vector4[] }

const TUMBLE = `attribute vec4 tone,pivot,fall;attribute vec3 face;uniform vec4 clocks[${SLOTS}];varying vec4 vTone,vFace;varying vec2 vRaw;varying float vSoot,vBroken;varying vec3 vSpot;
vec3 roll(vec3 v,vec3 k,float a){float c=cos(a),s=sin(a);return v*c+cross(k,v)*s+k*dot(k,v)*(1.-c);}
void tumble(inout vec3 p,inout vec3 n){vBroken=0.;vec3 F=face/500.;vFace=F.z>0.?vec4(F.xy,abs(F.xy)):vec4(0.,0.,99.,99.);
float who=floor(fall.x/8.+.01),st=fall.x-who*8.;vec4 c=clocks[int(who+.5)];vSoot=c.w;vSpot=p;if(st<.5)return;
bool loose=st>4.5;float t=(st<1.5?c.x:st<2.5?c.y:st<5.5?c.z:st<6.5?c.x:c.y)-fall.y;
if(t<=0.){if(loose)p=vec3(pivot.x,-60.,pivot.z);return;}
float a=fall.z*44.;
if(st>3.5&&!loose){vec3 k=vec3(cos(a),0.,sin(a));float r=min(.03*(exp(2.1*t)-1.),1.50);p=pivot.xyz+roll(p-pivot.xyz,k,r);n=roll(n,k,r);return;}
if(fall.w>90.){vBroken=1.;p.y=mix(pivot.y-4.,p.y,smoothstep(0.,1.8,t));return;}
// Corners shift by a smooth function of where they stood, so shared corners stay together and plates break into ragged shapes.
vBroken=smoothstep(0.,.4,t);vec3 j=sin(p.zxy*2.9+p.yzx*1.7);
if(fall.w<0.)p+=j*min(1.3,F.z*.55)*vBroken;else p=pivot.xyz+(p-pivot.xyz)*(1.-vBroken*(.27+.27*sin(p.x*3.1+p.y*2.3+p.z*3.7)));
float h=max(pivot.y-pivot.w,.05),q=min(t,sqrt(h/12.));vec3 k=normalize(vec3(cos(a),.35*sin(a*3.),sin(a)));float r=fall.w<0.?(.25+1.3*fract(fall.z*91.))*min(q*q*.5,1.):(.5+fract(fall.z*91.)*1.5)*q;
vec2 o=vec2(cos(a*1.7),sin(a*1.7))*abs(fall.w)*(1.-exp(-q*1.4));p=pivot.xyz+roll(p-pivot.xyz,k,r)*(1.-.12*min(q,1.));n=roll(n,k,r);p.y-=12.*q*q;p.xz+=o;}`

/** `ground` is the level the works stand on: dirt splashes up from it and corners darken against it. */
export function pieceMaterial(
  kind: 'stone' | 'clad' | 'steel',
  options: T.MeshStandardMaterialParameters,
  clocks: Clocks,
  lamps: { value: number },
  wet: { value: number },
  stain: T.Texture,
  ground: number,
) {
  const m = new T.MeshStandardMaterial(options)
  const stone = kind === 'stone'
  m.customProgramCacheKey = () => 'piece-' + kind
  m.onBeforeCompile = (s) => {
    s.uniforms.clocks = clocks
    s.uniforms.lamps = lamps
    s.uniforms.wet = wet
    s.uniforms.stain = { value: stain }
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + TUMBLE)
      .replace(
        '#include <beginnormal_vertex>',
        'vec3 objectNormal=normal;vec3 fallen=position;tumble(fallen,objectNormal);vTone=tone;vRaw=uv;',
      )
      .replace('#include <begin_vertex>', 'vec3 transformed=fallen;')
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec4 vTone,vFace;varying vec2 vRaw;varying float vSoot,vBroken;varying vec3 vSpot;uniform float lamps,wet;uniform sampler2D stain;float glass,rust,pane;',
      )
      .replace(
        '#include <color_fragment>',
        `vec2 rim=vFace.zw-abs(vFace.xy);float edge=min(rim.x,rim.y),size=min(vFace.z,vFace.w),px=length(fwidth(vRaw))+1e-4;
float mid=texture2D(stain,vRaw/8.3).g,fine=texture2D(stain,vRaw/1.9+.37).g,run=texture2D(stain,vec2(vRaw.x/${stone ? '19.,vRaw.y/210.' : '4.7,vRaw.y/61.'})).g;
glass=${kind === 'steel' ? 'step(vTone.r,.036)*step(vTone.r,vTone.b*.7)' : '0.'};
diffuseColor.rgb*=vTone.rgb*(.62+1.35*mid);
float seam=(1.-smoothstep(.015,.07,edge))*min(1.,.09/px)*step(.45,size);
float chip=smoothstep(.34,.1,edge+(fine-.27)*2.2)*min(1.,.25/px)*step(.3,size);
${
  stone
    ? `float mark=smoothstep(.30,.17,run)*.62+smoothstep(.31,.16,mid)*.25;
diffuseColor.rgb*=mix(vec3(1.),vec3(.38,.36,.325),clamp(mark,0.,.85));diffuseColor.rgb*=.92+.08*smoothstep(0.,.05,abs(fract(vRaw.y/5.4)-.5));
diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*1.3+.02,chip*.6);
// Broken concrete shows a paler, coarser face.
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.29,.275,.25)*(.35+2.3*fine)*(.5+1.7*mid),vBroken*.62);rust=0.;`
    : `rust=clamp(smoothstep(.285,.17,run)*${kind === 'clad' ? '.75' : '.5'}+chip*.55+vBroken*smoothstep(.3,.18,mid)*.8,0.,.9)*(1.-glass);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.155,.075,.04)*(.4+2.2*fine),rust*${kind === 'clad' ? '.72' : '.6'});`
}
diffuseColor.rgb*=1.-.6*seam;
float foot=vSpot.y-${ground.toFixed(1)};if(foot>-1.5&&vBroken<.5){diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.17,.135,.10)*(.5+1.8*fine),smoothstep(2.6,0.,foot+(mid-.27)*7.)*.6*(1.-glass));diffuseColor.rgb*=.5+.5*smoothstep(-.2,2.2,foot);}
// Soot climbs in streaks instead of covering everything evenly.
diffuseColor.rgb*=mix(1.,.16+.5*smoothstep(.2,.36,run*.6+mid*.4),vSoot*(.8-.5*vBroken));
diffuseColor.rgb*=1.-.3*wet;
pane=glass*(1.-smoothstep(.05,.0,min(edge,min(abs(fract(vFace.x/1.1)-.5)*1.1,abs(vFace.y-.25)))-.03)*min(1.,.12/px));`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `float roughnessFactor=mix(roughness,.95,rust);roughnessFactor=mix(roughnessFactor,.12,glass);roughnessFactor*=1.-wet*${stone ? '.42*(.6+1.4*mid)' : '.45*(1.-rust)'};`,
      )
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=metalness*(1.-rust)*(1.-glass);')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
${stone ? 'normal=normalize(normal+vBroken*(vec3(fine,mid,fine*.5+mid*.5)-.27)*1.5);' : 'normal=normalize(normal+vBroken*.34*vec3(sin(vRaw.x*1.7+vRaw.y*2.3),sin(vRaw.y*1.9-vRaw.x*.9+2.),sin(vRaw.x*2.9+1.)));'}`,
      )
      .replace(
        '#include <emissivemap_fragment>',
        'totalEmissiveRadiance+=vec3(1.,.66,.33)*vTone.a*lamps*mix(3.2,pane*(.55+1.5*smoothstep(-.9,.9,vFace.y)),glass)*(1.-vSoot)*(1.-vBroken);',
      )
  }
  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
  depth.onBeforeCompile = (s) => {
    s.uniforms.clocks = clocks
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + TUMBLE)
      .replace(
        '#include <begin_vertex>',
        'vec3 idle=vec3(0.,1.,0.);vec3 transformed=position;tumble(transformed,idle);vTone=tone;vRaw=vec2(0.);',
      )
  }
  return { m, depth }
}
