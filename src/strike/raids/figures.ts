/** People for the raids: sculpted, dressed and animated here. Feet at the origin, facing -Z. */
import * as T from 'three'
import type { BodyPose, Figure, Role } from './art.ts'
import { boneNames, dress } from './figures/shapes.ts'
import { makeMotion } from './figures/motion.ts'
import { makeSurfaces, type Surfaces } from './figures/surface.ts'
import { outfit } from './figures/wardrobe.ts'
export { strideLength } from './figures/motion.ts'
/** Optional: call on a loading screen, so that the first person appears without a pause. */
export { warmSurfaces as warmFigures } from './figures/surface.ts'

/** Metres at which the light model takes over */
const FAR = 11
let surfaces: Surfaces | null = null,
  people = 0

/** Bones whose matrices are written directly by the pose, in the figure's own space. */
class Rig extends T.Skeleton {
  constructor(matrices: Float32Array) {
    const still = new T.Bone()
    super(
      Array.from({ length: boneNames.length }, () => still),
      boneNames.map(() => new T.Matrix4()),
    )
    this.boneMatrices = matrices
  }
  override update() {
    if (this.boneTexture) this.boneTexture.needsUpdate = true
  }
}

export function makeFigure(role: Role, variant: number): Figure {
  const o = outfit(role, variant)
  surfaces ??= makeSurfaces()
  people++
  const shared = surfaces,
    root = new T.Group(),
    body = new T.Group()
  root.name = 'figure-' + role
  body.scale.setScalar(o.size)
  root.add(body)
  const motion = makeMotion(o.carry, variant, o.slim),
    rig = new Rig(motion.matrices),
    material = shared.material(o.paint)
  const lod = new T.LOD(),
    clothes = [dress(o.pieces, o.look, 0), dress(o.pieces, o.look, 1)],
    still = new T.Matrix4()
  clothes.forEach((c, i) => {
    const mesh = new T.SkinnedMesh(c.geometry, material)
    mesh.bindMode = 'detached'
    mesh.bind(rig, still)
    mesh.boundingSphere = c.geometry.boundingSphere!.clone()
    mesh.boundingBox = c.geometry.boundingBox!.clone()
    mesh.castShadow = mesh.receiveShadow = true
    lod.addLevel(mesh, i ? FAR : 0, 0.08)
  })
  body.add(lod)
  let flash: T.Mesh | null = null
  const muzzle = new T.Vector3()
  if (o.carry !== 'none') {
    flash = new T.Mesh(shared.flare, shared.flash)
    flash.visible = false
    flash.renderOrder = 5
    body.add(flash)
  }
  let gone = false
  return {
    root,
    update(pose: BodyPose, dt: number) {
      if (gone) return
      motion.update(pose, dt, body)
      if (!flash) return
      const lit = pose.flash > 0.02 && pose.surrender < 0.1 && pose.down < 0.1
      flash.visible = lit
      if (!lit) return
      muzzle
        .set(0, o.carry === 'carbine' ? 0.055 : 0.03, o.carry === 'carbine' ? -0.585 : -0.17)
        .applyQuaternion(motion.gunRot)
      flash.position.copy(motion.gunPos).add(muzzle)
      flash.quaternion.copy(motion.gunRot)
      flash.rotateZ(pose.time * 37)
      flash.scale.setScalar((o.carry === 'carbine' ? 0.34 : 0.22) * (0.45 + 0.55 * pose.flash))
    },
    dispose() {
      if (gone) return
      gone = true
      root.removeFromParent()
      clothes.forEach((c) => c.release())
      rig.dispose()
      material.dispose()
      if (!--people) {
        surfaces?.dispose()
        surfaces = null
      }
    },
  }
}
