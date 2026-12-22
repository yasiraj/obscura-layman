/** Draws the relief: wet dark cliffs, thin grass on top, worn ground where people work, and loose boulders. */
import * as T from 'three'
import type { Assets } from '../assets'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { SKYLIGHT, noise } from '../site/terrain'
import { random, smooth } from '../util'
import type { lamplight } from './glow'
import { DEPOT, pads } from './plan'
import { NX, NZ, PENS, STEP, VILLAGE, X0, Z0, type Relief } from './relief'

export function makeLand(
  relief: Relief,
  assets: Assets,
  light: ReturnType<typeof lamplight>,
  lamps: { value: number },
  moon: { value: T.Vector4 },
) {
  const { h, height } = relief
  const root = new T.Group()
  const trash: { dispose(): void }[] = []
  const rain = { value: 0 }
  const maps = Object.fromEntries(
    ['aerial_grass_rock_col', 'aerial_rocks_02_col', 'aerial_rocks_02_nor', 'coast_sand_01_col'].map((n) => {
      const c = assets.material[n].clone()
      c.anisotropy = n === 'aerial_grass_rock_col' ? 8 : 4
      trash.push(c)
      return [n, c]
    }),
  )
  const material = new T.MeshStandardMaterial({ roughness: 1 })
  trash.push(material)
  material.customProgramCacheKey = () => 'strait-land'
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, light.uniforms, {
      grassC: { value: maps.aerial_grass_rock_col },
      rockC: { value: maps.aerial_rocks_02_col },
      rockN: { value: maps.aerial_rocks_02_nor },
      sandC: { value: maps.coast_sand_01_col },
      rain,
      lamps,
      moon,
    })
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute float worn;varying vec3 vAt,vUp;varying float vWorn;',
      )
      .replace('#include <begin_vertex>', 'vec3 transformed=position;vAt=position;vUp=normal;vWorn=worn;')
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec3 vAt,vUp;varying float vWorn;uniform sampler2D grassC,rockC,rockN,sandC;uniform float rain,lamps;uniform vec4 moon;vec3 bent;float wet;
${light.glsl}
vec3 calm(vec3 c,float k){return mix(c,vec3(dot(c,vec3(.3,.55,.15))),k);}
// Lookups that only some places need, kept a little sharper than the card would choose.
vec2 sx,sy;vec3 see(sampler2D m,vec2 p,float d){return textureGrad(m,p/d,sx/d*.8,sy/d*.8).rgb;}
// Broad tints need no stretch filtering, so one plain lookup does.
float foot;vec3 tint(sampler2D m,vec2 p,float d){return textureLod(m,p/d,foot-log2(d)).rgb;}`,
      )
      .replace(
        '#include <color_fragment>',
        `vec3 U=normalize(vUp);vec2 g=vAt.xz;float dist=length(cameraPosition-vAt),far=smoothstep(300.,2200.,dist);
