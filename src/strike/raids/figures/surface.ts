/** Cloth, skin, hair and painted faces, all drawn by one shared shader. */
import * as T from 'three'
import { random } from '../../util.ts'

const N = 256,
  LAYERS = 9
/** Repeating noise: `f` cells across the tile */
function tile(seed: number, fx: number, fy: number) {
  const r = random(seed),
    g = new Float32Array(fx * fy)
  for (let i = 0; i < g.length; i++) g[i] = r() * 2 - 1
  return (x: number, y: number) => {
    const a = (x / N) * fx,
      b = (y / N) * fy,
      i = Math.floor(a),
      j = Math.floor(b)
    let u = a - i,
      v = b - j
    u = u * u * (3 - 2 * u)
    v = v * v * (3 - 2 * v)
    const i0 = ((i % fx) + fx) % fx,
      i1 = (i0 + 1) % fx,
      j0 = (((j % fy) + fy) % fy) * fx,
      j1 = ((((j + 1) % fy) + fy) % fy) * fx
    return (g[j0 + i0] * (1 - u) + g[j0 + i1] * u) * (1 - v) + (g[j1 + i0] * (1 - u) + g[j1 + i1] * u) * v
  }
}
let detailPixels: Uint8Array<ArrayBuffer> | null = null,
  facePixels: Uint8Array<ArrayBuffer> | null = null
function makeDetail() {
  const t = new T.DataArrayTexture((detailPixels ??= paintDetail()), N, N, LAYERS)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.minFilter = T.LinearMipmapLinearFilter
  t.magFilter = T.LinearFilter
  t.generateMipmaps = true
  t.anisotropy = 4
  t.needsUpdate = true
  return t
}
function paintDetail() {
  const out = new Uint8Array(N * N * 4 * LAYERS),
    h = new Float32Array(N * N)
  const a = tile(1, 8, 8),
    b = tile(2, 32, 32),
    c = tile(3, 96, 96),
    d = tile(4, 5, 5),
    strand = tile(5, 128, 6),
    strand2 = tile(6, 48, 4),
    e = tile(7, 14, 14),
    w = (v: number) => Math.sin((v / N) * Math.PI * 2)
  const height: ((x: number, y: number) => number)[] = [
    (x, y) => 0.5 + 0.22 * w((x + y) * 32) + 0.12 * w(x * 64) + 0.2 * c(x, y) + 0.12 * b(x, y),
    (x, y) => {
      const s = (Math.floor(x / 8) + Math.floor(y / 8)) & 1
      return 0.4 + 0.3 * Math.abs(w((s ? x : y) * 16)) + 0.12 * w((s ? y : x) * 64) + 0.18 * c(x, y)
    },
    (x, y) => 0.5 + 0.35 * (1 - Math.abs(b(x, y)) * 2) * 0.6 + 0.2 * c(x, y) + 0.1 * a(x, y),
    (x, y) => 0.55 - 0.45 * Math.max(0, c(x, y) - 0.25) + 0.16 * b(x, y) + 0.12 * tileFine(x, y),
    (x, y) => 0.5 + 0.34 * strand(x, y) + 0.26 * strand2(x + 6 * a(x, y), y),
    (x, y) => {
      const col = Math.abs(w(x * 24)),
        row = w(y * 32 + (Math.floor(x / 5.333) & 1 ? 0 : 4))
      return 0.3 + 0.35 * col + 0.2 * row * col + 0.14 * c(x, y)
    },
    (x, y) => 0.5 + 0.2 * c(x, y) + 0.1 * b(x, y) + 0.08 * d(x, y),
    () => 0.5,
    (x, y) => {
      const q = a(x + 9 * d(x, y), y + 9 * e(x, y)),
        r = e(x + 7 * a(y, x), y)
      return 0.35 + 0.4 * Math.pow(1 - Math.abs(q), 3) + 0.25 * Math.pow(1 - Math.abs(r), 3) + 0.03 * c(x, y)
    },
  ]
  const fine = tile(9, 128, 128)
  function tileFine(x: number, y: number) {
    return fine(x, y)
  }
  const steep = [1.6, 2.6, 1.8, 1.1, 2.2, 3, 0.6, 0, 5.5]
  const grime = new Uint8ClampedArray(N * N)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) grime[y * N + x] = 127.5 + 80 * a(x, y) + 40 * e(x, y)
  for (let l = 0; l < LAYERS; l++) {
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) h[y * N + x] = height[l](x, y)
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const at = (l * N * N + y * N + x) * 4,
          k = steep[l]
        out[at] = Math.max(
          0,
          Math.min(255, 127.5 + 127.5 * k * (h[y * N + ((x + N - 1) % N)] - h[y * N + ((x + 1) % N)])),
        )
        out[at + 1] = Math.max(
          0,
          Math.min(255, 127.5 + 127.5 * k * (h[((y + N - 1) % N) * N + x] - h[((y + 1) % N) * N + x])),
        )
        out[at + 2] = Math.max(0, Math.min(255, h[y * N + x] * 255))
        out[at + 3] = grime[y * N + x]
      }
  }
  return out
}

