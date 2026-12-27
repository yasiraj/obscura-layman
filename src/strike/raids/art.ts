/** Shared art contracts. World coordinates are metres, Y up, local forward is -Z. */
import type * as T from 'three'

export type Equipment = 'carbine' | 'compact' | 'sidearm'
export type HandPose = {
  weapon: Equipment
  time: number
  aim: number // 0 relaxed, 1 centred sight
  pace: number // normalized movement speed
  stride: number // phase, radians
  sprint: number // 0..1
  recoil: number // 0..1 kick
  flash: number // muzzle flash intensity 0..1
  reload: number // -1 idle, otherwise 0..1 progress
  lower: number // obstruction/use/weapon change 0..1
  swayX: number // signed normalized pointer motion -1..1
  swayY: number
  lean: number // signed -1..1
  torch: boolean
  night: boolean
}
export interface ViewModel {
  root: T.Group // attached to camera, FOV 68 degrees vertical -> 49 when aimed, near .035m
  update(pose: HandPose, dt: number): void
  dispose(): void
}
export type Role = 'guard' | 'officer' | 'hostage' | 'partner' | 'civilian'
export type BodyPose = {
  time: number
  stride: number // radians
  pace: number // 0..1
  aim: number // 0..1
  pitch: number // radians up positive
  crouch: number // 0..1
  surrender: number // 0..1
  bound: number // 0..1
  down: number // 0..1
  flinch: number // 0..1
  flash: number // muzzle
  talk: number // 0..1
}
export interface Figure {
  root: T.Group // feet at origin, 1.78 m tall. Parent handles world transform, shadow and visibility
  update(pose: BodyPose, dt: number): void
  dispose(): void
}
export type PropKind =
  | 'pallet'
  | 'crate'
  | 'drums'
  | 'barrier'
  | 'generator'
  | 'console'
  | 'desk'
  | 'locker'
  | 'shelves'
  | 'sofa'
  | 'bed'
  | 'table'
  | 'trolley'
  | 'car'
  | 'truck'
  | 'planter'
  | 'lamp'
  | 'pipes'
  | 'aircon'
  | 'luggage'
  | 'rubble'
  | 'equipment'
  | 'extinguisher'
  | 'plant'
export type Prop = {
  kind: PropKind
  x: number
  y: number
  z: number
  w: number
  h: number
  d: number
  yaw: number
  variant: number
}
export interface Dressing {
  root: T.Group
  dispose(): void
}