sx=dFdx(g);sy=dFdy(g);foot=9.7+.25*log2(max(dot(sx,sx),1e-8)*max(dot(sy,sy),1e-8));vec3 big=tint(grassC,g,390.);float patchy=tint(rockC,g+159.,530.).g*2.2;
vec3 bl=pow(abs(U),vec3(4.));bl/=bl.x+bl.y+bl.z;
// Beds of rock dip gently, so strata do not run dead level.
float bed=vAt.y+g.x*.09-g.y*.06;vec2 gx=vec2(g.y,vAt.y),gz=vec2(g.x,vAt.y);
// Each face of the rock is printed only where it shows: most ground faces one way.
vec3 share=max(bl-.05,0.);share/=share.x+share.y+share.z;vec2 ax=dFdx(gx),ay=dFdy(gx),bx=dFdx(gz),by=dFdy(gz);
vec3 near=vec3(0.),wide=vec3(0.),nx=vec3(0.),ny=vec3(0.),nz=vec3(0.),mx=vec3(0.),mz=vec3(0.);
if(share.x>0.){near+=textureGrad(rockC,gx/31.,ax/39.,ay/39.).rgb*share.x;wide+=textureGrad(rockC,gx/143.+.2,ax/179.,ay/179.).rgb*share.x;if(dist<2600.)nx=textureGrad(rockN,gx/31.,ax/31.,ay/31.).rgb-.5;mx=textureGrad(rockN,gx/143.+.2,ax/143.,ay/143.).rgb-.5;}
if(share.z>0.){near+=textureGrad(rockC,gz/31.,bx/39.,by/39.).rgb*share.z;wide+=textureGrad(rockC,gz/143.+.2,bx/179.,by/179.).rgb*share.z;if(dist<2600.)nz=textureGrad(rockN,gz/31.,bx/31.,by/31.).rgb-.5;mz=textureGrad(rockN,gz/143.+.2,bx/143.,by/143.).rgb-.5;}
if(share.y>0.){near+=see(rockC,g,37.)*share.y;wide+=see(rockC,g,151.)*share.y;if(dist<2600.)ny=see(rockN,g,37.)-.5;}
near=calm(near,.6);wide=calm(wide,.6);
float strata=texture2D(rockC,vec2((g.x+g.y)/340.,bed/23.)).r,fineBed=texture2D(rockC,vec2((g.x-g.y)/90.,bed/6.1)).r,drip=texture2D(rockC,vec2((g.x+g.y)/17.,vAt.y/160.)).g;
vec3 rock=mix(near,wide,.35+.45*far)*vec3(.98,.95,.93)*(.34+1.9*strata)*(.6+1.35*mix(fineBed,.29,far*.6))*1.22;
rock*=mix(1.,smoothstep(.10,.30,drip),.38*(1.-bl.y));
rock=mix(rock,vec3(.44,.43,.40)*(.6+1.2*fineBed),smoothstep(.40,.50,strata+drip*.35-.02)*smoothstep(9.,22.,vAt.y)*.18*(1.-bl.y));
float steep=smoothstep(.88,.68,U.y+(patchy-.24)*.5+(near.g-.28)*.45);
vec3 grass=vec3(0.);if(steep<.996){grass=textureGrad(grassC,g.yx/97.+.4,sx.yx/121.,sy.yx/121.).rgb;if(far<1.)grass=mix(see(grassC,g,23.),grass,.2+.8*far);}
grass=calm(grass,.35)*mix(vec3(.98,.88,.74),vec3(.50,.62,.42),smoothstep(.20,.34,patchy+big.g*.6-.06))*(.55+1.4*big.g);
vec3 c=mix(mix(grass,rock*.9,smoothstep(.30,.42,patchy+(near.g-.28)*.6)*.85),rock,steep);
float bare=smoothstep(.3,.62,vWorn+(near.g-.28)*1.3);vec3 grit=vec3(0.);if(bare>.002||vAt.y<9.)grit=calm(see(sandC,g,13.),.4);
if(bare>.002)c=mix(c,grit*vec3(1.05,.98,.88)*(.5+1.2*see(sandC,g,71.).r),bare);
float swash=(patchy-.24)*5.+(near.g-.28)*4.;c=mix(c,grit*1.25,smoothstep(3.4,1.6,vAt.y+swash*.5)*(1.-steep));
// Black weed line, then a band of damp rock above it
wet=smoothstep(8.5,2.,vAt.y+swash);c*=1.-.45*wet;c=mix(c,vec3(.022,.026,.018)*(.5+2.*near.g),smoothstep(3.6,1.4,vAt.y+swash*.4)*max(steep,.55));
c*=1.-rain*.25;wet=max(wet,rain*.75);diffuseColor.rgb=c;
nx=nx*(1.-.6*far)+mx*1.3;nz=nz*(1.-.6*far)+mz*1.3;
bent=normalize(U+(.35+.65*steep)*2.6*(vec3(0.,nx.y,nx.x)*bl.x+vec3(nz.x,nz.y,0.)*bl.z)+vec3(ny.x,0.,-ny.y)*1.1*bl.y);`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.95,.4,wet);')
      .replace('#include <normal_fragment_maps>', 'normal=normalize(mat3(viewMatrix)*bent);')
      .replace('#include <lights_fragment_maps>', SKYLIGHT)
      .replace(
        '#include <emissivemap_fragment>',
        `if(lamps>0.)totalEmissiveRadiance+=diffuseColor.rgb*(lamplight(vAt,bent)+vec3(1.,.57,.27)*5.*max(0.,-vWorn))*lamps;
