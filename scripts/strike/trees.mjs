// node scripts/strike/trees.mjs [scratch dir]   Bakes the foliage atlas in src/strike/assets/mats from CC0 scans.
// Sources (all CC0): Poly Haven island_tree_01/02, tree_small_02, fir_sapling_medium, searsia_lucida; ambientCG LeafSet019, LeafSet014.
import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import {
  createReadStream,
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs'
import { createServer } from 'node:http'
import { dirname, join, resolve, sep } from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { crc32, deflateSync } from 'node:zlib'

const work = resolve(process.argv[2] ?? 'work/references/realism/trees'),
  out = 'src/strike/assets/mats'
const headers = { 'User-Agent': 'generic-client' }
async function save(url, to) {
  mkdirSync(dirname(to), { recursive: true })
  const r = await fetch(url, { headers })
  if (!r.ok) throw new Error(r.status + ' ' + url)
  await pipeline(Readable.fromWeb(r.body), createWriteStream(to))
}
for (const id of [
  'island_tree_01',
  'island_tree_02',
  'tree_small_02',
  'fir_sapling_medium',
  'searsia_lucida',
]) {
  const g = (await (await fetch(`https://api.polyhaven.com/files/${id}`, { headers })).json()).gltf['1k'].gltf
  for (const [name, f] of Object.entries({ [`${id}.gltf`]: g, ...g.include })) {
    const to = join(work, 'ph', id, name)
    if (name.includes('..')) throw new Error('unexpected file name ' + name)
    if (!existsSync(to) || statSync(to).size !== f.size) await save(f.url, to)
  }
}
for (const id of ['LeafSet019', 'LeafSet014']) {
  const dir = join(work, 'acg', id)
  if (existsSync(join(dir, `${id}_1K-PNG_Color.png`))) continue
  await save(`https://ambientcg.com/get?file=${id}_1K-PNG.zip`, join(dir, 'a.zip'))
  execFileSync('unzip', ['-oq', join(dir, 'a.zip'), '-d', dir])
}

// One heavy job at a time: the same lock as the test pictures.
const lock = 'work/strike-lab/.gpu-lock'
const alive = () => {
  try {
    process.kill(+readFileSync(lock + '/pid', 'utf8'), 0)
    return true
  } catch {
    try {
      return Date.now() - statSync(lock).mtimeMs < 4000
    } catch {
      return true
    }
  }
}
for (let n = 0; ; n++) {
  try {
    mkdirSync(lock)
    writeFileSync(lock + '/pid', String(process.pid))
    break
  } catch {}
  await new Promise((r) => setTimeout(r, 120))
  if (n > 8 && !alive()) rmSync(lock, { recursive: true, force: true })
  if (n > 5000) throw new Error('GPU queue is busy; try again')
}
process.on('exit', () => rmSync(lock, { recursive: true, force: true }))

// Scans are too big to hand to the page any other way than over a socket.
const roots = { three: resolve('node_modules/three'), work }
const server = createServer((req, res) => {
  if (req.method === 'POST') {
    const got = []
    return req
      .on('data', (d) => got.push(d))
      .on('end', () => ((images[req.url.slice(1)] = Buffer.concat(got)), res.end()))
  }
  const path = decodeURIComponent(new URL(req.url, 'http://x').pathname).slice(1)
  if (!path)
    return res
      .writeHead(200, { 'Content-Type': 'text/html' })
      .end(
        `<script type="importmap">{"imports":{"three":"/three/build/three.module.js","three/addons/":"/three/examples/jsm/"}}</script>`,
      )
  const [head, ...rest] = path.split('/'),
    root = roots[head],
    file = root && resolve(root, ...rest)
  if (!file?.startsWith(root + sep) || !existsSync(file)) return res.writeHead(404).end()
  res.writeHead(200, { 'Content-Type': file.endsWith('.js') ? 'text/javascript' : 'application/octet-stream' })
  createReadStream(file).pipe(res)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))

const W = 2048,
  H = 1024
const images = {}
const b = await chromium.launch({
  headless: true,
  channel: 'chromium',
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
})
try {
  const p = await b.newPage()
  p.on('console', (m) => console.log(m.text()))
  p.on('pageerror', (e) => console.log('page error', e.message))
  await p.goto(`http://127.0.0.1:${server.address().port}/`)
  await p.addScriptTag({ type: 'module', content: `(${page})(${W},${H}).then(()=>window.done=true)` })
  await p.waitForFunction('window.done', null, { timeout: 600000 })
} finally {
  await b.close()
  server.close()
}

function png(rgba, w, h) {
  const chunk = (type, data) => {
    const c = Buffer.alloc(12 + data.length)
    c.writeUInt32BE(data.length)
    c.write(type, 4)
    data.copy(c, 8)
    c.writeUInt32BE(crc32(c.subarray(4, 8 + data.length)) >>> 0, 8 + data.length)
    return c
  }
  const head = Buffer.alloc(13)
  head.writeUInt32BE(w)
  head.writeUInt32BE(h, 4)
  head.set([8, 6, 0, 0, 0], 8)
  const raw = Buffer.alloc((w * 4 + 1) * h)
  for (let y = 0; y < h; y++) rgba.copy(raw, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4)
  return Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}
for (const [name, w, h, quality] of [
  ['tree_leaves_col', W, H, '84'],
  ['tree_leaves_nor', W / 2, H / 2, '82'],
]) {
  const tmp = join(work, name + '.png'),
    to = `${out}/${name}.webp`
  writeFileSync(tmp, png(images[name], w, h))
  execFileSync('cwebp', ['-quiet', '-exact', '-q', quality, '-alpha_q', '90', '-m', '6', tmp, '-o', to])
  console.log(to, (statSync(to).size / 1e3).toFixed(0) + ' kB')
}

/** Runs in the browser. */
async function page(W, H) {
  const T = await import('three')
  const { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js')
  const CELL = 256,
    SS = 4
  const renderer = new T.WebGLRenderer({ antialias: false, alpha: true })
  renderer.outputColorSpace = T.LinearSRGBColorSpace
  const colour = new Uint8Array(W * H * 4),
    normal = new Uint8Array((W / 2) * (H / 2) * 4)
  let seed = 7
  const rnd = () => ((seed = (seed * 48271) % 2147483647) - 1) / 2147483646
  const textures = new T.TextureLoader()
  const picture = async (url, srgb = true) => {
    const t = await textures.loadAsync(url)
    if (srgb) t.colorSpace = T.SRGBColorSpace
    t.anisotropy = 8
    return t
  }

  /** Albedo, and a second pass with the view-space normal and nearness. */
  function material(map, tint, cut = 0.5, mask = null) {
    const make = (mode) =>
      new T.ShaderMaterial({
        side: T.DoubleSide,
        uniforms: {
          map: { value: map },
          mask: { value: mask },
          tint: { value: new T.Color(...tint) },
          near_: { value: 1 },
          span: { value: 1 },
          mode: { value: mode },
        },
        vertexShader: `varying vec2 u;varying vec3 n,v;void main(){u=uv;vec4 m=modelViewMatrix*vec4(position,1.);v=m.xyz;n=normalMatrix*normal;gl_Position=projectionMatrix*m;}`,
        fragmentShader: `uniform sampler2D map,mask;uniform vec3 tint;uniform float near_,span,mode;varying vec2 u;varying vec3 n,v;
void main(){vec4 t=${map ? 'texture2D(map,u)' : 'vec4(1.)'};float a=${mask ? 'texture2D(mask,u).r' : 't.a'};if(a<${cut.toFixed(2)})discard;
if(mode<.5)gl_FragColor=vec4(t.rgb*tint,1.);else{vec3 k=normalize(n);if(k.z<0.)k=-k;gl_FragColor=vec4(k.xy*.5+.5,clamp((v.z+near_)/span,0.,1.),1.);}}`,
      })
    return [make(0), make(1)]
  }

  const target = new T.WebGLRenderTarget(CELL * SS, CELL * SS, { type: T.FloatType })
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 100)
  /** Renders a group of meshes (each with .bake = [albedo, normal]) into one cell of the atlas. */
  function shoot(group, cell, row, wide, tall, look, up, centre, halfW, halfH, mean) {
    const w = CELL * wide,
      h = CELL * tall
    target.setSize(w * SS, h * SS)
    Object.assign(camera, { left: -halfW, right: halfW, top: halfH, bottom: -halfH })
    camera.updateProjectionMatrix()
    camera.position.copy(centre).addScaledVector(look, 20)
    camera.up.copy(up)
    camera.lookAt(centre)
    const scene = new T.Scene()
    scene.add(group)
    const passes = [0, 1].map((mode) => {
      group.traverse((m) => {
        if (!m.isMesh) return
        m.material = m.bake[mode]
        m.material.uniforms.near_.value = 20 + Math.max(halfW, halfH) * 0.2
        m.material.uniforms.span.value = Math.max(halfW, halfH) * 1.2
      })
      renderer.setRenderTarget(target)
      renderer.setClearColor(0x000000, 0)
      renderer.clear()
      renderer.render(scene, camera)
      const px = new Float32Array(w * SS * h * SS * 4)
      renderer.readRenderTargetPixels(target, 0, 0, w * SS, h * SS, px)
      return px
    })
    scene.remove(group)
    // Box filter, weighted by coverage.
    const rgb = new Float32Array(w * h * 3),
      nor = new Float32Array(w * h * 3),
      alpha = new Float32Array(w * h)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        let n = 0
        const i = y * w + x
        for (let v = 0; v < SS; v++)
          for (let u = 0; u < SS; u++) {
            const s = (((h - 1 - y) * SS + v) * w * SS + x * SS + u) * 4
            if (passes[0][s + 3] < 0.5) continue
            n++
            for (let c = 0; c < 3; c++)
              ((rgb[i * 3 + c] += passes[0][s + c]), (nor[i * 3 + c] += passes[1][s + c]))
          }
        alpha[i] = n / SS / SS
        if (n) for (let c = 0; c < 3; c++) ((rgb[i * 3 + c] /= n), (nor[i * 3 + c] /= n))
      }
    // Bring every sprite to the same believable leaf brightness.
    if (mean) {
      let sum = 0,
        n = 0
      for (let i = 0; i < w * h; i++)
        if (alpha[i] > 0.5) {
          sum += rgb[i * 3] * 0.2126 + rgb[i * 3 + 1] * 0.7152 + rgb[i * 3 + 2] * 0.0722
          n++
        }
      const k = (mean * n) / Math.max(1e-6, sum)
      for (let i = 0; i < rgb.length; i++) rgb[i] *= k
      console.log('cell', cell, row, 'cover', (n / w / h).toFixed(2), 'gain', k.toFixed(2))
    }
    // Spread colour outwards, so mipmaps do not pull in black round the leaves.
    const filled = Uint8Array.from(alpha, (a) => (a > 0 ? 1 : 0))
    for (let pass = 0; pass < 48; pass++) {
      const found = []
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const i = y * w + x
          if (filled[i]) continue
          const from =
            x > 0 && filled[i - 1]
              ? i - 1
              : x < w - 1 && filled[i + 1]
                ? i + 1
                : y > 0 && filled[i - w]
                  ? i - w
                  : y < h - 1 && filled[i + w]
                    ? i + w
                    : -1
          if (from >= 0) found.push(i, from)
        }
      for (let k = 0; k < found.length; k += 2) {
        for (let c = 0; c < 3; c++)
          ((rgb[found[k] * 3 + c] = rgb[found[k + 1] * 3 + c]),
            (nor[found[k] * 3 + c] = nor[found[k + 1] * 3 + c]))
        filled[found[k]] = 1
      }
    }
    const byte = (v) => Math.max(0, Math.min(255, Math.round(v * 255)))
    const srgb = (v) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x,
          at = ((row * CELL + y) * W + cell * CELL + x) * 4
        for (let c = 0; c < 3; c++) colour[at + c] = byte(srgb(filled[i] ? rgb[i * 3 + c] : mean * 0.8))
        colour[at + 3] = byte(alpha[i])
      }
    for (let y = 0; y < h / 2; y++)
      for (let x = 0; x < w / 2; x++) {
        const at = ((row * (CELL / 2) + y) * (W / 2) + cell * (CELL / 2) + x) * 4
        for (let c = 0; c < 3; c++) {
          let s = 0
          for (const i of [
            2 * y * w + 2 * x,
            2 * y * w + 2 * x + 1,
            (2 * y + 1) * w + 2 * x,
            (2 * y + 1) * w + 2 * x + 1,
          ])
            s += filled[i] ? nor[i * 3 + c] : c === 2 ? 0.5 : 0.5
          normal[at + c] = byte(s / 4)
        }
        normal[at + 3] = 255
      }
  }

  const loader = new GLTFLoader()
  /** World-space triangle soup of each material in a scan. */
  async function scan(id) {
    const gltf = await loader.loadAsync(`/work/ph/${id}/${id}.gltf`)
    gltf.scene.updateMatrixWorld(true)
    const parts = []
    gltf.scene.traverse((m) => {
      if (!m.isMesh) return
      const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrixWorld)
      const map = m.material.map
      if (map) map.anisotropy = 8
      parts.push({
        name: m.material.name,
        leaf: /leaves|twigs(?!.*dead)/.test(m.material.name),
        map,
        cut: m.material.alphaTest || (m.material.transparent ? 0.4 : 0),
        pos: g.attributes.position.array,
        uv: g.attributes.uv.array,
        nor: g.attributes.normal.array,
      })
    })
    const box = new T.Box3()
    for (const p of parts)
      if (p.leaf)
        for (let i = 0; i < p.pos.length; i += 3) box.expandByPoint(new T.Vector3().fromArray(p.pos, i))
    console.log(id, parts.map((p) => p.name + ':' + p.pos.length / 9).join(' '), JSON.stringify(box))
    return { parts, box }
  }
  /** The triangles within `r` of a point, as a group ready to shoot. */
  function cut(model, at, r, tint) {
    const group = new T.Group()
    for (const part of model.parts) {
      const keep = []
      const { pos } = part
      for (let t = 0; t < pos.length; t += 9) {
        const x = (pos[t] + pos[t + 3] + pos[t + 6]) / 3 - at.x,
          y = (pos[t + 1] + pos[t + 4] + pos[t + 7]) / 3 - at.y,
          z = (pos[t + 2] + pos[t + 5] + pos[t + 8]) / 3 - at.z
        const d = Math.hypot(x, y, z) / r
        // A ragged edge: twigs stick out further in some directions than others.
        const ragged = 0.78 + 0.22 * Math.sin((Math.atan2(y, x) * 5 + z / r) * 1.7)
        if (d < (part.leaf ? ragged : ragged * 0.8)) keep.push(t)
      }
      if (!keep.length) continue
      const g = new T.BufferGeometry()
      for (const [name, src, n] of [
        ['position', part.pos, 3],
        ['uv', part.uv, 2],
        ['normal', part.nor, 3],
      ]) {
        const a = new Float32Array(keep.length * 3 * n)
        keep.forEach((t, k) => a.set(src.subarray((t / 3) * n, (t / 3) * n + 3 * n), k * 3 * n))
        g.setAttribute(name, new T.BufferAttribute(a, n))
      }
      const mesh = new T.Mesh(g)
      mesh.bake = material(part.map, part.leaf ? tint : [0.8, 0.75, 0.7], part.map ? part.cut || 0.01 : 0)
      mesh.userData = { leaf: part.leaf }
      group.add(mesh)
    }
    return group
  }
  /** Leafy points on the outside of the upper crown. */
  function spots(model, count, r, low = 0.45) {
    const { box } = model,
      mid = box.getCenter(new T.Vector3()),
      size = box.getSize(new T.Vector3())
    const leaf = model.parts.find((p) => p.leaf),
      found = []
    for (let tries = 0; found.length < count && tries < 40000; tries++) {
      const t = Math.floor(rnd() * (leaf.pos.length / 9)) * 9,
        v = new T.Vector3().fromArray(leaf.pos, t)
      if (v.y < box.min.y + size.y * low) continue
      const d = Math.hypot((v.x - mid.x) / size.x, (v.z - mid.z) / size.z, (v.y - mid.y) / size.y) * 2
      if (d < 0.6 || found.some((f) => f.at.distanceTo(v) < r * (tries < 20000 ? 1.4 : 0.6))) continue
      const look = v
        .clone()
        .sub(mid)
        .normalize()
        .add(new T.Vector3(0, 1.1, 0))
        .normalize()
      found.push({ at: v.addScaledVector(look, -r * 0.35), look })
    }
    return found
  }
  const Y = new T.Vector3(0, 1, 0)
  /** The same branches again, turned about the line of sight: a full spray from one sparse cut. */
  function thicken(group, at, look, r, copies) {
    const meshes = [...group.children]
    for (let i = 1; i <= copies; i++) {
      const q = new T.Quaternion().setFromAxisAngle(look, i * 2.4 + rnd())
      const k = 0.62 + rnd() * 0.25
      for (const m of meshes) {
        const c = new T.Mesh(m.geometry)
        c.bake = m.bake
        c.quaternion.copy(q)
        c.scale.setScalar(k)
        c.position.copy(at).sub(at.clone().multiplyScalar(k).applyQuaternion(q))
        c.position.addScaledVector(new T.Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5), r * 0.45)
        group.add(c)
      }
    }
  }
  async function clumps(id, cells, row, share, tint, mean, copies, view) {
    const model = await scan(id)
    const size = model.box.getSize(new T.Vector3()),
      r = Math.max(size.x, size.z) * share
    const at = spots(model, cells.length, r)
    cells.forEach((cell, k) => {
      const s = at[k % at.length]
      const look = view ?? s.look
      const up = new T.Vector3(0, 0, -1).addScaledVector(Y, 1).projectOnPlane(look).normalize()
      const group = cut(model, s.at, r, tint)
      thicken(group, s.at, look, r, copies)
      shoot(group, cell, row, 1, 1, look, up, s.at, r * 1.02, r * 1.02, mean)
      group.traverse((m) => m.geometry?.dispose())
    })
    return model
  }

  // Row 0: broadleaf sprays
  await clumps('island_tree_01', [0, 1, 2], 0, 0.27, [1, 1, 1], 0.075, 3)
  await clumps('island_tree_02', [3, 4, 5], 0, 0.27, [1, 1, 1], 0.07, 3)
  await clumps('tree_small_02', [6, 7], 0, 0.25, [1, 1, 1], 0.082, 3)
  // Row 1: needles seen from above, and cypress sprigs
  await clumps(
    'fir_sapling_medium',
    [0, 1, 2, 3],
    1,
    0.3,
    [1, 1, 1],
    0.05,
    3,
    new T.Vector3(0, 1, 0.45).normalize(),
  )
  // Row 2: scrub
  await clumps('searsia_lucida', [4, 5, 6, 7], 2, 0.13, [1, 1, 1], 0.085, 2)

  const flat = (verts, uvs, mats, nz = [0, 0, 1]) => {
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(verts, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(uvs, 2))
    g.setAttribute(
      'normal',
      new T.Float32BufferAttribute(
        Array(verts.length / 3)
          .fill(nz)
          .flat(),
        3,
      ),
    )
    const m = new T.Mesh(g)
    m.bake = mats
    return m
  }
  /** A quad from a base point along `axis`, showing the region [u0,v0,u1,v1] of a picture, stem at its left. */
  const sprig = (base, axis, side, len, wide, [u0, v0, u1, v1], mats) => {
    const n = new T.Vector3().crossVectors(axis, side).normalize()
    const p = (a, s) =>
      base
        .clone()
        .addScaledVector(axis, a * len)
        .addScaledVector(side, s * wide)
        .toArray()
    return flat(
      [p(0, -0.5), p(1, -0.5), p(1, 0.5), p(0, -0.5), p(1, 0.5), p(0, 0.5)].flat(),
      [u1, v0, u0, v0, u0, v1, u1, v0, u0, v1, u1, v1],
      mats,
      n.toArray(),
    )
  }
  const cypress = await picture('/work/acg/LeafSet019/LeafSet019_1K-PNG_Color.png'),
    cypressCut = await picture('/work/acg/LeafSet019/LeafSet019_1K-PNG_Opacity.png', false)
  // Row 1, right: upright cypress clumps built from real sprigs (the lower two in the sheet)
  for (let cell = 4; cell < 8; cell++) {
    const group = new T.Group()
    const mats = material(cypress, [1, 1, 1], 0.5, cypressCut)
    for (let i = 0; i < 150; i++) {
      const a = rnd() * 6.283,
        h = rnd() * 2 - 1,
        rad = Math.sqrt(1 - h * h * 0.8) * (0.25 + rnd() * 0.45)
      const base = new T.Vector3(Math.cos(a) * rad * 0.62, h * 0.72 - 0.22, Math.sin(a) * rad * 0.62)
      const axis = new T.Vector3(Math.cos(a) * 0.3 + (rnd() - 0.5) * 0.25, 1, Math.sin(a) * 0.3).normalize()
      const side = new T.Vector3(-Math.sin(a), (rnd() - 0.5) * 0.5, Math.cos(a))
        .projectOnPlane(axis)
        .normalize()
      const region = i % 2 ? [0.14, 0.1, 0.88, 0.4] : [0.17, 0.4, 0.84, 0.66]
      const m = sprig(base, axis, side, 0.45 + rnd() * 0.3, 0.2 + rnd() * 0.1, region, mats)
      group.add(m)
    }
    shoot(group, cell, 1, 1, 1, new T.Vector3(0, 0.35, 1).normalize(), Y, new T.Vector3(), 1.2, 1.2, 0.048)
    group.traverse((m) => m.geometry?.dispose())
  }
  // Row 2, left: blossom. Real branches under thousands of small five-petal flowers.
  {
    const model = await scan('island_tree_02')
    const size = model.box.getSize(new T.Vector3()),
      r = Math.max(size.x, size.z) * 0.2
    const at = spots(model, 4, r)
    for (let cell = 0; cell < 4; cell++) {
      const s = at[cell]
      const group = cut(model, s.at, r, [1, 1, 1])
      const flowers = []
      const white = material(null, [0.62, 0.55, 0.55]),
        pale = material(null, [0.5, 0.4, 0.42])
      for (const leafMesh of [...group.children]) {
        if (!leafMesh.userData.leaf) continue
        const pos = leafMesh.geometry.attributes.position.array
        for (let k = 0; k < 700; k++) {
          const t = Math.floor(rnd() * (pos.length / 9)) * 9
          const c = new T.Vector3().fromArray(pos, t)
          const n = new T.Vector3(rnd() - 0.5, rnd() - 0.2, rnd() - 0.5)
            .addScaledVector(s.look, 0.7)
            .normalize()
          const a = new T.Vector3(1, 0, 0).projectOnPlane(n).normalize(),
            b = new T.Vector3().crossVectors(n, a),
            size = r * (0.026 + rnd() * 0.022),
            turn = rnd() * 6.3,
            verts = []
          for (let i = 0; i < 10; i++) {
            const p = (j) => {
              const q = turn + (j / 10) * 6.283,
                d = size * (j % 2 ? 0.55 : 1)
              return c
                .clone()
                .addScaledVector(a, Math.cos(q) * d)
                .addScaledVector(b, Math.sin(q) * d)
                .toArray()
            }
            verts.push(...c.toArray(), ...p(i), ...p(i + 1))
          }
          flowers.push(flat(verts, Array(60).fill(0), rnd() < 0.6 ? white : pale, n.toArray()))
        }
        // Only a few leaves show through.
        const g = leafMesh.geometry
        g.setDrawRange(0, Math.floor(g.attributes.position.count * 0.12))
      }
      for (const f of flowers) group.add(f)
      thicken(group, s.at, s.look, r, 1)
      const up = new T.Vector3(0, 1, -1).projectOnPlane(s.look).normalize()
      shoot(group, cell, 2, 1, 1, s.look, up, s.at, r * 1.02, r * 1.02, 0)
      group.traverse((m) => m.geometry?.dispose())
    }
  }
  // Row 3: two palm fronds (stem at the left, two cells each) and bark
  const leaf = await picture('/work/acg/LeafSet014/LeafSet014_1K-PNG_Color.png')
  for (let f = 0; f < 2; f++) {
    const group = new T.Group()
    const greens = [
        [0.55, 0.72, 0.62],
        [0.72, 0.8, 0.55],
        [0.4, 0.58, 0.55],
      ].map((c) => material(leaf, c, 0)),
      stem = material(null, [0.16, 0.15, 0.045])
    const count = 62
    for (let i = 0; i < count; i++)
      for (const side of [1, -1]) {
        const t = (i + rnd() * 0.6) / count
        if (rnd() < 0.1) continue
        const base = new T.Vector3(-1 + t * 1.86, 0, 0)
        const len = 0.5 * Math.sin(Math.PI * Math.min(0.93, 0.1 + t * 0.85)) ** 0.6 * (0.85 + rnd() * 0.25)
        const lean = 0.95 - t * 0.55 + (rnd() - 0.5) * 0.3
        const axis = new T.Vector3(Math.cos(lean), side * Math.sin(lean), (rnd() - 0.5) * 0.2).normalize()
        const across = new T.Vector3(-axis.y, axis.x, (rnd() - 0.5) * 0.6).normalize()
        const w = 0.022 + rnd() * 0.012
        // A long pointed leaflet, coloured by a patch from the middle of a real leaf.
        const p = (a, s) =>
          base
            .clone()
            .addScaledVector(axis, a * len)
            .addScaledVector(across, s * w)
        const n = new T.Vector3().crossVectors(axis, across).normalize()
        const pts = [p(0, 0), p(0.3, -1), p(0.3, 1), p(1, 0)]
        const uv = [
          [0.1, 0.72],
          [0.13, 0.69],
          [0.13, 0.75],
          [0.2, 0.72],
        ]
        const order = [0, 1, 2, 2, 1, 3]
        group.add(
          flat(
            order.flatMap((k) => pts[k].toArray()),
            order.flatMap((k) => uv[k]),
            greens[Math.floor(rnd() * 3)],
            n.toArray(),
          ),
        )
      }
    group.add(
      flat(
        [
          -1, -0.02, 0.01, 0.9, -0.004, 0.01, 0.9, 0.004, 0.01, -1, -0.02, 0.01, 0.9, 0.004, 0.01, -1, 0.02,
          0.01,
        ],
        Array(12).fill(0),
        stem,
      ),
    )
    shoot(group, f * 2, 3, 2, 1, new T.Vector3(0, 0, 1), Y, new T.Vector3(), 1.02, 0.51, 0.07)
    group.traverse((m) => m.geometry?.dispose())
  }
  {
    const bark = await picture('/work/ph/island_tree_01/textures/island_tree_01_diff_1k.jpg')
    const group = new T.Group()
    group.add(
      flat(
        [-1.3, -1.3, 0, 1.3, -1.3, 0, 1.3, 1.3, 0, -1.3, -1.3, 0, 1.3, 1.3, 0, -1.3, 1.3, 0],
        [0.55, 0.15, 0.85, 0.15, 0.85, 0.5, 0.55, 0.15, 0.85, 0.5, 0.55, 0.5],
        material(bark, [1, 1, 1], 0),
      ),
    )
    shoot(group, 4, 3, 1, 1, new T.Vector3(0, 0, 1), Y, new T.Vector3(), 1, 1, 0.07)
  }

  const send = (name, data) => fetch('/' + name, { method: 'POST', body: data })
  await send('tree_leaves_col', colour)
  await send('tree_leaves_nor', normal)
}
