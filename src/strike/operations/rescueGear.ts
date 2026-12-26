/** Wearable aid, self-inflating floats and field supplies. One mesh per article. */
import * as T from 'three'
import { Kit, box, pipe } from '../craft/kit'
import { Sheet, type P3 } from '../craft/sheet'

const orange = '#ea4314',
  piping = '#a0290b',
  canvas = '#223138',
  rubber = '#142028',
  silver = '#e0e7da'
function fabric() {
  return new Kit(new Sheet(4, 4, 1))
}
/** Soft, tapered buoyancy chambers with a folded collar, reflective tape and buckles.
 * In actor space the body faces positive Z. The waterline cuts across the lower belt. */
export function jacket() {
  const k = fabric()
  for (const d of [-1, 1]) {
    const panel = (x: number, y: number, z: number, r: number, h: number, b: number, c: string, tilt = 0) => {
      k.add(new T.SphereGeometry(1, 12, 10), { c, crease: 60 }, [x * d, y, z], [tilt, 0, d * -0.05], [r, h, b])
    }
    panel(0.083, 0.013, -0.106, 0.144, 0.208, 0.075, orange)
    panel(0.119, -0.014, 0.09, 0.105, 0.206, 0.084, orange)
    panel(0.145, 0.137, 0.006, 0.088, 0.075, 0.157, orange, 0.07)
    k.add(
      pipe(
        [
          [d * 0.14, 0.163, -0.117],
          [d * 0.147, 0.191, -0.072],
          [d * 0.147, 0.206, 0],
          [d * 0.14, 0.185, 0.105],
          [d * 0.125, 0.127, 0.148],
        ],
        0.004,
        5,
      ),
      { c: piping },
    )
    k.add(box(0.074, 0.009, 0.083, 0.003), { c: silver }, [d * 0.146, 0.207, -0.014], [0.05, 0, 0])
    k.add(box(0.064, 0.042, 0.011, 0.004), { c: silver }, [d * 0.117, 0.108, 0.156], [0.18, 0, 0])
    k.add(box(0.033, 0.17, 0.022, 0.007), { c: canvas }, [d * 0.062, -0.015, 0.143], [0.06, 0, d * -0.07])
  }
  k.add(
    pipe(
      [
        [-0.149, 0.15, -0.08],
        [-0.1, 0.14, -0.129],
        [0, 0.13, -0.148],
        [0.1, 0.14, -0.129],
        [0.149, 0.15, -0.08],
      ],
      0.041,
      9,
      true,
    ),
    { c: piping, crease: 52 },
  )
  // A narrow strap below the arm holes, and the front fastening.
  k.add(
    new T.TorusGeometry(0.207, 0.015, 6, 24).rotateX(Math.PI / 2),
    { c: rubber, crease: 65 },
    [0, -0.038, 0],
    [0, 0, 0],
    [1, 1, 0.805],
  )
  k.add(box(0.128, 0.043, 0.02, 0.006), { c: rubber }, [0, 0.035, 0.16])
  k.add(box(0.04, 0.046, 0.028, 0.004), { c: '#767f7e' }, [0, 0.035, 0.164])
  k.add(box(0.023, 0.029, 0.03, 0.004), { c: rubber }, [0, 0.035, 0.166])
  return k.build()
}
export function buoy() {
  const k = fabric()
  const r = 0.445,
    t = 0.106
  k.add(new T.TorusGeometry(r, t, 12, 56).rotateX(-Math.PI / 2), { c: '#ff4f18', crease: 56 })
  for (let i = 0; i < 4; i++) {
    const a = (Math.PI * i) / 2
    k.add(
      new T.TorusGeometry(r, t + 0.003, 12, 5, 0.32).rotateX(-Math.PI / 2),
      { c: silver, crease: 56 },
      [0, 0, 0],
      [0, a - 0.16, 0],
    )
    // A slack hand line between the four keepers.
    const arc: P3[] = []
    for (let j = 0; j <= 12; j++) {
      const f = j / 12,
        u = a + f * Math.PI * 0.5
      const d = r + t + 0.005 + 0.054 * Math.sin(Math.PI * f)
      arc.push([d * Math.cos(u), 0.013 - 0.032 * Math.sin(Math.PI * f), -d * Math.sin(u)])
    }
    k.add(pipe(arc, 0.008, 6), { c: '#e6dcc7', crease: 69 })
    k.add(
      box(0.024, 0.055, 0.04, 0.006),
      { c: '#697278' },
      [(r + t) * Math.cos(a), 0.006, -(r + t) * Math.sin(a)],
      [0, a, 0],
    )
  }
  return k.build()
}
/** A hard case bound in webbing. The same geometry rides the sling or the parachute. */
export function supplies() {
  const k = fabric()
  const base = '#ed8c1d',
    cover = '#ffb836'
  k.add(box(1.6, 1.14, 1.37, 0.06), { c: base })
  k.add(box(1.65, 0.066, 1.42, 0.019), { c: rubber }, [0, 0.404, 0])
  k.add(box(1.65, 0.17, 1.42, 0.04), { c: cover }, [0, 0.515, 0])
  k.add(box(1.65, 0.073, 1.42, 0.02), { c: canvas }, [0, -0.565, 0])
  for (const d of [-1, 1]) {
    for (const h of [-0.33, -0.12, 0.09, 0.25]) {
      k.add(box(1.5, 0.04, 0.048, 0.009), { c: cover }, [0, h, 0.687 * d])
      k.add(box(0.048, 0.04, 1.25, 0.006), { c: cover }, [d * 0.8, h, 0])
    }
    k.add(box(0.138, 1.254, 1.464, 0.018), { c: rubber }, [d * 0.55, 0, 0])
    k.add(box(0.087, 1.268, 1.47, 0.012), { c: '#35454b' }, [d * 0.55, 0, 0])
    k.add(box(0.16, 0.24, 0.027, 0.01), { c: '#a9aeaa' }, [d * 0.55, 0.342, 0.745])
    k.add(box(0.105, 0.11, 0.036, 0.004), { c: rubber }, [d * 0.55, 0.342, 0.75])
    k.add(box(0.16, 0.036, 0.04, 0.012), { c: silver }, [d * 0.55, 0.34, 0.765])
    for (const h of [-0.51, 0.33])
      for (const side of [-1, 1])
        k.add(box(0.18, 0.121, 0.162, 0.014), { c: canvas }, [d * 0.748, h, side * 0.626])
    k.add(box(0.09, 0.25, 0.44, 0.016), { c: canvas }, [d * 0.8, 0.047, 0])
    k.add(box(0.1, 0.06, 0.328, 0.016), { c: '#828f93' }, [d * 0.81, 0.086, 0])
    // A lifting eye and two small hinge plates.
    k.add(new T.TorusGeometry(0.059, 0.017, 7, 16), { c: '#adb3ad' }, [d * 0.55, 0.674, 0])
    for (const z of [-0.46, 0.46])
      k.add(box(0.134, 0.027, 0.114, 0.006), { c: '#7f888c' }, [d * 0.55, 0.642, z])
    k.add(box(0.67, 0.55, 0.03, 0.01), { c: silver }, [0, -0.058, d * 0.72])
    k.add(box(0.126, 0.402, 0.036, 0.005), { c: canvas }, [0, -0.058, d * 0.724])
    k.add(box(0.463, 0.13, 0.036, 0.005), { c: canvas }, [0, -0.058, d * 0.726])
  }
  k.add(box(0.81, 0.021, 0.81, 0.006), { c: silver }, [0, 0.609, 0])
  k.add(box(0.21, 0.028, 0.59, 0.006), { c: canvas }, [0, 0.609, 0])
  k.add(box(0.59, 0.029, 0.21, 0.006), { c: canvas }, [0, 0.609, 0])
  return k.build()
}
