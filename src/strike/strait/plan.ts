/** Where everything in Sable Strait stands and sails. */
import type { Mover } from '../contract'
import { LIGHTHOUSE, type Pad } from './relief'
const pad = (x: number, z: number, r: number, y = -1): Pad => ({ x, z, r, y })
export const launchers = [pad(1190, 150, 20), pad(-820, -760, 20)]
export const radars = [pad(1330, -330, 16), pad(-430, -760, 16)]
export const guns = [pad(1010, -120, 11), pad(-318, -545, 11), pad(-730, -560, 11)]
export const DEPOT = pad(1120, 430, 34)
export const MAST = pad(1480, 90, 16)
export const LIGHT = pad(LIGHTHOUSE.x, LIGHTHOUSE.z, 13)
export const pads = [...launchers, ...radars, ...guns, DEPOT, MAST, LIGHT]
/** Pile beacons that mark the channel: x, z */
export const BEACONS: [number, number][] = [
  [-620, 9250],
  [620, 9250],
  [-640, 5450],
  [640, 5300],
  [-560, 2330],
  [600, 2180],
  [-330, 7820],
  [330, 7060],
  [-330, 5950],
  [250, 4560],
  [-330, 3690],
  [130, 3080],
]
export const BEACON = 15
/** Low way in, between the stacks */
export const ROUTE: [number, number, number][] = [
  [0, 150, 13600],
  [80, 90, 11000],
  [-60, 65, 9100],
  [170, 60, 8050],
  [-190, 60, 7100],
  [170, 60, 6450],
  [40, 60, 5500],
  [40, 60, 4900],
  [-190, 60, 4300],
  [130, 60, 3700],
  [-160, 60, 3000],
  [-150, 60, 2300],
  [0, 65, 1300],
  [0, 70, 350],
]
const ship = (
  id: string,
  name: string,
  craft: Mover['craft'],
  side: Mover['side'],
  hp: number,
  speed: number,
  path: [number, number][],
  start = 0,
  variant = 0,
): Mover => ({ id, name, craft, variant, kind: 'ship', side, hp, speed, path, start, back: true })
export const movers: Mover[] = [
  ship(
    'freighter-0',
    'Unknown freighter',
    'freighter',
    'civilian',
    260,
    5,
    [
      [-960, 1650],
      [-1000, 2600],
      [-930, 3500],
      [-880, 4400],
    ],
    0.3,
    0,
  ),
  ship(
    'freighter-1',
    'Unknown freighter',
    'freighter',
    'civilian',
    260,
    4.5,
    [
      [1010, 3900],
      [1010, 3000],
      [900, 1650],
    ],
    0.35,
    1,
  ),
  ship(
    'freighter-2',
    'Unknown freighter',
    'freighter',
    'civilian',
    260,
    5.5,
    [
      [-760, 5560],
      [-200, 5650],
      [330, 5600],
      [720, 5700],
    ],
    0.3,
    2,
  ),
  ship(
    'corvette-0',
    'Warship',
    'corvette',
    'rival',
    220,
    8,
    [
      [-430, 120],
      [-340, 380],
      [0, 520],
      [340, 420],
      [470, 150],
    ],
    0.45,
  ),
  ship(
    'corvette-1',
    'Warship',
    'corvette',
    'rival',
    220,
    7.5,
    [
      [-620, 900],
      [-150, 1060],
      [350, 1040],
      [650, 850],
    ],
    0.7,
  ),
  ship(
    'ferry',
    'Island ferry',
    'ferry',
    'civilian',
    160,
    6,
    [
      [1180, 5010],
      [960, 5250],
      [930, 6200],
      [1010, 7300],
    ],
    0.05,
  ),
  ship(
    'skiff-0',
    'Fishing boat',
    'skiff',
    'civilian',
    40,
    3,
    [
      [1120, 4560],
      [1050, 4250],
      [1180, 3900],
    ],
    0.2,
  ),
  ship(
    'skiff-1',
    'Fishing boat',
    'skiff',
    'civilian',
    40,
    2.5,
    [
      [-900, 6050],
      [-820, 6700],
      [-900, 7300],
    ],
    0.4,
    1,
  ),
  ship(
    'skiff-2',
    'Fishing boat',
    'skiff',
    'civilian',
    40,
    3,
    [
      [760, 6750],
      [700, 7250],
    ],
    0.6,
    2,
  ),
]
