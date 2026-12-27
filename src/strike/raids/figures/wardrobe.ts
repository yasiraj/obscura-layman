/** Who wears what. Original, unmarked clothing in the campaign's colours. */
import type { Role } from '../art.ts'
import { Kind, type Finish, type Look } from './shapes.ts'
import type { Paint } from './surface.ts'
import type { Carry } from './motion.ts'

const skins = [
  { skin: 0xb98f79, lip: 0x9c625a, flush: 1 },
  { skin: 0x7a5441, lip: 0x70443c, flush: 0.55 },
  { skin: 0xc8a18d, lip: 0xa86a64, flush: 1.2 },
  { skin: 0x523729, lip: 0x5a3831, flush: 0.35 },
  { skin: 0x9e745a, lip: 0x87554a, flush: 0.75 },
]
const hairs = [0x2a1f18, 0x14110f, 0x5a4029, 0x1c1613, 0x8a6a45, 0x77726c]
const irises = [0x4a2e1a, 0x2c1b10, 0x4d6470, 0x24170f, 0x4f5a38]
const cloth = (c: number, rough = 0.9, detail = 0.8): Finish => [c, Kind.cloth, rough, 0, detail]
const nylon = (c: number): Finish => [c, Kind.webbing, 0.82, 0, 0.9]
const hard = (c: number, rough = 0.55, metal = 0): Finish => [c, Kind.hard, rough, metal, 0.5]
const hide = (c: number, rough = 0.6): Finish => [c, Kind.leather, rough, 0, 0.9]
const knit = (c: number): Finish => [c, Kind.knit, 0.95, 0, 1]

export type Outfit = { pieces: string[]; look: Look; paint: Paint; carry: Carry; size: number; slim: boolean }
const kit = [
  'jacket',
  'cargo',
  'boots',
  'bootsSole',
  'gloves',
  'carrier',
  'pouches',
  'radio',
  'belt',
  'holster',
  'kneepads',
]
const weapon = ['carbine', 'carbineGlass']
const face = (head: string) => [head, 'eyes', 'teeth']
const pick = <A>(list: A[], n: number) => list[((n % list.length) + list.length) % list.length]

