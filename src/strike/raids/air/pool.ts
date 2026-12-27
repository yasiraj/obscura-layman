/** A ring of particles that the graphics card moves by itself. The CPU only writes each one once, at birth. */
import * as T from 'three'

export type V3 = readonly [number, number, number]
export type Spark = {
  at: V3
  /** Seconds from now. */
  delay?: number
  speed?: V3
  life: number
  /** Four numbers each; every shader gives them its own meaning. */
  shape: readonly [number, number, number, number]
  tint: V3
  alpha: number
  more?: readonly [number, number, number, number]
}
const stride = 20
export function makePool(
  name: string,
  base: T.BufferGeometry,
  capacity: number,
  material: T.ShaderMaterial,
  order: number,
  /** Pieces living this long stay put: newer ones go around them while there is room. */
  keep = Infinity,
) {
  const data = new Float32Array(capacity * stride)
  const buffer = new T.InstancedInterleavedBuffer(data, stride)
  buffer.setUsage(T.DynamicDrawUsage)
  const geometry = new T.InstancedBufferGeometry()
  geometry.index = base.index
  for (const k in base.attributes) geometry.setAttribute(k, base.attributes[k])
  ;['aAt', 'aSpeed', 'aShape', 'aTint', 'aMore'].forEach((k, i) =>
    geometry.setAttribute(k, new T.InterleavedBufferAttribute(buffer, 4, i * 4)),
  )
  geometry.instanceCount = capacity
  const mesh = new T.Mesh(geometry, material)
  mesh.name = 'air ' + name
  mesh.frustumCulled = false
  mesh.matrixAutoUpdate = false
  mesh.renderOrder = order
  let next = 0,
    until = 0
  const touch = (i: number) => {
    if (buffer.updateRanges.length > 48) {
      buffer.clearUpdateRanges()
      buffer.addUpdateRange(0, data.length)
    } else buffer.addUpdateRange(i * stride, stride)
    buffer.needsUpdate = true
  }
  return {
    mesh,
    capacity,
    data,
    add(now: number, p: Spark) {
      for (let k = 0; k < capacity && data[next * stride + 7] >= keep; k++) next = (next + 1) % capacity
      const i = next
      next = (next + 1) % capacity
      const o = i * stride,
        start = now + (p.delay ?? 0)
      data.set(p.at, o)
      data[o + 3] = start
      data.set(p.speed ?? [0, 0, 0], o + 4)
      data[o + 7] = p.life
      data.set(p.shape, o + 8)
      data.set(p.tint, o + 12)
      data[o + 15] = p.alpha
      data.set(p.more ?? [0, 0, 0, 0], o + 16)
      until = Math.max(until, start + p.life)
      touch(i)
      return i
    },
    kill(i: number) {
      data[i * stride + 7] = 0
      touch(i)
    },
    /** Alive now, for tests. */
    count(now: number) {
      let n = 0
      for (let i = 0; i < capacity; i++)
        if (data[i * stride + 7] > 0 && now < data[i * stride + 3] + data[i * stride + 7]) n++
      return n
    },
    busy: (now: number) => now < until,
    dispose() {
      geometry.dispose()
      base.dispose()
      material.dispose()
    },
  }
}
export type Pool = ReturnType<typeof makePool>
