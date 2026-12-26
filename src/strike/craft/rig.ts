/** Turns a cached Style into live Craft instances. */
import * as T from 'three'
import type { Craft } from '../contract'
import type { Part } from './kit'
import { roadGround } from './road-detail'
import type { P3, Skin } from './sheet'
import { blur, contactShadow, flame, glass, surface, wake, type Uniforms } from './surface'

export interface Piece {
  name: string
  geometry: T.BufferGeometry
  at: P3
  rot?: P3
  /** hide above this damage */
  lose?: number
}
export type State = Parameters<Craft['update']>[1]
export interface Style {
  body: T.BufferGeometry
  skin: Skin
  half: P3
  /** centre height, for size only */
  parts?: Part[]
  pieces?: Piece[]
  glass?: T.BufferGeometry
  glassLook?: [string, number]
  /** stands on the ground, so it gets a contact shadow */
  ground?: boolean
  /** a road vehicle: at night the patch under it carries the light of its lamps too */
  road?: boolean
  /** exhaust point, length and half width of the haze trail */
  wake?: [P3, number, number]
  flame?: T.BufferGeometry
  blur?: T.BufferGeometry
  dirt?: [number, number, number, number]
  bump?: number
  tint?: string
  /** `clock` holds running angles that survive between frames. */
  animate?(rig: Rig, dt: number, state: State): void
}
const q = new T.Quaternion(),
  v = new T.Vector3(),
  one = new T.Vector3(1, 1, 1),
  e = new T.Euler(),
  a = new T.Matrix4(),
  b = new T.Matrix4()

export class Rig implements Craft {
  readonly root = new T.Group()
  readonly half: T.Vector3
  readonly piece: Record<string, T.Mesh> = {}
  readonly clock = new Float32Array(6)
  readonly uniforms: Uniforms
  private angle = new Float32Array(16)
  private material: T.MeshStandardMaterial
  private extra: T.Material[] = []
  private flame?: T.ShaderMaterial
  private pane?: T.Mesh
  private shade?: ReturnType<typeof contactShadow>
  private road?: ReturnType<typeof roadGround>
  private trail?: ReturnType<typeof wake>
  private disc?: T.Mesh
  private last = -1
  private gone = false
  constructor(
    private style: Style,
    private release: () => void,
    tint?: string,
  ) {
    this.half = new T.Vector3(...style.half)
    const size = Math.max(...style.half) * 2
    const s = surface(style.skin, size, style.dirt ?? [0.25, 0, 0.8, 0.7], style.bump)
    this.material = s.material
    this.uniforms = s.uniforms
    s.uniforms.uTint.value.set(tint ?? style.tint ?? '#ffffff')
    const body = new T.Mesh(style.body, s.material)
    body.name = 'body'
    body.castShadow = body.receiveShadow = true
    this.root.add(body)
    for (const p of style.pieces ?? []) {
      const m = new T.Mesh(p.geometry, s.material)
      m.name = p.name
      m.position.set(...p.at)
      if (p.rot) m.rotation.set(...p.rot)
      m.castShadow = m.receiveShadow = true
      this.root.add(m)
      this.piece[p.name] = m
    }
    const add = (g: T.BufferGeometry | undefined, m: () => T.Material, name: string) => {
      if (!g) return
      const mat = m()
      this.extra.push(mat)
      const mesh = new T.Mesh(g, mat)
      mesh.name = name
      this.root.add(mesh)
      return mesh
    }
    this.pane = add(style.glass, () => glass(style.glassLook?.[0], style.glassLook?.[1]), 'glass')
    this.disc = add(style.blur, blur, 'rotor-blur')
    const f = add(style.flame, () => (this.flame = flame()), 'flame')
    if (f) f.frustumCulled = false
    if (style.ground) {
      if (style.road) this.road = roadGround(this.half)
      else this.shade = contactShadow()
      const m = (this.road ?? this.shade)!.mesh
      m.name = 'contact'
      if (!style.road) m.scale.set(this.half.x * 3.1, 1, this.half.z * 2.6)
      m.position.y = 0.045
      this.root.add(m)
    }
    if (style.wake) {
      this.trail = wake(...style.wake)
      this.root.add(this.trail.mesh)
    }
    this.lamps(0)
    this.update(0, { throttle: 0, damage: 0 })
  }
  /** Turns part i about its own hinge. */
  turn(i: number, angle: number) {
    this.angle[i] = angle
  }
  private lamps(value: number, heat = 0) {
    const l = this.uniforms.uLamp.value
    l[1] = value * 6
    l[2] = 0.12 + value * 2.6
    l[3] = 0.12 + value * 5
    l[4] = heat
    l[5] = value * 1.5
  }
  update(dt: number, state: State) {
    if (this.gone) return
    const hurt = Math.min(1, Math.max(0, state.damage))
    this.uniforms.uHurt.value = hurt
    const heat = hurt > 0.95 ? 0 : state.throttle
    this.lamps(state.lamps ?? 0, heat)
    this.road?.night((state.lamps ?? 0) > 0.5 && hurt < 0.7, this.root)
    this.style.animate?.(this, hurt >= 1 ? 0 : dt, state)
    this.style.parts?.forEach((p, i) => {
      const m = this.uniforms.uPart.value[i + 1]
      if (p.lose !== undefined && hurt >= p.lose) {
        m.makeScale(0, 0, 0)
        return
      }
      const k = Math.max(0, (hurt - 0.62) / 0.38)
      m.makeTranslation(p.at[0], p.at[1], p.at[2])
      if (p.axis) m.multiply(a.makeRotationAxis(v.set(...p.axis), this.angle[i + 1]))
      if (k && (p.bend || p.shift)) {
        const r = p.bend ?? zero,
          s = p.shift ?? zero
        m.premultiply(b.makeTranslation(-p.at[0], -p.at[1], -p.at[2]))
        a.compose(
          v.set(p.at[0] + s[0] * k, p.at[1] + s[1] * k, p.at[2] + s[2] * k),
          q.setFromEuler(e.set(r[0] * k, r[1] * k, r[2] * k)),
          one,
        )
        m.premultiply(a)
      }
      m.multiply(b.makeTranslation(-p.at[0], -p.at[1], -p.at[2]))
    })
    if (this.last !== hurt) {
      for (const p of this.style.pieces ?? [])
        if (p.lose !== undefined && this.last >= p.lose !== hurt >= p.lose)
          this.piece[p.name].visible = hurt < p.lose
      if (this.pane) this.pane.visible = hurt < 0.8
      this.last = hurt
    }
    if (this.disc) {
      this.disc.visible = state.throttle > 0.05 && hurt < 0.7
      ;(this.disc.material as T.MeshBasicMaterial).opacity = 0.05 + state.throttle * 0.13
    }
    if (this.trail) {
      this.trail.mesh.visible = state.throttle > 0.05 && hurt < 0.95
      this.trail.time.value = (this.trail.time.value + dt) % 100
    }
    if (this.flame) {
      const u = this.flame.uniforms
      u.time.value = (u.time.value + dt) % 100
      u.power.value = Math.max(0, (heat - 0.55) / 0.45)
      this.root.getObjectByName('flame')!.visible = u.power.value > 0
    }
  }
  dispose() {
    if (this.gone) return
    this.gone = true
    this.root.removeFromParent()
    this.material.dispose()
    this.extra.forEach((m) => m.dispose())
    this.shade?.release()
    this.road?.release()
    this.trail?.dispose()
    this.release()
  }
}
const zero: P3 = [0, 0, 0]
