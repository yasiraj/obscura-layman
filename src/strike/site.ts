/** Korvane: an unfinished, unfuelled works on an invented island. No real place or plant is depicted. */
import * as T from 'three'
import type { Context, Site, Target } from './contract'
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'
import { buildPlant, type Spot } from './site/plant'
import { SLOTS, Shape, pieceMaterial } from './site/shape'
import { CELLS, EXTENT, LAND, PLATEAU, makeTerrain, noise, type Pad } from './site/terrain'
import { clamp, lerp, random, smooth } from './util'

export type { Site } from './contract'

/** South to north. Bends pass between the turbines and stacks below. */
const ROUTE: [number, number, number][] = [
  [-500, 110, 14000],
  [350, 80, 11200],
  [-320, 60, 9000],
  [300, 60, 7000],
  [-260, 60, 5200],
  [240, 60, 3500],
  [40, 65, 2000],
  [0, 75, 900],
  [0, 60, -110],
]
/** x, z, foot radius, height */
const STACKS: [number, number, number, number][] = [
  [-330, 3950, 62, 118],
  [610, 4400, 48, 92],
  [470, 2750, 58, 124],
  [-250, 2620, 40, 76],
  [-560, 3180, 70, 96],
  [330, 1870, 34, 62],
  [-390, 1690, 46, 88],
  [760, 3300, 40, 70],
  [-820, 2300, 55, 110],
  [900, 1620, 44, 74],
]
const TURBINES: [number, number][] = [
  [-90, 10250],
  [-620, 9700],
  [640, 9800],
  [60, 8250],
  [-640, 8300],
  [680, 8350],
  [-120, 6350],
  [-700, 6900],
  [690, 6300],
  [150, 5450],
  [-620, 5650],
  [760, 5300],
  [1300, 9100],
  [1380, 7500],
  [-1330, 9000],
  [-1350, 7500],
  [1350, 6000],
  [-1300, 6200],
]
const HUB = 92
const BLADE = 56