/** The face is painted on a cylinder round the head: angle across, height up. Same landmarks as the sculpts. */
export const FACE = { angle: 1.75, low: 1.53, high: 1.73, axis: -0.002 }
const FW = 1024,
  FH = 512
function makeFace() {
  const map = new T.DataTexture((facePixels ??= paintFace()), FW, FH, T.RGBAFormat)
  map.magFilter = T.LinearFilter
  map.minFilter = T.LinearMipmapLinearFilter
  map.generateMipmaps = true
  map.anisotropy = 8
  map.needsUpdate = true
  return map
}
function paintFace() {
  const hair = new Float32Array(FW * FH),
    lip = new Float32Array(FW * FH),
    beard = new Float32Array(FW * FH),
    flush = new Float32Array(FW * FH)
  const r = random(77)
  const px = (x: number, f: number) => (Math.atan2(x, f + 1) / FACE.angle / 2 + 0.5) * FW
  const py = (y: number) => ((1.662 + y / 100 - FACE.low) / (FACE.high - FACE.low)) * FH
  /** A short tapering hair, points in centimetres on the face */
  const stroke = (
    m: Float32Array,
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    wide: number,
    ink: number,
  ) => {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0)) + 1
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        cx = x0 + (x1 - x0) * t,
        cy = y0 + (y1 - y0) * t,
        w = wide * (1 - 0.75 * t),
        k = Math.ceil(w + 1)
      for (let y = Math.floor(cy - k); y <= cy + k; y++)
        for (let x = Math.floor(cx - k); x <= cx + k; x++) {
          if (x < 0 || y < 0 || x >= FW || y >= FH) continue
          const a = Math.max(0, Math.min(1, w + 0.5 - Math.hypot(x - cx, y - cy))) * ink,
            at = y * FW + x
          m[at] = Math.max(m[at], a)
        }
    }
  }
  for (const s of [1, -1]) {
    // brows
    for (let i = 0; i < 420; i++) {
      const t = r(),
        x = 1.25 + 3.65 * t,
        arch = 1.35 + 0.75 * Math.sin(Math.min(1, t * 1.25) * 1.75) - 0.75 * Math.max(0, t - 0.62) * 2,
        half = 0.36 * (1 - 0.62 * t) * Math.min(1, t * 7 + 0.45)
      const f = 8.35 - 0.5 * (x - 1.2) ** 1.0,
        off = (r() * 2 - 1) * half,
        lean = 0.95 - 1.15 * t
      const len = 0.42 + 0.22 * r()
      stroke(
        hair,
        px(s * x, f),
        py(arch + off),
        px(s * (x + len * Math.cos(lean)), f - 0.12),
        py(arch + off + len * Math.sin(lean) * 0.55),
        0.75,
        0.42 + 0.4 * r(),
      )
    }
    // lash lines, following the cut of the lids
    for (let i = 0; i <= 120; i++) {
      const a = -1 + (2 * i) / 120,
        x = 3.15 + a * 1.5,
        t = a + 0.16,
        f = 8.35 - 0.35 * a * a
      const top = 0.56 * Math.max(0, 1 - t * t) ** 0.62 + 0.07 * a,
        low = -0.47 * Math.max(0, 1 - (a - 0.12) ** 2) ** 0.7 + 0.07 * a
      stroke(
        hair,
        px(s * x, f),
        py(top + 0.02),
        px(s * (x + 0.05 + 0.1 * a), f),
        py(top + 0.16 + 0.05 * Math.max(a, 0)),
        1.7,
        0.95,
      )
      if (i % 3 === 0)
        stroke(hair, px(s * x, f), py(low - 0.03), px(s * (x + 0.05 * a), f), py(low - 0.16), 0.8, 0.35)
    }
  }
  const smooth = (a: number, b: number, x: number) => {
    const t = Math.max(0, Math.min(1, (x - a) / (b - a)))
    return t * t * (3 - 2 * t)
  }
  const blot = tile(21, 9, 9),
    blot2 = tile(22, 40, 40)
  for (let j = 0; j < FH; j++)
    for (let i = 0; i < FW; i++) {
      const at = j * FW + i,
        ang = (i / FW - 0.5) * 2 * FACE.angle,
        y = ((j / FH) * (FACE.high - FACE.low) + FACE.low - 1.662) * 100
      const x = Math.abs(Math.tan(Math.max(-1.4, Math.min(1.4, ang)))) * 10.2,
        n = blot(i / 4, j / 2)
      // lips: the bow above, one curve below
      const t = Math.min(1, x / 2.65),
        up = -6.12 - 0.22 * Math.exp(-((x / 0.32) ** 2)) - 0.95 * t ** 2.2,
        dn = -8.28 + 1.2 * t ** 2.4
      const l = x < 2.8 ? smooth(-0.05, 0.12, up - y) * smooth(-0.08, 0.16, y - dn) : 0
      lip[at] = l * (0.85 + 0.15 * Math.cos(x * 34))
      // beard shadow: lip, chin, jaw, up to the sideburn
      const cheek = -6.6 + 5.6 * smooth(5, 11, x) - 0.5 * n,
        chin = smooth(cheek + 0.6, cheek - 0.9, y),
        upper =
          Math.max(0, 1 - Math.abs(y + 5.75 - 0.0 + 0.1 * x) / 0.62) *
          smooth(3.0, 2.2, x) *
          smooth(0.12, 0.3, x)
      beard[at] =
        Math.max(
          0,
          Math.max(chin, upper) * (1 - l) * smooth(-13.2, -11.6, y) -
            0.25 * smooth(1.2, 1.7, x) * smooth(3.2, 2.0, x) * smooth(-8.8, -7.4, y),
        ) *
        (0.5 + 0.5 * r() ** 0.6)
      flush[at] =
        0.5 +
        0.3 * Math.exp(-(((x - 4.6) / 2.2) ** 2 + ((y + 3.4) / 1.6) ** 2)) +
        0.26 * Math.exp(-((x / 1.3) ** 2 + ((y + 4.2) / 1.2) ** 2)) -
        0.16 * Math.exp(-(((x - 3.2) / 1.5) ** 2 + ((y + 1.3) / 0.6) ** 2)) -
        0.1 * smooth(1.5, 4.5, y) +
        0.1 * n +
        0.06 * blot2(i, j) +
        (r() < 0.0011 ? 0.3 : 0)
    }
  const out = new Uint8Array(FW * FH * 4)
  for (let i = 0; i < FW * FH; i++) {
    out[i * 4] = hair[i] * 255
    out[i * 4 + 1] = lip[i] * 255
    out[i * 4 + 2] = beard[i] * 255
    out[i * 4 + 3] = Math.max(0, Math.min(255, flush[i] * 255))
  }
  return out
}

