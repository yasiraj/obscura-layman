/** Pines and boulders: instanced by area, with a plain far version swapped in by distance. */
import * as T from 'three'
import type { Assets } from '../assets'
import { noise } from '../site/terrain'
import { canvasTexture, clamp, random, smooth } from '../util'
import { RAIL, halfWidth, river } from './land'
import type { valleyPlan } from './plan'
import { MAP, clearOf, forest, type Shared } from './soil'

/** Ragged skirts of branches round a thin trunk, one metre high */
function pine(layers: number, points: number, seed: number) {
  const p: number[] = [],
    n: number[] = [],
    uv: number[] = [],
    r = random(seed)
  for (let l = 0; l < layers; l++) {
    const k = l / layers,
      y0 = 0.1 + 0.8 * k,
      top = Math.min(1, y0 + 1.25 / layers + 0.08),
      wide = 0.21 * (1 - k) ** 0.85 + 0.022,
      turn = r() * 6
    const at = (i: number): [number, number, number] => {
      const a = turn + (i / points) * 6.2832,
        q = wide * (i % 2 ? 0.62 : 1 + 0.22 * Math.sin(i * 2.4 + seed + l))
      return [Math.cos(a) * q, y0 - (i % 2 ? 0 : 0.05), Math.sin(a) * q]
    }
    for (let i = 0; i < points; i++) {
      const a = at(i),
        b = at((i + 1) % points)
      p.push(...a, 0, top, 0, ...b)
      const s = l * 0.37,
        u0 = s + (i / points) * 2,
        u1 = s + ((i + 1) / points) * 2
      uv.push(u0, 0, (u0 + u1) / 2, 1, u1, 0)
      for (const v of [a, [(a[0] + b[0]) * 0.4, top, (a[2] + b[2]) * 0.4], b]) {
        const m = Math.hypot(v[0], v[2]) || 1
        n.push((v[0] / m) * 0.82, 0.57, (v[2] / m) * 0.82)
      }
    }
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(p, 3))
  g.setAttribute('normal', new T.Float32BufferAttribute(n, 3))
  g.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  return g
}
/** Sprays of needles hanging from a branch layer; white = lit tips, alpha = where there is a spray at all */
function needles() {
  const r = random(77)
  const t = canvasTexture(
    512,
    256,
    (c) => {
      c.clearRect(0, 0, 512, 256)
      c.lineCap = 'round'
      // Dark inner mass, then twigs that hang lower and lower, brightest last
      for (let i = 0; i < 150; i++) {
        const x = r() * 512
        c.strokeStyle = `rgb(${46 + r() * 26},0,0)`
        c.lineWidth = 9 + r() * 9
        for (const o of [-512, 0, 512]) {
          c.beginPath()
          c.moveTo(x + o, -8)
          c.lineTo(x + o + (r() - 0.5) * 24, 90 + r() * 70)
          c.stroke()
        }
      }
      for (let i = 0; i < 190; i++) {
        const x = r() * 512,
          y = 20 + r() * 120,
          long = 40 + r() * 75,
          lean = (r() - 0.5) * 34,
          k = 70 + (i / 190) * 150
        for (const o of [-512, 0, 512])
          for (let n = 0; n < 15; n++) {
            const q = n / 15,
              px = x + o + lean * q,
              py = y + long * q,
              s = (1 - q * 0.75) * 15
            c.strokeStyle = `rgb(${k * (0.6 + 0.5 * q)},0,0)`
            c.lineWidth = 2.3
            c.beginPath()
            c.moveTo(px - s, py + s * 0.75)
            c.lineTo(px, py)
            c.lineTo(px + s, py + s * 0.75)
            c.stroke()
          }
      }
    },
    false,
  )
  t.wrapS = T.RepeatWrapping
  return t
}
function boulder(detail: number, seed: number) {
  const g = new T.IcosahedronGeometry(1, detail),
    p = g.attributes.position as T.BufferAttribute
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      y = p.getY(i),
      z = p.getZ(i),
      k = 0.62 + 0.76 * noise(x * 1.7 + seed + 9, y * 1.7 + z * 1.3 + 30)
    p.setXYZ(i, x * k, y * k * 0.72, z * k)
  }
  g.deleteAttribute('uv')
  g.computeVertexNormals()
  return g
}

