/** How the valley's ground looks: tiles merged into a few meshes, a painted map of roads and fields, and the rock, meadow, scree and snow shader. */
import * as T from 'three'
import type { Assets } from '../assets'
import { SKYLIGHT, noise } from '../site/terrain'
import { canvasTexture, clamp, random, smooth } from '../util'
import { COAST, RAIL, halfWidth, river, type makeLand } from './land'
import { PLACES, RUNWAY, SPAN, type Pad, type valleyPlan } from './plan'

type Land = ReturnType<typeof makeLand>
type Plan = ReturnType<typeof valleyPlan>
/** Side of the painted map, metres */
export const MAP = 5200
export const EXTENT = 27000

/** 0 open ground .. 1 deep forest */
export function forest(x: number, z: number, y: number, slope: number) {
  if (y < 5 || y > 760 || slope > 1.05) return 0
  const n = noise(x / 330 + 40, z / 330) * 0.62 + noise(x / 95 + 9, z / 95 + 60) * 0.38
  const need = y < 30 ? 0.57 : y < 60 ? 0.47 : 0.36 + smooth(480, 760, y) * 0.5
  return smooth(need, need + 0.13, n) * smooth(1.05, 0.8, slope)
}

/** Tiles share meshes by area, so the camera can skip whole areas without many draw calls. */
export function groundMeshes(land: Land, material: T.Material) {
  const groups = new Map<string, typeof land.tiles>()
  for (const t of land.tiles) {
    const s = t.size <= 512 ? 2048 : t.size <= 1024 ? 4096 : 8192
    const k = `${s}:${Math.floor(t.x / s)}:${Math.floor(t.z / s)}`
    const g = groups.get(k)
    if (g) g.push(t)
    else groups.set(k, [t])
  }
  const parts: { pos: Float32Array; look: Uint8Array; attribute: T.BufferAttribute }[] = []
  const meshes: T.Mesh[] = []
  const levels: { mesh: T.Mesh; steps: T.BufferGeometry[]; centre: T.Vector3; reach: number }[] = []
  for (const tiles of groups.values()) {
    let count = 0
    for (const { n } of tiles) {
      count += (n + 1) ** 2 + 4 * (n + 1)
    }
    const pos = new Float32Array(count * 3),
      nor = new Int8Array(count * 4),
      look = new Uint8Array(count * 4)
    let v = 0
    const tileAt: [number, number][] = [],
      hems: [from: number, by: number, low: number, n: number, flip: boolean][] = []
    for (const t of tiles) {
      const { n, step, h } = t,
        m = n + 3,
        w = n + 1,
        base = v
      for (let j = 0; j <= n; j++)
        for (let i = 0; i <= n; i++, v++) {
          const k = (j + 1) * m + i + 1,
            x = t.x + i * step,
            z = t.z + j * step,
            y = h[k]
          const dx = h[k - 1] - h[k + 1],
            dz = h[k - m] - h[k + m],
            l = Math.hypot(dx, 2 * step, dz)
          pos[v * 3] = x
          pos[v * 3 + 1] = y
          pos[v * 3 + 2] = z
          nor[v * 4] = (dx / l) * 127
          nor[v * 4 + 1] = ((2 * step) / l) * 127
          nor[v * 4 + 2] = (dz / l) * 127
          const slope = Math.hypot(dx, dz) / (2 * step)
          look[v * 4] = forest(x, z, y, slope) * 255
          // Rock overhead takes away skylight: compare with the land a little way off on each side.
          let dark = 0
          if (t.size === 256)
            for (const [a, b] of [
              [62, 20],
              [-62, -20],
              [20, -62],
              [-20, 62],
              [190, 0],
              [-190, 0],
            ])
              dark += clamp((land.height(x + a, z + b) - y) / Math.hypot(a, b) / 1.5)
          else {
            const o = Math.min(3, i, j, n - i, n - j) || 1
            dark =
              1.5 * clamp((h[k - o] + h[k + o] + h[k - o * m] + h[k + o * m] - 4 * y) / (o * step * 2.2)) * 2
          }
          look[v * 4 + 1] = 255 * clamp(1 - dark / 7.5, 0.6, 1)
          look[v * 4 + 2] = 255 * clamp(slope / 2.5)
        }
      tileAt.push([base, n])
      // Skirts hide the hairline gaps between tiles of different size.
      const edge = (from: number, by: number, flip: boolean) => {
        const o = v
        for (let i = 0; i <= n; i++, v++) {
          const k = base + from + i * by
          pos[v * 3] = pos[k * 3]
          pos[v * 3 + 1] = pos[k * 3 + 1] - step * 2.6
          pos[v * 3 + 2] = pos[k * 3 + 2]
          nor.copyWithin(v * 4, k * 4, k * 4 + 4)
          look.copyWithin(v * 4, k * 4, k * 4 + 4)
          if (i === n) break
        }
        hems.push([base + from, by, o, n, flip])
        v = o + n + 1
      }
      const c = t.size / 2,
        area = t.size <= 512 ? 2048 : t.size <= 1024 ? 4096 : 8192,
        own = (u: number, v: number) => Math.floor(u / area) * 64 + Math.floor(v / area)
      // A hem is needed against tiles of another size and against another mesh, which may be drawn more coarsely.
      const differs = (x: number, z: number) => {
        const u = t.x + c + x * (c + 5),
          v = t.z + c + z * (c + 5)
        return land.sizeAt(u, v) !== t.size || own(u, v) !== own(t.x + c, t.z + c)
      }
      if (differs(0, -1)) edge(0, 1, false)
      if (differs(0, 1)) edge(n * w, 1, true)
      if (differs(-1, 0)) edge(0, w, true)
      if (differs(1, 0)) edge(n, w, false)
    }
    // Room was kept for a skirt on every side; most tiles need none.
    const at = pos.slice(0, v * 3),
      kept = look.slice(0, v * 4)
    const g = new T.BufferGeometry(),
      attribute = new T.BufferAttribute(kept, 4, true)
    g.setAttribute('position', new T.BufferAttribute(at, 3))
    g.setAttribute('normal', new T.BufferAttribute(nor.slice(0, v * 4), 4, true))
    g.setAttribute('look', attribute)
    g.computeBoundingSphere()
    // The same corners joined at full, half and quarter detail; the far ground uses the coarser ones.
    const steps = [1, 2, 4].map((e) => {
      const index: number[] = []
      for (const [base, n] of tileAt)
        for (let w = n + 1, j = 0; j < n; j += e)
          for (let i = 0; i < n; i += e) {
            const a = base + j * w + i,
              b = a + e,
              c = a + w * e,
              d = c + e
            index.push(a, c, b, b, c, d)
          }
      for (const [from, by, low, n, flip] of hems)
        for (let i = 0; i < n; i += e) {
          const p = from + i * by,
            q = p + by * e,
            r = low + i,
            s = r + e
          if (flip) index.push(p, r, q, q, r, s)
          else index.push(p, q, r, q, s, r)
        }
      const level = new T.BufferGeometry()
      for (const k in g.attributes) level.setAttribute(k, g.attributes[k])
      level.boundingSphere = g.boundingSphere
      level.setIndex(new T.BufferAttribute(v < 65536 ? new Uint16Array(index) : new Uint32Array(index), 1))
      return level
    })
    const mesh = new T.Mesh(steps[0], material)
    levels.push({ mesh, steps, centre: g.boundingSphere!.center, reach: Math.max(...tiles.map((t) => t.size)) })
    mesh.receiveShadow = true
    mesh.name = 'land'
    // Before the sea plane, which would otherwise be shaded under every hill.
    mesh.renderOrder = -12
    meshes.push(mesh)
    parts.push({ pos: at, look: kept, attribute })
  }
  /** The mountains' own shadows, worked out once for each position of the sun. */
  function shine(d: T.Vector3) {
    for (const { pos, look, attribute } of parts) {
      for (let i = 0, n = pos.length / 3; i < n; i++)
        look[i * 4 + 3] = 255 * land.sunlight(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], d.x, d.y, d.z)
      attribute.needsUpdate = true
    }
  }
  function update(eye: T.Vector3) {
    for (const { mesh, steps, centre, reach } of levels) {
      const d = Math.hypot(centre.x - eye.x, centre.z - eye.z)
      mesh.geometry = steps[reach <= 512 ? (d < 1900 ? 0 : d < 5200 ? 1 : 2) : d < 6500 ? 0 : 1]
    }
  }
  return {
    meshes,
    shine,
    update,
    dispose() {
      for (const l of levels) for (const g of l.steps) g.dispose()
    },
  }
}

