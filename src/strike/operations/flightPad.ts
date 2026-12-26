import { clamp } from '../util'
import type { Stick } from './pilot'

/** Read standard-mapping pads only. The keyboard remains live if a pad disconnects. */
export function controller(
  devices: () => ReadonlyArray<Gamepad | null> = () => navigator.getGamepads?.() ?? [],
) {
  let buttons = 0
  let enabled = false
  const axis = (x = 0) => Math.sign(x) * clamp((Math.abs(x) - 0.15) / 0.85)
  function read(stick: Stick, dt: number) {
    let pad: Gamepad | null | undefined
    try {
      pad = devices().find((p) => p?.connected && p.mapping === 'standard')
    } catch {
      /* A web view or embed can deny access. */
    }
    if (!pad) {
      buttons = 0
      enabled = false
      return 0
    }
    let mask = 0
    for (let i = 0; i < Math.min(17, pad.buttons.length); i++) if (pad.buttons[i].pressed) mask |= 1 << i
    const pressed = mask & ~buttons
    buttons = mask
    const d = pad.axes
    const x = axis(d[0]),
      z = -axis(d[1]),
      r = axis(d[2]),
      p = axis(d[3])
    const rise = axis((pad.buttons[7]?.value ?? 0) - (pad.buttons[6]?.value ?? 0))
    const using = mask || x || z || r || p || rise
    if (using) enabled = true
    else if (
      stick.thrust ||
      stick.strafe ||
      stick.climb ||
      stick.turn ||
      stick.yaw ||
      stick.tilt ||
      stick.brake ||
      stick.boost
    )
      enabled = false
    stick.thrust = clamp(stick.thrust + z, -1, 1)
    stick.strafe = clamp(stick.strafe + x, -1, 1)
    stick.turn = clamp(stick.turn + r, -1, 1)
    stick.tilt -= p * dt * 1.5
    stick.climb = clamp(stick.climb + rise, -1, 1)
    stick.brake ||= !!(mask & 16)
    stick.boost ||= !!(mask & 32)
    return pressed
  }
  return {
    read,
    get enabled() {
      return enabled
    },
  }
}
