/** Night light without real lamps: light baked into small 3D textures, lamp halos, streaks on the water, a turning beam and a flare. */
import * as T from 'three'
import type { Sky } from '../weather'
import { clamp } from '../util'

type RGB = [number, number, number]
export const WARM: RGB = [1, 0.57, 0.27],
  COOL: RGB = [0.78, 0.9, 1],
  RED: RGB = [1, 0.06, 0.03],
  GREEN: RGB = [0.1, 1, 0.45],
  FIRE: RGB = [1, 0.42, 0.12]
export interface Lamp {
  at: [number, number, number]
  colour: RGB
  /** How far it lights its surroundings, metres; 0 for a marker lamp */
  reach: number
  power: number
  /** Halo radius in metres */
  size: number
  /** 1 = steady; otherwise blinks per second as a negative number; 2 = lighthouse */
  blink?: number
  target: number
  /** Strength of the streak it leaves on the sea */
  sea?: number
}
type Box = [number, number, number, number, number, number]
export interface Volume {
  min: T.Vector3
  size: T.Vector3
  map: T.Data3DTexture
  slot: number
}

/** Adds up the lamps on a coarse grid. `walls` are boxes that stop light. */
export function bake(
  min: [number, number, number],
  max: [number, number, number],
  step: [number, number],
  lamps: Lamp[],
  walls: Box[],
  slot: number,
): Volume {
  const n = [
    Math.ceil((max[0] - min[0]) / step[0]) + 1,
    Math.ceil((max[1] - min[1]) / step[1]) + 1,
    Math.ceil((max[2] - min[2]) / step[0]) + 1,
  ]
  const sum = new Float32Array(n[0] * n[1] * n[2] * 4)
  const shut = (a: number[], b: number[]) => {
    for (const w of walls) {
      let lo = 0.04,
        hi = 0.94
      for (let k = 0; k < 3 && lo < hi; k++) {
        const d = b[k] - a[k]
        if (Math.abs(d) < 1e-4) {
          if (a[k] < w[k] || a[k] > w[k + 3]) hi = -1
          continue
        }
        const p = (w[k] - a[k]) / d,
          q = (w[k + 3] - a[k]) / d
        lo = Math.max(lo, Math.min(p, q))
        hi = Math.min(hi, Math.max(p, q))
      }
      if (lo < hi) return 0.06
    }
    return 1
  }
  for (const l of lamps) {
    if (!l.reach) continue
    const r = [0, 1, 2].map((k) => {
      const s = k === 1 ? step[1] : step[0]
      return [
        Math.max(0, Math.floor((l.at[k] - l.reach - min[k]) / s)),
        Math.min(n[k] - 1, Math.ceil((l.at[k] + l.reach - min[k]) / s)),
      ]
    })
    for (let k = r[2][0]; k <= r[2][1]; k++)
      for (let j = r[1][0]; j <= r[1][1]; j++)
        for (let i = r[0][0]; i <= r[0][1]; i++) {
          const p = [min[0] + i * step[0], min[1] + j * step[1], min[2] + k * step[0]]
          const d = Math.hypot(p[0] - l.at[0], p[1] - l.at[1], p[2] - l.at[2])
          if (d >= l.reach) continue
          const v =
              ((l.power * (1 - (d / l.reach) ** 2) ** 2) / (1 + (d / (l.reach * 0.28)) ** 2)) * shut(l.at, p),
            o = (k * n[1] * n[0] + j * n[0] + i) * 4
          for (let c = 0; c < 3; c++) sum[o + c] += v * l.colour[c]
          sum[o + 3] += (v * (l.at[1] - p[1])) / Math.max(d, 1)
        }
  }
  const out = new Uint8Array(sum.length)
  for (let o = 0; o < sum.length; o += 4) {
    const m = Math.max(sum[o], sum[o + 1], sum[o + 2])
    for (let c = 0; c < 3; c++) out[o + c] = clamp(Math.sqrt(sum[o + c] / 4)) * 255
    out[o + 3] = m > 1e-5 ? clamp(sum[o + 3] / m / 2 + 0.5) * 255 : 128
  }
  const map = new T.Data3DTexture(out, n[0], n[1], n[2])
  map.minFilter = map.magFilter = T.LinearFilter
  map.needsUpdate = true
  return {
    min: new T.Vector3(...min),
    size: new T.Vector3((n[0] - 1) * step[0], (n[1] - 1) * step[1], (n[2] - 1) * step[0]),
    map,
    slot,
  }
}
/** GLSL that reads the volumes: vec3 lamplight(world position, world normal). `dark` = 0..1 per volume once its target is down. */
export function lamplight(volumes: Volume[], dark: { value: number[] }) {
  const uniforms: Record<string, T.IUniform> = { dark }
  volumes.forEach((v, i) => {
    uniforms['vol' + i] = { value: v.map }
  })
  const f = (v: T.Vector3) => `vec3(${v.x.toFixed(2)},${v.y.toFixed(2)},${v.z.toFixed(2)})`
  const glsl = `precision highp sampler3D;uniform float dark[${volumes.length}];${volumes.map((_, i) => `uniform sampler3D vol${i};`).join('')}
vec3 lamplight(vec3 p,vec3 n){vec4 v=vec4(0.);p+=n*1.2;
${volumes.map((v, i) => `{vec3 q=(p-${f(v.min)})/${f(v.size)};if(all(greaterThan(q,vec3(0.)))&&all(lessThan(q,vec3(1.)))){v=textureLod(vol${i},(q*vec3(textureSize(vol${i},0)-1)+.5)/vec3(textureSize(vol${i},0)),0.);v.rgb*=v.rgb*4.*(1.-dark[${i}]);}}`).join('\n')}
return v.rgb*clamp(.5+.75*n.y*(v.a*2.-1.),.06,1.25);}`
  return { uniforms, glsl }
}

