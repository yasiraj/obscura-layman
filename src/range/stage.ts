import * as T from 'three'
import type { Frame } from '../imagery/simulation'
import type { ExerciseFrame } from './exercise'
import { burstDuration, props } from './exercise'
import { makeProp } from './props'
import { clamp } from '../geo'

function glowMap() {
  const c = document.createElement('canvas')
  c.width = c.height = 128
  const g = c.getContext('2d')!
  const radial = g.createRadialGradient(64, 64, 0, 64, 64, 64)
  radial.addColorStop(0, '#ffffff')
  radial.addColorStop(0.16, '#ffffffcf')
  radial.addColorStop(0.41, '#ffffff52')
  radial.addColorStop(1, '#ffffff00')
  g.fillStyle = radial
  g.fillRect(0, 0, 128, 128)
  return new T.CanvasTexture(c)
}
function halo(texture: T.Texture, color: string) {
  const sprite = new T.Sprite(
    new T.SpriteMaterial({
      map: texture,
      color,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  sprite.renderOrder = 10
  return sprite
}
const up = new T.Vector3(0, 1, 0)
const gold = '#ffaf48',
  green = '#53f1bf'
function ring(color: string) {
  const mesh = new T.Mesh(
    new T.RingGeometry(0.966, 1, 128),
    new T.MeshBasicMaterial({
      color,
      transparent: true,
      side: T.DoubleSide,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  mesh.rotation.x = -Math.PI / 2
  return mesh
}

/** Animated game effects on a preset board. All cues are expressed as
 * fractions of a clip. These shapes have no flight or ballistics model. */
export function makeStage(get: () => ExerciseFrame) {
  const root = new T.Group()
  const texture = glowMap()
  const core = halo(texture, '#fff5cc'),
    shell = halo(texture, gold)
  const flash = halo(texture, '#ffbe5f'),
    burst = halo(texture, '#fff1cc')
  const beam = new T.Mesh(
    new T.CylinderGeometry(0.067, 0.026, 1, 9),
    new T.MeshBasicMaterial({
      color: '#fff4a2',
      transparent: true,
      blending: T.AdditiveBlending,
      depthWrite: false,
    }),
  )
  const afterglow = new T.Mesh(
    new T.CylinderGeometry(0.265, 0.03, 1, 9),
    new T.MeshBasicMaterial({
      color: '#ff8b32',
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
  )
  const active = ring(green)
  const splash = [ring('#d7ffff'), ring('#ffa34b'), ring(green)]
  const spray = new T.InstancedMesh(
    new T.IcosahedronGeometry(1, 0),
    new T.MeshBasicMaterial({
      color: '#fff3bf',
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
    }),
    132,
  )
  spray.frustumCulled = false
  const rand = (n: number) => {
    const v = Math.sin(n * 76.43 + 9) * 24348.3716
    return v - Math.floor(v)
  }
  const droplets = Array.from({ length: spray.count }, (_, i) => {
    const theta = rand(i * 49 + 0.21) * Math.PI * 2
    const r = rand(i) * 19 + 5
    return [
      Math.cos(theta) * r,
      Math.sin(theta) * r,
      rand(i * 41) * 9 + 3,
      rand(i * 31) * 0.51 + 0.58,
      rand(136 - i) * 0.19 + 0.059,
    ]
  })
  const temp = new T.Object3D(),
    mark = new T.Vector3(0, 3.08, 0),
    delta = new T.Vector3()
  const beacon = halo(texture, green)
  root.add(core, shell, flash, burst, beam, afterglow, ...splash, active, spray, beacon)
  // The visible flash, pulse trace and score rings are re-created from the
  // same timeline on every frame so a paused replay is deterministic.
  function paint(f: Frame) {
    const u = get(),
      d = f.drone
    const age = u.fired === null ? -1 : u.t - u.fired
    const pct = clamp(age / burstDuration, 0, 1)
    const impact = age - burstDuration
    const visible = age >= 0 && impact < 0.29
    core.visible = shell.visible = flash.visible = beam.visible = afterglow.visible = visible
    if (visible) {
      const k = pct * pct * (3 - 2 * pct)
      flash.position.set(d.x, d.y - 0.59, d.z)
      flash.scale.setScalar(2.81)
      flash.material.opacity = clamp(1 - age * 3.5, 0, 1)
      core.position.lerpVectors(flash.position, mark, k)
      core.scale.setScalar(0.58 + k * 2.32)
      shell.position.copy(core.position)
      shell.scale.setScalar(2.06 + k * 7)
      core.material.opacity = shell.material.opacity = clamp(1 - impact * 4, 0, 1)
      delta.subVectors(core.position, flash.position)
      const len = delta.length()
      const stretch = 0.31 + 0.44 * Math.sin(pct * Math.PI)
      beam.position.copy(core.position).addScaledVector(delta, -stretch * 0.5)
      beam.scale.set(1, Math.max(len * stretch, 0.0001), 1)
      if (len > 0.001) beam.quaternion.setFromUnitVectors(up, delta.normalize())
      afterglow.quaternion.copy(beam.quaternion)
      afterglow.position.copy(beam.position)
      afterglow.scale.copy(beam.scale)
      beam.material.opacity = 0.91 * clamp(1 - impact * 4, 0, 1)
      afterglow.material.opacity = beam.material.opacity * 0.44
    }
    const r = props[u.prop].beam * 0.338
    active.visible = beacon.visible = u.hit
    if (u.hit) {
      active.position.set(0, 2.96, 0)
      active.scale.setScalar(r)
      active.material.opacity = 0.73 + 0.24 * Math.sin(impact * 6)
      beacon.position.set(0, 3.14, 0)
      beacon.scale.setScalar(r * 1.6)
      beacon.material.opacity = 0.48 + 0.15 * Math.sin(impact * 3)
    }
    burst.visible = impact >= 0 && impact < 1.41
    burst.position.set(0, 4.3, 0)
    if (burst.visible) {
      burst.scale.setScalar(16 + impact * 32)
      burst.material.opacity = clamp(1.11 - impact * 0.92, 0, 1) ** 2
    }
    for (let i = 0; i < splash.length; i++) {
      const v = (impact - i * 0.2) / 1.52
      const m = splash[i]
      m.visible = v >= 0 && v <= 1
      m.position.set(0, 2.98 - i * 0.028, 0)
      if (m.visible) {
        m.scale.setScalar(1.2 + v * (19 + i * 3))
        m.material.opacity = (1 - v) * 0.92
      }
    }
    spray.visible = impact >= 0 && impact < 1.86
    if (spray.visible) {
      droplets.forEach(([x, z, h, rate, size], i) => {
        const u = clamp(impact * rate, 0, 1)
        const s = (1 - u * u) * size
        temp.position.set(x * u, 3 + 4 * u * (1 - u) * h, z * u)
        temp.scale.set(s, s * 2.36, s)
        temp.rotation.set(z * 0.09 + u * 1.8, 0, x * 0.068 + u * 0.5)
        temp.updateMatrix()
        spray.setMatrixAt(i, temp.matrix)
      })
      spray.instanceMatrix.needsUpdate = true
      spray.material.opacity = clamp(1 - impact * 0.49, 0, 1)
    }
  }
  return {
    root,
    make: () => makeProp(get().prop),
    paint,
    dispose: () => {
      texture.dispose()
      for (const s of [core, shell, flash, burst, beacon]) s.material.dispose()
    },
  }
}
export type Stage = ReturnType<typeof makeStage>
