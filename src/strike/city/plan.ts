/** Port Amara's layout as plain numbers: coast, streets, lots, people paths and prop positions. No rendering here. */
import { clamp, lerp, random, smooth } from '../util'

export const EXTENT = 2048
export const QUAY = 2.4
/** Raised pavement above the carriageway */
export const KERB = 0.15
export const TAU = Math.PI * 2

/** Facade families understood by the building shader */
export const Style = { plaster: 0, office: 1, glass: 2, shed: 3, old: 4, loggia: 5, slab: 9, wall: 10 } as const
/** Ground materials understood by the street shader */
export const Ground = {
  road: 0,
  junction: 1,
  block: 2,
  kerb: 3,
  promenade: 4,
  apron: 5,
  square: 6,
  park: 7,
  pitch: 8,
  market: 9,
  wall: 10,
  deck: 11,
  yard: 12,
  parking: 13,
} as const

export type Body = {
  x: number
  y: number
  z: number
  heading: number
  w: number
  h: number
  d: number
  /** 0 flat with parapet, >0 hip roof rise, <0 gable rise */
  pitch: number
  colour: [number, number, number]
  seed: number
  style: number
  floors: number
  /** 1 shop on front, 2 windows on +x side, 4 windows on -x side, 8 shops on open sides */
  flags: number
  bay: number
  ground: number
  target: number
}
export type Patch = {
  u0: number
  v0: number
  u1: number
  v1: number
  kind: number
  seed: number
  lift: number
  skirt: number
  hx: number
  hz: number
  turn: boolean
}
export type Net = { nodes: { x: number; z: number }[]; links: number[][] }
/** x, y, z, heading, sx, sy, sz, r, g, b, owner */
export const STRIDE = 11

const box = (x: number, z: number, x0: number, z0: number, x1: number, z1: number) => {
  const dx = Math.max(x0 - x, x - x1),
    dz = Math.max(z0 - z, z - z1)
  return dx > 0 && dz > 0 ? Math.hypot(dx, dz) : Math.max(dx, dz)
}
// Island outline as a radius table, so distance to the coast is one lookup.
const N = 2048
const radius = new Float32Array(N + 1),
  slant = new Float32Array(N + 1)
const outline = (a: number) => {
  const c = Math.abs(Math.cos(a)) / 745,
    s = Math.abs(Math.sin(a)) / 488
  return (
    Math.pow(Math.pow(c, 2.5) + Math.pow(s, 2.5), -1 / 2.5) *
    (1 +
      0.052 * Math.sin(3 * a + 1) +
      0.044 * Math.sin(5 * a + 2.2) +
      0.028 * Math.sin(9 * a + 0.4) +
      0.013 * Math.sin(17 * a) +
      0.006 * Math.sin(41 * a + 0.7))
  )
}
for (let i = 0; i <= N; i++) {
  const a = (i / N) * TAU,
    r = outline(a),
    k = (outline(a + 0.002) - outline(a - 0.002)) / 0.004 / r
  radius[i] = r
  slant[i] = 1 / Math.sqrt(1 + k * k)
}
export const breakwater: [number, number][] = [
  [330, 462],
  [300, 545],
  [215, 592],
  [70, 612],
  [-115, 606],
]
const mole = (x: number, z: number) => {
  let best = 1e9
  for (let i = 1; i < breakwater.length; i++) {
    const [ax, az] = breakwater[i - 1],
      [bx, bz] = breakwater[i]
    const dx = bx - ax,
      dz = bz - az,
      t = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t))
  }
  return best
}
export const BASIN = { x0: -230, x1: 170, z0: 250 }
export const TERMINAL = { x0: 170, z0: 239, x1: 478, z1: 470 }
export const YARD = { x0: -322, z0: 351, x1: -230, z1: 455 }
/** Metres inland from the natural coast and dug harbour; negative is water. */
export function coast(x: number, z: number) {
  const a = Math.atan2(z, x),
    f = ((a < 0 ? a + TAU : a) / TAU) * N,
    i = f | 0,
    t = f - i
  const r = radius[i] + (radius[Math.min(N, i + 1)] - radius[i]) * t
  let d = (r - Math.hypot(x, z)) * slant[i]
  d = Math.max(
    d,
    -box(x, z, TERMINAL.x0, 200, TERMINAL.x1, TERMINAL.z1),
    -box(x, z, -330, 200, YARD.x1, YARD.z1),
  )
  return Math.min(d, box(x, z, BASIN.x0, BASIN.z0, BASIN.x1, 900))
}
/** 1 where the coast is a sandy beach */
export const beach = (x: number, z: number) => (z > 60 ? smooth(-352, -392, x) * smooth(-655, -600, x) : 0)
const hills = (x: number, z: number) => {
  const g = (cx: number, cz: number, r: number) => Math.exp(-((x - cx) ** 2 + (z - cz) ** 2) / (r * r))
  return (17 * g(-270, -250, 250) + 11 * g(330, -240, 220) + 5 * g(-520, 60, 170)) * smooth(195, 40, z)
}
/** Natural ground without pavements */
export function terrain(x: number, z: number) {
  const d = coast(x, z),
    b = beach(x, z)
  const rocky = d < 0 ? -0.4 + d * 0.55 : lerp(-0.4, QUAY, smooth(0, 9, d))
  const sandy = d < 0 ? -0.4 + d * 0.09 : Math.min(QUAY, -0.4 + d * 0.075)
  const h = lerp(rocky, sandy, b)
  const m = mole(x, z)
  const top = m < 9 ? lerp(2.6, -4, smooth(2.6, 9, m)) : -9
  return Math.max(h + hills(x, z) * smooth(12, 130, d), -9, top)
}
/** Sea texture value: 0 on land, 1 in deep water */
export function depth(x: number, z: number) {
  let d = -coast(x, z)
  const m = mole(x, z) - 6
  if (d <= 0 || m <= 0) return 0
  // Dug berths are deep right at the wall, with calmer water behind the breakwater.
  if (x > BASIN.x0 && x < BASIN.x1 && z > BASIN.z0 && z < 640) {
    const berth = 0.2 + Math.min(d, m * 1.4) / 230,
      open = Math.min(1, d / 92)
    return Math.min(1, lerp(Math.min(berth, 0.5 + smooth(400, 640, z) * 0.5), open, smooth(470, 640, z)))
  }
  d = Math.min(d, m * 1.6)
  return smooth(-6, 92, d) - smooth(-6, 92, 0) * (1 - clamp(d / 40))
}

// ---- gently curved street grid: an almost conformal bend that fades out at the dead-straight harbour ----
const bend = (u: number, v: number): [number, number] => {
  const m = smooth(0, 300, box(u, v, -335, 60, 492, 480))
  if (m === 0) return [0, 0]
  const x = u - 75,
    z = v - 300,
    a = x * x - z * z,
    b = 2 * x * z
  const c3 = 5.5e-8,
    p = x * a - z * b,
    q = x * b + z * a
  return [m * (0.3e-4 * a - 1.1e-4 * b - c3 * q), m * (0.3e-4 * b + 1.1e-4 * a + c3 * p)]
}
export const warp = (u: number, v: number) => {
  const [a, b] = bend(u, v)
  return { x: u + a, z: v + b }
}
export const unwarp = (x: number, z: number) => {
  let u = x,
    v = z
  for (let i = 0; i < 5; i++) {
    const [a, b] = bend(u, v)
    u = x - a
    v = z - b
  }
  return { u, v }
}
export const frame = (u: number, v: number) => {
  const p = warp(u, v),
    q = warp(u + 1, v),
    dx = q.x - p.x,
    dz = q.z - p.z
  return { x: p.x, z: p.z, turn: Math.atan2(dz, dx), scale: Math.hypot(dx, dz) }
}

type Block = {
  i0: number
  i1: number
  j0: number
  j1: number
  kind: number
  use: string
  u0: number
  u1: number
  v0: number
  v1: number
  seed: number
}

