/** Six kinds of tree with crowns of scanned leaves, instanced in tiles and thinned smoothly with distance. */
import * as T from 'three'
import type { Context } from '../contract'
import { random } from '../util'
import { makeForms } from './foliage'
import { leafMaterial, leafShadow, type Shared } from './foliage-shader'
import type { Layout } from './plan'

const TILE = 500
/** How much of each species' colour comes from the city's palette */
const TINT = [0.3, 0.3, 0.25, 0.3, 1, 0.3]

export function makeVegetation(plan: Layout, ctx: Context) {
  const root = new T.Group()
  root.name = 'trees'
  const forms = makeForms()
  const shared: Shared = {
    treeTime: { value: 0 },
    treeEye: { value: new T.Vector3(0, 600, 0) },
    treeFocal: { value: 2 },
    treeSun: { value: ctx.sky.state.direction },
    treeNor: { value: null },
    treeFine: { value: new T.Vector2(44, 0.28) },
    treeLively: { value: 1 },
  }
  const own: T.Texture[] = []
  const atlas = (name: string) => {
    const t = ctx.assets.material[name].clone()
    t.wrapS = t.wrapT = T.ClampToEdgeWrapping
    t.anisotropy = 4
    own.push(t)
    return t
  }
  shared.treeNor.value = atlas('tree_leaves_nor')
  const map = atlas('tree_leaves_col')
  const material = leafMaterial(map, shared),
    shadow = leafShadow(map, shared)

  const tiles = new Map<string, number[]>()
  const data = plan.trees
  for (let i = 0; i < data.length; i += 6) {
    const shape = Math.floor(data[i + 5] * 977) % 2
    const key = `${data[i + 4]}:${shape}:${Math.floor(data[i] / TILE)}:${Math.floor(data[i + 2] / TILE)}`
    const list = tiles.get(key)
    list ? list.push(i) : tiles.set(key, [i])
  }
  // Palette greens are painted colours; only their hue is carried over to the real leaves.
  const colours = plan.palette.trees.map((c, species) => {
    const tint = new T.Color(c)
    if (species !== 4)
      tint.multiplyScalar(1 / Math.max(0.02, tint.r * 0.2126 + tint.g * 0.7152 + tint.b * 0.0722))
    return new T.Color(1, 1, 1).lerp(tint, TINT[species])
  })
  const m4 = new T.Matrix4(),
    q = new T.Quaternion(),
    up = new T.Vector3(0, 1, 0),
    pos = new T.Vector3(),
    size = new T.Vector3(),
    tone = new T.Color()
  type Group = { mesh: T.InstancedMesh; levels: T.BufferGeometry[]; keep: number[]; box: T.Box3 }
  const groups: Group[] = []
  const note = (_: T.WebGLRenderer, __: T.Scene, camera: T.Camera) => {
    if (camera instanceof T.PerspectiveCamera) shared.treeFocal.value = camera.projectionMatrix.elements[5]
  }
  for (const [key, list] of tiles) {
    const [species, shape] = key.split(':').map(Number)
    const form = forms[species][shape]
    const mesh = new T.InstancedMesh(form.levels[0], material, list.length)
    const box = new T.Box3()
    list.forEach((i, k) => {
      const s = data[i + 3],
        t = data[i + 5],
        rnd = random(Math.floor(t * 1e7) + 1)
      pos.set(data[i], data[i + 1] - 0.15, data[i + 2])
      box.expandByPoint(pos)
      const wide = s * (0.88 + rnd() * 0.26)
      m4.compose(pos, q.setFromAxisAngle(up, t * 6.283), size.set(wide, s * (0.82 + rnd() * 0.38), wide))
      mesh.setMatrixAt(k, m4)
      mesh.setColorAt(k, tone.copy(colours[species]).offsetHSL(0, 0, species === 4 ? rnd() * 0.08 - 0.04 : 0))
    })
    mesh.computeBoundingSphere()
    mesh.castShadow = mesh.receiveShadow = true
    mesh.customDepthMaterial = shadow
    mesh.name = 'trees'
    mesh.renderOrder = -11
    mesh.onBeforeRender = note
    // Half the sprays, a little larger, are enough for a shadow.
    let full = 0
    mesh.onBeforeShadow = (_r, _o, _c, _s, g) => {
      full = g.drawRange.count
      const fixed = Math.min(full, g.userData.fixed as number)
      // Boughs, kept after the sprays, are too thin to matter to a shadow.
      const boughs = bare ? 0 : (g.userData.boughs as number)
      g.drawRange.count = fixed + Math.ceil((full - fixed - boughs) / 12) * 6
    }
    mesh.onAfterShadow = (_r, _o, _c, _s, g) => {
      g.drawRange.count = full
    }
    root.add(mesh)
    groups.push({ mesh, levels: form.levels, keep: form.keep, box })
  }
  // Low does without the boughs, which are the last of the full crowns' triangles.
  const crowns = forms
    .flat()
    .map((f) => f.levels[0])
    .filter((g) => g.userData.boughs)
    .map((g) => ({ g, whole: g.drawRange.count }))
  let bare = false
  return {
    root,
    update(seconds: number, eye: T.Vector3, lean = false) {
      bare = lean
      for (const { g, whole } of crowns) g.drawRange.count = whole - (lean ? (g.userData.boughs as number) : 0)
      const fine = shared.treeFine.value.set(lean ? 24 : 44, lean ? 0.16 : 0.28)
      shared.treeTime.value = seconds
      shared.treeLively.value = lean ? 0 : 1
      shared.treeEye.value.copy(eye)
      for (const g of groups) {
        // Enough sprays for the nearest tree of the tile; the shader does the smooth part.
        const need = T.MathUtils.clamp(
          (shared.treeFocal.value * fine.x) / Math.max(1, g.box.distanceToPoint(eye)),
          fine.y,
          1,
        )
        let level = g.keep.length - 1
        while (level > 0 && g.keep[level] < need + 0.02) level--
        g.mesh.geometry = g.levels[level]
      }
    },
    dispose() {
      for (const g of groups) g.mesh.dispose()
      forms.flat().forEach((f) => f.levels.forEach((g) => g.dispose()))
      own.forEach((t) => t.dispose())
      material.dispose()
      shadow.dispose()
    },
  }
}