export function outfit(role: Role, variant: number): Outfit {
  const v = Math.abs(Math.floor(variant)) || 0
  const tone = pick(
    skins,
    role === 'partner' ? v + 1 : role === 'officer' ? v * 2 : v * 3 + (role === 'civilian' ? 1 : 0),
  )
  const dark = tone.skin === 0x523729 || tone.skin === 0x7a5441
  const hair = dark ? hairs[1] : pick(hairs, v + (role === 'hostage' ? 2 : 0)),
    iris = dark ? irises[1] : pick(irises, v * 2 + 1)
  const look: Look = {
    skin: [tone.skin, Kind.skin, 0.52, 0, 0.75],
    eye: [0xffffff, Kind.eye, 0.08, 0, 0],
    hair: [hair, Kind.hair, 0.55, 0, 1],
    teeth: [0xc9bfae, Kind.hard, 0.3, 0, 0],
    mouth: [0x3a1614, Kind.skin, 0.5, 0, 0],
    lash: [0x15100d, Kind.hard, 0.8, 0, 0],
    sole: [0x17181a, Kind.leather, 0.92, 0, 0.8],
    metal: hard(0x55585c, 0.4, 0.9),
    gun: hard(0x24272b, 0.46, 0.45),
    gunb: hard(0x1b1d20, 0.62, 0.1),
    glass: hard(0x0a1420, 0.06, 0.2),
    trim: hard(0x1c1e21, 0.6),
    band: hard(0xd9d6cc, 0.5),
    mark: cloth(0xe9eef2, 0.75, 0.4),
    markb: cloth(0x2f7fd0, 0.75, 0.4),
    strap: nylon(0x24272a),
  }
  const paint: Paint = {
    brow: hair,
    brows: 0.9,
    iris,
    lip: tone.lip,
    lips: 0.55,
    stubble: 0,
    flush: tone.flush,
  }
  if (role === 'guard' || role === 'partner') {
    const ally = role === 'partner'
    const shade = ally
      ? { top: 0x59584a, legs: 0x4e4b40, rig: 0x5b503d, pouch: 0x635843, helmet: 0x4c4b3e, strap: 0x48443a }
      : pick(
          [
            {
              top: 0x33363a,
              legs: 0x2b2e32,
              rig: 0x26292d,
              pouch: 0x303338,
              helmet: 0x373b40,
              strap: 0x222427,
            },
            {
              top: 0x45474a,
              legs: 0x2f3134,
              rig: 0x2a2d30,
              pouch: 0x36393e,
              helmet: 0x33363b,
              strap: 0x3a3c3f,
            },
            {
              top: 0x303337,
              legs: 0x3c3f43,
              rig: 0x26282c,
              pouch: 0x313438,
              helmet: 0x404347,
              strap: 0x2c2e31,
            },
          ],
          v,
        )
    Object.assign(look, {
      top: cloth(shade.top),
      legs: cloth(shade.legs),
      rig: nylon(shade.rig),
      pouch: nylon(shade.pouch),
      helmet: ally ? hard(shade.helmet, 0.62) : hard(shade.helmet, 0.7),
      strap: knit(shade.strap),
      boot: hide(0x232323, 0.68),
      glove: hide(ally ? 0x4a4133 : 0x242629, 0.72),
      pad: hard(0x1f2123, 0.62),
    })
    paint.stubble = 0.5
    let headgear: string[]
    if (ally) {
      headgear = [
        ...face(pick(['headB', 'headD', 'headA'], v)),
        'helmet',
        'rails',
        'chinstrap',
        'headset',
        'scarf',
        'marks',
        'marksBlue',
      ]
      if (v % 3 === 1) {
        paint.stubble = 0
        paint.brows = 0.62
      }
    } else
      headgear = pick(
        [
          ['balaclava', 'eyeband', 'eyes', 'helmet', 'rails', 'headset', 'scarf'],
          [...face('headB'), 'beard', 'cap', 'receding', 'headset', 'scarf'],
          ['balaclava', 'eyeband', 'eyes', 'helmet', 'rails', 'goggles', 'lens', 'chinstrap', 'scarf'],
          [...face('headA'), 'helmet', 'rails', 'chinstrap', 'headset', 'scarf'],
        ],
        v,
      )
    const slim = ally && v % 3 === 1
    // the covered head still has skin round the eyes
    return {
      pieces: [...kit, ...headgear, ...weapon, ...(ally ? [] : ['band'])],
      look,
      paint,
      carry: 'carbine',
      size: slim ? 0.965 : 1,
      slim,
    }
  }
  if (role === 'officer') {
    const grey = v % 2 === 0
    look.hair = [grey ? hairs[5] : hairs[0], Kind.hair, 0.5, 0, 1]
    paint.brow = grey ? 0x4a443e : hairs[0]
    paint.stubble = 0.35
    Object.assign(look, {
      top: cloth(0x4f2b31, 0.84),
      shirt: cloth(0x2b2c30),
      legs: cloth(0x2c2e33),
      boot: hide(0x1b1a1a, 0.42),
      glove: hide(0x1d1c1c, 0.5),
      pouch: hide(0x2a211c, 0.5),
      pad: hard(0x202224),
    })
    return {
      pieces: [
        'coat',
        'undershirt',
        'slacks',
        'boots',
        'bootsSole',
        'gloves',
        'holster',
        ...face(grey ? 'headC' : 'headB'),
        pick(['part', 'crop'], v),
        'sidearm',
        'band',
      ],
      look,
      paint,
      carry: 'sidearm',
      size: 1,
      slim: false,
    }
  }
  const woman = v % 2 === 1,
    captive = role === 'hostage'
  const tops = captive
      ? [0xb5ae9d, 0x7d948e, 0xa98a50, 0x96a1ae]
      : [0x33494e, 0x7a4238, 0x4c5440, 0x6b5a78, 0x9c7c3c, 0x3b5071],
    shirts = [0xb9b6ad, 0x8393a0, 0xc2bcaf, 0x434c55],
    trousers = [0x39465c, 0x5d5344, 0x2f3338, 0x6b6757]
  Object.assign(look, {
    legs: cloth(pick(trousers, v + (captive ? 1 : 0)), 0.92),
    boot: hide(pick([0x4b3527, 0x8f8a80, 0x26272a], v), 0.6),
    shirt: knit(pick(shirts, v)),
    top: cloth(pick(tops, v), 0.9),
  })
  const set = woman
    ? pick(
        [
          ['cardigan', 'ftee', 'headD', 'bob'],
          ['blouse', 'camisole', 'headE', 'tail'],
          ['blouse', 'camisole', 'headD', 'tail'],
          ['cardigan', 'ftee', 'headE', 'bob'],
        ],
        (v - 1) / 2,
      )
    : pick(
        [
          ['openshirt', 'tee', 'headA', 'part'],
          ['sweater', 'collarshirt', 'headC', 'receding'],
          ['openshirt', 'tee', 'headB', 'curls'],
          ['sweater', 'collarshirt', 'headB', 'crop', 'beard'],
        ],
        v / 2 + (captive ? 1 : 0),
      )
  if (set[0] === 'sweater' || set[0] === 'cardigan') look.top = knit(look.top![0])
  if (set[1] === 'collarshirt' || set[1] === 'camisole') look.shirt = cloth(look.shirt![0], 0.85, 0.5)
  if (woman) {
    paint.lips = 0.85
    paint.brows = 0.62
    paint.flush *= 1.1
  } else paint.stubble = captive ? 0.55 : 0.3
  if (set.includes('receding')) {
    look.hair = [hairs[5], Kind.hair, 0.55, 0, 1]
    paint.brow = 0x5a534b
  }
  return {
    pieces: [
      set[0],
      set[1],
      woman ? 'fslacks' : 'slacks',
      'shoes',
      'shoesSole',
      set[0] === 'openshirt' ? 'hands' : 'hands:wrist',
      set[2],
      'eyes',
      'teeth',
      ...set.slice(3),
      'band',
    ],
    look,
    paint,
    carry: 'none',
    size: woman ? 0.955 : pick([1, 0.985, 1.01], v),
    slim: woman,
  }
}