// Moonlight: a cool fill on faces toward it, a silver edge along ridges, and surf that glows at the foot of the rock.
if(moon.w>0.){vec3 V=normalize(cameraPosition-vAt);float face=max(dot(bent,moon.xyz),0.),edge=pow(1.-clamp(dot(normalize(vUp),V),0.,1.),3.);
totalEmissiveRadiance+=moon.w*vec3(.60,.78,1.)*(diffuseColor.rgb*(.05+.62*face)+edge*(.012+.05*smoothstep(-.3,.6,dot(bent,moon.xyz)+bent.y*.4)));
totalEmissiveRadiance+=moon.w*vec3(.42,.62,.74)*.16*smoothstep(4.5,.3,vAt.y+(near.g-.28)*9.);}`,
      )
  }

  const wear = (x: number, z: number) => {
    let v = 0
    for (const p of pads) v = Math.max(v, 1 - smooth(p.r * 0.9, p.r * 1.7, Math.hypot(x - p.x, z - p.z)))
    const d = Math.hypot(x - VILLAGE.x, (z - VILLAGE.z) * 0.8)
    return Math.max(v, (1 - smooth(150, 300, d)) * 0.52)
  }
  // ---- terrain in tiles, so islands behind the jet are not drawn
  const TILE = 180
  for (let tz = 0; tz < NZ - 1; tz += TILE)
    for (let tx = 0; tx < NX - 1; tx += TILE) {
      const pos: number[] = [],
        nor: number[] = [],
        use: number[] = [],
        index: number[] = [],
        w = TILE + 1,
        map = new Int32Array(w * w).fill(-1)
      const vertex = (i: number, j: number) => {
        const m = (j - tz) * w + i - tx,
          k = j * NX + i
        if (map[m] < 0) {
          map[m] = use.length
          const x = h[k - 1] - h[k + 1],
            z = h[k - NX] - h[k + NX],
            l = Math.hypot(x, 2 * STEP, z)
          pos.push(X0 + i * STEP, h[k], Z0 + j * STEP)
          nor.push(x / l, (2 * STEP) / l, z / l)
          use.push(wear(X0 + i * STEP, Z0 + j * STEP))
        }
        return map[m]
      }
      for (let j = Math.max(1, tz); j < Math.min(NZ - 2, tz + TILE); j++)
        for (let i = Math.max(1, tx); i < Math.min(NX - 2, tx + TILE); i++) {
          const k = j * NX + i
          if (Math.max(h[k], h[k + 1], h[k + NX], h[k + NX + 1]) < -3) continue
          const a = vertex(i, j),
            b = vertex(i + 1, j),
            c = vertex(i, j + 1),
            d = vertex(i + 1, j + 1)
          index.push(a, c, b, b, c, d)
        }
      if (!index.length) continue
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
      g.setAttribute('normal', new T.Float32BufferAttribute(nor, 3))
      g.setAttribute('worn', new T.Float32BufferAttribute(use, 1))
      g.setIndex(index)
      const m = new T.Mesh(g, material)
      m.name = 'land'
      m.receiveShadow = true
      m.renderOrder = 2
      root.add(m)
      trash.push(g)
    }
  // ---- stacks, one mesh for each half of the run
  {
    const per = relief.index.length / 18,
      verts = relief.pos.length / 18,
      N = relief.sides
    for (const [from, to] of [
      [0, 8],
      [8, 18],
    ]) {
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(relief.pos.slice(from * verts, to * verts), 3))
      g.setIndex(relief.index.slice(from * per, to * per).map((i) => i - (from * verts) / 3))
      g.computeVertexNormals()
      const n = g.attributes.normal as T.BufferAttribute
      for (let i = 0; i < n.count; i += N + 1) {
        const j = i + N,
          x = n.getX(i) + n.getX(j),
          y = n.getY(i) + n.getY(j),
          z = n.getZ(i) + n.getZ(j),
          m = Math.hypot(x, y, z) || 1
        n.setXYZ(i, x / m, y / m, z / m)
        n.setXYZ(j, x / m, y / m, z / m)
      }
      // Bare rock needs no wear, so negative values carry the light of the lamp at its foot.
      const at = g.attributes.position as T.BufferAttribute,
        use = new Float32Array(n.count)
      for (let i = 0; i < n.count; i++) {
        const f = relief.feet[from + Math.floor((i * 3) / verts)],
          dx = f[0] - at.getX(i),
          dy = f[1] - at.getY(i),
          dz = f[2] - at.getZ(i),
          d = Math.hypot(dx, dy, dz)
        use[i] =
          -Math.max(0, 0.25 + (0.75 * (dx * n.getX(i) + dy * n.getY(i) + dz * n.getZ(i))) / d) /
          (1 + (d / 13) ** 2)
      }
      g.setAttribute('worn', new T.Float32BufferAttribute(use, 1))
      const m = new T.Mesh(g, material)
      m.name = 'stacks'
      m.receiveShadow = true
      root.add(m)
      trash.push(g)
    }
  }
  // ---- boulders under the cliffs and skerries off the shore
  {
    const rnd = random(4242),
      ball = new T.IcosahedronGeometry(1, 2)
    ball.deleteAttribute('normal')
    ball.deleteAttribute('uv')
    // Welded, so stones are shaded smoothly
    const g = mergeVertices(ball, 1e-3),
      p = g.attributes.position as T.BufferAttribute
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i),
        k =
          0.62 +
          0.75 * noise(x * 1.5 + 9, y * 1.5 + z * 1.2 + 30) +
          0.2 * (noise(x * 4 + 50, z * 4 + y * 3 + 9) - 0.5)
      p.setXYZ(i, Math.sign(x) * Math.abs(x * k) ** 0.8, y * k * 0.8, z * k)
    }
    ball.dispose()
    g.computeVertexNormals()
    const look = new T.MeshStandardMaterial({
      map: assets.material.grey_plaster_col,
      normalMap: assets.material.aerial_rocks_02_nor,
      normalScale: new T.Vector2(2.2, 2.2),
      color: '#6f6a64',
      roughness: 0.75,
    })
    look.customProgramCacheKey = () => 'strait-rocks'
    look.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, light.uniforms, { lamps })
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vAt;')
        .replace(
          '#include <begin_vertex>',
          'vec3 transformed=position;vAt=(instanceMatrix*vec4(position,1.)).xyz;',
        )
        .replace(
          '#include <uv_vertex>',
          'vMapUv=vec2(position.x+position.y*.6,position.z-position.y*.5);vNormalMapUv=vMapUv*.22+instanceMatrix[3].xz*.13;',
        )
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vAt;uniform float lamps;\n' + light.glsl)
        .replace(
          '#include <roughnessmap_fragment>',
          'float low=smoothstep(6.,1.,vAt.y);diffuseColor.rgb*=1.-.72*low;float roughnessFactor=mix(.9,.35,low);',
        )
        .replace(
          '#include <emissivemap_fragment>',
          'if(lamps>0.)totalEmissiveRadiance+=diffuseColor.rgb*lamplight(vAt,inverseTransformDirection(normal,viewMatrix))*lamps;',
        )
    }
    trash.push(g, look)
    const zones = new Map<string, T.Matrix4[]>(),
      e = new T.Euler(),
      q = new T.Quaternion(),
      at = new T.Vector3(),
      size = new T.Vector3()
    for (let i = 0, tries = 0; i < 1500 && tries < 400000; tries++) {
      const near = i % 3 === 0,
        x = near ? -900 + rnd() * 2400 : X0 + rnd() * (NX - 1) * STEP,
        z = near ? -900 + rnd() * 1500 : Z0 + rnd() * (NZ - 1) * STEP,
        y = height(x, z)
      if (y < -3.5 || y > 9 || rnd() < y / 11) continue
      if (Math.abs(x - PENS.x) < 175 && z > PENS.back - 20 && Math.abs(x - PENS.x) < 146) continue
      if (Math.hypot(x - VILLAGE.x, z - VILLAGE.z) < 240 || Math.hypot(x - DEPOT.x, z - DEPOT.z) < 50) continue
      const s = 1.4 + 5 * rnd() ** 3
      const key = `${Math.floor((x + 3105) / 3105)},${Math.floor((z + 2702) / 3000)}`
      if (!zones.has(key)) zones.set(key, [])
      zones
        .get(key)!
        .push(
          new T.Matrix4().compose(
            at.set(x, Math.max(y, -1) + s * 0.1, z),
            q.setFromEuler(e.set(rnd() * 0.8, rnd() * 6.3, rnd() * 0.8)),
            size.set(s * (0.8 + rnd() * 0.6), s * (0.7 + rnd() * 0.7), s * (0.8 + rnd() * 0.6)),
          ),
        )
      i++
    }
    for (const list of zones.values()) {
      const m = new T.InstancedMesh(g, look, list.length)
      list.forEach((v, i) => m.setMatrixAt(i, v))
      m.computeBoundingSphere()
      m.receiveShadow = true
      m.name = 'boulders'
      root.add(m)
      trash.push(m)
    }
  }
  return {
    root,
    rain,
    dispose() {
      for (const t of trash) t.dispose()
    },
  }
}
