/** Everything screwed to the shell: doors, frames, glass, rails, lamps, cable trays, and the things you came for. */
import * as T from 'three'
import { clamp, random } from '../util'
import { bay, type Aperture, type Plan } from './layout'
import type { Navigation } from './navigation'
import { fixture } from './surfaces'

type RGB = [number, number, number]
/** Boxes and tubes with a colour, a roughness and a metalness each, merged into one mesh. */
class Metalwork {
  p: number[] = []
  n: number[] = []
  c: number[] = []
  k: number[] = []
  i: number[] = []
  private m = new T.Matrix4()
  private v = new T.Vector3()
  private tone = new T.Color()
  add(g: T.BufferGeometry, m: T.Matrix4, colour: T.ColorRepresentation, rough = 0.6, metal = 0, glow = 0) {
    const at = this.p.length / 3
    const pos = g.getAttribute('position')
    const nor = g.getAttribute('normal')
    const flat = new T.Matrix3().getNormalMatrix(m)
    this.tone.set(colour)
    for (let i = 0; i < pos.count; i++) {
      this.v.fromBufferAttribute(pos, i).applyMatrix4(m)
      this.p.push(this.v.x, this.v.y, this.v.z)
      this.v.fromBufferAttribute(nor, i).applyMatrix3(flat).normalize()
      this.n.push(this.v.x, this.v.y, this.v.z)
      this.c.push(this.tone.r, this.tone.g, this.tone.b)
      this.k.push(rough, metal, glow)
    }
    const index = g.getIndex()
    if (index) for (let i = 0; i < index.count; i++) this.i.push(at + index.getX(i))
    else for (let i = 0; i < pos.count; i++) this.i.push(at + i)
    g.dispose()
  }
  /** Centre, size, and a turn about the vertical axis. Edges are cut so they catch light. */
  box(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    colour: T.ColorRepresentation,
    rough = 0.6,
    metal = 0,
    yaw = 0,
    glow = 0,
  ) {
    this.add(bevelled(w, h, d), this.m.makeRotationY(yaw).setPosition(x, y, z), colour, rough, metal, glow)
  }
  tube(a: T.Vector3, b: T.Vector3, r: number, colour: T.ColorRepresentation, rough = 0.5, metal = 0.6) {
    const long = a.distanceTo(b)
    const turn = new T.Quaternion().setFromUnitVectors(new T.Vector3(0, 1, 0), b.clone().sub(a).normalize())
    this.m.compose(a.clone().lerp(b, 0.5), turn, new T.Vector3(1, 1, 1))
    this.add(new T.CylinderGeometry(r, r, long, 8, 1), this.m, colour, rough, metal)
  }
  mesh(material: T.Material) {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(this.p, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(this.n, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(this.c, 3))
    g.setAttribute('kind', new T.Float32BufferAttribute(this.k, 3))
    g.setIndex(this.i)
    const mesh = new T.Mesh(g, material)
    mesh.castShadow = mesh.receiveShadow = true
    return mesh
  }
}
/** A box with chamfered edges, 44 triangles. */
function bevelled(w: number, h: number, d: number) {
  const b = Math.min(0.012, w * 0.22, h * 0.22, d * 0.22)
  const half = [w / 2, h / 2, d / 2]
  const p: number[] = []
  const n: number[] = []
  const quad = (q: number[][], nx: number, ny: number, nz: number) => {
    const [a, c, e] = q
    const ux = c[0] - a[0],
      uy = c[1] - a[1],
      uz = c[2] - a[2]
    const vx = e[0] - a[0],
      vy = e[1] - a[1],
      vz = e[2] - a[2]
    const out = (uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz > 0
    const l = Math.hypot(nx, ny, nz)
    const list = q.length === 4 ? (out ? [0, 1, 2, 0, 2, 3] : [0, 2, 1, 0, 3, 2]) : out ? [0, 1, 2] : [0, 2, 1]
    for (const i of list) (p.push(...q[i]), n.push(nx / l, ny / l, nz / l))
  }
  const at = (axis: number, s: number, u: number, v: number) => {
    const out = [0, 0, 0]
    out[axis] = s * half[axis]
    out[(axis + 1) % 3] = u * (half[(axis + 1) % 3] - b)
    out[(axis + 2) % 3] = v * (half[(axis + 2) % 3] - b)
    return out
  }
  const dir = (axis: number, s: number, other = -1, t = 0) => {
    const out = [0, 0, 0]
    out[axis] = s
    if (other >= 0) out[other] = t
    return out as RGB
  }
  for (let a = 0; a < 3; a++)
    for (const s of [-1, 1]) {
      quad([at(a, s, -1, -1), at(a, s, 1, -1), at(a, s, 1, 1), at(a, s, -1, 1)], ...dir(a, s))
      for (const t of [-1, 1]) {
        // The edge shared with the next axis round.
        const o = (a + 1) % 3
        quad([at(a, s, t, -1), at(a, s, t, 1), at(o, t, 1, s), at(o, t, -1, s)], ...dir(a, s, o, t))
      }
    }
  for (const x of [-1, 1])
    for (const y of [-1, 1])
      for (const z of [-1, 1]) quad([at(0, x, y, z), at(1, y, z, x), at(2, z, x, y)], x, y, z)
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(n, 3))
  return g
}

const ease = (t: number) => t * t * (3 - 2 * t)

export function makeFittings(plan: Plan, nav: Navigation) {
  const { raid, size } = plan
  const root = new T.Group()
  root.name = 'fittings'
  const rand = random(raid.seed + 77)
  const wood = raid.id === 'refuge' || raid.id === 'estate'
  const conservatory = raid.id === 'glass'
  const industrial = ['cold', 'pumps', 'dock', 'rail', 'pier', 'ridge'].includes(raid.id)
  const accent = new T.Color(raid.accent)
  const trim = wood ? '#54402e' : conservatory ? '#dfe3dc' : industrial ? '#4a4f51' : '#8d9494'
  const [trimRough, trimMetal] = wood ? [0.62, 0] : conservatory ? [0.45, 0.15] : [0.52, 0.45]
  const metal = new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 1 })
  metal.onBeforeCompile = (s) => {
    s.vertexShader =
      'attribute vec3 kind;varying vec3 vKind;varying vec3 vSpot;\n' +
      s.vertexShader.replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvKind=kind;vSpot=(modelMatrix*vec4(position,1.)).xyz;',
      )
    s.fragmentShader =
      `varying vec3 vKind;varying vec3 vSpot;
float fh(vec3 p){return fract(sin(dot(floor(p),vec3(17.1,31.7,59.3)))*43758.5453);}
float fn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(mix(fh(i),fh(i+vec3(1,0,0)),f.x),mix(fh(i+vec3(0,1,0)),fh(i+vec3(1,1,0)),f.x),f.y),mix(mix(fh(i+vec3(0,0,1)),fh(i+vec3(1,0,1)),f.x),mix(fh(i+vec3(0,1,1)),fh(i+vec3(1,1,1)),f.x),f.y),f.z);}
` +
      s.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
 float scuff=fn(vSpot*3.1)*.55+fn(vSpot*11.)*.3+fn(vSpot*41.)*.15;
 float low=1.-smoothstep(.0,.55,vSpot.y+scuff*.3);
 diffuseColor.rgb*=(.70+.55*scuff)*(1.-.35*low);`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          'float roughnessFactor=clamp(vKind.x+(scuff-.5)*.35,.12,1.);',
        )
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vKind.y;')
        .replace(
          '#include <emissivemap_fragment>',
          'totalEmissiveRadiance+=vColor.rgb*vKind.z;if(vKind.z>.01)diffuseColor.rgb*=.1;',
        )
  }
  metal.customProgramCacheKey = () => 'raid-metalwork'

  // ---- one mesh for all fixed work
  const fixed = new Metalwork()
  const frame = (a: Aperture, depth = 0.34, face = 0.09) => {
    const yaw = a.across ? 0 : Math.PI / 2
    const along = (o: number): [number, number] => (a.across ? [a.x + o, a.z] : [a.x, a.z + o])
    const tall = a.height
    for (const s of [-1, 1]) {
      const [x, z] = along(s * (a.width / 2 - face / 2 + 0.012))
      fixed.box(x, a.base + tall / 2, z, face, tall, depth, trim, trimRough, trimMetal, yaw)
    }
    fixed.box(a.x, a.base + tall - face / 2 + 0.012, a.z, a.width, face, depth, trim, trimRough, trimMetal, yaw)
    return { yaw, along, tall, face }
  }
  for (const a of plan.apertures) {
    const { yaw, along, tall, face } = frame(a)
    if (a.kind === 'window') {
      fixed.box(a.x, a.base - 0.012, a.z, a.width + 0.18, 0.055, 0.46, trim, trimRough, trimMetal, yaw)
      const columns = conservatory ? 6 : wood ? 4 : industrial ? 4 : 3
      const rows = conservatory ? 4 : industrial ? 3 : 2
      const bar = conservatory ? 0.055 : industrial ? 0.034 : 0.05
      for (let i = 1; i < columns; i++) {
        const [x, z] = along((i / columns - 0.5) * a.width)
        fixed.box(x, a.base + tall / 2, z, bar, tall - face, 0.075, trim, trimRough, trimMetal, yaw)
      }
      for (let i = 1; i < rows; i++)
        fixed.box(
          a.x,
          a.base + (tall * i) / rows,
          a.z,
          a.width - face,
          bar,
          0.066,
          trim,
          trimRough,
          trimMetal,
          yaw,
        )
    }
    if (a.kind === 'gate') {
      // Yellow and black guards where vehicles pass, and a track for the raised door.
      for (const s of [-1, 1]) {
        const [x, z] = along(s * (a.width / 2 - 0.2))
        for (let i = 0; i < 5; i++)
          fixed.box(x, 0.13 + i * 0.2, z, 0.13, 0.2, 0.42, i % 2 ? '#1c1c1b' : '#b98a25', 0.7, 0.1, yaw)
      }
      fixed.box(a.x, a.base + tall - 0.2, a.z, a.width - 0.14, 0.27, 0.4, '#6a6f70', 0.5, 0.6, yaw)
    }
    if (a.kind === 'door' || a.kind === 'shutter') {
      // Threshold plate, so floors of two materials never meet on a bare line.
      fixed.box(a.x, 0.006, a.z, a.width, 0.016, 0.3, '#7b7d7c', 0.42, 0.8, yaw)
      const lit = a.kind === 'shutter'
      const side = plan.byCell.get(a.from)?.inside ? 1 : -1
      const [x, z] = a.across
        ? [a.x + a.width / 2 + 0.22, a.z - side * 0.15]
        : [a.x - side * 0.15, a.z + a.width / 2 + 0.22]
      fixed.box(x, 1.18, z, 0.095, 0.15, 0.045, '#2b2e2f', 0.5, 0.2, yaw)
      fixed.box(x, 1.215, z, 0.05, 0.012, 0.052, lit ? '#ff3514' : '#35e07c', 0.5, 0, yaw, lit ? 3 : 1.3)
    }
  }
  // Rails along the water: posts, two bars and a kickboard.
  for (const b of plan.shell) {
    if (b.finish !== 'rail') continue
    const across = b.w > b.d
    const long = across ? b.w : b.d
    const at = (o: number, y: number) => new T.Vector3(b.x + (across ? o : 0), y, b.z + (across ? 0 : o))
    for (let o = -long / 2; o <= long / 2 + 0.01; o += long / 5) {
      const p = at(clamp(o, -long / 2 + 0.03, long / 2 - 0.03), 0)
      fixed.box(p.x, 0.55, p.z, 0.055, 1.1, 0.055, '#7e8483', 0.45, 0.8)
      fixed.box(p.x, 0.012, p.z, 0.16, 0.024, 0.16, '#5e6362', 0.55, 0.7)
    }
    for (const y of [0.56, 1.09]) fixed.tube(at(-long / 2, y), at(long / 2, y), 0.027, '#8a908e', 0.38, 0.85)
    const c = at(0, 0.1)
    fixed.box(c.x, 0.1, c.z, across ? long : 0.02, 0.12, across ? 0.02 : long, '#b08a2e', 0.65, 0.2)
  }
  // Skirtings, beams, trays and pipework follow each indoor room.
  const doorway = (x: number, z: number, across: boolean) =>
    plan.apertures.find(
      (a) => a.kind !== 'window' && a.across === across && Math.abs(a.x - x) < 0.1 && Math.abs(a.z - z) < 0.1,
    )
  for (const r of plan.cells) {
    if (!r.inside) continue
    for (const [u, v] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const across = u === 0
      const next = plan.byCell.get(String.fromCharCode(r.at.charCodeAt(0) + u) + (Number(r.at[1]) + v))
      if (next?.code === r.code) continue
      const open = doorway(r.x + u * 4, r.z + v * 4, across)
      const inset = 0.13 + 0.011
      const x = r.x + u * (4 - inset)
      const z = r.z + v * (4 - inset)
      const spans = open
        ? [-1, 1].map((s) => ({ o: (s * (bay / 2 + open.width / 2)) / 2, l: bay / 2 - open.width / 2 }))
        : [{ o: 0, l: bay - 0.27 }]
      const tall = wood ? 0.17 : 0.1
      for (const { o, l } of spans)
        fixed.box(
          x + (across ? o : 0),
          tall / 2,
          z + (across ? 0 : o),
          across ? l : 0.022,
          tall,
          across ? 0.022 : l,
          wood ? '#4b3827' : industrial ? '#31363a' : '#6e7474',
          0.55,
          0.05,
        )
      if (wood || conservatory)
        fixed.box(
          x,
          size - 0.07,
          z,
          across ? bay - 0.27 : 0.07,
          0.14,
          across ? 0.07 : bay - 0.27,
          trim,
          trimRough,
          trimMetal,
        )
    }
    const turn = rand() < 0.5
    if (industrial || conservatory) {
      for (const o of [-2.7, 0, 2.7]) {
        // Rolled steel section: two flanges and a web.
        const [x, z] = [r.x + (turn ? 0 : o), r.z + (turn ? o : 0)]
        const [w, d] = turn ? [bay, 0.17] : [0.17, bay]
        const paint = conservatory ? '#d7ddd4' : '#59605f'
        fixed.box(x, size - 0.02, z, w, 0.025, d, paint, 0.6, 0.4)
        fixed.box(x, size - 0.27, z, w, 0.025, d, paint, 0.6, 0.4)
        fixed.box(x, size - 0.145, z, turn ? bay : 0.018, 0.23, turn ? 0.018 : bay, paint, 0.6, 0.4)
      }
      const y = size - 0.42
      const o = rand() < 0.5 ? -3.4 : 3.4
      for (let i = 0; i < 3; i++) {
        const a = new T.Vector3(r.x - 4, y - i * 0.02, r.z + o + i * 0.13)
        const b = a.clone().setX(r.x + 4)
        if (!turn) (a.set(r.x + o + i * 0.13, y - i * 0.02, r.z - 4), b.copy(a).setZ(r.z + 4))
        fixed.tube(a, b, [0.055, 0.032, 0.02][i], ['#8d9393', '#8b4a2d', '#33383a'][i], 0.5, 0.5)
      }
    } else if (wood) {
      for (const o of [-3, -1, 1, 3])
        fixed.box(
          r.x + (turn ? 0 : o),
          size - 0.1,
          r.z + (turn ? o : 0),
          turn ? bay : 0.19,
          0.2,
          turn ? 0.19 : bay,
          '#47331f',
          0.75,
          0,
        )
    } else {
      // Suspended ceiling grid.
      for (let o = -3.6; o <= 3.61; o += 1.2) {
        fixed.box(r.x + o, size - 0.012, r.z, 0.03, 0.024, bay, '#b9bfbd', 0.6, 0.2)
        fixed.box(r.x, size - 0.012, r.z + o, bay, 0.024, 0.03, '#b9bfbd', 0.6, 0.2)
      }
      fixed.box(r.x + 2.4, size - 0.035, r.z + (turn ? 2.4 : -2.4), 0.62, 0.05, 0.62, '#cbd0ce', 0.5, 0.2)
    }
  }
  // ---- lamps
  const lamps: { x: number; y: number; z: number; rgb: RGB; power: number; inside: boolean }[] = []
  const tubes = new Metalwork()
  for (const r of plan.cells) {
    const l = fixture(r, plan)
    if (!l.power) continue
    lamps.push({ ...l, inside: r.inside })
    const tint = new T.Color(...l.rgb)
    const bright = l.glow === 'emergency' ? 3 : r.inside ? 7.5 : 16
    if (r.inside) {
      const hung = size > 4.4
      const round = l.glow === 'warm' && l.size < 1
      if (round) {
        tubes.add(
          new T.SphereGeometry(0.17, 20, 12),
          new T.Matrix4().makeTranslation(l.x, l.y - 0.1, l.z),
          tint,
          0.5,
          0,
          bright,
        )
        fixed.tube(
          new T.Vector3(l.x, l.y + 0.05, l.z),
          new T.Vector3(l.x, size, l.z),
          0.012,
          '#24221f',
          0.5,
          0.6,
        )
        fixed.add(
          new T.CylinderGeometry(0.1, 0.34, 0.2, 24, 1, true),
          new T.Matrix4().makeTranslation(l.x, l.y + 0.06, l.z),
          wood ? '#c0a577' : '#4c5a50',
          0.5,
          0.35,
        )
      } else {
        tubes.box(l.x, l.y - 0.02, l.z, l.size - 0.06, 0.03, 0.045, tint, 0.5, 0, 0, bright)
        tubes.box(l.x, l.y - 0.02, l.z + 0.12, l.size - 0.06, 0.03, 0.045, tint, 0.5, 0, 0, bright)
        fixed.box(l.x, l.y + 0.045, l.z + 0.06, l.size + 0.05, 0.06, 0.34, '#d4d8d6', 0.45, 0.2)
        if (hung)
          for (const s of [-1, 1])
            fixed.tube(
              new T.Vector3(l.x + s * l.size * 0.4, l.y + 0.06, l.z + 0.06),
              new T.Vector3(l.x + s * l.size * 0.4, size, l.z + 0.06),
              0.006,
              '#2d3030',
              0.5,
              0.6,
            )
      }
    } else {
      fixed.tube(
        new T.Vector3(l.x + 0.62, 0, l.z),
        new T.Vector3(l.x + 0.62, l.y + 0.1, l.z),
        0.062,
        '#4a5151',
        0.5,
        0.6,
      )
      fixed.tube(
        new T.Vector3(l.x + 0.62, l.y + 0.08, l.z),
        new T.Vector3(l.x, l.y + 0.12, l.z),
        0.036,
        '#4a5151',
        0.5,
        0.6,
      )
      fixed.box(l.x + 0.62, 0.2, l.z, 0.24, 0.4, 0.24, '#3b4141', 0.6, 0.5)
      fixed.box(l.x - 0.1, l.y + 0.08, l.z, 0.62, 0.1, 0.26, '#3b4141', 0.5, 0.5)
      tubes.box(l.x - 0.13, l.y + 0.02, l.z, 0.46, 0.024, 0.19, tint, 0.5, 0, 0, bright)
    }
  }
  const work = fixed.mesh(metal)
  work.name = 'metalwork'
  const glowing = tubes.mesh(metal)
  glowing.name = 'lamps'
  glowing.castShadow = false
  root.add(work, glowing)

  // ---- doors
  const doors = plan.doors.map((d) => {
    const pivot = new T.Group()
    const leaf = new Metalwork()
    const wide = d.width - 0.17
    const tall = d.height - 0.09
    const shutter = d.kind === 'shutter'
    if (shutter) {
      const n = Math.round(tall / 0.12)
      for (let i = 0; i < n; i++)
        leaf.box(
          0,
          ((i + 0.5) / n) * tall,
          0,
          wide,
          tall / n - 0.006,
          0.042 + (i % 2) * 0.012,
          '#7c8485',
          0.44,
          0.72,
        )
      leaf.box(0, 0.05, 0, wide, 0.1, 0.09, '#b98a25', 0.6, 0.2)
      pivot.position.set(d.x, 0, d.z)
    } else {
      const paint = wood
        ? '#5d432c'
        : conservatory
          ? '#cfd6cc'
          : '#' + accent.clone().lerp(new T.Color('#5a6466'), 0.62).getHexString()
      const [r, m] = wood ? [0.58, 0] : [0.5, 0.25]
      leaf.box(wide / 2, tall / 2, 0, wide, tall, 0.052, paint, r, m)
      if (wood || conservatory)
        // Four raised panels a side
        for (const s of [-1, 1])
          for (const [y, h] of [
            [0.27, 0.4],
            [0.73, 0.42],
          ])
            for (const x of [0.29, 0.71])
              leaf.box(x * wide, y * tall, s * 0.028, wide * 0.34, h * tall * 0.94, 0.02, paint, r - 0.06, m)
      else
        for (const s of [-1, 1]) {
          leaf.box(wide / 2, 0.13, s * 0.028, wide - 0.06, 0.22, 0.006, '#8c9191', 0.34, 0.9)
          leaf.box(wide * 0.79, 1.62, s * 0.028, 0.2, 0.66, 0.012, '#0d1214', 0.09, 0.2)
          leaf.box(wide * 0.79, 1.62, s * 0.026, 0.25, 0.71, 0.01, '#5e6566', 0.4, 0.8)
        }
      for (const s of [-1, 1]) {
        leaf.box(wide - 0.085, 1.02, s * 0.031, 0.05, 0.22, 0.012, '#a5a9a6', 0.3, 0.95)
        leaf.box(wide - 0.13, 1.04, s * 0.075, 0.13, 0.022, 0.022, '#b5b8b4', 0.25, 0.95)
        leaf.box(wide - 0.085, 1.04, s * 0.055, 0.022, 0.022, 0.05, '#b5b8b4', 0.25, 0.95)
      }
      for (const y of [0.25, 1.1, 2.0]) leaf.box(0.012, y, 0, 0.026, 0.11, 0.075, '#8f9391', 0.4, 0.9)
      pivot.position.set(d.x - (d.across ? wide / 2 : 0), 0, d.z - (d.across ? 0 : wide / 2))
      pivot.rotation.y = d.across ? 0 : -Math.PI / 2
    }
    if (shutter && !d.across) pivot.rotation.y = Math.PI / 2
    const mesh = leaf.mesh(metal)
    mesh.name = 'door'
    pivot.add(mesh)
    root.add(pivot)
    return { pivot, mesh, shutter, base: pivot.rotation.y, tall, way: rand() < 0.5 ? 1 : -1, was: -1 }
  })

  // ---- glass, one pane each so that a round can take it out
  const glass = new T.MeshStandardMaterial({
    color: '#90a6a2',
    roughness: 0.06,
    metalness: 0,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    side: T.DoubleSide,
  })
  glass.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <opaque_fragment>',
      `float rim=pow(1.-abs(dot(normal,normalize(vViewPosition))),4.);
 diffuseColor.a=clamp(.07+rim*.62+dot(outgoingLight,vec3(.33))*.16,0.,.86);
