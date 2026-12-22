// Bake adult Rocketbox avatars (MIT, Microsoft) into one instanced crowd pack.
// usage: node --import tsx scripts/strike/people.mts <raw people dir> <meshoptimizer dir> <out dir>
// Face and finger bones collapse into their parents, leaving 22 bones per person.
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { pathToFileURL } from 'node:url'
import * as T from 'three'
const g = globalThis as any
g.window = g.self = g
const el = () => ({ addEventListener() {}, removeEventListener() {}, style: {} })
g.document = { createElementNS: el, createElement: el }
const { FBXLoader } = await import('three/addons/loaders/FBXLoader.js')
const [raw, meshopt, out] = process.argv.slice(2)
const { MeshoptSimplifier } = await import(pathToFileURL(meshopt + '/index.js').href)
await MeshoptSimplifier.ready
mkdirSync(out, { recursive: true })

const keep = [
  'Bip01',
  'Pelvis',
  'Spine',
  'Spine1',
  'Spine2',
  'Neck',
  'Head',
  ...['L', 'R'].flatMap((s) => ['Clavicle', 'UpperArm', 'Forearm', 'Hand'].map((n) => s + '_' + n)),
  ...['L', 'R'].flatMap((s) => ['Thigh', 'Calf', 'Foot'].map((n) => s + '_' + n)),
  'root',
].map((n) => (n === 'Bip01' || n === 'root' ? n : 'Bip01_' + n))
keep.pop()
const cast = [
  ['Male_Adult_01', 'civilian'],
  ['Male_Adult_03', 'civilian'],
  ['Male_Adult_05', 'civilian'],
  ['Male_Adult_08', 'civilian'],
  ['Male_Adult_11', 'civilian'],
  ['Male_Adult_14', 'civilian'],
  ['Female_Adult_01', 'civilian'],
  ['Female_Adult_04', 'civilian'],
  ['Female_Adult_07', 'civilian'],
  ['Female_Adult_11', 'civilian'],
  ['Delivery_Male_01', 'civilian'],
  ['Construction_Male_01', 'worker'],
  ['Construction_Male_04', 'worker'],
  ['Military_Male_01', 'soldier'],
  ['Military_Male_03', 'soldier'],
] as const
const clips = [
  ['walk', 'walk_neutral_01', 24],
  ['run', 'run_fast_01', 20],
  ['idle', 'idle_neutral_01', 40],
  ['talk', 'gestic_talk_neutral_01', 48],
  ['phone', 'm_cell_phone_talk_01', 40],
  ['crouch', 'm_crouch_idle', 24],
  ['limp', 'm_run_injured', 20],
] as const
const parse = (f: string) => {
  const b = readFileSync(f)
  return new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer, '')
}
const cache = new Map<string, T.AnimationClip>()
const clip = (n: string) => {
  if (!cache.has(n)) cache.set(n, parse(`${raw}/anim_${n}.fbx`).animations[0])
  return cache.get(n)!
}
const chunks: Buffer[] = []
let size = 0
const push = (a: ArrayBufferView) => {
  const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength)
  const at = size
  const pad = (4 - (b.length % 4)) % 4
  chunks.push(b, Buffer.alloc(pad))
  size += b.length + pad
  return at
}
const half = (a: number[]) => Uint16Array.from(a, (v) => T.DataUtils.toHalfFloat(v))
const W = 512,
  H = 768