/** Painted maps over the valley: `ways` red = asphalt, green = concrete and gravel, blue = trodden earth; `life` red = lamplight, green = mown or ripe field, blue = ploughed field. */
export function paintings(plan: Plan, pools: [x: number, z: number, r: number, strength: number][]) {
  const rnd = random(2207),
    span = (a: number, b: number) => a + (b - a) * rnd()
  const start = (c: CanvasRenderingContext2D, n: number) => {
    c.fillStyle = '#000'
    c.fillRect(0, 0, n, n)
    c.setTransform(n / MAP, 0, 0, n / MAP, n / 2, n / 2)
    c.globalCompositeOperation = 'lighter'
    c.lineCap = c.lineJoin = 'round'
  }
  const line = (c: CanvasRenderingContext2D, p: [number, number][], w: number, colour: string) => {
    c.strokeStyle = colour
    c.lineWidth = w
    c.beginPath()
    p.forEach(([x, z], i) => (i ? c.lineTo(x, z) : c.moveTo(x, z)))
    c.stroke()
  }
  const ways = canvasTexture(
    2048,
    2048,
    (c) => {
      start(c, 2048)
      const { rivalRoad, villageRoad, fieldRoad, yardRoad, lane } = plan.roads
      c.filter = 'blur(2px)'
      for (const p of Object.values(plan.roads)) line(c, p, 20, '#000060')
      line(
        c,
        [
          [plan.portals[0], RAIL],
          [PLACES.bridge.x - SPAN, RAIL],
        ],
        11,
        '#005050',
      )
      line(
        c,
        [
          [plan.portals[1], RAIL],
          [PLACES.bridge.x + SPAN, RAIL],
        ],
        11,
        '#005050',
      )
      const yard = (x: number, z: number, w: number, l: number, colour: string) => {
        c.fillStyle = colour
        c.fillRect(x - w / 2, z - l / 2, w, l)
      }
      yard(-545, -470, 270, 130, '#00c000')
      yard(-545, -470, 310, 170, '#000060')
      yard(830, -290, 380, 70, '#00d000')
      yard(620, -190, 40, 130, '#00d000')
      yard(1040, -190, 30, 130, '#00d000')
      yard(-760, 190, 150, 100, '#009030')
      yard(520, -290, 70, 60, '#00b000')
      yard(-985, 1070, 70, 46, '#00b020')
      for (const p of [...plan.guns, ...plan.launchers, ...plan.radars]) {
        c.fillStyle = '#009060'
        c.beginPath()
        c.arc(p.x, p.z, p.r * 1.1, 0, 7)
        c.fill()
      }
      c.filter = 'none'
      line(c, rivalRoad, 8.5, '#ff0000')
      line(c, villageRoad, 8, '#ff0000')
      line(c, fieldRoad, 8, '#ff0000')
      line(c, yardRoad, 7, '#00d000')
      line(c, lane, 6, '#00c000')
    },
    false,
  )
  const life = canvasTexture(
    1024,
    1024,
    (c) => {
      start(c, 1024)
      // Small walled fields around the village, longer strips on the east meadows
      for (const [cx, cz, turn, cols, rows, w, l] of [
        [-1290, 1010, 0.2, 3, 5, 88, 62],
        [-700, 960, -0.12, 4, 3, 74, 92],
        [-760, 1390, 0.34, 5, 3, 80, 84],
        [-1230, 1390, -0.3, 3, 3, 92, 90],
        [760, 850, 0.15, 6, 4, 86, 120],
        [1130, -760, -0.2, 5, 3, 96, 110],
        [380, -1130, 0.3, 4, 4, 82, 104],
      ]) {
        c.save()
        c.translate(cx, cz)
        c.rotate(turn)
        for (let i = 0; i < cols; i++)
          for (let j = 0; j < rows; j++) {
            if (rnd() < 0.16) continue
            const k = Math.round(span(60, 235)),
              kind = rnd()
            c.fillStyle = kind < 0.68 ? `rgb(0,${k},0)` : `rgb(0,30,${k})`
            c.fillRect((i - cols / 2) * w + 3, (j - rows / 2) * l + 3, w - 6, l - 6)
            // Drying rows and furrows
            c.fillStyle = kind < 0.68 ? 'rgb(0,34,0)' : 'rgb(0,0,40)'
            for (let s = 8; s < l - 8; s += 9)
              c.fillRect((i - cols / 2) * w + 5, (j - rows / 2) * l + s, w - 10, 4)
          }
        c.restore()
      }
      for (const [x, z, r, k] of pools) {
        const g = c.createRadialGradient(x, z, 0, x, z, r)
        g.addColorStop(0, `rgba(${Math.round(255 * k)},0,0,1)`)
        g.addColorStop(0.35, `rgba(${Math.round(120 * k)},0,0,1)`)
        g.addColorStop(1, 'rgba(0,0,0,1)')
        c.fillStyle = g
        c.beginPath()
        c.arc(x, z, r, 0, 7)
        c.fill()
      }
    },
    false,
  )
  ways.flipY = life.flipY = false
  ways.anisotropy = life.anisotropy = 4
  return { ways, life }
}