export function makeSite(ctx: Context): Site {
  const { assets, sky } = ctx
  const root = new T.Group()
  root.name = 'korvane'
  const rnd = random(808)
  const span = (a: number, b: number) => a + (b - a) * rnd()

  const pad = (x: number, z: number, r: number, y = -1): Pad => ({ x, z, r, y })
  const launchers = [pad(-420, 215, 21), pad(430, 175, 21), pad(70, -420, 21)]
  const radars = [pad(-545, -60, 17), pad(560, -190, 17)]
  const guns = [pad(-215, 385, 12), pad(262, 395, 12), pad(-395, 20, 12), pad(400, -330, 12)]
  const pads = [...launchers, ...radars, ...guns]
  const PUMP = pad(-120, 418, 34, 3.6)
  const roads: [number, number][][] = [
    [
      [-285, 200],
      [-120, 190],
      [0, 205],
      [160, 135],
      [290, 130],
    ],
    [
      [0, 205],
      [10, 60],
      [60, 20],
      [175, 10],
      [175, -210],
      [30, -215],
      [-120, -215],
      [-120, 190],
    ],
    [
      [0, 205],
      [60, 290],
      [150, 340],
      [165, 440],
      [165, 470],
    ],
    [
      [-120, 190],
      [-120, 330],
      [-120, 400],
    ],
    [
      [-285, 200],
      [-420, 215],
    ],
    [
      [-285, 200],
      [-300, 60],
      [-395, 20],
      [-470, 10],
      [-545, -60],
    ],
    [
      [290, 130],
      [430, 175],
    ],
    [
      [290, 130],
      [330, -40],
      [450, -90],
      [560, -190],
    ],
    [
      [30, -215],
      [40, -330],
      [70, -420],
    ],
    [
      [175, -210],
      [300, -270],
      [400, -330],
    ],
    [
      [-120, 330],
      [-215, 385],
    ],
    [
      [150, 340],
      [262, 395],
    ],
  ]
  const land = makeTerrain(
    assets,
    [...pads, PUMP],
    roads,
    (c) => {
      const yard = (x: number, z: number, w: number, l: number, colour: string) => {
        c.fillStyle = colour
        c.fillRect(x - w / 2, z - l / 2, w, l)
      }
      c.filter = 'blur(6px)'
      yard(-20, -70, 200, 180, '#00b000')
      yard(118, -95, 100, 170, '#00c000')
      yard(-205, -120, 150, 260, '#009000')
      yard(245, -10, 116, 130, '#00d000')
      yard(195, 200, 110, 110, '#00b000')
      yard(-160, 145, 90, 60, '#00d000')
      yard(-220, 262, 130, 60, '#00a000')
      yard(-40, 62, 190, 100, '#000090')
      yard(60, 130, 110, 120, '#00a000')
      yard(0, 20, 600, 610, '#000050')
      yard(-120, 410, 70, 60, '#00c000')
      yard(165, 420, 60, 70, '#00c000')
      for (const p of pads) {
        c.fillStyle = '#009040'
        c.beginPath()
        c.arc(p.x, p.z, p.r * 1.15, 0, 7)
        c.fill()
      }
      c.filter = 'none'
    },
    [
      [0, -110, 28, 28, true],
      [118, -100, 24, 68],
      [-205, -185, 41, 41, true],
      [-205, -60, 41, 41, true],
      [-160, 135, 23, 11],
      [176, 181, 14, 14, true],
      [214, 181, 14, 14, true],
      [176, 219, 14, 14, true],
      [214, 219, 14, 14, true],
      [40, 120, 12, 22],
      [82, 118, 9, 18],
      [-60, -235, 25, 13],
      [250, -120, 10, 20],
      [30, -250, 11, 17],
      [-60, 230, 15, 8],
      [270, 130, 8, 17],
      [211, -10, 7, 48],
      [148, -96, 6, 50],
      [36, -134, 12, 15],
      [-39, -92, 13, 17],
      [-31, -140, 10, 12],
    ],
  )
  let shoreZ = 380
  while (land.height(165, shoreZ) > 0.2 && shoreZ < 700) shoreZ += 2

  const P = PLATEAU
  const list: Spot[] = [
    {
      id: 'dome',
      name: 'Containment dome',
      kind: 'infrastructure',
      x: 0,
      z: -110,
      y: P,
      half: [30, 36, 30],
      hp: 400,
    },
    {
      id: 'turbine',
      name: 'Turbine hall',
      kind: 'building',
      x: 118,
      z: -100,
      y: P,
      half: [30, 17, 69],
      hp: 220,
    },
    {
      id: 'towerA',
      name: 'Cooling tower one',
      kind: 'infrastructure',
      x: -205,
      z: -185,
      y: P,
      half: [44, 62, 44],
      hp: 260,
    },
    {
      id: 'towerB',
      name: 'Cooling tower two',
      kind: 'infrastructure',
      x: -205,
      z: -60,
      y: P,
      half: [44, 36, 44],
      hp: 220,
    },
    {
      id: 'switchyard',
      name: 'Switchyard',
      kind: 'infrastructure',
      x: 245,
      z: -10,
      y: P,
      half: [50, 9, 52],
      hp: 120,
    },
    {
      id: 'pumphouse',
      name: 'Pump house',
      kind: 'building',
      x: PUMP.x,
      z: PUMP.z,
      y: PUMP.y,
      half: [22, 7, 13],
      hp: 120,
    },
    {
      id: 'tanks',
      name: 'Fuel-oil tanks',
      kind: 'infrastructure',
      x: 195,
      z: 200,
      y: P,
      half: [36, 9, 36],
      hp: 100,
    },
    {
      id: 'command',
      name: 'Command building',
      kind: 'building',
      x: -160,
      z: 135,
      y: P,
      half: [24, 10, 12],
      hp: 140,
    },
    {
      id: 'pier',
      name: 'Supply pier',
      kind: 'infrastructure',
      x: 165,
      z: shoreZ + 88,
      y: 0,
      half: [15, 8, 96],
      hp: 120,
    },
  ]
  const spots = Object.fromEntries(list.map((s) => [s.id, s]))
  const kit = { stone: new Shape(), clad: new Shape(), steel: new Shape() }
  buildPlant(
    kit,
    spots,
    list.map((s) => s.id),
    land.height,
    pads,
  )

  // ---- the three building meshes
  const clocks = { value: Array.from({ length: SLOTS }, () => new T.Vector4(-1, -1, -1, 0)) }
  const lamps = sky.state.lamps
  const use = (name: string, metres: number) => {
    const t = assets.material[name].clone()
    t.repeat.setScalar(1 / metres)
    return t
  }
  const maps = [
    use('concrete_wall_008_col', 9),
    use('concrete_wall_008_nor', 9),
    use('corrugated_iron_02_col', 4),
    use('corrugated_iron_02_nor', 4),
  ]
  const wet = { value: 0 },
    stain = assets.material.grey_plaster_col
  const looks = [
    pieceMaterial('stone', { map: maps[0], normalMap: maps[1], roughness: 0.92 }, clocks, lamps, wet, stain, P),
    pieceMaterial(
      'clad',
      { map: maps[2], normalMap: maps[3], roughness: 0.55, metalness: 0.15 },
      clocks,
      lamps,
      wet,
      stain,
      P,
    ),
    pieceMaterial('steel', { roughness: 0.48, metalness: 0.2 }, clocks, lamps, wet, stain, P),
  ]
  const disposables: { dispose(): void }[] = [land.geometry, land.mask, land.works, land.material, ...maps]
  const keep = <X extends { dispose(): void }>(x: X) => (disposables.push(x), x)
  ;[kit.stone, kit.clad, kit.steel].forEach((s, i) => {
    const g = s.geometry()
    const m = new T.Mesh(g, looks[i].m)
    m.customDepthMaterial = looks[i].depth
    m.castShadow = m.receiveShadow = true
    m.name = ['stone', 'clad', 'steel'][i]
    root.add(m)
    disposables.push(g, looks[i].m, looks[i].depth)
  })

  const ground = new T.Mesh(land.geometry, land.material)
  ground.receiveShadow = true
  ground.name = 'land'
  // Drawn after the buildings, so hidden ground is never shaded.
  ground.renderOrder = 2
  root.add(ground)

  // ---- sea stacks share the terrain material
  {
    const pos: number[] = [],
      index: number[] = []
    STACKS.forEach(([x, z, r, h], s) => {
      const N = 44,
        M = 26,
        o = pos.length / 3
      for (let j = 0; j <= M; j++) {
        const k = j / M
        for (let i = 0; i <= N; i++) {
          const a = ((i % N) / N) * Math.PI * 2,
            c = Math.cos(a),
            q = Math.sin(a)
          const lump = noise(c * 1.7 + s * 9 + 20, q * 1.7 + k * 1.3 + 40),
            fine = noise(c * 6 + s * 5 + 60, q * 6 + k * 7 + 80),
            ledge = noise(k * 11 + s * 3, s + c) - 0.5
          const wide =
            k < 0.9
              ? 1 - 0.42 * Math.pow(k, 1.6) + 0.35 * Math.pow(1 - k, 7)
              : 0.62 * Math.sqrt(Math.max(0, 1 - ((k - 0.9) / 0.1) ** 2)) * 0.98
          const R = r * wide * (0.66 + 0.5 * lump + 0.3 * (fine - 0.5) + 0.12 * ledge)
          pos.push(
            x + c * R + k * k * r * 0.18 * Math.sin(s * 2.4),
            -12 + (h + 12) * Math.min(1, k * 1.03) + (k > 0.85 ? (lump - 0.5) * h * 0.13 : 0),
            z + q * R * (0.75 + 0.35 * noise(s * 3.7, 2)),
          )
        }
      }
      for (let j = 0; j < M; j++)
        for (let i = 0; i < N; i++) {
          const a = o + j * (N + 1) + i,
            b = a + N + 1
          index.push(a, b, a + 1, b, b + 1, a + 1)
        }
    })
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
    g.setIndex(index)
    g.computeVertexNormals()
    // Weld shading across the seam of each ring.
    const n = g.attributes.normal as T.BufferAttribute
    for (let i = 0; i < n.count; i += 45) {
      const x = n.getX(i) + n.getX(i + 44),
        y = n.getY(i) + n.getY(i + 44),
        z = n.getZ(i) + n.getZ(i + 44),
        m = Math.hypot(x, y, z) || 1
      n.setXYZ(i, x / m, y / m, z / m)
      n.setXYZ(i + 44, x / m, y / m, z / m)
    }
    const m = new T.Mesh(g, land.material)
    m.name = 'stacks'
    root.add(m)
    disposables.push(g)
  }

  // ---- scrub and rocks, split into quarters so most of them can be culled
  const lumpy = (detail: number, seed: number, flat: number, rough: number) => {
    const solid = new T.IcosahedronGeometry(1, detail)
    // Weld the faces so stones are shaded smoothly.
    solid.deleteAttribute('normal')
    solid.deleteAttribute('uv')
    const g = mergeVertices(solid, 1e-3),
      p = g.attributes.position as T.BufferAttribute
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i),
        k = 1 - rough + 2 * rough * noise(x * 1.9 + seed + 9, y * 1.9 + z * 1.4 + 30)
      p.setXYZ(i, x * k, y * k * flat, z * k)
    }
    g.computeVertexNormals()
    const uv: number[] = []
    for (let i = 0; i < p.count; i++) uv.push(p.getX(i) + p.getY(i) * 0.4, p.getZ(i) + p.getY(i) * 0.7)
    g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
    return g
  }
  /** Shrub: loose leaf sprays over a few lumps, shaded as if they were round. */
  const leafy = (leaves: number) => {
    const p: number[] = [],
      n: number[] = []
    for (let i = 0; i < leaves; i++) {
      const l = i % 4,
        cx = Math.cos(l * 1.9) * 0.42,
        cz = Math.sin(l * 1.9) * 0.42,
        r = 0.52 + 0.1 * Math.sin(l * 5)
      const y = rnd() * 1.1 - 0.1,
        a = rnd() * 6.283,
        h = Math.sqrt(Math.max(0, 1 - y * y * 0.8))
      const d = [Math.cos(a) * h, y, Math.sin(a) * h],
        c = [cx + d[0] * r, 0.2 + y * r * 0.95 + (l === 0 ? 0.2 : 0), cz + d[2] * r]
      for (let k = 0; k < 3; k++) {
        const s = 0.17
        p.push(
          c[0] + (rnd() - 0.5) * 2 * s,
          Math.max(-0.1, c[1] + (rnd() - 0.4) * 2 * s),
          c[2] + (rnd() - 0.5) * 2 * s,
        )
        n.push(d[0], d[1] * 0.7 + 0.35, d[2])
      }
    }
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(n, 3))
    g.setAttribute(
      'uv',
      new T.Float32BufferAttribute(
        new Float32Array((p.length / 3) * 2).map((_, i) => p[Math.floor(i / 2) * 3 + (i % 2) * 2]),
        2,
      ),
    )
    return g
  }
  {
    const rock = lumpy(1, 3, 0.7, 0.5),
      bush = leafy(80)
    const rockLook = new T.MeshStandardMaterial({
      map: assets.material.grey_plaster_col,
      normalMap: assets.material.aerial_rocks_02_nor,
      color: '#8f867c',
      roughness: 1,
    })
    const bushLook = new T.MeshStandardMaterial({
      map: assets.material.aerial_grass_rock_col,
      color: '#c3cfa0',
      roughness: 1,
      side: T.DoubleSide,
    })
    disposables.push(rock, bush, rockLook, bushLook)
    const blocked = (x: number, z: number) =>
      (Math.abs(x - 10) < 330 && Math.abs(z - 10) < 335) ||
      pads.some((p) => Math.hypot(x - p.x, z - p.z) < p.r * 1.6) ||
      Math.hypot(x - PUMP.x, z - PUMP.z) < 60
    const m = new T.Matrix4(),
      q = new T.Quaternion(),
      e = new T.Euler(),
      at = new T.Vector3(),
      size = new T.Vector3(),
      tint = new T.Color()
    for (const [geo, look, count, stony] of [
      [rock, rockLook, 1300, true],
      [bush, bushLook, 2050, false],
    ] as const) {
      const quarters: { m: T.Matrix4; c: T.Color }[][] = [[], [], [], []]
      for (let i = 0, tries = 0; i < count && tries < 40000; tries++) {
        const x = span(-1150, 1150),
          z = span(-1150, 1150),
          y = land.height(x, z)
        if (y < -3 || blocked(x, z)) continue
        const slope = Math.hypot(land.height(x + 5, z) - y, land.height(x, z + 5) - y) / 5
        if (stony) {
          if (y > 5 && slope < 0.32 && rnd() > 0.1) continue
          if (y > 5 && noise(x / 40 + 7, z / 40) < 0.4 + rnd() * 0.35) continue
        } else if (y < 7 || slope > 0.75 || noise(x / 65 + 3, z / 65) < 0.5 + rnd() * 0.2) continue
        const s = stony ? 0.8 + 5.4 * rnd() ** 3 + (y < 3 ? 0.9 : 0) : 0.8 + 1.9 * rnd() ** 2
        m.compose(
          at.set(x, y - s * 0.12, z),
          q.setFromEuler(e.set(stony ? rnd() * 0.7 : 0, rnd() * 6.3, stony ? rnd() * 0.7 : 0)),
          size.set(s * span(0.8, 1.3), s * span(0.75, 1.2), s * span(0.8, 1.3)),
        )
        const k = span(0.55, 1.1)
        quarters[(x > 0 ? 1 : 0) + (z > 0 ? 2 : 0)].push({
          m: m.clone(),
          c: tint.setRGB(k, k * span(0.94, 1.06), k * span(0.85, 1.05)).clone(),
        })
        i++
      }
      for (const list of quarters) {
        const mesh = new T.InstancedMesh(geo, look, list.length)
        list.forEach((v, i) => {
          mesh.setMatrixAt(i, v.m)
          mesh.setColorAt(i, v.c)
        })
        mesh.receiveShadow = true
        mesh.computeBoundingSphere()
        root.add(mesh)
        disposables.push(mesh)
      }
    }
  }

  // ---- close cover: tufts, shrubs and stones in a square that wraps round the eye and shrinks away with distance
  const cover = { eye: { value: new T.Vector3() }, patches: [] as { mesh: T.Mesh; reach: number }[] }
  {
    const heights = land.heights()
    disposables.push(heights)
    const tuft = new T.BufferGeometry(),
      tp: number[] = [],
      tn: number[] = []
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4,
        r = 0.08 + 0.22 * rnd(),
        c = Math.cos(a),
        s = Math.sin(a),
        h = span(0.55, 1.1),
        w = 0.075,
        o = 0.25 + rnd() * 0.5
      tp.push(c * r - s * w, 0, s * r + c * w, c * r + s * w, 0, s * r - c * w, c * (r + o), h, s * (r + o))
      for (let k = 0; k < 3; k++) tn.push(c * 0.45, 0.89, s * 0.45)
    }
    tuft.setAttribute('position', new T.Float32BufferAttribute(tp, 3))
    tuft.setAttribute('normal', new T.Float32BufferAttribute(tn, 3))
    const shrub = leafy(80),
      pebble = lumpy(0, 5, 0.6, 0.4)
    // geometry, count, square, size, tone, how much of the ground it covers, stone?
    for (const [g, count, box, low, high, tone, stony] of [
      [tuft, 7600, 230, 0.35, 0.95, [0.23, 0.21, 0.09], 0],
      [shrub, 2400, 620, 0.5, 1.6, [0.2, 0.205, 0.095], 0],
      [pebble, 4200, 340, 0.12, 0.75, [0.25, 0.225, 0.19], 1],
    ] as const) {
      const geo = new T.InstancedBufferGeometry()
      geo.setAttribute('position', g.getAttribute('position'))
      geo.setAttribute('normal', g.getAttribute('normal'))
      const seed = new Float32Array(count * 4)
      for (let i = 0; i < seed.length; i++) seed[i] = rnd()
      geo.setAttribute('seed', new T.InstancedBufferAttribute(seed, 4))
      geo.instanceCount = count
      const look = new T.MeshStandardMaterial({
        color: new T.Color(...tone),
        roughness: 1,
        side: stony ? T.FrontSide : T.DoubleSide,
      })
      look.customProgramCacheKey = () => 'cover' + box
      look.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, { eye: cover.eye, heights: { value: heights }, mask: { value: land.mask } })
        s.vertexShader = s.vertexShader
          .replace(
            '#include <common>',
            `#include <common>
attribute vec4 seed;uniform vec3 eye;uniform sampler2D heights,mask;varying vec3 vTone;
float tall(vec2 p){vec2 q=(p/${LAND}.+.5)*${CELLS}.;vec2 f=fract(q);ivec2 i=ivec2(q);if(i.x<1||i.y<1||i.x>=${CELLS - 1}||i.y>=${CELLS - 1})return -45.;
float a=texelFetch(heights,i,0).r,b=texelFetch(heights,i+ivec2(1,0),0).r,c=texelFetch(heights,i+ivec2(0,1),0).r,d=texelFetch(heights,i+ivec2(1),0).r;return f.x+f.y<1.?a+(b-a)*f.x+(c-a)*f.y:d+(c-d)*(1.-f.x)+(b-d)*(1.-f.y);}
vec3 spot;float grown;mat2 yaw;`,
          )
          .replace(
            '#include <beginnormal_vertex>',
            `vec2 at=eye.xz+(fract(seed.xy-eye.xz/${box}.)-.5)*${box}.;float y=tall(at);vec2 e=vec2(tall(at+vec2(3.,0.))-y,tall(at+vec2(0.,3.))-y)/3.;
float far=length(vec3(at.x,y,at.y)-eye)/${(box / 2).toFixed(1)};vec4 man=textureLod(mask,at/${LAND}.+.5,0.);float steep=length(e);
float clump=sin(at.x*.061+sin(at.y*.043)*2.)*sin(at.y*.057+1.7)*.5+.5;
grown=smoothstep(1.,.62,far+seed.w*.12)*step(${stony ? '1.' : '5.5'},y)*step(max(man.r,man.g*${stony ? '.2' : '1.'})${stony ? '' : '+man.b*.75'},.2+seed.w*.12)*step(${stony ? 'seed.z,.35+steep' : 'seed.z*.85,.2+clump*.9'})*step(steep,${stony ? '2.' : '1.'});
float t=seed.z*6.283*7.;yaw=mat2(cos(t),sin(t),-sin(t),cos(t));float big=mix(${low.toFixed(2)},${high.toFixed(2)},seed.w*seed.w)*grown;spot=vec3(at.x,y-big*.08,at.y);
vTone=vec3(.62+.75*fract(seed.z*37.))*mix(vec3(1.),vec3(1.25,1.0,.75),fract(seed.w*17.));
vec3 objectNormal=normal;objectNormal.xz=yaw*objectNormal.xz;`,
          )
          .replace(
            '#include <begin_vertex>',
            `vec3 transformed=position*big;transformed.xz=yaw*transformed.xz;${stony ? '' : 'vTone*=.45+.75*clamp(position.y,0.,1.);'}transformed+=spot;`,
          )
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vTone;')
          .replace('#include <color_fragment>', 'diffuseColor.rgb*=vTone;')
      }
      const mesh = new T.Mesh(geo, look)
      mesh.frustumCulled = false
      mesh.receiveShadow = true
      mesh.name = 'cover' + box
      cover.patches.push({ mesh, reach: box / 2 })
      root.add(mesh)
      disposables.push(geo, look)
    }
    disposables.push(tuft, shrub, pebble)
  }

  // ---- offshore wind farm: rotors turn in the vertex shader
  const spin = { value: 0 }
  {
    const mast = new Shape(),
      rotor = new Shape()
    mast.tone = [0.62, 0.42, 0.03]
    mast.lathe(
      0,
      0,
      [
        [4.4, -14],
        [4.4, 9],
        [6.4, 9],
        [6.4, 10],
        [0, 10],
      ],
      16,
    )
    mast.tone = [0.86, 0.87, 0.87]
    mast.lathe(
      0,
      0,
      [
        [3.3, 10],
        [2, HUB - 2],
        [0, HUB - 2],
      ],
      18,
    )
    mast.slab([0, HUB, -1.5], [2.1, 0, 0], [0, 2.1, 0], [0, 0, 6])
    rotor.tone = [0.88, 0.89, 0.89]
    rotor.slab([0, 0, 5.8], [1.5, 0, 0], [0, 1.5, 0], [0, 0, 1.4])
    for (let b = 0; b < 3; b++) {
      const a = (b / 3) * Math.PI * 2,
        c = Math.cos(a),
        s = Math.sin(a)
      for (let i = 0; i < 6; i++) {
        const r0 = 1 + (i * BLADE) / 6,
          r1 = 1 + ((i + 1) * BLADE) / 6,
          w = lerp(2.1, 0.5, Math.pow(i / 6, 0.8)),
          tw = 0.5 * (1 - i / 6)
        rotor.tone = i === 5 ? [0.6, 0.07, 0.04] : [0.88, 0.89, 0.89]
        const m = (r0 + r1) / 2
        rotor.slab(
          [c * m, s * m, 6.4],
          [(c * (r1 - r0)) / 2, (s * (r1 - r0)) / 2, 0],
          [-s * w * Math.cos(tw), c * w * Math.cos(tw), w * Math.sin(tw)],
          [s * 0.05, -c * 0.05, 0.28],
        )
      }
    }
    const paintLook = (turning: boolean) => {
      const m = new T.MeshStandardMaterial({ roughness: 0.45 })
      m.onBeforeCompile = (s) => {
        s.uniforms.spin = spin
        const turn = turning
          ? `float w=spin+instanceMatrix[3].x*.013;mat2 W=mat2(cos(w),sin(w),-sin(w),cos(w));`
          : ''
        s.vertexShader = s.vertexShader
          .replace(
            '#include <common>',
            '#include <common>\nattribute vec4 tone;varying vec3 vTone;uniform float spin;',
          )
          .replace(
            '#include <beginnormal_vertex>',
            `vTone=tone.rgb;vec3 objectNormal=normal;${turn}${turning ? 'objectNormal.xy=W*objectNormal.xy;' : ''}`,
          )
          .replace(
            '#include <begin_vertex>',
            `vec3 transformed=position;${turning ? 'transformed.xy=W*transformed.xy;' : ''}`,
          )
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying vec3 vTone;')
          .replace('#include <color_fragment>', 'diffuseColor.rgb*=vTone;')
      }
      m.customProgramCacheKey = () => 'wind' + turning
      return m
    }
    const at = new T.Matrix4()
    ;[mast, rotor].forEach((s, k) => {
      const g = s.geometry(),
        look = paintLook(k === 1)
      const mesh = new T.InstancedMesh(g, look, TURBINES.length)
      TURBINES.forEach(([x, z], i) =>
        mesh.setMatrixAt(i, at.makeRotationY(0.35).setPosition(x, k ? HUB : 0, z)),
      )
      mesh.frustumCulled = false
      root.add(mesh)
      disposables.push(g, look, mesh)
    })
  }

  const targets: Target[] = list.map((s, i) => {
    const c = clocks.value[i + 1]
    let amount = 0
    const t: Target & { step(dt: number): void } = {
      id: s.id,
      name: s.name,
      kind: s.kind,
      side: 'rival',
      heading: 0,
      hp: s.hp,
      maxHp: s.hp,
      position: new T.Vector3(s.x, s.y + s.half[1], s.z),
      half: new T.Vector3(...s.half),
      setDamage(v) {
        amount = clamp(v)
        // Repairing (a restarted mission) puts every piece back at once.
        if (amount < 0.3) c.x = -1
        else if (c.x < 0) c.x = 0
        if (amount < 0.6) c.y = -1
        else if (c.y < 0) c.y = 0
        if (amount < 1) c.z = -1
        else if (c.z < 0) c.z = 0
        if (amount === 0) c.w = 0
      },
      step(dt) {
        if (c.x >= 0) c.x += dt
        if (c.y >= 0) c.y += dt
        if (c.z >= 0) c.z += dt
        c.w += (amount - c.w) * Math.min(1, dt * 1.6)
      },
    }
    return t
  })
  const steps = targets as (Target & { step(dt: number): void })[]

  function height(x: number, z: number) {
    let y = land.height(x, z)
    // Stacks stand well south of the island, so most calls stop at the grid lookup.
    if (z < 1550 || z > 4500) return y
    for (let i = 0; i < STACKS.length; i++) {
      const s = STACKS[i],
        dx = x - s[0],
        dz = z - s[1],
        r = s[2],
        d2 = dx * dx + dz * dz
      if (d2 < r * r) y = Math.max(y, s[3] * smooth(r, r * 0.72, Math.sqrt(d2)))
    }
    return y
  }
  const top = (p: Pad) => new T.Vector3(p.x, p.y + 0.08, p.z)
  return {
    root,
    targets,
    height,
    shore: keep(land.shore(STACKS.map(([x, z, r]) => ({ x, z, r: r * 0.95, y: 0 })))),
    extent: EXTENT,
    approach: ROUTE.map((p) => new T.Vector3(...p)),
    masts: TURBINES.map(([x, z]) => ({ x, z, r: 4.4, top: HUB })),
    defences: { launchers: launchers.map(top), radars: radars.map(top), guns: guns.map(top) },
    update(dt, _seconds, eye) {
      cover.eye.value.copy(eye)
      // Out at sea or high up every plant has shrunk to nothing, so the whole patch can be skipped.
      for (const { mesh, reach } of cover.patches) {
        let top = -100
        for (let i = -3; i <= 3; i++)
          for (let j = -3; j <= 3; j++)
            top = Math.max(top, land.height(eye.x + (i / 3) * reach, eye.z + (j / 3) * reach))
        mesh.visible = top > 0 && eye.y - top < reach + 25
      }
      wet.value = land.rain.value = sky.state.preset.rain
      for (const t of steps) t.step(dt)
      spin.value += dt * (0.75 + 0.35 * sky.state.preset.wind)
    },
    dispose() {
      root.removeFromParent()
      for (const d of disposables) d.dispose()
    },
  }
}
