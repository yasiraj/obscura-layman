/** Room shell, irradiance atlases and wet surfaces. The sun, people and
 * local lights are drawn live over a four-bounce Cycles bake. */
import * as T from 'three'
import type { Assets } from '../assets'
import { again } from '../bytes'
import { bay, type Plan, type Finish } from './layout'
import { surfaces } from './surfaces'
import { random } from '../util'

const maps = import.meta.glob('./light/*.webp', { eager: true, query: '?url', import: 'default' }) as Record<
  string,
  string
>
const scanned = import.meta.glob('./material/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>
const decor = import.meta.glob(['./dressing/*.webp', './figures/*.webp', './surround/*.webp'], {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>
export const roomFiles = [...Object.values(maps), ...Object.values(scanned), ...Object.values(decor)]
const trim = (id: string) => id.split('/').pop()!.slice(0, -5)
/** Scan, metres per repeat, roughness, normal strength, average colour of the scan, paint, colour kept, contrast kept */
type Look = [string, number, number, number, string, string, number, number]
const sources: Partial<Record<Finish, Look>> = {
  asphalt: ['asphalt_02', 4.1, 0.91, 0.84, '#5b5955', '#5f5e5e', 0.6, 1],
  snow: ['gnd_snow', 4.2, 0.86, 1.14, '#ffffff', '#f4f7fb', 1, 1],
  soil: ['aerial_grass_rock', 3.7, 0.93, 1.04, '#ffffff', '#99866b', 1, 1],
  tile: ['floor_tiles_04', 3.2, 0.79, 0.86, '#c6a577', '#b4b0a4', 0.35, 0.8],
  oak: ['wood_floor_deck', 2.4, 0.72, 0.85, '#6e340d', '#8f6a48', 0.42, 0.72],
  slab: ['concrete_floor_worn_001', 3.85, 0.68, 1, '#565754', '#7c7c78', 0.8, 0.9],
  stone: ['concrete_wall_008', 3.8, 0.82, 0.83, '#8d866f', '#aaa79d', 0.5, 0.85],
  plaster: ['grey_plaster', 3.4, 0.8, 0.7, '#8b8572', '#c6c4bb', 0.3, 0.32],
  siding: ['corrugated_iron_02', 4.25, 0.58, 0.88, '#595851', '#878d8e', 0.55, 0.6],
  roof: ['concrete_wall_008', 4.2, 0.86, 0.4, '#8d866f', '#a9a79e', 0.35, 0.22],
}
const paints: Partial<Record<string, string>> = {
  surgery: '#ccd5d1',
  archive: '#c9c1a8',
  estate: '#dacfb8',
  departures: '#c3c9ca',
  glass: '#d9d1be',
}
/** Painted dado and stripe: only indoors, and only where such a building would have one */
const banded = new Set(['dock', 'surgery', 'pumps'])
const linear = (c: string) =>
  new T.Color(c)
    .toArray()
    .map((v) => Math.max(v, 0.001).toFixed(4))
    .join(',')
type Batch = {
  p: number[]
  n: number[]
  uv: number[]
  light: number[]
  tint: number[]
  band: number[]
  index: number[]
}
function weathering() {
  const side = 256,
    bytes = new Uint8Array(side * side * 4),
    rand = random(71469)
  const layers = [4, 8, 16, 32, 64, 128, 256].map((n) => ({
    n,
    f: Float32Array.from({ length: n * n }, () => rand()),
  }))
  const blend = (a: number, b: number, t: number) => a + (b - a) * t * t * (3 - 2 * t)
  function fractal(x: number, y: number, ratio: number) {
    let v = 0,
      sum = 0,
      w = 1
    for (const { f, n } of layers) {
      const ax = ((x + side) / side) * n,
        by = ((y + side) / side) * n,
        ix = ax | 0,
        iy = by | 0
      const row = (j: number) => blend(f[(ix % n) + (j % n) * n], f[((ix + 1) % n) + (j % n) * n], ax - ix)
      v += blend(row(iy), row(iy + 1), by - iy) * w
      sum += w
      w *= ratio
    }
    return v / sum
  }
  for (let y = 0, i = 0; y < side; y++)
    for (let x = 0; x < side; x++) {
      bytes[i++] = fractal(x, y, 0.72) * 255
      bytes[i++] = fractal(y * 9, x * 2, 0.85) * 255
      bytes[i++] = fractal(x * 5, y * 5, 0.98) * 255
      bytes[i++] = rand() * 255
    }
  const tex = new T.DataTexture(bytes, side, side, T.RGBAFormat)
  tex.wrapS = tex.wrapT = T.RepeatWrapping
  tex.generateMipmaps = true
  tex.magFilter = T.LinearFilter
  tex.minFilter = T.LinearMipmapLinearFilter
  tex.needsUpdate = true
  return tex
}

export async function makeWalls(plan: Plan, assets: Assets) {
  const { raid } = plan
  const root = new T.Group(),
    loader = new T.TextureLoader()
  const load = (url: string) => again(() => loader.loadAsync(url))
  const baked = maps['./light/' + raid.id + '.webp']
  const own: T.Texture[] = []
  const tex = { ...assets.material }
  const tasks = Object.entries(scanned).filter(([path]) =>
    plan.cells.some((r) => path.includes(sources[r.floor]![0])),
  )
  const [atlas] = await Promise.all([
    baked ? load(baked) : null,
    ...tasks.map(async ([path, url]) => {
      const t = await load(url)
      t.wrapS = t.wrapT = T.RepeatWrapping
      t.anisotropy = 8
      if (path.endsWith('diff.webp')) t.colorSpace = T.SRGBColorSpace
      const key = trim(path).replace('_diff', '_col').replace('_nor_gl', '_nor')
      tex[key] = t
      own.push(t)
    }),
  ])
  if (atlas) {
    atlas.colorSpace = T.SRGBColorSpace
    atlas.channel = 1
    atlas.minFilter = atlas.magFilter = T.LinearFilter
    atlas.generateMipmaps = false
    own.push(atlas)
  }
  const noise = weathering()
  own.push(noise)
  const batches = new Map<Finish, Batch>()
  const wet = raid.weather === 'storm' && raid.id !== 'ridge'
  for (const f of surfaces(plan).faces) {
    const b = f.block,
      key = b.finish
    let batch = batches.get(key)
    if (!batch) {
      batch = { p: [], n: [], uv: [], light: [], tint: [], band: [], index: [] }
      batches.set(key, batch)
    }
    const scale = sources[key]![1],
      i = batch.p.length / 3
    const vertical = f.normal[1] === 0
    const room = plan.byCell.get(b.cell)!
    const tint = new T.Color(1, 1, 1)
    const [q, , r] = f.points,
      front = { x: (q[0] + r[0]) / 2 + f.normal[0] * 0.8, z: (q[2] + r[2]) / 2 + f.normal[2] * 0.8 }
    const band =
      vertical &&
      key !== 'siding' &&
      banded.has(raid.id) &&
      plan.cells.some(
        (c) => c.inside && Math.abs(c.x - front.x) <= bay / 2 && Math.abs(c.z - front.z) <= bay / 2,
      )
        ? 1
        : 0
    if (key === 'siding') tint.set(raid.accent).lerp(new T.Color('#ffffff'), 0.62).multiplyScalar(1.12)
    if (key === 'roof' && f.normal[1] === 1) tint.multiplyScalar(0.5)
    if (key === 'slab' && room.at.charCodeAt(0) % 2 === 0) tint.multiplyScalar(0.92)
    for (const [j, p] of f.points.entries()) {
      batch.p.push(...p)
      batch.n.push(...f.normal)
      batch.uv.push(
        (vertical ? (f.normal[0] ? -f.normal[0] * p[2] : f.normal[2] * p[0]) : p[0]) / scale,
        (vertical ? p[1] : p[2]) / scale,
      )
      batch.light.push(...f.uv[j])
      batch.tint.push(tint.r, tint.g, tint.b)
      batch.band.push(band)
    }
    batch.index.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  const meshes: T.Mesh<T.BufferGeometry, T.MeshStandardMaterial>[] = []
  const wetMirror = { value: null as T.Texture | null },
    reflection = { value: 0 },
    matrix = { value: new T.Matrix4() }
  const mirrorMeshes: T.Mesh[] = []
  for (const [key, b] of batches) {
    const [source, , rough, strength, mean, wash, colour, contrast] = sources[key]!
    const paint = key === 'plaster' ? (paints[raid.id] ?? wash) : wash,
      neat = key === 'plaster' || key === 'roof'
    const g = new T.BufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(b.p, 3))
    g.setAttribute('normal', new T.Float32BufferAttribute(b.n, 3))
    g.setAttribute('color', new T.Float32BufferAttribute(b.tint, 3))
    g.setAttribute('uv', new T.Float32BufferAttribute(b.uv, 2))
    g.setAttribute('uv1', new T.Float32BufferAttribute(b.light, 2))
    g.setAttribute('band', new T.Float32BufferAttribute(b.band, 1))
    g.setIndex(b.index)
    const vertical = key === 'plaster' || key === 'stone' || key === 'siding'
    const rain = wet && key === 'asphalt'
    const water = rain || key === 'tile'
    const mat = new T.MeshStandardMaterial({
      map: tex[source + '_col'],
      normalMap: tex[source + '_nor'] ?? tex['coast_sand_01_nor'],
      roughnessMap: tex[source + '_rough'] ?? null,
      normalScale: new T.Vector2(strength, strength),
      roughness: rough,
      metalness: key === 'siding' ? 0.33 : water ? 0.08 : 0.02,
      vertexColors: true,
      lightMap: atlas,
      lightMapIntensity: Math.PI * 4,
    })
    mat.onBeforeCompile = (s) => {
      s.uniforms.patina = { value: noise }
      s.uniforms.badge = { value: new T.Color(raid.accent) }
      s.uniforms.wetMirror = wetMirror
      s.uniforms.reflectWeight = reflection
      s.uniforms.mirrorVP = matrix
      s.vertexShader =
        'attribute float band;varying float vBand;varying vec3 worldP;\n' +
        s.vertexShader.replace(
          '#include <begin_vertex>',
          '#include <begin_vertex>\nworldP=position;vBand=band;',
        )
      s.fragmentShader =
        'varying float vBand;varying vec3 worldP;uniform sampler2D patina;uniform vec3 badge;uniform mat4 mirrorVP;uniform float reflectWeight;uniform sampler2D wetMirror;\n' +
        s.fragmentShader
      s.fragmentShader = s.fragmentShader.replace(
        '#include <map_fragment>',
        `
    #include <map_fragment>
    // Every scan has its own cast. Keep its detail, then paint the room the colour the room should be.
    vec3 worn=diffuseColor.rgb/vec3(${linear(mean)});
    diffuseColor.rgb=vec3(${linear(paint)})*mix(vec3(1.),mix(vec3(dot(worn,vec3(.3,.59,.11))),worn,${colour.toFixed(2)}),${contrast.toFixed(2)});
    vec4 fleck=texture2D(patina,vMapUv*.79);
    vec4 grain=texture2D(patina,vMapUv*4.2);
    float grime=.36*fleck.r+.39*fleck.g+.25*grain.b;
    diffuseColor.rgb*=${neat ? 'clamp(.90+grime*.2,.9,1.05)' : 'clamp(.72+grime*.57,.68,1.14)'};
    // Pores and trowel marks, only where the eye is close enough to see them.
    float close=1.-smoothstep(.7,3.2,length(vViewPosition));
    if(close>0.)diffuseColor.rgb*=1.+close*((texture2D(patina,vMapUv*17.).b-.5)*.34+(texture2D(patina,vMapUv*5.3).g-.5)*.22);
    ${
      vertical
        ? `
     float h=worldP.y+(grain.a-.5)*.021;
     float stain=smoothstep(.49,.7,grime+.046*fleck.r);
     float edge=(1.-smoothstep(.08,.49,h*.71+grime*.29))*.58;
     diffuseColor.rgb*=1.-${neat ? '.05' : '.21'}*stain-edge*${neat ? '.5' : '.85'};
     float paint=(1.-smoothstep(1.124,1.14,h))*(1.-smoothstep(.54,.68,grime+grain.a*.033));
     float stripe=smoothstep(1.186,1.192,h)*(1.-smoothstep(1.237,1.245,h));
     vec3 tint=mix(badge,vec3(.35),.2);
     diffuseColor.rgb*=mix(vec3(1.),tint*1.38,clamp(paint*.63+stripe,0.,1.)*vBand);
    `
        : ''
    }
    ${
      water
        ? `
     float pool=${rain ? 'smoothstep(.455,.60,fleck.r+grain.b*.115)' : '.14'};
     diffuseColor.rgb*=mix(1.,.59,pool);
    `
        : ''
    }
   `,
      )
      s.fragmentShader = s.fragmentShader.replace(
        '#include <normal_fragment_maps>',
        `
    #include <normal_fragment_maps>
    if(close>0.){
     vec2 at=vMapUv*13.;float e=1.6/256.,here=texture2D(patina,at).b;
     vec2 rise=vec2(texture2D(patina,at+vec2(e,0.)).b-here,texture2D(patina,at+vec2(0.,e)).b-here);
     normal=normalize(normal-tbn*vec3(rise*close*1.1,0.));
    }
   `,
      )
      if (water)
        s.fragmentShader = s.fragmentShader
          .replace(
            '#include <roughnessmap_fragment>',
            `
    #include <roughnessmap_fragment>
    roughnessFactor=mix(roughnessFactor,.105+.13*grain.b,pool);
   `,
          )
          .replace(
            '#include <opaque_fragment>',
            `
    if(reflectWeight>.01){
     vec4 p=mirrorVP*vec4(worldP,1.);
     vec2 uv=p.xy/p.w*.5+.5+(grain.gb-.5)*(.038-.03*pool);
     float f=pow(1.-abs(normalize(cameraPosition-worldP).y),4.);
     float w=reflectWeight*smoothstep(.01,.09,min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y)));
     vec3 mirror=texture2D(wetMirror,uv).rgb;
     outgoingLight=mix(outgoingLight,mirror,clamp(w*(.08+.71*f)*pool,0.,.8));
    }
    #include <opaque_fragment>
   `,
          )
    }
    mat.customProgramCacheKey = () => key + String(wet) + paint
    const mesh = new T.Mesh(g, mat)
    mesh.receiveShadow = true
    mesh.castShadow = key !== 'asphalt' && key !== 'soil' && key !== 'snow' && key !== 'slab' && key !== 'tile'
    mat.shadowSide = T.DoubleSide
    mesh.name = 'Room / ' + key
    meshes.push(mesh)
    root.add(mesh)
    if (water) mirrorMeshes.push(mesh)
  }
  const mirror = new T.PerspectiveCamera(),
    dir = new T.Vector3(),
    up = new T.Vector3()
  let target: T.WebGLRenderTarget | undefined
  function reflect(renderer: T.WebGLRenderer, scene: T.Scene, camera: T.PerspectiveCamera, on: boolean) {
    reflection.value = 0
    if (!on || !mirrorMeshes.length) return
    if (!target)
      target = new T.WebGLRenderTarget(448, Math.round(448 / camera.aspect), { type: T.HalfFloatType })
    const h = Math.max(120, Math.round(448 / camera.aspect))
    if (target.height !== h) target.setSize(448, h)
    mirror.copy(camera, false)
    mirror.position.y = -mirror.position.y
    camera.getWorldDirection(dir)
    dir.y = -dir.y
    up.set(0, 1, 0).applyQuaternion(camera.quaternion)
    up.y = -up.y
    mirror.up.copy(up)
    mirror.lookAt(dir.add(mirror.position))
    mirror.updateMatrixWorld()
    matrix.value.multiplyMatrices(mirror.projectionMatrix, mirror.matrixWorldInverse)
    const last = renderer.getRenderTarget(),
      auto = renderer.shadowMap.autoUpdate,
      shadow = renderer.shadowMap.needsUpdate
    const visible = camera.visible
    for (const m of mirrorMeshes) m.visible = false
    camera.visible = false
    try {
      renderer.shadowMap.autoUpdate = renderer.shadowMap.needsUpdate = false
      renderer.setRenderTarget(target)
      renderer.render(scene, mirror)
    } finally {
      renderer.setRenderTarget(last)
      renderer.shadowMap.autoUpdate = auto
      renderer.shadowMap.needsUpdate = shadow
      for (const m of mirrorMeshes) m.visible = true
      camera.visible = visible
    }
    wetMirror.value = target.texture
    reflection.value = 1
  }
  return {
    root,
    reflect,
    dispose() {
      root.removeFromParent()
      for (const m of meshes) {
        m.geometry.dispose()
        m.material.dispose()
      }
      for (const t of own) t.dispose()
      target?.dispose()
    },
  }
}