export type Shared = { rain: { value: number }; lamps: { value: number }; seconds: { value: number } }
export function groundMaterial(assets: Assets, maps: { ways: T.Texture; life: T.Texture }, shared: Shared) {
  const m = new T.MeshStandardMaterial({ roughness: 1 })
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
  m.customProgramCacheKey = () => 'tarn-ground'
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared, {
      grassC: { value: t.aerial_grass_rock_col },
      grassN: { value: t.aerial_grass_rock_nor },
      rockC: { value: t.aerial_rocks_02_col },
      rockN: { value: t.aerial_rocks_02_nor },
      sandC: { value: t.coast_sand_01_col },
      tarC: { value: t.asphalt_02_col },
      slabC: { value: t.concrete_floor_worn_001_col },
      ways: { value: maps.ways },
      life: { value: maps.life },
    })
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec4 look;varying vec4 vLook;varying vec3 vAt,vUp;',
      )
      .replace('#include <begin_vertex>', 'vec3 transformed=position;vAt=position;vUp=normal;vLook=look;')
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec4 vLook;varying vec3 vAt,vUp;uniform sampler2D grassC,grassN,rockC,rockN,sandC,tarC,slabC,ways,life;uniform float rain,lamps,seconds;vec3 bent,glow;float wet,snow,damp;
vec3 calm(vec3 c,float k){return mix(c,vec3(dot(c,vec3(.3,.55,.15))),k);}
// Lookups that only some places need, kept a little sharper than the card would choose.
vec2 sx,sy;vec3 see(sampler2D m,vec2 p,float d){return textureGrad(m,p/d,sx/d*.8,sy/d*.8).rgb;}
// Broad tints need no stretch filtering, so one plain lookup does.
float foot;vec3 tint(sampler2D m,vec2 p,float d){return textureLod(m,p/d,foot-log2(d)).rgb;}`,
      )
      .replace(
        '#include <color_fragment>',
        `vec3 U=normalize(vUp);vec2 g=vAt.xz;float dist=length(cameraPosition-vAt),far=smoothstep(250.,1700.,dist);