export type Paint = {
  brow: number
  brows: number
  iris: number
  lip: number
  lips: number
  stubble: number
  flush: number
}
const pars = `
varying vec3 vRest,vRestN;varying vec4 vTint,vSurf;`
const vertex = `${pars}
attribute vec4 tint,surf;`
const fragment = `${pars}
precision highp sampler2DArray;
uniform sampler2DArray detailMap;uniform sampler2D faceMap;uniform vec3 browColour,irisColour,lipColour;uniform vec4 facePaint;
vec2 figBump;vec3 figUv;float figAo;int figKind;
mat3 figFrame(vec3 p,vec3 n,vec2 uv){
  vec3 q0=dFdx(p),q1=dFdy(p);vec2 s0=dFdx(uv),s1=dFdy(uv);
  vec3 a=cross(q1,n),b=cross(n,q0);vec3 t=a*s0.x+b*s1.x,o=a*s0.y+b*s1.y;float d=max(dot(t,t),dot(o,o));
  float k=d==0.?0.:inversesqrt(d);return mat3(t*k,o*k,n);
}`
const paint = `
figKind=int(vSurf.x+.5);
vec3 figN=abs(vRestN);vec2 figP=figN.x>figN.y&&figN.x>figN.z?vRest.zy:figN.y>figN.z?vRest.xz:vRest.xy;
float figScale=figKind==0?22.:figKind==1?16.:figKind==2?14.:figKind==3?26.:figKind==4?9.:figKind==5?15.:12.;
if(figKind==4&&figN.y>figN.x&&figN.y>figN.z)figP=vRest.xz;
vec4 figD=texture(detailMap,vec3(figP*figScale,vSurf.x));
vec4 figW=texture(detailMap,vec3(figP*(figKind==3?7.:4.3),8.));
figAo=vTint.a;float figPower=vSurf.w/255.;
vec3 figC=pow(vTint.rgb,vec3(2.2));
figBump=(figD.rg-.5)*2.*figPower;
if(figKind==0||figKind==1||figKind==5)figBump+=(figW.rg-.5)*(figKind==0?.42:.2);
figC*=mix(1.,.45+figD.b*1.1,figPower*.8)*mix(1.,.72+.56*figW.a,figKind==3?.12:.45);
float figRough=vSurf.y/255.+(figD.b-.5)*-.18*figPower;
if(figKind==3){
  figC*=mix(vec3(1.),vec3(1.07,.95,.93),(figW.a-.4)*.5);
  if(vRest.y>1.52&&abs(vRest.x)<.1){
    float a=atan(vRest.x,${FACE.axis.toFixed(4)}-vRest.z);
    if(abs(a)<${FACE.angle.toFixed(3)}){
      vec2 u=vec2(a/${(FACE.angle * 2).toFixed(3)}+.5,(vRest.y-${FACE.low.toFixed(3)})/${(FACE.high - FACE.low).toFixed(3)});
      vec4 f=texture2D(faceMap,u);
      if(u.y<1.&&u.y>0.){
        float red=(f.a-.5)*facePaint.z;
        figC*=vec3(1.+red*.20,1.-red*.34,1.-red*.28);
        figC=mix(figC,browColour*.55+figC*.10,f.b*facePaint.y);
        figC=mix(figC,figC*lipColour*2.,f.g*facePaint.x);figRough=mix(figRough,.42,f.g*.8);
        figC=mix(figC,browColour*.6,f.r*facePaint.w);
      }
    }
  }
}else if(figKind==7){
  vec2 e=vec2(abs(vRest.x)-.0315,vRest.y-1.662);float r=length(e)/.0060,g=atan(e.y,e.x);
  float ray=.75+.25*sin(g*23.+sin(g*7.)*2.)*smoothstep(.35,.9,r);
  vec3 white=vec3(.36,.325,.30)*mix(vec3(1.,.80,.74),vec3(1.),smoothstep(2.3,1.2,r));
  vec3 iris=irisColour*ray*mix(1.5,.75,smoothstep(.45,.95,r));iris=mix(iris,vec3(.004),smoothstep(.44,.38,r));
  figC=mix(mix(iris,iris*.25,smoothstep(.82,.98,r)),white,smoothstep(.96,1.06,r));
  if(vRest.z>-.085)figC=white;
  figC*=mix(.42,1.,smoothstep(.0062,.0005,e.y));figRough=.08;figBump=vec2(0.);
}
diffuseColor.rgb=figC;`