#include <opaque_fragment>`,
    )
  }
  glass.customProgramCacheKey = () => 'raid-pane'
  const panes = plan.shell
    .filter((b) => b.finish === 'glass')
    .map((block) => {
      const mesh = new T.Mesh(new T.PlaneGeometry(Math.max(block.w, block.d) - 0.1, block.h - 0.08), glass)
      mesh.position.set(block.x, block.y + block.h / 2, block.z)
      if (block.d > block.w) mesh.rotation.y = Math.PI / 2
      mesh.renderOrder = 6
      root.add(mesh)
      return { block, mesh }
    })

  // ---- what you came for
  const items = plan.items.map((item) => {
    if (item.person) return null
    const { x, z, w, h, d } = item.box
    const k = new Metalwork()
    const extra = item.kind === 'extra'
    if (item.box.finish === 'terminal') {
      k.box(0, h * 0.39, 0, w, h * 0.78, d, '#434b4d', 0.5, 0.45)
      k.box(0, h * 0.8, d * 0.1, w * 0.98, 0.05, d * 0.94, '#2a3032', 0.45, 0.4)
      for (let i = 0; i < 4; i++)
        k.box(-w * 0.33 + i * w * 0.22, h * 0.3, d / 2 + 0.004, w * 0.17, h * 0.34, 0.012, '#565f61', 0.45, 0.5)
      // Screen, key row and a big red cut-off
      k.box(0, h * 0.96, -d * 0.12, w * 0.8, h * 0.29, 0.06, '#181c1d', 0.4, 0.3)
      for (let i = 0; i < 9; i++)
        k.box(-w * 0.3 + i * 0.055, h * 0.83, d * 0.27, 0.04, 0.02, 0.09, '#c9cdca', 0.6, 0)
      k.add(
        new T.CylinderGeometry(0.035, 0.04, 0.04, 16),
        new T.Matrix4().makeTranslation(w * 0.36, h * 0.84, d * 0.25),
        '#c32818',
        0.35,
        0,
      )
    } else {
      for (const a of [-1, 1])
        for (const b of [-1, 1])
          k.box(a * (w / 2 - 0.05), h * 0.46, b * (d / 2 - 0.05), 0.05, h * 0.92, 0.05, '#3a3f40', 0.5, 0.6)
      k.box(0, h * 0.95, 0, w, 0.045, d, wood ? '#6a4b2f' : '#8c8f8a', 0.55, wood ? 0 : 0.15)
      k.box(-w * 0.31, h * 0.4, 0, w * 0.32, h * 0.5, d * 0.86, '#50575a', 0.5, 0.5)
      for (let i = 0; i < 5; i++)
        k.box(
          -w * 0.3,
          h * 0.985 + i * 0.012,
          0.02,
          0.23,
          0.01,
          0.31,
          ['#e8e2d2', '#dcd6c4', '#efe9da'][i % 3],
          0.9,
          0,
          (i - 2) * 0.07,
        )
      k.add(
        new T.CylinderGeometry(0.035, 0.03, 0.1, 18),
        new T.Matrix4().makeTranslation(-w * 0.05, h + 0.045, -d * 0.24),
        '#d9d6cd',
        0.35,
        0,
      )
    }
    const g = new T.Group()
    g.position.set(x, 0, z)
    g.add(k.mesh(metal))
    let prize: T.Mesh | null = null
    if (item.box.finish === 'file') {
      const p = new Metalwork()
      p.box(w * 0.22, h + 0.012, 0.06, 0.25, 0.026, 0.34, extra ? '#a8792e' : '#254f8c', 0.62, 0, 0.16)
      p.box(w * 0.22, h + 0.027, 0.06, 0.12, 0.004, 0.06, '#eee8d8', 0.85, 0, 0.16)
      prize = p.mesh(metal)
      g.add(prize)
    }
    let screen: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial> | null = null
    if (item.box.finish === 'terminal') {
      screen = new T.Mesh(
        new T.PlaneGeometry(w * 0.72, h * 0.23),
        new T.MeshBasicMaterial({ map: readout(item.kind), toneMapped: false }),
      )
      screen.position.set(0, h * 0.965, -d * 0.12 + 0.033)
      g.add(screen)
    }
    root.add(g)
    return { item, prize, screen }
  })

  // ---- the way out: a ring of chemlights that wakes when the job is done
  const sticks = new Metalwork()
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3
    sticks.box(
      plan.exit.x + Math.sin(a) * 1.9,
      0.014,
      plan.exit.z + Math.cos(a) * 1.9,
      0.15,
      0.016,
      0.016,
      '#5dff8a',
      0.5,
      0,
      a * 2.3,
      5,
    )
  }
  const beacon = sticks.mesh(metal)
  beacon.castShadow = false
  beacon.visible = false
  root.add(beacon)

  return {
    root,
    lamps,
    metal,
    glass,
    /** The level of the room lights, for the flicker when power fails and returns. */
    update(
      state: { objective: number; bonus: boolean; time: number; done: readonly boolean[] },
      evac: boolean,
    ) {
      let moved = false
      for (const [i, d] of plan.doors.entries()) {
        const v = doors[i]
        if (v.was === d.open) continue
        v.was = d.open
        moved = true
        if (v.shutter) {
          v.mesh.position.y = 0
          v.mesh.scale.y = 1 - 0.94 * d.open
          v.mesh.position.y = v.tall * 0.94 * d.open
        } else v.pivot.rotation.y = v.base + v.way * ease(d.open) * 1.62
      }
      for (const p of panes) if (p.mesh.visible && nav.panes.has(p.block)) p.mesh.visible = false
      for (const it of items) {
        if (!it) continue
        const extra = it.item.kind === 'extra'
        const done = extra ? state.bonus : state.done[it.item.index]
        if (it.prize) it.prize.visible = !done
        if (it.screen) {
          const next = !extra && it.item.index === state.objective
          const beat = 0.82 + 0.18 * Math.sin(state.time * 5)
          it.screen.material.color.setScalar(done ? 0.55 : next ? 1.9 * beat : 0.35)
        }
      }
      beacon.visible = evac
      return moved
    },
    dispose() {
      root.removeFromParent()
      root.traverse((o) => {
        const m = o as T.Mesh
        m.geometry?.dispose()
        if (m.material instanceof T.MeshBasicMaterial) (m.material.map?.dispose(), m.material.dispose())
      })
      metal.dispose()
      glass.dispose()
    },
  }
}

