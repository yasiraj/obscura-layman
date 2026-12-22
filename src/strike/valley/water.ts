/** The river and the tarn have their own surface: dark, enclosed by rock, and calm. The open-sea shader would mirror a horizon that the mountains hide. */
import * as T from 'three'
import type { Context } from '../contract'
import { clamp, smooth } from '../util'
import { COAST, LAKE, halfWidth, river, type makeLand } from './land'

export function makeRiver(ctx: Context, land: ReturnType<typeof makeLand>) {
  const { assets, sky } = ctx
  const u = { waves: { value: assets.spectrum }, seconds: { value: 0 }, wind: { value: 1 }, dim: { value: 1 } }
  const look = (fade: boolean) => {
    const m = new T.MeshStandardMaterial({
      color: '#0b2024',
      roughness: 0.12,
      transparent: fade,
      depthWrite: !fade,
    })
    m.customProgramCacheKey = () => 'tarn-water' + fade
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u)
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nattribute vec4 bed;attribute vec3 flow;varying vec4 vBed;varying vec3 vFlow,vAt;',
        )
        .replace('#include <begin_vertex>', 'vec3 transformed=position;vBed=bed;vFlow=flow;vAt=position;')
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec4 vBed;varying vec3 vFlow,vAt;uniform sampler2D waves;uniform float seconds,wind,dim;float foam;\nvec3 wv(vec2 p){return texture2D(waves,p).rgb-.5;}',
        )
        // bed = depth, sunlight, how walled-in, restlessness; flow = metres downstream, metres across, fade
        .replace(
          '#include <color_fragment>',
          `vec2 g=vec2(vFlow.y,vFlow.x);float dist=length(cameraPosition-vAt),near=1.-smoothstep(150.,1100.,dist);
vec3 w1=wv(g/vec2(47.,86.)+vec2(0.,-seconds*.035)),w2=wv(g/vec2(17.,29.)+vec2(seconds*.012,-seconds*.09)),w3=wv(vAt.xz/210.+seconds*.003),w4=wv(g/vec2(6.1,9.)+vec2(0.,-seconds*.21));
float deep=smoothstep(.1,5.,vBed.x);
diffuseColor.rgb=mix(vec3(.075,.095,.075),mix(vec3(.018,.062,.066),vec3(.010,.034,.042),deep),smoothstep(.0,1.7,vBed.x))*(1.+w3.b*.5);
// Foam only where the water is hurried, in torn patches that drift along the bank.
float edge=vBed.x+w1.b*1.5+w2.r*.8,torn=smoothstep(.02,.30,w3.r+w1.r*.8+w2.b*.45+(vBed.w-.5)*.34);
foam=smoothstep(.75,.1,edge)*smoothstep(-.5,.1,edge)*torn*(.12+.75*vBed.w);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.40,.44,.44),clamp(foam,0.,.8));${fade ? 'diffuseColor.a=vFlow.z;' : ''}`,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(mix(.17,.10,near),.8,foam);')
        .replace(
          '#include <normal_fragment_maps>',
          `vec2 tilt=(w1.rg*.30+w2.rg*.24*(.4+.6*near)+w4.rg*.20*near+w3.rg*.10)*(.45+.35*wind)*(.55+.7*vBed.w);
vec3 toEye=normalize(cameraPosition-vAt);tilt*=clamp(toEye.y*2.6+.24,.24,1.);
vec3 facet=normalize(vec3(-tilt.x,1.,-tilt.y));normal=normalize((viewMatrix*vec4(facet,0.)).xyz);`,
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>
// Low reflections meet cliffs and mountains instead of the bright horizon.
vec3 mirror=reflect(-toEye,facet);float open=smoothstep(vBed.z*.05,vBed.z*.05+.10+vBed.z*.34,mirror.y+w3.b*.12+w1.b*.10);
reflectedLight.directDiffuse*=vBed.y;reflectedLight.directSpecular*=vBed.y*open*.30;
reflectedLight.indirectSpecular*=mix(vec3(.30,.27,.25),vec3(1.25,1.2,1.2)-.55*(1.-vBed.z),open)*dim;reflectedLight.indirectDiffuse*=.75;`,
        )
    }
    return m
  }
  const looks = [look(false), look(true)]
  type Part = { pos: number[]; bed: number[]; flow: number[]; index: number[] }
  const parts: Part[] = [0, 1].map(() => ({ pos: [], bed: [], flow: [], index: [] }))
  const JOIN = 11650,
    END = COAST - 40,
    ACROSS = 16
  const strip = (part: Part, from: number, to: number, step: number) => {
    let row = 0,
      s = 0
    for (let z = from; ; z = Math.max(to, z - step), row++) {
      const c = river(z),
        lean = (river(z - 10) - river(z + 10)) / 20,
        m = Math.hypot(1, lean),
        w = halfWidth(z) + 16
      // Water hurries round the sharper bends and where the canyon narrows.
      const bend = Math.abs(river(z - 90) + river(z + 90) - 2 * c) / 8100 / m ** 3
      const hurry = clamp(smooth(0.00025, 0.00066, bend) * 0.75 + smooth(66, 48, halfWidth(z)) * 0.5)
      const walls = smooth(1500, 2700, z) * smooth(12300, 11400, z)
      for (let i = 0; i <= ACROSS; i++) {
        const k = (i / ACROSS) * 2 - 1,
          d = Math.sign(k) * Math.abs(k) ** 0.8 * w,
          x = c + d / m,
          q = z + (d * lean) / m
        part.pos.push(x, -0.12, q)
        part.bed.push(Math.max(-1, -0.12 - land.height(x, q)), 1, 0.42 + 0.58 * walls, hurry)
        part.flow.push(s, d, smooth(END, JOIN, q))
        if (row && i < ACROSS) {
          const a = (row - 1) * (ACROSS + 1) + i,
            b = a + ACROSS + 1
          part.index.push(a, a + 1, b, a + 1, b + 1, b)
        }
      }
      if (z <= to) break
      s += Math.min(step, z - to) * m
    }
  }
  strip(parts[0], JOIN, LAKE.z + 330, 22)
  strip(parts[1], END, JOIN, 30)
  {
    // The tarn: a round sheet under its own shore, a hair lower than the river that leaves it
    const p = parts[0],
      o = p.pos.length / 3,
      N = 48,
      M = 8
    for (let j = 0; j <= M; j++)
      for (let i = 0; i <= N; i++) {
        const a = (i / N) * Math.PI * 2,
          r = (j / M) ** 0.7 * 1.22,
          x = LAKE.x + Math.cos(a) * LAKE.a * r,
          z = LAKE.z + Math.sin(a) * LAKE.b * r
        p.pos.push(x, -0.16, z)
        p.bed.push(Math.max(-1, -0.16 - land.height(x, z)), 1, 0.55, 0)
        p.flow.push(z, x, 1)
        if (j < M && i < N) {
          const k = o + j * (N + 1) + i
          p.index.push(k, k + 1, k + N + 1, k + 1, k + N + 2, k + N + 1)
        }
      }
  }
  const root = new T.Group()
  const sheets = parts.map((p, i) => {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(p.pos, 3))
    g.setAttribute(
      'normal',
      new T.Float32BufferAttribute(
        new Float32Array(p.pos.length).map((_, k) => (k % 3 === 1 ? 1 : 0)),
        3,
      ),
    )
    g.setAttribute('bed', new T.Float32BufferAttribute(p.bed, 4))
    g.setAttribute('flow', new T.Float32BufferAttribute(p.flow, 3))
    g.setIndex(p.index)
    const mesh = new T.Mesh(g, looks[i])
    mesh.receiveShadow = true
    mesh.name = 'water'
    mesh.renderOrder = -11
    root.add(mesh)
    return g
  })
  return {
    root,
    shine(d: T.Vector3) {
      for (const g of sheets) {
        const p = g.attributes.position,
          b = g.attributes.bed as T.BufferAttribute
        for (let i = 0; i < p.count; i++) b.setY(i, land.sunlight(p.getX(i), 0, p.getZ(i), d.x, d.y, d.z))
        b.needsUpdate = true
      }
    },
    update(seconds: number) {
      u.seconds.value = seconds
      u.wind.value = sky.state.preset.wind
      // The painted sky is darker than its light map at night and in storms.
      u.dim.value = 0.35 + 0.6 * Math.min(1, sky.state.preset.sky_)
    },
    dispose() {
      for (const g of sheets) g.dispose()
      for (const m of looks) m.dispose()
    },
  }
}