export function growth(assets: Assets, plan: ReturnType<typeof valleyPlan>, shared: Shared, ways: T.Texture) {
  const { land } = plan,
    { height } = land
  const rnd = random(4411),
    span = (a: number, b: number) => a + (b - a) * rnd()
  const spray = needles(),
    close = pine(7, 8, 3),
    near = pine(5, 8, 3),
    mid = pine(2, 6, 5),
    far = pine(1, 5, 7),
    stone = boulder(1, 4),
    pebble = boulder(0, 2)
  // Instance colour carries data: red = shade, green = hue, blue = sunlight that reaches this place.
  const dress = (kind: 'pine' | 'stone') => {
    const m = new T.MeshStandardMaterial({
      roughness: 0.95,
      side: kind === 'pine' ? T.DoubleSide : T.FrontSide,
      map: kind === 'stone' ? assets.material.aerial_rocks_02_col : null,
    })
    m.customProgramCacheKey = () => 'tarn-' + kind
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, shared, { spray: { value: spray } })
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMine;varying vec4 vTall;')
        .replace(
          '#include <begin_vertex>',
          `vec3 transformed=position;vMine=instanceColor;${kind === 'pine' ? 'float off=distance((modelMatrix*vec4(instanceMatrix[3].xyz,1.)).xyz,cameraPosition);vTall=vec4(position.y,uv,off);if(!isOrthographic)transformed*=smoothstep(14.,30.,off);' : 'vTall=vec4(position.y);'}${kind === 'stone' ? 'vMapUv=(position.xz+position.y*.6)*.4+instanceMatrix[3].xz*.13;' : ''}`,
        )
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec3 vMine;varying vec4 vTall;uniform float rain;uniform sampler2D spray;',
        )
        .replace(
          '#include <color_fragment>',
          kind === 'pine'
            ? 'float tip=1.;if(vTall.w<520.){vec4 s=texture2D(spray,vTall.yz);float fine=smoothstep(520.,300.,vTall.w);if(s.a<.45*fine)discard;tip=mix(1.,.35+1.9*s.r,fine);}diffuseColor.rgb=tip*mix(vec3(.030,.052,.026),vec3(.056,.070,.030),vMine.g)*(.45+1.5*vMine.r)*(.38+1.0*vTall.x)*(1.-.25*rain);'
            : 'diffuseColor.rgb=mix(vec3(dot(diffuseColor.rgb,vec3(.33))),diffuseColor.rgb,.35)*mix(vec3(.9,.92,.95),vec3(1.05,.95,.82),vMine.g)*(.45+.6*vMine.r)*(1.-.3*rain);',
        )
        .replace(
          '#include <normal_fragment_begin>',
          kind === 'pine'
            ? '#include <normal_fragment_begin>\nnormal*=faceDirection;'
            : '#include <normal_fragment_begin>',
        )
        .replace(
          '#include <lights_fragment_end>',
          `#include <lights_fragment_end>\nreflectedLight.directDiffuse*=vMine.b;reflectedLight.directSpecular*=vMine.b*.4;reflectedLight.indirectSpecular*=.4;${kind === 'stone' ? 'reflectedLight.indirectDiffuse*=.6;' : ''}`,
        )
    }
    return m
  }
  const looks = { pine: dress('pine'), stone: dress('stone') }
  type Spot = { x: number; y: number; z: number; w: number; h: number; tint: number; hue: number; lean: number }
  const cells = new Map<string, { kind: 'pine' | 'stone'; list: Spot[] }>()
  const put = (kind: 'pine' | 'stone', s: Spot) => {
    const size = kind === 'pine' ? 1024 : 2048,
      k = `${kind}${Math.floor(s.x / size)}:${Math.floor(s.z / size)}`
    const c = cells.get(k)
    if (c) c.list.push(s)
    else cells.set(k, { kind, list: [s] })
  }
  // Paved places read back from the painted map
  const painted = (ways.image as HTMLCanvasElement).getContext('2d')!.getImageData(0, 0, 2048, 2048).data
  const paved = (x: number, z: number) => {
    const i = Math.floor((x / MAP + 0.5) * 2048),
      j = Math.floor((z / MAP + 0.5) * 2048)
    if (i < 0 || j < 0 || i > 2047 || j > 2047) return false
    const k = (j * 2048 + i) * 4
    return painted[k] + painted[k + 1] + painted[k + 2] > 40
  }
  const slopeAt = (x: number, z: number, y: number) =>
    Math.hypot(height(x + 7, z) - y, height(x, z + 7) - y) / 7
  const tree = (x: number, z: number, luck: number) => {
    const y = height(x, z)
    if (y < 5) return
    const slope = slopeAt(x, z, y),
      f = forest(x, z, y, slope)
    if (rnd() > f + luck) return
    if (
      (Math.abs(x) < MAP / 2 && Math.abs(z) < MAP / 2 && (paved(x, z) || !clearOf(x, z, plan))) ||
      slope > 1.1 ||
      y > 780
    )
      return
    const h = span(11, 25) * (1 - 0.45 * smooth(420, 760, y)) * (0.75 + 0.35 * f)
    put('pine', { x, y: y - 0.6, z, h, w: h * span(0.8, 1.25), tint: rnd(), hue: rnd() ** 2, lean: 0 })
  }
  // Thickest where the jet passes: both rims and ledges of the canyon, then the valley and its slopes.
  for (let i = 0; i < 24000; i++) {
    const z = span(1500, 12300),
      d = span(10, 300) * (rnd() < 0.5 ? -1 : 1)
    tree(river(z) + Math.sign(d) * (halfWidth(z) + Math.abs(d)), z, 0.02)
  }
  for (let i = 0; i < 26000; i++) {
    const z = span(1500, 12300),
      a = rnd()
    tree(river(z) + (rnd() < 0.5 ? -1 : 1) * (150 + 1050 * a * a), z, 0.012)
  }
  for (let i = 0; i < 40000; i++) tree(span(-2500, 2500), span(-3300, 2300), 0.012)
  for (let i = 0; i < 9000; i++) tree(span(-4300, 4300), span(-5200, 3500), 0)
  // Lines of trees between the fields and along the river
  for (let k = 0; k < 34; k++) {
    let x = span(-1700, 1700),
      z = span(-1500, 2000),
      a = rnd() * 6.28
    for (let i = 0, n = span(14, 40); i < n; i++) {
      x += Math.cos(a) * 13
      z += Math.sin(a) * 13
      a += span(-0.12, 0.12)
      const y = height(x, z)
      if (y < 6 || y > 40 || paved(x, z) || !clearOf(x, z, plan) || rnd() < 0.2) continue
      const h = span(8, 17)
      put('pine', {
        x: x + span(-3, 3),
        y: y - 0.5,
        z: z + span(-3, 3),
        h,
        w: h * span(1.1, 1.8),
        tint: rnd(),
        hue: span(0.4, 1),
        lean: 0,
      })
    }
  }
  // Boulders along the water and under the cliffs
  for (let i = 0; i < 5200; i++) {
    const z = span(-2300, 12300),
      side = rnd() < 0.5 ? -1 : 1,
      w = halfWidth(z),
      x = river(z) + side * (w + span(-26, z > 2200 ? 60 : 16)),
      y = height(x, z)
    // Never on a rock face, where a boulder would seem to float.
    if (slopeAt(x, z, y) > 0.55 || y > 40) continue
    if (y < -2.2 || Math.abs(z - RAIL) < 30) continue
    if (rnd() > 0.3 + noise(x / 60, z / 60)) continue
    const r = 0.7 + 5.2 * rnd() ** 3.2
    put('stone', {
      x,
      y: y - r * 0.32,
      z,
      w: r * span(0.85, 1.3),
      h: r * span(0.7, 1.15),
      tint: rnd(),
      hue: rnd(),
      lean: rnd(),
    })
  }
  const root = new T.Group()
  const forests: { mesh: T.InstancedMesh; centre: T.Vector3; count: number }[] = [],
    all: { mesh: T.InstancedMesh; list: Spot[] }[] = []
  const m = new T.Matrix4(),
    q = new T.Quaternion(),
    e = new T.Euler(),
    at = new T.Vector3(),
    size = new T.Vector3()
  for (const { kind, list } of cells.values()) {
    const mesh = new T.InstancedMesh(kind === 'pine' ? near : stone, looks[kind], list.length)
    mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(list.length * 3), 3)
    const sum = new T.Vector3()
    list.forEach((s, i) => {
      mesh.setMatrixAt(
        i,
        m.compose(
          at.set(s.x, s.y, s.z),
          q.setFromEuler(e.set(s.lean, s.tint * 40, s.lean * 0.7)),
          size.set(s.w, s.h, s.w),
        ),
      )
      sum.add(at)
    })
    mesh.computeBoundingSphere()
    mesh.receiveShadow = true
    mesh.castShadow = kind === 'pine'
    mesh.name = kind
    mesh.renderOrder = -13
    root.add(mesh)
    all.push({ mesh, list })
    forests.push({ mesh, centre: sum.divideScalar(list.length), count: list.length })
  }
  function shine(d: T.Vector3) {
    for (const { mesh, list } of all) {
      const c = mesh.instanceColor!
      list.forEach((s, i) =>
        c.setXYZ(i, s.tint, s.hue, land.sunlight(s.x, s.y + s.h * 0.6, s.z, d.x, d.y, d.z)),
      )
      c.needsUpdate = true
    }
  }
  function update(eye: T.Vector3) {
    for (const f of forests) {
      const d = Math.hypot(f.centre.x - eye.x, f.centre.z - eye.z)
      if (f.mesh.name === 'stone') {
        f.mesh.geometry = d < 520 ? stone : pebble
        f.mesh.visible = d < 2700
        continue
      }
      f.mesh.geometry = d < 560 ? close : d < 820 ? near : d < 1500 ? mid : far
      // Far cells show fewer, since the ground below already carries the forest's colour.
      f.mesh.count = Math.ceil(f.count * clamp(1.2 - d / 5500, 0.12, 1))
      f.mesh.castShadow = d < 560
      f.mesh.visible = d < 6500
    }
  }
  return {
    root,
    update,
    shine,
    trees: all.reduce((s, a) => s + (a.mesh.name === 'pine' ? a.list.length : 0), 0),
    dispose() {
      for (const { mesh } of all) mesh.dispose()
      for (const g of [spray, close, near, mid, far, stone, pebble]) g.dispose()
      looks.pine.dispose()
      looks.stone.dispose()
    },
  }
}
