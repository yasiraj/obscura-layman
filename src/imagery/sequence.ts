import { clamp } from '../geo'
import { defaults, type CameraMode, type Optics } from './simulation'

const ease = (t: number, from: number, to: number) => {
  const x = clamp((t - from) / (to - from), 0, 1)
  return x * x * (3 - 2 * x)
}
// Lens program for the three co-timed reference clips. Only magnification
// changes here. Motion, the line of sight and the platform are from frame().
export function sequence(mode: CameraMode, t: number): Optics {
  const opt = { ...defaults, mode }
  if (mode === 'orbital') {
    opt.zoom =
      0.0023 *
      (1 + 0.27 * ease(t, 0, 3)) *
      Math.pow(94, ease(t, 2.6, 8.1)) *
      Math.pow(3.53, ease(t, 11.45, 16.6)) *
      (1 + 0.175 * ease(t, 16.6, 30))
  } else if (mode === 'drone') {
    opt.zoom = 1 + 0.184 * ease(t, 2.5, 10) - 0.143 * ease(t, 14, 24)
  } else opt.zoom = 0.967 + 0.035 * ease(t, 0, 12) - 0.054 * ease(t, 14, 29)
  return opt
}
export const recordingNames: Record<CameraMode, string> = {
  drone: 'Skylark-04-Drone',
  orbital: 'Helios-07-Satellite',
  external: 'Skylark-04-External',
}
