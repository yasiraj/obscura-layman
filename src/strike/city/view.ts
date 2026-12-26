/** What the camera can see, for leaving out instances that are off screen or too small. */
import * as T from 'three'

export type Visible = (x: number, y: number, z: number, radius: number) => boolean

export function makeView() {
  let camera: T.PerspectiveCamera | null = null,
    height = 900,
    known = false
  const matrix = new T.Matrix4(),
    frustum = new T.Frustum(),
    size = new T.Vector2()
  return {
    /** Call from a mesh's onBeforeRender: the scene update only hands over the eye, not the lens. */
    learn(renderer: T.WebGLRenderer, seen: T.Camera) {
      if (!(seen instanceof T.PerspectiveCamera)) return
      camera = seen
      height = renderer.getRenderTarget()?.height ?? renderer.getDrawingBufferSize(size).y
    },
    /** Refresh for this frame. Until a camera has been seen from this eye, everything counts as visible. */
    aim(eye: T.Vector3) {
      known = !!camera && camera.position.distanceToSquared(eye) < 1
      if (known)
        frustum.setFromProjectionMatrix(
          matrix.multiplyMatrices(camera!.projectionMatrix, camera!.matrixWorldInverse),
          camera!.coordinateSystem,
          camera!.reversedDepth,
        )
      return known
    },
    /** How much larger things look than through a 50 degree lens on a 900 line picture */
    get gain() {
      return known
        ? (camera!.projectionMatrix.elements[5] / 2.1445) * T.MathUtils.clamp(height / 900, 0.6, 1)
        : 1
    },
    sees(x: number, y: number, z: number, r: number) {
      if (!known) return true
      for (const p of frustum.planes)
        if (p.normal.x * x + p.normal.y * y + p.normal.z * z + p.constant < -r) return false
      return true
    },
  }
}
export type View = ReturnType<typeof makeView>