/** The one slow step (painting shared textures). Kept afterwards, so do it while loading. */
export function warmSurfaces() {
  detailPixels ??= paintDetail()
  facePixels ??= paintFace()
}
export type Surfaces = ReturnType<typeof makeSurfaces>
export function makeSurfaces() {
  const detail = { value: makeDetail() },
    face = { value: makeFace() }
  const flashMap = makeFlash()
  const flash = new T.MeshBasicMaterial({
    map: flashMap,
    color: new T.Color(5, 3.6, 2),
    transparent: true,
    blending: T.AdditiveBlending,
    depthWrite: false,
    side: T.DoubleSide,
    toneMapped: false,
  })
  const flare = flashShape()
  function material(p: Paint) {
    const m = new T.MeshStandardMaterial({ roughness: 1, metalness: 0 })
    const uniforms = {
      detailMap: detail,
      faceMap: face,
      browColour: { value: new T.Color(p.brow) },
      irisColour: { value: new T.Color(p.iris) },
      lipColour: { value: new T.Color(p.lip) },
      facePaint: { value: new T.Vector4(p.lips, p.stubble, p.flush, p.brows) },
    }
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, uniforms)
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\n' + vertex)
        .replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nvRest=position;vRestN=normal;vTint=tint;vSurf=surf;',
        )
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\n' + fragment)
        .replace('#include <map_fragment>', paint)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=clamp(figRough,.05,1.);')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vSurf.z/255.;')
        .replace(
          '#include <normal_fragment_maps>',
          'if(figKind!=7)normal=normalize(figFrame(-vViewPosition,normal,figP)*vec3(figBump*(gl_FrontFacing?1.:-1.),1.));',
        )
        .replace(
          '#include <aomap_fragment>',
          `
float figNv=clamp(dot(normal,normalize(vViewPosition)),0.,1.);
vec3 figShade=figKind==3?pow(vec3(max(figAo,.02)),vec3(.88,1.03,1.07)):vec3(figAo);
reflectedLight.indirectDiffuse*=figShade;reflectedLight.indirectSpecular*=figAo*figAo;
reflectedLight.directDiffuse*=mix(vec3(1.),figShade,.55);reflectedLight.directSpecular*=mix(1.,figAo,.8);
if(figKind==0||figKind==5||figKind==1)reflectedLight.indirectDiffuse*=1.+.9*pow(1.-figNv,3.);
if(figKind==3)reflectedLight.indirectDiffuse*=1.+vec3(.55,.18,.10)*pow(1.-figNv,2.5);`,
        )
    }
    m.customProgramCacheKey = () => 'raid-figure'
    return m
  }
  return {
    material,
    flash,
    flare,
    dispose() {
      detail.value.dispose()
      face.value.dispose()
      flashMap.dispose()
      flash.dispose()
      flare.dispose()
    },
  }
}
function makeFlash() {
  const S = 64,
    d = new Uint8Array(S * S * 4),
    r = random(5),
    rays = Array.from({ length: 7 }, (_, i) => [((i + r() * 0.6) / 7) * Math.PI * 2, 0.5 + r() * 0.5])
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const a = ((x + 0.5) / S) * 2 - 1,
        b = ((y + 0.5) / S) * 2 - 1,
        q = Math.hypot(a, b),
        g = Math.atan2(b, a)
      let v = Math.exp(-q * q * 26)
      for (const [at, long] of rays)
        v += Math.exp(-((Math.sin((g - at) / 2) * 2 * q * 13) ** 2)) * Math.max(0, 1 - q / long) ** 1.6 * 0.8
      v = Math.min(1, v) * Math.max(0, 1 - q ** 4)
      const o = (y * S + x) * 4
      d[o] = 255
      d[o + 1] = 170 + 85 * v
      d[o + 2] = 90 + 165 * v * v
      d[o + 3] = v * 255
    }
  const t = new T.DataTexture(d, S, S)
  t.magFilter = T.LinearFilter
  t.minFilter = T.LinearFilter
  t.colorSpace = T.SRGBColorSpace
  t.needsUpdate = true
  return t
}
/** One face-on star and two crossed tongues, a metre across before scaling, pointing to -Z */
function flashShape() {
  const p: number[] = [],
    u: number[] = []
  const quad = (a: number[], b: number[], c: number[], d: number[]) => {
    p.push(...a, ...b, ...c, ...a, ...c, ...d)
    u.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1)
  }
  quad([-0.5, -0.5, -0.1], [0.5, -0.5, -0.1], [0.5, 0.5, -0.1], [-0.5, 0.5, -0.1])
  quad([-0.26, 0, 0.25], [0.26, 0, 0.25], [0.26, 0, -1.1], [-0.26, 0, -1.1])
  quad([0, -0.26, 0.25], [0, 0.26, 0.25], [0, 0.26, -1.1], [0, -0.26, -1.1])
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(u, 2))
  return g
}