vec3 bl=pow(abs(U),vec3(4.));bl/=bl.x+bl.y+bl.z;
sx=dFdx(g);sy=dFdy(g);foot=9.7+.25*log2(max(dot(sx,sx),1e-8)*max(dot(sy,sy),1e-8));
float big=tint(grassC,g,410.).g,wide=tint(rockC,g+393.,1310.).g*2.2,patchy=tint(rockC,g+159.,530.).g*2.2;
// Rock: cut into beds that dip a little, so ledges run on along the whole canyon.
float steep=smoothstep(.83,.62,U.y+(patchy-.24)*.42);
vec2 gx=vec2(vAt.z,vAt.y)/38.,gz=vec2(vAt.x,vAt.y)/38.,ax=dFdx(gx),ay=dFdy(gx),bx=dFdx(gz),by=dFdy(gz);
float high=smoothstep(330.,720.,vAt.y+(patchy-.24)*240.),under=vLook.x,scree=smoothstep(.93,.80,U.y+(patchy-.24)*.35)*(1.-under*.7)*smoothstep(4.,14.,vAt.y);scree=max(scree,high*.75);
float shoal=smoothstep(4.4,2.2,vAt.y+(patchy-.24)*6.);
vec3 low=vec3(.28);if(steep+scree+shoal>.004||vAt.y>380.)low=calm(see(rockC,g,43.),.3);vec3 rock=low,nx=vec3(0.),nz=vec3(0.);float dip=vAt.y+g.x*.045-g.y*.03,bed=dip+13.*sin(g.x/290.+1.3*sin(g.y/410.))+9.*sin(g.y/173.+g.x/530.),cut=0.;
if(steep>.004){vec3 rx=vec3(0.),rz=vec3(0.);if(dist<1300.){if(bl.x>.06){rx=textureGrad(rockC,gx,ax,ay).rgb;nx=textureGrad(rockN,gx,ax,ay).rgb-.5;}if(bl.z>.06){rz=textureGrad(rockC,gz,bx,by).rgb;nz=textureGrad(rockN,gz,bx,by).rgb-.5;}}
// A second, larger print breaks the repeat that shows from afar.
// One of its two faces is enough; they change over where the rock is seen edge-on.
float side=smoothstep(.35,.65,bl.x/(bl.x+bl.z+bl.y*.5+1e-4));vec3 huge=vec3(0.);vec2 h1=vec2(g.y*.5+g.x*.15,dip*1.5)/233.,h2=vec2(g.x*.5+g.y*.15,dip*1.5)/233.+.37,hx=dFdx(h1)*.8,hy=dFdy(h1)*.8,jx=dFdx(h2)*.8,jy=dFdy(h2)*.8;
if(side>0.)huge+=textureGrad(rockC,h1,hx,hy).rgb*side;if(side<1.)huge+=textureGrad(rockC,h2,jx,jy).rgb*(1.-side);
rock=calm(mix(rx*bl.x+rz*bl.z+low*bl.y,huge,.42+.58*smoothstep(200.,1300.,dist)),.6);
if(far>.01){vec2 v=vec2(g.x*.8+g.y,vAt.y*1.9)/910.+.11;rock=mix(rock,calm(textureLod(rockC,v,max(0.,foot-9.8)).rgb,.6),far*.42);}
float coarse=textureLod(rockC,vec2((g.x+g.y)/900.,bed/115.),max(0.,foot-7.8)).g,fine=textureLod(rockC,vec2((g.x-g.y)/420.,bed/21.),min(6.,1.5+dist/700.)).g;
float bands=smoothstep(.13,.36,coarse);cut=(fine-.22)*(1.-smoothstep(900.,5000.,dist)*.6);
rock*=mix(vec3(1.30,1.30,1.36),vec3(2.35,2.06,1.70),bands)*mix(.62+1.9*fine,.36+3.1*fine,smoothstep(150.,900.,dist));
// Water stains hang from the ledges.
float streak=textureLod(rockC,side>.5?vec2(g.y/31.,vAt.y/340.):vec2(g.x/31.,vAt.y/340.),max(0.,foot-6.5)).g;streak=mix(.27,streak,smoothstep(0.,.3,abs(side-.5)));rock*=mix(.80,1.06,smoothstep(.13,.27,streak));
// Lichen and grass on every small step
rock=mix(rock,calm(rock,.2)*vec3(.72,.86,.52),smoothstep(.45,.68,U.y+(fine-.2)*.9)*.55*smoothstep(640.,380.,vAt.y));}
vec3 grass=vec3(0.);if(steep<.996){grass=textureGrad(grassC,g.yx/97.+.4,sx.yx/121.,sy.yx/121.).rgb;if(far<1.)grass=mix(see(grassC,g,23.),grass,.2+.8*far);}
float lush=smoothstep(.16,.36,patchy*.6+wide*.4+big*.5-.05);
grass=calm(grass,.22)*mix(vec3(1.16,1.03,.72),vec3(.56,.80,.42),lush)*(.60+2.0*big);
// High pastures turn thin and yellow, then to stones.
grass=mix(grass,calm(grass,.35)*vec3(1.25,1.08,.86),high*.8);
if(under>.004&&steep<.996)grass=mix(grass,vec3(.034,.045,.021)*(.55+4.*see(grassC,g,37.).g)*(.7+1.3*patchy),under*mix(.72,.93,far));
vec3 c=mix(mix(grass,low*vec3(1.05,1.0,.93)*(.75+1.1*patchy),scree*.8),rock,steep);
vec2 q=g/${MAP.toFixed(1)}+.5;vec3 man=vec3(0.),own=vec3(0.);if(q.x>0.&&q.y>0.&&q.x<1.&&q.y<1.){man=textureGrad(ways,q,sx/${MAP.toFixed(1)},sy/${MAP.toFixed(1)}).rgb;own=textureGrad(life,q,sx/${MAP.toFixed(1)},sy/${MAP.toFixed(1)}).rgb;}
bool built=man.r+man.g+man.b>.01;vec3 grit=vec3(0.);if(shoal>.002||built||own.b>.08)grit=calm(see(sandC,g,13.),.45);
c=mix(c,mix(grit*vec3(1.05,1.02,.97),low*1.15,.55)*(.75+.9*patchy),shoal*(1.-steep*.7));
snow=0.;if(vAt.y>380.){float rub=tint(rockC,g,137.).g+tint(rockN,g,61.).r*.25-.33;
snow=smoothstep(610.,790.,vAt.y+(patchy-.24)*260.+rub*520.)*smoothstep(.60,.74,U.y+rub*.75+smoothstep(760.,1200.,vAt.y)*.10);
c=mix(c,vec3(.74,.78,.83)*(.86+.7*(low.g)),snow);}
damp=0.;glow=vec3(0.);
if(built||own.r+own.g+own.b>.01){float hay=own.g*(1.-steep),mud=own.b*(1.-steep);if(hay>.08)c=mix(c,calm(see(grassC,g,19.),.3)*mix(vec3(1.0,1.18,.55),vec3(2.1,1.72,.86),step(.5,fract(own.g*3.7))),smoothstep(.08,.3,hay)*.75);c=mix(c,grit*vec3(.42,.32,.24),smoothstep(.1,.35,mud)*.85);
if(built){float edge=(textureGrad(rockC,g/29.,sx/29.,sy/29.).g+textureGrad(grassC,g/17.,sx/17.,sy/17.).g-.23)*2.4,worn=textureGrad(sandC,g/71.,sx/71.,sy/71.).r;
c=mix(c,calm(grit,.2)*vec3(.80,.72,.62)*(.5+1.4*worn),smoothstep(.2,.5,man.b*1.7+edge*.7)*.85);
c=mix(c,calm(textureGrad(slabC,g/8.5,sx/8.5,sy/8.5).rgb,.5)*vec3(1.22,1.18,1.1)*(.45+1.3*worn),smoothstep(.3,.55,man.g+edge*.3));
float tar=smoothstep(.35,.6,man.r);c=mix(c,textureGrad(tarC,g/9.,sx/9.,sy/9.).rgb*(.7+worn*.8),tar);
damp=rain*smoothstep(.3,.6,max(man.r,man.g))*smoothstep(.17,.13,worn);}
glow=c*vec3(1.,.60,.28)*own.r*3.4*lamps;}
// Stones and tufts close by, or the ground looks smeared at speed.
float near=smoothstep(520.,70.,dist);vec2 grain=vec2(0.);if(near>.01){mat2 T1=mat2(.083,.031,-.031,.083),T2=mat2(.21,-.27,.27,.21);grain=(textureGrad(rockN,T1*g,T1*sx,T1*sy).rg-.5)*near*(1.-steep);float f2=textureGrad(sandC,T2*g,T2*sx,T2*sy).g;c*=mix(1.,clamp((1.+1.1*grain.x-.8*grain.y)*(.42+2.*f2),.5,1.5),near*(1.-steep*.6));}
wet=smoothstep(2.6,.3,vAt.y+(patchy-.24)*3.);c*=1.-.6*wet;c=mix(c,vec3(.025,.033,.018),smoothstep(1.2,-.4,vAt.y)*steep);
c*=1.-rain*.24-damp*.35;
diffuseColor.rgb=c;
vec2 tn=vec2(0.);if(dist<1700.&&steep<.996)tn=(see(grassN,g,23.).rg-.5)*2.*(1.-steep)*.8*(1.-snow*.6)*(1.-far);
bent=normalize(U+vec3(tn.x+grain.x*1.4,0.,-tn.y-grain.y*1.4)+steep*2.2*(vec3(0.,nx.y,nx.x)*bl.x+vec3(nz.x,nz.y,0.)*bl.z)+vec3(0.,cut*1.8*steep,0.));`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        'float roughnessFactor=mix(mix(.96,.60,rain),.34,wet);roughnessFactor=mix(roughnessFactor,.1,damp);',
      )
      .replace('#include <normal_fragment_maps>', 'normal=normalize(mat3(viewMatrix)*bent);')
      .replace('#include <lights_fragment_maps>', SKYLIGHT)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=glow;')
      // Mountains shade each other over kilometres, far outside the shadow map.
      .replace(
        '#include <lights_fragment_end>',
        '#include <lights_fragment_end>\nreflectedLight.directDiffuse*=vLook.w;reflectedLight.directSpecular*=vLook.w;float hidden=mix(vLook.y,1.,snow*.3);reflectedLight.indirectDiffuse*=hidden;reflectedLight.indirectSpecular*=hidden*hidden;',
      )
  }
  return m
}

/** Depth of the sea and the river mouth. */
export function shoreMap() {
  const n = 2048,
    step = EXTENT / n,
    out = new Uint8Array(n * n)
  const put = (i: number, j: number, v: number) => {
    if (i >= 0 && i < n) out[j * n + i] = Math.max(out[j * n + i], clamp(v) * 255)
  }
  for (let j = 0; j < n; j++) {
    const z = (j + 0.5) * step - EXTENT / 2
    if (z > COAST - 700) for (let i = 0; i < n; i++) put(i, j, (z - COAST - 60) / 260)
    // Inland water has its own surface, so the sea only reaches in at the mouth; elsewhere it lies flat and hidden.
    if (z < COAST - 1100) continue
    const c = river(z),
      w = halfWidth(z) - 7,
      sea = clamp((z - COAST + 1100) / 500)
    for (let i = Math.floor((c - 260 + EXTENT / 2) / step), e = i + 520 / step; i < e; i++)
      put(i, j, Math.min(0.19, (w - Math.abs((i + 0.5) * step - EXTENT / 2 - c)) / 130) * sea)
  }
  const t = new T.DataTexture(out, n, n, T.RedFormat)
  t.minFilter = t.magFilter = T.LinearFilter
  t.flipY = false
  t.needsUpdate = true
  return t
}
export const clearOf = (x: number, z: number, plan: Plan) => {
  const p = PLACES
  if (Math.abs(x + 545) < 190 && Math.abs(z + 520) < 150) return false
  if (Math.abs(x - RUNWAY.x) < RUNWAY.half + 60 && z > -430 && z < -60) return false
  if (
    Math.hypot(x - p.village.x, z - p.village.z) < 60 ||
    Math.hypot(x - p.depot.x, z - p.depot.z) < 105 ||
    Math.hypot(x - p.control.x, z - p.control.z) < 50
  )
    return false
  if (Math.abs(z - RAIL) < 34 && x > plan.portals[0] - 20 && x < plan.portals[1] + 20) return false
  return ![...plan.guns, ...plan.launchers, ...plan.radars].some(
    (d: Pad) => Math.hypot(x - d.x, z - d.z) < d.r * 2,
  )
}