export function makePlan(seed = 7) {
  const rnd = random(seed),
    pick = <X>(a: readonly X[]) => a[Math.floor(rnd() * a.length)],
    range = (a: number, b: number) => a + (b - a) * rnd()
  // [line position, road width]
  const U: [number, number][] = [
    [-840, 10],
    [-770, 10],
    [-697, 10],
    [-625, 10],
    [-550, 14],
    [-486, 10],
    [-410, 10],
    [-330, 10],
    [-248, 10],
    [-180, 10],
    [-112, 10],
    [-45, 11],
    [30, 11],
    [105, 10],
    [180, 14],
    [255, 10],
    [330, 10],
    [405, 10],
    [485, 14],
    [560, 10],
    [641, 10],
    [712, 10],
    [780, 10],
  ]
  const V: [number, number][] = [
    [-640, 10],
    [-578, 10],
    [-528, 10],
    [-464, 10],
    [-414, 10],
    [-352, 10],
    [-296, 14],
    [-228, 10],
    [-178, 10],
    [-112, 10],
    [-60, 14],
    [4, 10],
    [58, 10],
    [120, 12],
    [176, 10],
    [232, 14],
    [290, 10],
    [345, 10],
    [402, 10],
    [456, 10],
  ]
  const cols = U.length - 1,
    rows = V.length - 1
  const owner: (Block | null)[][] = Array.from({ length: cols }, () => Array(rows).fill(null))
  const col = (u: number) => U.findIndex((l) => l[0] === u),
    row = (v: number) => V.findIndex((l) => l[0] === v)
  const blocks: Block[] = []
  const add = (i0: number, i1: number, j0: number, j1: number, use: string, kind: number) => {
    const b: Block = {
      i0,
      i1,
      j0,
      j1,
      use,
      kind,
      seed: rnd(),
      u0: U[i0][0] + U[i0][1] / 2,
      u1: U[i1][0] - U[i1][1] / 2,
      v0: V[j0][0] + V[j0][1] / 2,
      v1: V[j1][0] - V[j1][1] / 2,
    }
    blocks.push(b)
    for (let i = i0; i < i1; i++) for (let j = j0; j < j1; j++) owner[i][j] = b
    return b
  }
  const dry = (b: { u0: number; u1: number; v0: number; v1: number }) => {
    for (let a = 0; a <= 4; a++)
      for (let c = 0; c <= 4; c++) {
        const p = warp(lerp(b.u0 - 8, b.u1 + 8, a / 4), lerp(b.v0 - 8, b.v1 + 8, c / 4))
        if (coast(p.x, p.z) < 8.5 + 36 * beach(p.x, p.z)) return false
      }
    return true
  }
  const square = add(col(-45), col(30), row(120), row(232), 'square', Ground.square)
  const base = add(col(405), col(560), row(-296), row(-178), 'base', Ground.yard)
  const reserved = (i: number, j: number) =>
    (U[i][0] >= -248 && U[i][0] < 485 && V[j][0] >= 232) || (U[i][0] === -330 && V[j][0] >= 345)
  const free = (i: number, j: number) =>
    i < cols &&
    j < rows &&
    !owner[i][j] &&
    !reserved(i, j) &&
    dry({ u0: U[i][0], u1: U[i + 1][0], v0: V[j][0], v1: V[j + 1][0] })
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      if (!free(i, j)) continue
      const u = U[i][0],
        v = V[j][0],
        core = u >= -250 && u < 180 && v >= 0
      const warehouse = u >= 405 && v >= 58
      const wide = !core && free(i + 1, j) && U[i + 1][0] !== -550 && rnd() < 0.24
      const tall = !wide && !core && free(i, j + 1) && rnd() < 0.12
      const r = rnd()
      const use = warehouse
        ? 'warehouse'
        : core
          ? 'city'
          : r < 0.035
            ? 'pitch'
            : r < 0.075
              ? 'park'
              : r < 0.1
                ? 'parking'
                : 'city'
      add(
        i,
        wide ? i + 2 : i + 1,
        j,
        tall ? j + 2 : j + 1,
        use,
        use === 'pitch'
          ? Ground.pitch
          : use === 'park'
            ? Ground.park
            : use === 'parking'
              ? Ground.parking
              : use === 'warehouse'
                ? Ground.yard
                : Ground.block,
      )
    }

  const props: Record<string, number[]> = {}
  const put = (
    type: string,
    x: number,
    y: number,
    z: number,
    heading = 0,
    sx = 1,
    sy = sx,
    sz = sx,
    colour: readonly number[] = [1, 1, 1],
    who = -1,
  ) => {
    ;(props[type] ??= []).push(x, y, z, heading, sx, sy, sz, colour[0], colour[1], colour[2], who)
  }
  const patches: Patch[] = []
  const patch = (
    u0: number,
    v0: number,
    u1: number,
    v1: number,
    kind: number,
    lift: number,
    skirt: number,
    s = 0,
    turn = false,
  ) => patches.push({ u0, v0, u1, v1, kind, lift, skirt, seed: s, hx: 0, hz: 0, turn })
  for (const b of blocks) patch(b.u0, b.v0, b.u1, b.v1, b.kind, KERB, 0.75, b.seed)

  // ---- streets ----
  const net = () => {
    const nodes: { x: number; z: number }[] = [],
      links: number[][] = [],
      key = new Map<string, number>()
    const node = (x: number, z: number) => {
      const k = Math.round(x * 4) + ',' + Math.round(z * 4)
      let i = key.get(k)
      if (i === undefined) {
        i = nodes.length
        nodes.push({ x, z })
        links.push([])
        key.set(k, i)
      }
      return i
    }
    const link = (a: number, b: number) => {
      if (a === b || links[a].includes(b)) return
      links[a].push(b)
      links[b].push(a)
    }
    /** Follow a street-space line, cut finely enough to track the bends. */
    const line = (u0: number, v0: number, u1: number, v1: number) => {
      const n = Math.max(1, Math.ceil(Math.hypot(u1 - u0, v1 - v0) / 32))
      let last = -1
      for (let k = 0; k <= n; k++) {
        const p = warp(lerp(u0, u1, k / n), lerp(v0, v1, k / n)),
          i = node(p.x, p.z)
        if (last >= 0) link(last, i)
        last = i
      }
    }
    const at = (u: number, v: number) => {
      const p = warp(u, v)
      return node(p.x, p.z)
    }
    /** Keep the biggest connected piece. */
    const done = (open: (x: number, z: number) => boolean): Net => {
      nodes.forEach((a, i) => {
        links[i] = links[i].filter((j) => {
          const b = nodes[j],
            n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.5)
          for (let k = 0; k <= n; k++)
            if (!open(a.x + ((b.x - a.x) * k) / n, a.z + ((b.z - a.z) * k) / n)) return false
          return true
        })
      })
      const mark = new Int32Array(nodes.length).fill(-1)
      let best = 0,
        size = 0
      for (let s = 0; s < nodes.length; s++) {
        if (mark[s] >= 0) continue
        const stack = [s]
        let n = 0
        mark[s] = s
        while (stack.length) {
          const a = stack.pop()!
          n++
          for (const b of links[a]) if (mark[b] < 0) ((mark[b] = s), stack.push(b))
        }
        if (n > size) ((size = n), (best = s))
      }
      const id = new Map<number, number>()
      nodes.forEach((_, i) => mark[i] === best && id.set(i, id.size))
      return {
        nodes: nodes.filter((_, i) => id.has(i)),
        links: links.filter((_, i) => id.has(i)).map((l) => l.map((b) => id.get(b)!)),
      }
    }
    return { nodes, links, link, line, at, done }
  }
  const drive = net(),
    foot = net()
  const market = (u0: number, v: number) => v === 120 && u0 >= -180 && u0 < -45
  const cell = (i: number, j: number) => (i < 0 || j < 0 || i >= cols || j >= rows ? null : owner[i][j])
  const cross = new Set<string>(),
    lanes = new Set<string>()
  const segments: {
    along: 'u' | 'v'
    i: number
    j: number
    a: Block | null
    b: Block | null
    market: boolean
  }[] = []
  for (let i = 0; i <= cols; i++)
    for (let j = 0; j <= rows; j++) {
      if (i < cols) {
        const a = cell(i, j - 1),
          b = cell(i, j)
        if ((a || b) && a !== b) {
          const m = market(U[i][0], V[j][0]),
            w = V[j][1] / 2,
            u0 = U[i][0] + U[i][1] / 2,
            u1 = U[i + 1][0] - U[i + 1][1] / 2
          patch(u0, V[j][0] - w, u1, V[j][0] + w, m ? Ground.market : Ground.road, 0, 0.7, w > 6.5 ? 1 : 0)
          if (!m) drive.line(U[i][0], V[j][0], U[i + 1][0], V[j][0])
          lanes.add(`u${i},${j}`)
          segments.push({ along: 'u', i, j, a, b, market: m })
          cross.add(i + ',' + j).add(i + 1 + ',' + j)
        }
      }
      if (j < rows) {
        const a = cell(i - 1, j),
          b = cell(i, j)
        if ((a || b) && a !== b) {
          const w = U[i][1] / 2,
            v0 = V[j][0] + V[j][1] / 2,
            v1 = V[j + 1][0] - V[j + 1][1] / 2
          patch(U[i][0] - w, v0, U[i][0] + w, v1, Ground.road, 0, 0.7, w > 6.5 ? 1 : 0, true)
          drive.line(U[i][0], V[j][0], U[i][0], V[j + 1][0])
          lanes.add(`v${i},${j}`)
          segments.push({ along: 'v', i, j, a, b, market: false })
          cross.add(i + ',' + j).add(i + ',' + (j + 1))
        }
      }
    }
  for (const k of cross) {
    const [i, j] = k.split(',').map(Number)
    patch(
      U[i][0] - U[i][1] / 2,
      V[j][0] - V[j][1] / 2,
      U[i][0] + U[i][1] / 2,
      V[j][0] + V[j][1] / 2,
      Ground.junction,
      0,
      0.7,
    )
  }

  // ---- pavements people use: a ring inside every kerb, joined by crossings ----
  const PATH = 1.75
  const stops = blocks.map((b) => {
    const s = { u: new Set([b.u0 + PATH, b.u1 - PATH]), v: new Set([b.v0 + PATH, b.v1 - PATH]) }
    for (let i = b.i0 + 1; i < b.i1; i++)
      s.u.add(U[i][0] - U[i][1] / 2 - PATH).add(U[i][0] + U[i][1] / 2 + PATH)
    for (let j = b.j0 + 1; j < b.j1; j++)
      s.v.add(V[j][0] - V[j][1] / 2 - PATH).add(V[j][0] + V[j][1] / 2 + PATH)
    return s
  })
  blocks.forEach((b, n) => {
    const us = [...stops[n].u].sort((a, c) => a - c),
      vs = [...stops[n].v].sort((a, c) => a - c)
    for (let k = 1; k < us.length; k++)
      for (const v of [b.v0 + PATH, b.v1 - PATH]) foot.line(us[k - 1], v, us[k], v)
    for (let k = 1; k < vs.length; k++)
      for (const u of [b.u0 + PATH, b.u1 - PATH]) foot.line(u, vs[k - 1], u, vs[k])
  })
  for (const s of segments) {
    const { i, j } = s
    if (s.along === 'u') {
      const w = V[j][1] / 2 + PATH
      for (const u of [U[i][0] + U[i][1] / 2 + PATH, U[i + 1][0] - U[i + 1][1] / 2 - PATH])
        if (s.a && s.b) foot.line(u, V[j][0] - w, u, V[j][0] + w)
    } else {
      const w = U[i][1] / 2 + PATH
      for (const v of [V[j][0] + V[j][1] / 2 + PATH, V[j + 1][0] - V[j + 1][1] / 2 - PATH])
        if (s.a && s.b) foot.line(U[i][0] - w, v, U[i][0] + w, v)
    }
  }
  // Waterfront: promenade, west quay, boatyard, pier, terminal.
  patch(-243, 239, 170, 250, Ground.promenade, KERB, 9)
  patch(-243, 250, -230, 351, Ground.promenade, KERB, 9)
  patch(YARD.x0, YARD.z0, YARD.x1, YARD.z1, Ground.apron, KERB, 9, 0.3)
  patch(TERMINAL.x0, TERMINAL.z0, TERMINAL.x1, TERMINAL.z1, Ground.apron, KERB, 9, 0.7)
  patch(-240, 455, -232, 582, Ground.deck, KERB, 0.5)
  patch(-252, 574, -240, 582, Ground.deck, KERB, 0.5)
  const PROM = 244.6
  let last = -236
  const doors = U.filter((l) => l[0] >= -248 && l[0] <= 180)
    .flatMap((l) => [l[0] - l[1] / 2 - PATH, l[0] + l[1] / 2 + PATH])
    .filter((u) => u > -240 && u < 176)
  for (const u of [...doors, 166]) {
    const x = Math.min(u, 166)
    foot.line(last, PROM, x, PROM)
    if (u < 170) foot.line(x, 232 - 7 - PATH, x, PROM)
    last = x
  }
  foot.line(166, PROM, 200, PROM)
  for (const [a, b] of [
    [PROM, 292],
    [292, 347],
    [347, 452],
    [452, 578],
  ])
    foot.line(-236, a, -236, b)
  foot.line(-236, 292, -255, 292 + 5 + PATH)
  foot.line(-236, 578, -249, 578)
  foot.line(-236, 358, -316, 358)
  foot.line(-316, 358, -316, 448)
  foot.line(-316, 448, -236, 448)
  foot.line(-236, 448, -236, 452)
  // Terminal service loop, clear of cranes and stacks.
  for (const [a, b, c, d] of [
    [200, PROM, 200, 460],
    [200, 460, 428, 460],
    [428, 460, 428, 252],
    [428, 252, 200, 252],
  ])
    foot.line(a, b, c, d)
  for (const [a, b, c, d] of [
    [180, 232, 204, 257],
    [204, 257, 204, 456],
    [204, 456, 424, 456],
    [424, 456, 424, 257],
    [424, 257, 204, 257],
    [424, 257, 485, 232],
  ])
    drive.line(a, b, c, d)
  drive.line(-248, 345, -246, 364)
  drive.line(-246, 364, -246, 394)
  // Square: a ring round the fountain with eight spokes.
  const sq = { x: (square.u0 + square.u1) / 2, z: (square.v0 + square.v1) / 2 }
  const ring = Array.from({ length: 8 }, (_, k) => [
    sq.x + Math.sin((k * TAU) / 8) * 11,
    sq.z - Math.cos((k * TAU) / 8) * 11,
  ])
  ring.forEach((p, k) => foot.line(p[0], p[1], ring[(k + 1) % 8][0], ring[(k + 1) % 8][1]))
  const spokes: number[][] = []
  for (const [k, u, v] of [
    [1, square.u1 - PATH, square.v0 + PATH],
    [3, square.u1 - PATH, square.v1 - PATH],
    [5, square.u0 + PATH, square.v1 - PATH],
    [7, square.u0 + PATH, square.v0 + PATH],
  ]) {
    foot.line(ring[k][0], ring[k][1], u, v)
    spokes.push([ring[k][0], ring[k][1], u, v])
  }
  // Market street: walk down the middle.
  for (const u of [-180, -112]) {
    const a = u + 5 + PATH,
      b = u + (u === -180 ? 68 - 5 : 67 - 5.5) - PATH
    foot.line(a, 120, b, 120)
    for (const s of [a, b])
      for (const v of [120 - 6 - PATH, 120 + 6 + PATH]) foot.link(foot.at(s, 120), foot.at(s, v))
  }

  // ---- buildings ----
  const fuel: [number, number, number][] = [
    [446, 440, 1],
    [463, 440, 1],
    [446, 457, 0.85],
    [463, 457, 0.85],
  ]
  const bodies: Body[] = []
  const grid = new Map<number, number[]>()
  const slot = (x: number, z: number) => Math.floor((x + 1200) / 24) * 1000 + Math.floor((z + 1200) / 24)
  const inside = (b: Body, x: number, z: number, m = 0) => {
    const c = Math.cos(b.heading),
      s = Math.sin(b.heading),
      dx = x - b.x,
      dz = z - b.z
    return Math.abs(dx * c + dz * s) < b.w / 2 + m && Math.abs(dz * c - dx * s) < b.d / 2 + m
  }
  const blocked = (x: number, z: number, m = 0) => {
    const l = grid.get(slot(x, z))
    if (l) for (const i of l) if (inside(bodies[i], x, z, m)) return true
    return x > 430 && z > 425 && z < 475 && fuel.some(([a, b, s]) => Math.hypot(x - a, z - b) < 7.8 * s + m)
  }
  /** The building over a point, or -1. */
  const above = (x: number, z: number) => {
    const l = grid.get(slot(x, z))
    let best = -1
    if (l)
      for (const i of l)
        if (
          inside(bodies[i], x, z, 0) &&
          (best < 0 || bodies[i].y + bodies[i].h > bodies[best].y + bodies[best].h)
        )
          best = i
    return best
  }
  const register = (b: Body) => {
    const r = Math.hypot(b.w, b.d) / 2 + 3,
      n = bodies.push(b) - 1
    for (let x = Math.floor((b.x - r + 1200) / 24); x <= Math.floor((b.x + r + 1200) / 24); x++)
      for (let z = Math.floor((b.z - r + 1200) / 24); z <= Math.floor((b.z + r + 1200) / 24); z++) {
        const k = x * 1000 + z
        const l = grid.get(k)
        if (l) l.push(n)
        else grid.set(k, [n])
      }
    return b
  }
  const lots = unwarpCells()
  function unwarpCells() {
    return (x: number, z: number) => {
      const { u, v } = unwarp(x, z)
      const i = U.findIndex((l, k) => k < cols && u >= l[0] && u < U[k + 1][0]),
        j = V.findIndex((l, k) => k < rows && v >= l[0] && v < V[k + 1][0])
      const b = i < 0 || j < 0 ? null : owner[i][j]
      let road = false
      if (i >= 0 && j >= 0) {
        const a = u - U[i][0] < U[i][1] / 2 ? i : U[i + 1][0] - u < U[i + 1][1] / 2 ? i + 1 : -1,
          c = v - V[j][0] < V[j][1] / 2 ? j : V[j + 1][0] - v < V[j + 1][1] / 2 ? j + 1 : -1
        road =
          a >= 0 && c >= 0
            ? cross.has(a + ',' + c)
            : a >= 0
              ? lanes.has(`v${a},${j}`)
              : c >= 0 && lanes.has(`u${i},${c}`)
      }
      return { pad: !!b && u > b.u0 && u < b.u1 && v > b.v0 && v < b.v1, road, u, v }
    }
  }
  const slabs = (x: number, z: number) =>
    (x > -243 && x < 170 && z > 239 && z < 250) ||
    (x > -243 && x < -230 && z >= 250 && z < 352) ||
    (x > YARD.x0 && x < YARD.x1 && z > YARD.z0 && z < YARD.z1) ||
    (x > TERMINAL.x0 && x < TERMINAL.x1 && z > TERMINAL.z0 && z < TERMINAL.z1)
  const pier = (x: number, z: number) =>
    (x > -240 && x < -232 && z >= 455 && z < 582) || (x > -252 && x <= -240 && z > 574 && z < 582)
  const height = (x: number, z: number) => {
    if (slabs(x, z) || pier(x, z)) return QUAY + KERB
    const y = terrain(x, z)
    return y > 1 && lots(x, z).pad ? y + KERB : y
  }

  const paints: [number, number, number][] = [
    [0.86, 0.85, 0.81],
    [0.9, 0.89, 0.86],
    [0.84, 0.8, 0.71],
    [0.87, 0.83, 0.74],
    [0.8, 0.77, 0.7],
    [0.85, 0.72, 0.52],
    [0.82, 0.64, 0.5],
    [0.84, 0.7, 0.64],
    [0.79, 0.6, 0.53],
    [0.66, 0.76, 0.75],
    [0.7, 0.79, 0.71],
    [0.73, 0.78, 0.83],
    [0.86, 0.79, 0.6],
    [0.74, 0.7, 0.66],
    [0.88, 0.86, 0.8],
    [0.68, 0.66, 0.62],
    [0.91, 0.9, 0.88],
    [0.83, 0.81, 0.78],
    [0.6, 0.58, 0.55],
    [0.55, 0.53, 0.5],
    [0.78, 0.56, 0.38],
    [0.72, 0.5, 0.42],
    [0.8, 0.68, 0.42],
    [0.52, 0.62, 0.62],
    [0.64, 0.6, 0.52],
    [0.76, 0.72, 0.62],
  ]
  // Written as they look on a paint card; lighting needs linear values.
  for (const p of paints) for (let i = 0; i < 3; i++) p[i] = Math.pow(p[i], 2.3) * 0.94
  const cloth: [number, number, number][] = [
    [0.6, 0.12, 0.1],
    [0.75, 0.7, 0.6],
    [0.1, 0.28, 0.24],
    [0.12, 0.2, 0.36],
    [0.72, 0.42, 0.12],
    [0.8, 0.78, 0.74],
    [0.42, 0.14, 0.16],
    [0.18, 0.36, 0.4],
  ]
  const cars: [number, number, number][] = [
    [0.82, 0.82, 0.8],
    [0.75, 0.75, 0.74],
    [0.3, 0.31, 0.33],
    [0.06, 0.06, 0.07],
    [0.45, 0.46, 0.47],
    [0.4, 0.05, 0.05],
    [0.08, 0.16, 0.3],
    [0.62, 0.55, 0.42],
    [0.85, 0.85, 0.83],
    [0.12, 0.25, 0.22],
  ]
  const core = (x: number, z: number) => Math.exp(-Math.hypot(x + 10, (z - 130) * 1.15) / 250)

  /** Roof clutter and facade pieces, tied to the building that carries them */
  function dress(b: Body, n: number, corner = false) {
    const c = Math.cos(b.heading),
      s = Math.sin(b.heading),
      y = b.y + b.h
    const at = (
      type: string,
      lx: number,
      ly: number,
      lz: number,
      turn: number,
      sx = 1,
      sy = sx,
      sz = sx,
      colour?: readonly number[],
    ) => put(type, b.x + lx * c - lz * s, ly, b.z + lx * s + lz * c, b.heading + turn, sx, sy, sz, colour, n)
    const fh = b.floors > 1 ? (b.h - b.ground) / (b.floors - 1) : b.h
    if (b.pitch === 0 && b.style !== Style.shed) {
      const rw = b.w / 2 - 1.6,
        rd = b.d / 2 - 1.6
      const spot = () => [range(-rw, rw), range(-rd, rd)] as const
      if (rw > 2 && rd > 2) {
        const sx = rw * pick([-0.75, 0.75, 0.1]),
          sz = rd * pick([0.7, -0.2, 0.75])
        if (b.floors > 2)
          at(
            'stairs',
            sx,
            y,
            sz,
            pick([0, Math.PI / 2, Math.PI]),
            range(0.85, 1.15),
            range(0.9, 1.1),
            range(0.9, 1.3),
            b.colour,
          )
        const area = rw * rd * 4
        for (let k = 0, m = Math.min(4, 1 + area / 90); k < m; k++)
          if (rnd() < 0.72) {
            const [x, z] = spot()
            at(
              rnd() < 0.6 ? 'tank' : 'drum',
              x,
              y,
              z,
              rnd() * 6,
              range(0.8, 1.2),
              range(0.85, 1.15),
              undefined,
              pick([
                [0.05, 0.05, 0.06],
                [0.7, 0.7, 0.68],
                [0.1, 0.2, 0.36],
                [0.55, 0.56, 0.56],
              ]),
            )
          }
        for (let k = 0, m = area / 60; k < m; k++)
          if (rnd() < 0.8) {
            const [x, z] = spot()
            at('condenser', x, y, z, pick([0, Math.PI / 2]), range(0.8, 1.25))
          }
        if (rnd() < 0.24) {
          const [x, z] = [range(-rw, rw) * 0.4, range(-rd, rd) * 0.3],
            m = 1 + Math.floor(rnd() * 3)
          for (let k = 0; k < m; k++) at('solar', x, y, z + (k - m / 2) * 2.3, 0, Math.min(1.3, rw / 4))
        }
        if (rnd() < 0.34) {
          const [x, z] = spot()
          at('antenna', x, y, z, rnd() * 6, range(0.7, 1.3))
        }
        if (rnd() < 0.3) {
          const [x, z] = spot()
          at('dish', x, y, z, range(-0.6, 0.6), range(0.8, 1.2))
        }
        if (b.floors < 7 && rnd() < 0.3) {
          const [x, z] = spot()
          at(
            'laundry',
            x * 0.5,
            y,
            z * 0.7,
            pick([0, Math.PI / 2, 0.3]),
            range(0.8, 1.1),
            1,
            1,
            pick([
              [1, 1, 1],
              [0.7, 0.8, 1],
              [1, 0.8, 0.7],
            ]),
          )
        }
        if (rnd() < 0.3) {
          const [x, z] = spot()
          at('duct', x * 0.6, y, z * 0.6, pick([0, Math.PI / 2]), range(0.7, 1.2))
        }
        if (rnd() < 0.2) {
          const [x, z] = spot()
          at(
            'shade',
            x * 0.6,
            y,
            z * 0.6,
            pick([0, Math.PI / 2]),
            range(0.8, 1.4),
            1,
            range(0.8, 1.3),
            pick(cloth),
          )
        }
      }
    }
    const walls: [number, number, number, number, boolean][] = [
      [b.w, 0, -b.d / 2, 0, true],
      [b.w, 0, b.d / 2, Math.PI, true],
      [b.d, b.w / 2, 0, Math.PI / 2, !!(b.flags & 2)],
      [b.d, -b.w / 2, 0, -Math.PI / 2, !!(b.flags & 4)],
    ]
    walls.forEach(([len, ox, oz, turn, open], face) => {
      if (!open || b.style === Style.shed || b.style === Style.glass) return
      const bays = Math.max(1, Math.floor(len / b.bay + 0.5)),
        cw = len / bays
      const tx = Math.cos(turn),
        tz = Math.sin(turn)
      const place = (
        type: string,
        a: number,
        h: number,
        sx: number,
        sy: number,
        sz: number,
        colour?: readonly number[],
      ) => at(type, ox + a * tx, b.y + h, oz + a * tz, turn, sx, sy, sz, colour)
      const every = b.style === Style.plaster && b.floors > 2 && rnd() < 0.72 ? pick([1, 2, 2, 3]) : 0,
        off = Math.floor(rnd() * 3)
      for (let k = 0; k < bays; k++) {
        const a = (k + 0.5 - bays / 2) * cw
        const balcony = every && face < 2 && (k + off) % every === 0
        for (let f = 1; f < b.floors; f++) {
          if (balcony)
            place(
              'balcony',
              a,
              b.ground + (f - 1) * fh,
              Math.min(cw * 0.9, 3.4),
              1,
              1,
              rnd() < 0.5 ? b.colour : [0.8, 0.8, 0.78],
            )
          else if (b.floors < 12 && b.style !== Style.office && b.style !== Style.loggia && rnd() < 0.13)
            place('ac', a + cw * 0.3, b.ground + (f - 1) * fh + 0.25, 1, 1, 1)
        }
        const shop = (face === 0 && b.flags & 1) || (corner && b.flags & 8 && face > 1)
        if (shop && k % 2 === 0 && rnd() < 0.62)
          place(
            'awning',
            a + (k + 1 < bays ? cw / 2 : 0),
            3.05,
            (k + 1 < bays ? cw * 2 : cw) * 0.92,
            1,
            range(0.8, 1.25),
            pick(cloth),
          )
      }
    })
  }
  let towers = 0
  function house(u: number, v: number, w: number, d: number, side: number, open: number, use: string) {
    const f = frame(u, v),
      k = core(f.x, f.z),
      heading = f.turn + [0, Math.PI, -Math.PI / 2, Math.PI / 2][side]
    w = w * f.scale - 0.05
    d = d * f.scale - 0.05
    let y = 1e9,
      top = -1e9
    for (const a of [-1, 1])
      for (const b of [-1, 1]) {
        const g = terrain(f.x + a * w * 0.4, f.z + b * d * 0.4)
        y = Math.min(y, g)
        top = Math.max(top, g)
      }
    y = (y + top) / 2 + KERB
    const tower = use === 'city' && w > 13 && d > 12 && towers < 15 && rnd() < 0.012 + k * 0.045
    let floors = Math.round(2 + rnd() * 2.4 + k * rnd() * 7 + (rnd() < 0.12 ? 2 : 0)),
      style: number = Style.plaster,
      pitch = 0
    floors = Math.min(9, floors)
    const r = rnd()
    if (tower)
      ((floors = Math.round(range(11, 18))),
        (style = pick([Style.glass, Style.loggia, Style.office, Style.loggia])),
        towers++)
    else if (use === 'warehouse') ((style = Style.shed), (floors = 1))
    else if (floors > 4 && r < 0.2) style = Style.office
    else if (floors > 3 && r < 0.36) style = Style.loggia
    else if (floors < 5 && r < 0.3 + k * 0.4) style = Style.old
    const shop = use === 'city' && rnd() < 0.18 + k * 1.1
    const ground = shop ? 4.1 : style === Style.old ? 3.9 : 3.3,
      fh = style === Style.old ? 3.7 : style === Style.office ? 3.5 : 3.1
    const h = style === Style.shed ? range(6.5, 10) : ground + (floors - 1) * fh + 0.35
    if (style === Style.shed) pitch = -Math.min(3.4, d * 0.13)
    else if (style === Style.old ? rnd() < 0.62 : floors < 4 && style === Style.plaster && rnd() < 0.3)
      pitch = Math.min(3.4, Math.min(w, d) * 0.25)
    const paint = pick(paints),
      t = range(0.9, 1.04)
    const b = register({
      x: f.x,
      y,
      z: f.z,
      heading,
      w,
      h,
      d,
      pitch,
      seed: rnd(),
      style,
      floors,
      flags: (shop ? 9 : 0) | open,
      bay: style === Style.shed ? 7 : style === Style.old ? 2.7 : style === Style.loggia ? 4 : range(2.7, 3.5),
      ground,
      colour:
        style === Style.shed
          ? (pick([
              [0.62, 0.65, 0.66],
              [0.45, 0.53, 0.56],
              [0.66, 0.6, 0.5],
              [0.42, 0.5, 0.46],
            ] as const).map((x) => x * t) as [number, number, number])
          : [paint[0] * t, paint[1] * t, paint[2] * t],
      target: -1,
    })
    const n = bodies.length - 1
    dress(b, n, open !== 0)
    if (!tower && style !== Style.shed && pitch === 0 && floors > 4 && w > 11 && d > 11 && rnd() < 0.35) {
      // set-back top floor
      const a = heading,
        ow = range(-0.12, 0.12) * w,
        od = 0.12 * d,
        tw = w * range(0.5, 0.7),
        td = d * range(0.45, 0.6)
      register({
        ...b,
        x: f.x + ow * Math.cos(a) - od * Math.sin(a),
        z: f.z + ow * Math.sin(a) + od * Math.cos(a),
        y: y + h - 0.05,
        w: tw,
        d: td,
        h: 3.2,
        floors: 1,
        flags: 6,
        ground: 3.2,
        seed: rnd(),
        target: -2,
      })
    }
    return n
  }

  const yards: [number, number][] = []
  /** Close the block ends and fill courtyards with the low extensions old cities collect. */
  function infill(b: Block, flip: boolean, s0: number, s1: number, t0: number, t1: number) {
    const place = (s: number, t: number, w: number, d: number, side: number, o: Partial<Body>) => {
      const f = flip ? frame(t, s) : frame(s, t),
        heading = f.turn + [0, Math.PI, -Math.PI / 2, Math.PI / 2][side],
        c = Math.cos(heading),
        n = Math.sin(heading)
      for (const x of [-0.5, 0, 0.5])
        for (const z of [-0.5, 0, 0.5])
          if (blocked(f.x + x * w * c - z * d * n, f.z + x * w * n + z * d * c, 0.05)) return false
      const p = pick(paints),
        floors = o.floors ?? 1
      const v = register({
        x: f.x,
        y: terrain(f.x, f.z) + KERB,
        z: f.z,
        heading,
        w,
        d,
        h: 3.4 + (floors - 1) * 3.1,
        pitch: 0,
        colour: [p[0] * 0.92, p[1] * 0.92, p[2] * 0.92],
        seed: rnd(),
        style: Style.plaster,
        floors,
        flags: 6,
        bay: 3,
        ground: 3.3,
        target: -1,
        ...o,
      })
      dress(v, bodies.length - 1)
      return true
    }
    // How deep is the open middle here?
    const span = (s: number) => {
      let a = t0,
        c = t1
      const open = (t: number) => {
        const p = flip ? warp(t, s) : warp(s, t)
        return !blocked(p.x, p.z, 0.2)
      }
      const mid = (t0 + t1) / 2
      if (!open(mid)) return null
      for (a = mid; a > t0 && open(a - 0.5);) a -= 0.5
      for (c = mid; c < t1 && open(c + 0.5);) c += 0.5
      return [a, c]
    }
    for (const [s, side] of [
      [s0 + 4.6, flip ? 0 : 2],
      [s1 - 4.6, flip ? 1 : 3],
    ] as const) {
      const g = span(s)
      if (g && g[1] - g[0] > 6 && rnd() < 0.8) {
        const wide = Math.min(18, g[1] - g[0] - 0.5),
          k = core(b.u0, b.v0)
        place(s, (g[0] + g[1]) / 2, wide, 9, side, {
          floors: Math.round(range(1.6, 3.4 + k * 2)),
          flags: rnd() < 0.3 + k ? 1 : 0,
        })
      }
    }
    for (let s = s0 + 13; s < s1 - 12; s += range(6, 11)) {
      const g = span(s)
      if (!g || g[1] - g[0] < 5 || rnd() < 0.3) continue
      const deep = (g[1] - g[0]) * range(0.4, 0.75),
        low = rnd() < 0.5,
        w = range(4.5, 9)
      place(s, low ? g[0] + deep / 2 + 0.3 : g[1] - deep / 2 - 0.3, flip ? w : w, deep, flip ? 2 : 0, {
        floors: rnd() < 0.7 ? 1 : 2,
        pitch: rnd() < 0.25 ? 1.2 : 0,
      })
    }
  }
  for (const b of blocks) {
    if (b.use !== 'city' && b.use !== 'warehouse') continue
    const shed = b.use === 'warehouse',
      m = shed ? 5 : 3.3
    const flip = b.v1 - b.v0 > b.u1 - b.u0
    const s0 = (flip ? b.v0 : b.u0) + m,
      s1 = (flip ? b.v1 : b.u1) - m,
      t0 = (flip ? b.u0 : b.v0) + m,
      t1 = (flip ? b.u1 : b.v1) - m
    const short = t1 - t0
    for (const far of [false, true]) {
      const depth0 = shed ? short / 2 - 3 : Math.min(short / 2 - 1.4, range(11.5, 16.5))
      let s = s0
      while (s < s1 - 6) {
        let w = shed ? range(24, 40) : range(8.5, 20)
        if (s1 - s - w < (shed ? 18 : 7.5)) w = s1 - s
        if (w > (shed ? 48 : 27)) w /= 2
        const first = s === s0,
          final = s + w > s1 - 1
        const q = frame(flip ? (t0 + t1) / 2 : s, flip ? s : (t0 + t1) / 2),
          loose = !shed && core(q.x, q.z) < 0.22 && rnd() < 0.4
        const gap = loose ? range(1.6, 4) : shed ? 4 : rnd() < 0.2 ? range(1.4, 3.4) : 0
        const set = loose ? range(0, 3) : 0,
          d = Math.max(7, depth0 - set - (rnd() < 0.3 ? range(0, 2.5) : 0)),
          bw = w - (final ? 0 : gap)
        const tc = far ? t1 - set - d / 2 : t0 + set + d / 2,
          sc = s + bw / 2
        const side = flip ? (far ? 3 : 2) : far ? 1 : 0
        // +x is on the right when facing local -z
        const lowOpen = first || loose,
          highOpen = final || gap > 1.3
        const plusIsHigh = side === 0 || side === 3
        house(
          flip ? tc : sc,
          flip ? sc : tc,
          bw,
          d,
          side,
          ((plusIsHigh ? highOpen : lowOpen) ? 2 : 0) | ((plusIsHigh ? lowOpen : highOpen) ? 4 : 0),
          b.use,
        )
        s += w
      }
    }
    if (!shed) infill(b, flip, s0, s1, t0, t1)
    if (!shed) for (let k = 0; k < 9; k++) yards.push([range(b.u0 + 6, b.u1 - 6), range(b.v0 + 6, b.v1 - 6)])
  }

  // ---- named places and landmarks ----
  const special = (
    x: number,
    z: number,
    heading: number,
    w: number,
    h: number,
    d: number,
    o: Partial<Body>,
  ) => {
    const b = register({
      x,
      z,
      y: height(x, z),
      heading,
      w,
      h,
      d,
      pitch: 0,
      colour: [0.8, 0.78, 0.72],
      seed: rnd(),
      style: Style.shed,
      floors: 1,
      flags: 6,
      bay: 5,
      ground: 4,
      target: -1,
      ...o,
    })
    dress(b, bodies.length - 1)
    return bodies.length - 1
  }
  const workshop = special(-262, 392, Math.PI / 2, 24, 5.6, 14, {
    pitch: -2.6,
    colour: [0.36, 0.5, 0.54],
    bay: 6,
  })
  special(-296, 432, 0, 16, 4.6, 9, { pitch: -1.6, colour: [0.62, 0.55, 0.42] })
  special(-297, 372, Math.PI, 12, 6.6, 8, { style: Style.plaster, floors: 2, ground: 3.3, bay: 3 })
  const office = special(452, 268, 0, 20, 10.9, 12, {
    style: Style.office,
    floors: 3,
    ground: 3.6,
    bay: 3,
    colour: [0.82, 0.82, 0.8],
  })
  const bc = frame((base.u0 + base.u1) / 2, (base.v0 + base.v1) / 2)
  const local = (x: number, z: number) => ({
    x: bc.x + x * Math.cos(bc.turn) - z * Math.sin(bc.turn),
    z: bc.z + x * Math.sin(bc.turn) + z * Math.cos(bc.turn),
  })
  const drab: [number, number, number] = [0.56, 0.55, 0.46]
  const hangar = (() => {
    const p = local(-42, -30)
    return special(p.x, p.z, bc.turn + Math.PI, 34, 9, 26, { pitch: -4, colour: [0.42, 0.46, 0.4], bay: 8 })
  })()
  const barracks = [
    [-2, -38],
    [28, -38],
    [28, -18],
  ].map(([x, z]) => {
    const p = local(x, z)
    return special(p.x, p.z, bc.turn + Math.PI, 24, 7, 11, {
      style: Style.plaster,
      floors: 2,
      ground: 3.3,
      pitch: 2.4,
      colour: drab,
      bay: 3,
    })
  })
  const command = (() => {
    const p = local(52, 22)
    return special(p.x, p.z, bc.turn - Math.PI / 2, 26, 10.2, 14, {
      style: Style.office,
      floors: 3,
      ground: 3.6,
      bay: 3.2,
      colour: [0.7, 0.68, 0.6],
    })
  })()

  // ---- destructible list ----
  const targets: { body: number; name: string; role: string }[] = []
  const claim = (body: number, name: string, role = 'building') => {
    bodies[body].target = targets.length
    targets.push({ body, name, role })
  }
  claim(workshop, 'Tidewater boat repair', 'workshop')
  const byDistance = (x: number, z: number, test: (b: Body, i: number) => boolean) =>
    bodies
      .map((b, i) => [Math.hypot(b.x - x, b.z - z), i] as const)
      .filter(
        ([, i]) =>
          bodies[i].target === -1 &&
          !bodies.some(
            (o) =>
              o.target === -2 &&
              o.x > bodies[i].x - 9 &&
              o.x < bodies[i].x + 9 &&
              Math.abs(o.z - bodies[i].z) < 9,
          ) &&
          test(bodies[i], i),
      )
      .sort((a, b) => a[0] - b[0])
      .map((e) => e[1])
  claim(
    byDistance(-215, 60, (b) => b.style === Style.plaster && b.floors > 2 && b.floors < 6)[0],
    'Safehouse',
    'safehouse',
  )
  byDistance(500, 260, (b) => b.style === Style.shed && b.w > 20 && b.x > 380)
    .slice(0, 9)
    .forEach((i, k) => claim(i, `Warehouse ${k + 1}`, 'warehouse'))
  claim(office, 'Terminal office')
  claim(hangar, 'Base hangar', 'base')
  claim(command, 'Base command', 'base')
  claim(barracks[0], 'Barracks', 'base')
  const words = [
      'Coral',
      'Lantern',
      'Mango',
      'Heron',
      'Salt',
      'Palma',
      'Cinder',
      'Azure',
      'Anchor',
      'Tamarind',
      'Pearl',
      'Copper',
    ],
    ends = ['House', 'Court', 'Rooms', 'Block']
  byDistance(-20, 170, (b) => b.style !== Style.shed && b.h > 6)
    .slice(0, 34)
    .forEach((i, k) => claim(i, `${words[k % 12]} ${ends[Math.floor(k / 12) % 4]}`))

  // ---- dressing the streets ----
  const edge = (b: Block, side: number) => {
    const len = side < 2 ? b.u1 - b.u0 : b.v1 - b.v0
    const at = (t: number, o: number) =>
      side === 0
        ? frame(b.u0 + t, b.v0 + o)
        : side === 1
          ? frame(b.u0 + t, b.v1 - o)
          : side === 2
            ? frame(b.u0 + o, b.v0 + t)
            : frame(b.u1 - o, b.v0 + t)
    return { len, at, out: [0, Math.PI, -Math.PI / 2, Math.PI / 2][side] }
  }
  const lamps: [number, number, number][] = []
  const wires: number[] = []
  const lamp = (x: number, z: number, heading: number) => {
    put('lamp', x, height(x, z), z, heading)
    lamps.push([x + Math.sin(heading) * 2, z - Math.cos(heading) * 2, 1])
  }
  const clear = (x: number, z: number, m: number) => !blocked(x, z, m)
  const green = () => [range(0.75, 1.1), range(0.85, 1.15), range(0.7, 1)]
  const tree = (x: number, z: number, s = range(0.75, 1.25)) =>
    put(rnd() < 0.72 ? 'tree' : 'tree2', x, height(x, z), z, rnd() * 6, s, s * range(0.85, 1.15), s, green())
  const palm = (x: number, z: number, s = range(0.8, 1.25)) =>
    put('palm', x, height(x, z), z, rnd() * 6, s, s * range(0.85, 1.25), s, [
      range(0.85, 1.1),
      range(0.9, 1.1),
      range(0.8, 1),
    ])
  for (const b of blocks)
    for (let side = 0; side < 4; side++) {
      const e = edge(b, side),
        line = side === 0 ? V[b.j0] : side === 1 ? V[b.j1] : side === 2 ? U[b.i0] : U[b.i1]
      const wide = line[1] > 13,
        mid = e.at(e.len / 2, 0),
        k = core(mid.x, mid.z),
        street = line[1] === 12
      const across =
        side === 0
          ? cell(b.i0, b.j0 - 1)
          : side === 1
            ? cell(b.i0, b.j1)
            : side === 2
              ? cell(b.i0 - 1, b.j0)
              : cell(b.i1, b.j0)
      if (b.use === 'base') continue
      for (let t = 9, n = 0; t < e.len - 6; t += 24, n++) {
        const p = e.at(t, 0.65)
        if (wide || k > 0.3 || (side % 2 === 0 && n % 2 === 0)) lamp(p.x, p.z, p.turn + e.out)
      }
      if (wide || k > 0.45 || b.use === 'park') {
        const pal = line[0] === 232 || line[0] === -60 || line[0] === 180
        for (let t = 14.5; t < e.len - 6; t += pal ? 8 : 9.6)
          if (rnd() < 0.86) {
            const p = e.at(t, 0.95)
            if (clear(p.x, p.z, 0.5)) {
              pal ? palm(p.x, p.z) : tree(p.x, p.z, range(0.6, 0.95))
              put('grate', p.x, height(p.x, p.z), p.z, p.turn)
            }
          }
      } else if (side % 2 === 0) {
        let old: number[] | null = null
        for (let t = 4; t < e.len; t += 27) {
          const p = e.at(t, 0.6),
            y = height(p.x, p.z)
          put('pole', p.x, y, p.z, p.turn + e.out)
          if (old)
            for (const o of [-0.7, 0, 0.7])
              wires.push(
                old[0] + Math.sin(p.turn + e.out) * o,
                old[1] + 7.85,
                old[2] - Math.cos(p.turn + e.out) * o,
                p.x + Math.sin(p.turn + e.out) * o,
                y + 7.85,
                p.z - Math.cos(p.turn + e.out) * o,
              )
          for (let q = 0; q < 2; q++) {
            const h = e.at(t + range(-9, 9), 3.4)
            if (blocked(h.x, h.z, 0.4))
              wires.push(p.x, y + 7.2, p.z, h.x, height(h.x, h.z) + range(4.2, 6.2), h.z)
          }
          old = [p.x, y, p.z]
        }
      }
      if (b.use === 'city')
        for (let t = 4; t < e.len - 4; t += 3.1) {
          const r = rnd(),
            p = e.at(t, 0.8)
          if (r < 0.055)
            put(
              'bin',
              p.x,
              height(p.x, p.z),
              p.z,
              p.turn,
              1,
              1,
              1,
              pick([
                [0.1, 0.25, 0.15],
                [0.2, 0.2, 0.22],
                [0.15, 0.2, 0.4],
              ]),
            )
          else if (r < 0.1 && k > 0.2) put('planter', p.x, height(p.x, p.z), p.z, p.turn, range(0.8, 1.2))
          else if (r < 0.13 && k > 0.2) put('bench', p.x, height(p.x, p.z), p.z, p.turn + e.out + Math.PI)
          else if (r < 0.24 && line[1] !== 12) {
            const m = 1 + Math.floor(rnd() * 4)
            for (let n = 0; n < m; n++) {
              const s = e.at(t + n * 0.75, -0.95),
                y = terrain(s.x, s.z)
              put('scooter', s.x, y, s.z, s.turn + e.out + range(-0.2, 0.2) + 0.25, 1, 1, 1, pick(cars))
            }
          } else if (r < 0.3 && k > 0.35) put('bollard', p.x, height(p.x, p.z), p.z, 0)
        }
      // Parked cars keep to one side of each street.
      if (side % 2 === 0 && !street && line[0] !== 232 && b.use !== 'square')
        for (let t = 9; t < e.len - 9; t += 5.9)
          if (rnd() < (across || k > 0.2 ? 0.5 : 0.25)) {
            const p = e.at(t + range(-0.3, 0.3), -1.2),
              y = terrain(p.x, p.z)
            if (y > 1.5)
              put(
                rnd() < 0.8 ? 'car' : 'van',
                p.x,
                y,
                p.z,
                p.turn + e.out + (rnd() < 0.85 ? Math.PI / 2 : -Math.PI / 2) + range(-0.03, 0.03),
                1,
                range(0.95, 1.04),
                1,
                pick(cars),
              )
          }
    }
  for (const [u, v] of yards) {
    const p = warp(u, v)
    if (clear(p.x, p.z, 1.6)) {
      const l = lots(p.x, p.z)
      if (l.pad) rnd() < 0.8 ? tree(p.x, p.z, range(0.6, 1.1)) : palm(p.x, p.z)
    }
  }
  for (const b of blocks) {
    const n = b.use === 'park' ? ((b.u1 - b.u0) * (b.v1 - b.v0)) / 62 : b.use === 'parking' ? 5 : 0
    for (let k = 0; k < n; k++) {
      const p = warp(range(b.u0 + 4, b.u1 - 4), range(b.v0 + 4, b.v1 - 4))
      rnd() < 0.75 ? tree(p.x, p.z, range(0.9, 1.5)) : palm(p.x, p.z)
    }
    if (b.use === 'parking')
      for (let v = b.v0 + 7.5; v < b.v1 - 6; v += 8.2)
        for (let u = b.u0 + 6; u < b.u1 - 6; u += 2.7)
          if (rnd() < 0.7) {
            const p = frame(u, v)
            put(
              rnd() < 0.85 ? 'car' : 'van',
              p.x,
              height(p.x, p.z),
              p.z,
              p.turn + (rnd() < 0.5 ? 0 : Math.PI),
              1,
              1,
              1,
              pick(cars),
            )
          }
    if (b.use === 'warehouse')
      for (let k = 0; k < 7; k++) {
        const p = frame(range(b.u0 + 3, b.u1 - 3), (b.v0 + b.v1) / 2 + range(-1.5, 1.5))
        if (clear(p.x, p.z, 1.5))
          put(
            pick(['crates', 'crates', 'van']),
            p.x,
            height(p.x, p.z),
            p.z,
            p.turn + Math.PI / 2,
            1,
            1,
            1,
            pick(cars),
          )
      }
  }
  // Square
  put('fountain', sq.x, height(sq.x, sq.z), sq.z)
  for (let u = square.u0 + 6.5; u < square.u1 - 5; u += 7.1)
    for (let v = square.v0 + 7; v < square.v1 - 5; v += 7.4) {
      const d = Math.min(
        ...spokes.map(([a, b, c, e]) => {
          const t = clamp(((u - a) * (c - a) + (v - b) * (e - b)) / ((c - a) ** 2 + (e - b) ** 2))
          return Math.hypot(u - a - (c - a) * t, v - b - (e - b) * t)
        }),
      )
      const r = Math.hypot(u - sq.x, v - sq.z)
      if (d < 3 || r < 14.5) continue
      if (Math.abs(u - sq.x) > 13 || Math.abs(v - sq.z) > 26) {
        rnd() < 0.86 ? tree(u, v, range(1.05, 1.45)) : palm(u, v, 1.2)
        put('grate', u, height(u, v), v, 0, 1.4)
      } else if (rnd() < 0.75)
        put('parasol', u + range(-1, 1), height(u, v), v + range(-1, 1), rnd() * 6, 1, 1, 1, pick(cloth))
      if (rnd() < 0.4) put('bench', u + 2.4, height(u, v), v + 2.6, pick([0, Math.PI / 2, Math.PI]))
    }
  for (const [a, b] of [
    [-14, -14],
    [14, -14],
    [-14, 14],
    [14, 14],
    [-22, 0],
    [22, 0],
    [0, -36],
    [0, 36],
  ])
    lamp(sq.x + a, sq.z + b, Math.atan2(-a, b))
  // Market stalls along both kerbs, middle left open
  for (let x = -170; x < -53; x += 3.7) {
    if (x > -121 && x < -103) continue
    for (const s of [-1, 1])
      if (rnd() < 0.9) {
        const z = 120 + s * 4.3
        put(
          'stall',
          x,
          terrain(x, z),
          z,
          s > 0 ? 0 : Math.PI,
          range(0.92, 1.05),
          range(0.92, 1.1),
          1,
          pick(cloth),
        )
      }
  }
  for (let x = -172; x < -50; x += 15)
    for (const z of [115.2, 124.8]) if (x < -121 || x > -103) lamps.push([x, z, 0.5])
  // Promenade and quays
  for (let x = -224; x < 160; x += 8.5) {
    palm(x, 241, range(1, 1.35))
    if (Math.round(x) % 3) put('bench', x + 4, QUAY + KERB, 247.3, Math.PI)
    put('bollard', x + 2, QUAY + KERB, 249.4, 0, 1.3)
    if ((x + 224) % 25.5 < 8) lamp(x + 6, 248.4, 0)
  }
  for (let z = 258; z < 450; z += 9) {
    put('bollard', -230.7, QUAY + KERB, z, 0, 1.3)
    if (z < 348) {
      palm(-241, z + 3, range(0.9, 1.2))
      if (z % 27 < 9) lamp(-231.5, z + 4, -Math.PI / 2)
    }
  }
  for (let z = 462; z < 580; z += 14) {
    put('post', -239.6, QUAY + KERB, z)
    put('post', -232.4, QUAY + KERB, z + 7)
    lamps.push([-236, z, 0.45])
  }
  for (let z = 456; z < 584; z += 6.4) for (const x of [-239.4, -232.6]) put('pile', x, QUAY - 0.1, z)
  for (const x of [-251, -246]) for (const z of [574.6, 581.4]) put('pile', x, QUAY - 0.1, z)
  const hulls: [number, number, number][] = [
    [0.85, 0.85, 0.82],
    [0.12, 0.3, 0.42],
    [0.6, 0.14, 0.1],
    [0.16, 0.42, 0.36],
    [0.8, 0.62, 0.2],
    [0.75, 0.78, 0.8],
  ]
  for (let z = 264; z < 445; z += 7.5)
    if (rnd() < 0.72 && (z < 372 || z > 412))
      put(
        'boat',
        -226 + range(0, 0.7),
        -0.3,
        z,
        Math.PI / 2 + range(-0.08, 0.08),
        range(0.75, 1.1),
        1,
        range(0.8, 1.05),
        pick(hulls),
      )
  for (let z = 466; z < 572; z += 11)
    for (const s of [-1, 1])
      if (rnd() < 0.6)
        put(
          'boat',
          -236 + s * 6.2,
          -0.3,
          z,
          range(-0.1, 0.1),
          range(0.7, 0.95),
          1,
          range(0.7, 0.95),
          pick(hulls),
        )
  for (let x = -205; x < 60; x += 9)
    if (rnd() < 0.55)
      put(
        'boat',
        x,
        -0.3,
        254.6 + range(0, 1),
        range(-0.06, 0.06) + (rnd() < 0.5 ? 0 : Math.PI),
        range(0.8, 1.2),
        1,
        range(0.8, 1.1),
        pick(hulls),
      )
  for (const [x, z, a] of [
    [-284, 412, 0.3],
    [-305, 402, 0.1],
    [-243, 424, -0.2],
    [-278, 441, 1.4],
    [-304, 386, 1.5],
    [-312, 418, 0.05],
    [-257, 436, 0.4],
    [-262, 361, 1.62],
    [-279, 416, 0.25],
  ]) {
    put('boat', x, QUAY + KERB + 0.62, z, a, 0.95, 1, 0.95, pick(hulls))
    put('cradle', x, QUAY + KERB, z, a)
  }
  for (const [x, z] of [
    [-283, 396],
    [-281, 388],
    [-253.2, 383],
    [-253.2, 402],
    [-306, 425],
    [-268, 446],
    [-273, 405],
    [-290, 440],
    [-318, 374],
  ])
    put('crates', x, QUAY + KERB, z, rnd() * 3)
  for (const [x, z, a, k] of [
    [-314, 396, 0, 0],
    [-317, 396, 0.02, 1],
    [-292, 446, 1.57, 2],
  ])
    put('container', x, QUAY + KERB, z, a, 1, 1, 1, hulls[k + 1])
  for (const [x, z] of [
    [-275, 380],
    [-275.4, 382],
    [-274.2, 383.2],
    [-300, 440],
    [-301.2, 441],
    [-250, 446],
  ])
    put('drum', x, QUAY + KERB, z, 0, 0.6, 0.75, 0.6, [0.12, 0.2, 0.3])
  // Beach
  for (let k = 0; k < 900; k++) {
    const x = range(-640, -355),
      z = range(60, 480),
      d = coast(x, z),
      q = beach(x, z)
    if (q < 0.6 || d < 14 || d > 60 || lots(x, z).pad || lots(x, z).road) continue
    if (d < 34) {
      if (k % 3 === 0) put('parasol', x, terrain(x, z), z, 0, 1, 1, 1, pick(cloth))
    } else if (k % 3) palm(x, z)
  }
  // Container terminal
  const cranes: [number, number][] = [
    [183, 283],
    [183, 329],
    [183, 375],
    [183, 421],
  ]
  const paint: [number, number, number][] = [
    [0.42, 0.1, 0.06],
    [0.08, 0.2, 0.36],
    [0.1, 0.32, 0.24],
    [0.62, 0.3, 0.06],
    [0.55, 0.55, 0.53],
    [0.32, 0.08, 0.1],
    [0.12, 0.34, 0.42],
    [0.5, 0.42, 0.12],
    [0.24, 0.26, 0.28],
  ]
  for (let x = 213; x < 415; x += 21.5)
    for (let z = 270; z < 446; z += 13.1) {
      if ((z > 350 && z < 362) || rnd() < 0.1) continue
      for (let n = 0; n < 4; n++) {
        const tall = Math.floor(range(0.6, 5.2) * (0.6 + 0.4 * Math.sin(x * 0.05 + z * 0.03)))
        for (let k = 0; k < tall; k++)
          put(
            'container',
            x + 6.1 + range(-0.06, 0.06),
            QUAY + KERB + k * 2.6,
            z + n * 2.56 + range(-0.05, 0.05),
            Math.PI / 2,
            1,
            1,
            1,
            pick(paint),
          )
      }
    }
  for (const [x, z] of [
    [196, 250],
    [196, 350],
    [196, 465],
    [320, 250],
    [320, 465],
    [430, 250],
    [430, 355],
    [434, 465],
  ]) {
    put('mast', x, QUAY + KERB, z)
    for (let a = 0; a < 5; a++) lamps.push([x + Math.cos(a * 1.257) * 16, z + Math.sin(a * 1.257) * 16, 1.5])
  }
  for (let k = 0; k < 16; k++)
    put(
      k % 3 ? 'van' : 'car',
      470 - (k % 8) * 3,
      QUAY + KERB,
      292 + Math.floor(k / 8) * 11,
      0,
      1,
      1,
      1,
      pick(cars),
    )
  // Base: fence, towers, parked vehicles
  const e4 = [0, 1, 2, 3].map((s) => edge(base, s))
  e4.forEach((e, s) => {
    for (let t = 1.7; t < e.len - 1; t += 3) {
      if (s === 1 && Math.abs(t - e.len / 2) < 5) continue
      const p = e.at(t, 3.4)
      put('fence', p.x, height(p.x, p.z), p.z, p.turn + e.out)
    }
  })
  for (const [x, z] of [
    [-68, -46],
    [66, -46],
    [-68, 45],
    [66, 45],
  ]) {
    const p = local(x, z)
    put('tower', p.x, height(p.x, p.z), p.z, bc.turn)
    lamps.push([p.x, p.z, 1.6])
  }
  for (let k = 0; k < 11; k++) {
    const p = local(-18 + k * 4.2, 30)
    put(k % 3 ? 'van' : 'car', p.x, height(p.x, p.z), p.z, bc.turn, 1, 1.08, 1, [0.2, 0.22, 0.15])
  }
  for (let k = 0; k < 14; k++) {
    const p = local(range(-64, 60), range(8, 42))
    if (clear(p.x, p.z, 3) && k % 2) palm(p.x, p.z)
  }
  {
    const p = local(4, 44)
    put('flagpole', p.x, height(p.x, p.z), p.z, bc.turn)
  }

  // ---- the wild rim: villas, trees and rocks where the grid stops ----
  for (let k = 0; k < 5200; k++) {
    const x = range(-790, 790),
      z = range(-540, 520),
      d = coast(x, z),
      b = beach(x, z)
    if (d < 0.5 || slabs(x, z)) continue
    const l = lots(x, z)
    if (l.pad || l.road) continue
    const y = terrain(x, z)
    if (d < 6 && b < 0.3) {
      const s = range(0.7, 2.4)
      put(
        'rock',
        x,
        y - 0.3,
        z,
        rnd() * 6,
        s,
        s * range(0.5, 0.9),
        s * range(0.7, 1.2),
        [1, 1, 1].map(() => range(0.75, 1.05)),
      )
    } else if (d > 16 + 34 * b && k % 7 === 0 && Math.abs(x) < 720) {
      let fits = true
      for (let a = 0; a < 12 && fits; a++) {
        const px = x + Math.cos(a / 1.91) * 9.5,
          pz = z + Math.sin(a / 1.91) * 9.5,
          q = lots(px, pz)
        fits = !q.pad && !q.road && !blocked(px, pz, 1) && coast(px, pz) > 9
      }
      if (fits && !blocked(x, z, 1)) {
        const heading = rnd() * TAU,
          floors = pick([1, 2, 2, 3]),
          p = pick(paints)
        const v = register({
          x,
          y: terrain(x, z) + 0.2,
          z,
          heading,
          w: range(9, 13),
          h: floors * 3.2 + 0.3,
          d: range(8, 11),
          pitch: rnd() < 0.6 ? 2.4 : 0,
          colour: p,
          seed: rnd(),
          style: Style.plaster,
          floors,
          flags: 6,
          bay: 3,
          ground: 3.2,
          target: -1,
        })
        dress(v, bodies.length - 1)
      }
    } else if (d > 7 + 30 * b && clear(x, z, 2)) rnd() < 0.7 ? tree(x, z, range(0.6, 1.3)) : palm(x, z)
  }
  for (let i = 1; i < breakwater.length; i++) {
    const [ax, az] = breakwater[i - 1],
      [bx, bz] = breakwater[i],
      len = Math.hypot(bx - ax, bz - az),
      nx = -(bz - az) / len,
      nz = (bx - ax) / len
    for (let t = 0; t < len; t += 0.72) {
      const o = (rnd() + rnd() - 1) * 7.5,
        x = lerp(ax, bx, t / len) + nx * o,
        z = lerp(az, bz, t / len) + nz * o
      if (z < 472 && x > 165 && x < 482) continue
      const s = range(1, 1.9)
      put(
        'rock',
        x,
        lerp(2.4, -1.4, Math.abs(o) / 7.5) + range(-0.3, 0.3),
        z,
        rnd() * 6,
        s,
        s * range(0.7, 1),
        s,
        [1.15, 1.13, 1.08],
      )
    }
  }
  {
    const [x, z] = breakwater[breakwater.length - 1]
    put('beacon', x, 2.4, z)
    lamps.push([x, z, 0.6])
  }

  const at = (x: number, z: number) => ({ x, y: height(x, z), z })
  const w = bodies[workshop],
    sh = bodies[targets[1].body]
  return {
    bodies,
    patches,
    props,
    lamps,
    wires,
    targets,
    cranes,
    fuel,
    height,
    blocked,
    above,
    lots,
    slabs,
    walks: foot.done((x, z) => !blocked(x, z, 0.35) && height(x, z) > 1),
    roads: drive.done((x, z) => !blocked(x, z, 1.2) && height(x, z) > 1),
    places: {
      square: at(sq.x, sq.z + 13),
      market: at(-140, 120),
      workshop: at(w.x + 11, w.z),
      safehouse: at(
        sh.x + Math.sin(sh.heading) * (sh.d / 2 + 1.6),
        sh.z - Math.cos(sh.heading) * (sh.d / 2 + 1.6),
      ),
      pier: at(-236, 560),
      terminal: at(200, 352),
      base: at(local(0, 12).x, local(0, 12).z),
    },
  }
}
export type Plan = ReturnType<typeof makePlan>