/** What each console shows. Drawn once; the game only changes its brightness. */
function readout(kind: string) {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 96
  const g = c.getContext('2d')!
  g.fillStyle = '#03110f'
  g.fillRect(0, 0, 256, 96)
  const ink = kind === 'power' ? '#ffb347' : kind === 'stop' ? '#ff7a55' : '#66e6c0'
  g.strokeStyle = g.fillStyle = ink
  g.font = '600 15px "IBM Plex Mono", monospace'
  g.fillText(
    {
      power: 'BREAKER  B2',
      stop: 'LINE CONTROL',
      upload: 'COPY  /  LOG',
      call: 'OUTSIDE LINE',
      guard: 'CHANNEL HOLD',
    }[kind] ?? 'STATION',
    12,
    24,
  )
  g.globalAlpha = 0.6
  g.fillRect(12, 34, 232, 1.5)
  g.beginPath()
  for (let i = 0; i < 116; i++) {
    const y = 66 + Math.sin(i * 0.31) * 9 * Math.sin(i * 0.047) + Math.sin(i * 1.7) * 3
    if (i) g.lineTo(12 + i * 1.3, y)
    else g.moveTo(12, y)
  }
  g.stroke()
  for (let i = 0; i < 6; i++) g.fillRect(178 + i * 11, 82 - (12 + ((i * 37) % 28)), 7, 12 + ((i * 37) % 28))
  const t = new T.CanvasTexture(c)
  t.colorSpace = T.SRGBColorSpace
  return t
}