// Regions of the 512 x 768 atlas: x, y, w, h (y from the top)
const region: Record<string, number[]> = {
  body: [0, 0, 512, 512],
  head: [0, 512, 256, 256],
  opacity: [256, 512, 256, 256],
  helmet: [256, 512, 128, 256],
  equipment: [384, 512, 128, 256],
}
const people: any[] = []
for (const [name, role] of cast) {
  const model = parse(`${raw}/${name}.fbx`)
  model.updateMatrixWorld(true)
  let mesh!: T.SkinnedMesh
  model.traverse((o: any) => {
    if (o.isSkinnedMesh) mesh = o
  })
  const bones = mesh.skeleton.bones
  const all: Record<string, T.Bone> = {}
  model.traverse((o: any) => {
    if (o.isBone) all[o.name] = o
  })
  const slot = (b: T.Object3D | null): number => {
    while (b && !keep.includes(b.name)) b = b.parent
    return b ? keep.indexOf(b.name) : 1
  }
  const slots = bones.map(slot)
  const src = mesh.geometry
  const pos = src.attributes.position,
    nor = src.attributes.normal,
    uv = src.attributes.uv
  const si = src.attributes.skinIndex,
    sw = src.attributes.skinWeight
  const mats = [mesh.material].flat() as T.Material[]
  const flat = (i: number) => (src.index ? src.index.getX(i) : i)
  const v = new T.Vector3(),
    n = new T.Vector3(),
    nm = new T.Matrix3().getNormalMatrix(mesh.bindMatrix)
  const P: number[] = [],
    N: number[] = [],
    U: number[] = [],
    I: number[] = [],
    J: number[] = [],
    Wt: number[] = []
  const seen = new Map<string, number>()
  let odd = 0
  for (const grp of src.groups.length ? src.groups : [{ start: 0, count: pos.count, materialIndex: 0 }]) {
    const mn = mats[grp.materialIndex ?? 0].name
    const kind = ['body', 'head', 'opacity', 'helmet', 'equipment'].find((k) => mn.includes(k))
    if (!kind) continue // a belt knife too small to see from any game camera
    const [rx, ry, rw, rh] = region[kind]
    for (let k = grp.start; k < grp.start + grp.count; k++) {
      const i = flat(k)
      v.fromBufferAttribute(pos, i).applyMatrix4(mesh.bindMatrix)
      n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize()
      let a = uv.getX(i),
        b = 1 - uv.getY(i)
      if (a < -0.01 || a > 1.01 || b < -0.01 || b > 1.01) odd++
      a = a < 0 || a > 1 ? a - Math.floor(a) : a
      b = b < 0 || b > 1 ? b - Math.floor(b) : b
      const U0 = (rx + 1 + a * (rw - 2)) / W,
        V0 = (ry + 1 + b * (rh - 2)) / H
      const w = new Map<number, number>()
      for (let c = 0; c < 4; c++) {
        const q = sw.getComponent(i, c)
        if (q > 0) {
          const s = slots[si.getComponent(i, c)]
          w.set(s, (w.get(s) ?? 0) + q)
        }
      }
      const top = [...w].sort((x, y) => y[1] - x[1]).slice(0, 2)
      const total = top.reduce((s, x) => s + x[1], 0) || 1
      const key =
        [v.x, v.y, v.z, U0, V0].map((x) => x.toFixed(3)).join() +
        n
          .toArray()
          .map((x) => x.toFixed(1))
          .join()
      let id = seen.get(key)
      if (id === undefined) {
        id = P.length / 3
        seen.set(key, id)
        P.push(v.x, v.y, v.z)
        N.push(n.x, n.y, n.z)
        U.push(U0, V0)
        J.push(top[0]?.[0] ?? 1, top[1]?.[0] ?? 0)
        Wt.push((top[0]?.[1] ?? 1) / total)
      }
      I.push(id)
    }
  }
  const box = new T.Box3().setFromArray(P)
  const tall = box.max.clone().sub(box.min)
  // Skin matrices per frame map the bind pose into metres with feet on y = 0.
  const unit = 1.76 / Math.max(tall.x, tall.y, tall.z)
  const upZ = tall.z > tall.y
  const fix = new T.Matrix4().makeScale(unit, unit, unit)
  if (upZ) fix.multiply(new T.Matrix4().makeRotationX(-Math.PI / 2))
  const inverse = keep.map((k) => {
    const i = bones.findIndex((b) => b.name === k)
    return i >= 0 ? mesh.skeleton.boneInverses[i].clone() : new T.Matrix4().copy(all[k].matrixWorld).invert()
  })
  const rest = keep.map((k) => [all[k].position.clone(), all[k].quaternion.clone()] as const)
  const frames: number[] = []
  const table: Record<string, any> = {}
  let count = 0
  const m = new T.Matrix4()
  const hips = new T.Vector3()
  const record = (after?: T.Matrix4) => {
    model.updateMatrixWorld(true)
    const mats = keep.map((k, i) => m.clone().multiplyMatrices(all[k].matrixWorld, inverse[i]).premultiply(fix))
    if (after) mats.forEach((x) => x.premultiply(after))
    for (const x of mats) {
      const e = x.elements
      frames.push(e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14])
    }
    count++
  }
  const pose = (c: T.AnimationClip, t: number) => {
    for (const tr of c.tracks) {
      const dot = tr.name.lastIndexOf('.'),
        bn = tr.name.slice(0, dot),
        prop = tr.name.slice(dot + 1)
      const bone = all[bn]
      if (!bone || !keep.includes(bn)) continue
      const val = (tr as any).createInterpolant().evaluate(t)
      if (prop === 'quaternion') bone.quaternion.fromArray(val).normalize()
      else if (prop === 'position' && bn === 'Bip01') bone.position.fromArray(val)
    }
  }
  const plant = () => {
    // Remove travel, and stand the lowest foot on the ground.
    model.updateMatrixWorld(true)
    hips.setFromMatrixPosition(all.Bip01_Pelvis.matrixWorld).applyMatrix4(fix)
    let low = 1e9
    for (const s of ['L', 'R'])
      low = Math.min(
        low,
        new T.Vector3().setFromMatrixPosition(all[`Bip01_${s}_Foot`].matrixWorld).applyMatrix4(fix).y,
      )
    return { hips: hips.clone(), low }
  }
  keep.forEach((k, i) => {
    all[k].position.copy(rest[i][0])
    all[k].quaternion.copy(rest[i][1])
  })
  const ankle = plant().low
  const start = name.startsWith('Female') ? 'f_' : 'm_'
  for (const [id, base, steps] of clips) {
    const c = clip(base.startsWith('m_') ? base : start + base)
    const from = count
    const first = (pose(c, 0), plant()),
      last = (pose(c, c.duration), plant())
    const lows: number[] = []
    for (let i = 0; i < steps; i++) {
      pose(c, (c.duration * i) / steps)
      lows.push(plant().low)
    }
    const floor = Math.min(...lows) - ankle
    const travel = last.hips.clone().sub(first.hips).setY(0)
    for (let i = 0; i < steps; i++) {
      pose(c, (c.duration * i) / steps)
      const h = plant().hips
      const locomotion = travel.length() > 0.35
      const dx = locomotion ? first.hips.x + (travel.x * i) / steps : first.hips.x
      const dz = locomotion ? first.hips.z + (travel.z * i) / steps : first.hips.z
      void h
      record(new T.Matrix4().makeTranslation(-dx, -floor, -dz))
    }
    table[id] = {
      from,
      steps,
      seconds: +c.duration.toFixed(3),
      metres: +travel.length().toFixed(3),
      heading: +Math.atan2(travel.x, travel.z).toFixed(3),
    }
  }
  // Falls: our own poses, blended from the standing pose. No motion data exists for these.
  const idle = clip(start + 'idle_neutral_01')
  const bend = (k: string, axis: T.Vector3, a: number) =>
    all[k].quaternion.multiply(new T.Quaternion().setFromAxisAngle(axis, a))
  const Z = new T.Vector3(0, 0, 1),
    Y = new T.Vector3(0, 1, 0)
  for (const [id, dir] of [
    ['fallBack', -1],
    ['fallFront', 1],
  ] as const) {
    const from = count,
      steps = 24
    for (let i = 0; i < steps; i++) {
      const t = i / (steps - 1)
      const fall = Math.min(1, t * 1.25) ** 2.1,
        buckle = Math.sin(Math.min(1, t * 1.4) * Math.PI) * 0.7 + t * 0.25
      pose(idle, 0)
      bend('Bip01_L_Calf', Z, -buckle * 1.2)
      bend('Bip01_R_Calf', Z, -buckle * 0.75)
      bend('Bip01_L_Thigh', Z, buckle * 0.65)
      bend('Bip01_R_Thigh', Z, buckle * 0.3)
      bend('Bip01_L_UpperArm', Y, fall * 0.9)
      bend('Bip01_R_UpperArm', Y, -fall * 1.15)
      bend('Bip01_L_Forearm', Z, -fall * 0.7)
      bend('Bip01_Head', Z, dir * fall * 0.35)
      bend('Bip01_Spine1', Z, dir * buckle * 0.2)
      const p = plant()
      const face = first0(table)
      const spin = new T.Matrix4().makeRotationAxis(
        new T.Vector3(Math.cos(face), 0, -Math.sin(face)),
        dir * fall * 1.5,
      )
      const lift = 0.13 * fall
      record(
        new T.Matrix4()
          .makeTranslation(0, lift, 0)
          .multiply(spin)
          .multiply(new T.Matrix4().makeTranslation(-p.hips.x, -(p.low - ankle), -p.hips.z)),
      )
    }
    table[id] = { from, steps, seconds: 0.85, metres: 0, heading: 0 }
  }
  const positions = Float32Array.from(P)
  const lod = (target: number, error: number) => {
    const want = Math.floor(target) * 3
    const [idx, err] = MeshoptSimplifier.simplifyWithAttributes(
      Uint32Array.from(I),
      positions,
      3,
      Float32Array.from(U),
      2,
      [0.6, 0.6],
      null,
      Math.min(want, I.length),
      error,
      [],
    )
    return { idx: idx as Uint32Array, err }
  }
  const near = lod(2600, 0.03),
    far = lod(520, 0.2)
  people.push({
    name,
    role,
    vertices: P.length / 3,
    bones: keep.length,
    frames: count,
    clips: table,
    odd,
    unit,
    upZ,
    triangles: [I.length / 3, near.idx.length / 3, far.idx.length / 3],
    position: push(positions),
    normal: push(Int8Array.from(N, (x) => Math.round(x * 127))),
    uv: push(Uint16Array.from(U, (x) => Math.round(Math.max(0, Math.min(1, x)) * 65535))),
    joints: push(Uint8Array.from(J)),
    weight: push(Uint8Array.from(Wt, (x) => Math.round(x * 255))),
    near: push(Uint16Array.from(near.idx)),
    nearCount: near.idx.length,
    far: push(Uint16Array.from(far.idx)),
    farCount: far.idx.length,
    motion: push(half(frames)),
  })
  // Texture atlas, keeping hair cut-outs in alpha
  const parts = Object.entries(region)
    .map(([k, r]) => [`${raw}/${name}__${k}.${k === 'opacity' ? 'png' : 'jpg'}`, r] as const)
    .filter(([f]) => existsSync(f))
  const filter =
    `color=c=gray:s=${W}x${H},format=rgba[b0];` +
    parts
      .map(
        ([, [x, y, w, h]], i) =>
          `[${i}:v]scale=${w}:${h}:flags=lanczos,format=rgba[s${i}];[b${i}][s${i}]overlay=${x}:${y}:format=rgb${''}${i === parts.length - 1 ? '' : `[b${i + 1}]`}`,
      )
      .join(';')
  // overlay would blend hair alpha away, so copy the cut-out region with alphamerge last
  const hair = parts.findIndex(([f]) => f.endsWith('opacity.png'))
  const alpha =
    hair >= 0
      ? `[out];color=c=white:s=${W}x${H},format=gray[w];[${parts.length}:v]scale=256:256,format=rgba,alphaextract[a];[w][a]overlay=256:512,format=gray[mask];[out][mask]alphamerge`
      : ''
  const inputs = parts.flatMap(([f]) => ['-i', f])
  if (hair >= 0) inputs.push('-i', parts[hair][0])
  execFileSync('ffmpeg', [
    '-loglevel',
    'error',
    '-y',
    ...inputs,
    '-filter_complex',
    filter + alpha,
    '-frames:v',
    '1',
    '-update',
    '1',
    '-pix_fmt',
    'rgba',
    `${out}/${name}.png`,
  ])
  console.log(
    name,
    'verts',
    P.length / 3,
    'tris',
    people.at(-1).triangles.join('/'),
    'frames',
    count,
    'upZ',
    upZ,
    'unit',
    unit.toFixed(5),
    'oddUV',
    odd,
    JSON.stringify(table.walk),
    JSON.stringify(table.run),
  )
}
function first0(t: Record<string, any>) {
  return t.walk?.heading ?? 0
}
writeFileSync(out + '/people.bin', Buffer.concat(chunks))
writeFileSync(out + '/people.json', JSON.stringify({ atlas: [W, H], bones: keep, people }))
console.log('pack MB', (size / 1e6).toFixed(2))