export function makeGlow(
  lamps: Lamp[],
  beam: { at: [number, number, number]; slot: number },
  flare: { at: [number, number, number]; slot: number },
  sky: Sky,
  spectrum: T.Texture,
  coast: { map: T.Texture; extent: number },
) {
  const calm = spectrum.clone()
  calm.anisotropy = 2
  const u = {
    lamps: sky.state.lamps,
    seconds: { value: 0 },
    down: { value: new Array(12).fill(0) },
    haze: { value: 0.0001 },
    waves: { value: calm },
    turn: { value: 0 },
    screen: { value: 900 },
    shore: { value: coast.map },
    eye: { value: new T.Vector2() },
    extent: { value: coast.extent },
  }
  const root = new T.Group()
  const trash: { dispose(): void }[] = [calm]
  const look = (vertexShader: string, fragmentShader: string, extra: T.ShaderMaterialParameters = {}) => {
    const m = new T.ShaderMaterial({
      uniforms: u,
      vertexShader: 'uniform float lamps,seconds,haze,turn,screen;uniform float down[12];\n' + vertexShader,
      fragmentShader: 'uniform float lamps,seconds;uniform sampler2D waves;\n' + fragmentShader + '\n',
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      ...extra,
    })
    trash.push(m)
    return m
  }
  const end = '\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n'
  const add = (o: T.Mesh | T.Points, order: number) => {
    o.renderOrder = order
    o.frustumCulled = false
    root.add(o)
    trash.push(o.geometry)
  }
  // Halos: never smaller than a couple of pixels, so far lamps still twinkle.
  {
    const g = new T.BufferGeometry()
    g.setAttribute(
      'position',
      new T.Float32BufferAttribute(
        lamps.flatMap((l) => l.at),
        3,
      ),
    )
    g.setAttribute(
      'tint',
      new T.Float32BufferAttribute(
        lamps.flatMap((l) => l.colour.map((c) => c * (l.reach ? 0.7 + l.power * 0.25 : 1))),
        3,
      ),
    )
    g.setAttribute(
      'data',
      new T.Float32BufferAttribute(
        lamps.flatMap((l) => [l.size, l.blink ?? 1, l.target, (l.at[0] * 0.37 + l.at[2] * 0.21) % 1]),
        4,
      ),
    )
    add(
      new T.Points(
        g,
        look(
          `attribute vec3 tint;attribute vec4 data;varying vec3 vC;
void main(){vec4 v=viewMatrix*vec4(position,1.);float d=-v.z;vec3 e=normalize(cameraPosition-position);v.xyz*=1.-min(.5,1.4/max(d,1.));gl_Position=projectionMatrix*v;
float real=data.x*projectionMatrix[1][1]*screen/max(d,1.),px=clamp(real,3.2,180.);gl_PointSize=px;
float on=data.y>1.5?.25+26.*pow(max(0.,abs(dot(normalize(e.xz),vec2(cos(turn),sin(turn))))),900.):data.y>0.?1.:smoothstep(.72,.8,sin((seconds*-data.y+data.w)*6.2831853));
vC=tint*lamps*on*(1.-down[int(data.z+.5)])*exp(-d*haze*1.1)*min(1.,.6+.4*real/3.2)*1.7;if(d<1.)gl_Position=vec4(2.,2.,2.,1.);}`,
          `varying vec3 vC;void main(){float r=length(gl_PointCoord-.5)*2.;float a=exp(-r*r*26.)*2.4+pow(max(0.,1.-r),3.)*.26;gl_FragColor=vec4(vC*a,1.);${end}}`,
        ),
      ),
      30,
    )
  }
  // Streaks: every lamp near the sea is mirrored as a broken column of light.
  {
    const wet = lamps.filter((l) => l.sea)
    const g = new T.InstancedBufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3))
    g.setIndex([0, 1, 2, 0, 2, 3])
    g.setAttribute(
      'at',
      new T.InstancedBufferAttribute(new Float32Array(wet.flatMap((l) => [...l.at, l.target])), 4),
    )
    g.setAttribute(
      'tint',
      new T.InstancedBufferAttribute(new Float32Array(wet.flatMap((l) => l.colour.map((c) => c * l.sea!))), 3),
    )
    g.instanceCount = wet.length
    add(
      new T.Mesh(
        g,
        look(
          `attribute vec4 at;attribute vec3 tint;varying vec3 vC;varying vec2 vQ,vW;varying float vD;
void main(){vec2 to=cameraPosition.xz-at.xz;float D=max(length(to),1.),H=max(cameraPosition.y,1.);vec2 k=to/D;float mid=D*at.y/(H+at.y);
float a=mid*.22,b=min(D-2.,mid*2.6+at.y*1.6+8.),l=mix(a,b,position.y),far=max(D-l,0.);float w=.9+at.y*.05+.0045*far+.06*l;
vec2 p=at.xz+k*l+vec2(-k.y,k.x)*position.x*w;vQ=vec2(position.x,position.y);vW=p;vD=far;
gl_Position=projectionMatrix*viewMatrix*vec4(p.x,1.1,p.y,1.);
vC=tint*lamps*lamps*(1.-down[int(at.w+.5)])*exp(-D*haze*1.3)*smoothstep(1400.,60.,H);}`,
          `varying vec3 vC;varying vec2 vQ,vW;varying float vD;void main(){// The faint ends of each column overlap by the dozen and add nothing you can see.
float most=smoothstep(0.,.16,vQ.y)*pow(clamp(1.-vQ.y,0.,1.),1.5)*(1.-smoothstep(.75,1.,abs(vQ.x)));if(max(vC.r,max(vC.g,vC.b))*most<.012)discard;
vec3 a=texture2D(waves,(vW+vec2(1.2,.9)*seconds)/31.).rgb-.5,b=vD<700.?textureLod(waves,(vW+vec2(-.7,.5)*seconds)/9.7,clamp(log2(vD*.03),0.,6.)).rgb-.5:vec3(0.),c=texture2D(waves,(vW+vec2(-2.4,-1.8)*seconds)/92.).rgb-.5;
float n=a.r*.9+b.g*.8*smoothstep(700.,60.,vD)+c.b*.8,x=vQ.x+(a.g+c.r)*.9;float g=exp(-x*x*5.)*most;
g*=mix(.5,smoothstep(-.12,.34,n)*1.9,smoothstep(3500.,900.,vD));gl_FragColor=vec4(max(vC*g*.22,0.),1.);${end}}`,
          { polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 },
        ),
      ),
      12,
    )
  }
  // Lighthouse beam: two long soft cones
  {
    const g = new T.BufferGeometry(),
      p: number[] = [],
      q: number[] = [],
      index: number[] = [],
      S = 20,
      L = 14
    for (const side of [1, -1]) {
      const o = p.length / 3
      for (let j = 0; j <= L; j++)
        for (let i = 0; i <= S; i++) {
          const k = (j / L) ** 1.7,
            a = (i / S) * Math.PI * 2,
            r = 1.3 + k * 30
          p.push(side * (1 + k * 1000), Math.sin(a) * r * 0.7, Math.cos(a) * r)
          q.push(0, Math.sin(a), Math.cos(a), k)
        }
      for (let j = 0; j < L; j++)
        for (let i = 0; i < S; i++) {
          const a = o + j * (S + 1) + i,
            b = a + S + 1
          index.push(a, b, a + 1, b, b + 1, a + 1)
        }
    }
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
    g.setAttribute('data', new T.Float32BufferAttribute(q, 4))
    g.setIndex(index)
    add(
      new T.Mesh(
        g,
        look(
          `attribute vec4 data;varying float vA;varying float vK;void main(){float c=cos(turn),s=sin(turn);mat3 R=mat3(c,0.,s,0.,1.,0.,-s,0.,c);vec3 P=vec3(${beam.at.join(',')}),w=P+R*position,n=R*data.xyz,e=normalize(cameraPosition-w);
vec3 ax=R*vec3(1.,0.,0.);vec3 f=normalize(e-ax*dot(e,ax)+1e-5);vA=pow(abs(dot(n,f)),3.);vK=data.w;vA*=lamps*(1.-down[${beam.slot}])*smoothstep(0.,60.,length(cameraPosition-w))*exp(-length(cameraPosition-w)*haze);gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
          `varying float vA,vK;void main(){gl_FragColor=vec4(vec3(1.,.86,.62)*vA*pow(clamp(1.-vK,0.,1.),2.6)*(.02+.10/(1.+vK*28.)),1.);${end}}`,
          { side: T.DoubleSide },
        ),
      ),
      31,
    )
  }
  // Surf in the moonlight: a flat sheet round the eye, lit only along the waterline
  const surf = new T.Mesh(
    new T.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2),
    look(
      `uniform vec2 eye;varying vec2 vW;void main(){vW=position.xz+eye;gl_Position=projectionMatrix*viewMatrix*vec4(vW.x,1.,vW.y,1.);}`,
      `uniform sampler2D shore;uniform float extent;varying vec2 vW;void main(){float d=texture2D(shore,vW/extent+.5).r*90.;if(d>30.||d<=0.)discard;float far=length(vW-cameraPosition.xz);
float n=texture2D(waves,(vW+vec2(1.2,.9)*seconds)/31.).b+texture2D(waves,(vW+vec2(-.7,.5)*seconds)/9.7).r*.7*smoothstep(900.,100.,far)+texture2D(waves,(vW+vec2(-2.4,-1.8)*seconds)/92.).b-1.25;
float swell=.5+.5*sin(d*.42+seconds*.9+n*3.);float a=smoothstep(17.,0.,d+n*9.)*(.35+.65*swell)*smoothstep(-.32,.35,n+.3*smoothstep(9.,0.,d));
gl_FragColor=vec4(vec3(.40,.58,.70)*a*.30*exp(-far*.00016),1.);${end}}`,
      { polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 },
    ),
  )
  add(surf, 11)
  // Gas flare
  {
    const g = new T.PlaneGeometry(1, 1)
    g.translate(0, 0.5, 0)
    add(
      new T.Mesh(
        g,
        look(
          `varying vec2 vQ;varying float vA;void main(){vQ=vec2(position.x*2.,position.y);vec3 P=vec3(${flare.at.join(',')});vec3 r=normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0]));vec3 w=P+r*position.x*13.+vec3(position.y*position.y*7.,position.y*17.-1.5,0.);vA=1.-down[${flare.slot}];gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
          `varying vec2 vQ;varying float vA;void main(){float y=vQ.y;vec2 s=vec2(vQ.x*.12,y*.16-seconds*.42);float n=texture2D(waves,s).b+texture2D(waves,s*2.3+.4).r*.5-.75;float w=mix(.16,.62,smoothstep(0.,.35,y))*(1.-y*.75);float x=vQ.x+n*y*1.3;float b=smoothstep(w,w*.15,abs(x))*smoothstep(1.,.45,y+n*.8)*smoothstep(0.,.05,y);
vec3 c=mix(vec3(1.,.16,.02),vec3(1.,.62,.2),b)*b*b*(mix(1.3,4.5,smoothstep(.0,1.,lamps)))*vA;gl_FragColor=vec4(c,1.);${end}}`,
        ),
      ),
      32,
    )
  }
  return {
    root,
    down: u.down.value as number[],
    update(dt: number, seconds: number, height: number, eye: T.Vector3, moon: number) {
      u.seconds.value = seconds
      u.turn.value = (u.turn.value + dt * 0.55) % (Math.PI * 2)
      u.haze.value = sky.state.preset.haze
      u.screen.value = height
      u.eye.value.set(eye.x, eye.z)
      // The gas flare, last in the list, burns by day too.
      const flame = root.children[root.children.length - 1]
      for (const o of root.children) if (o !== flame) o.visible = u.lamps.value > 0.01
      surf.visible = moon > 0
    },
    dispose() {
      for (const t of trash) t.dispose()
    },
  }
}
