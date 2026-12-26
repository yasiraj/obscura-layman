/** Hand-flown routes, measured from the city's signature plaza. North is negative Z.
 * Each triple is east, south and elevation above sea level in metres. The first is the launch point. */
import type { CityId, Point } from '../metro/atlas'

type Route = { name: string; briefing: string; radius: number; gold: number; marks: [number, number, number][] }
export const trials: Record<CityId, Route> = {
  caldera: {
    name: 'Bay Run',
    briefing: 'Skim the bay, climb past Tideglass Arena and turn back to the sea.',
    radius: 14,
    gold: 73,
    marks: [
      [-550, 655, 28],
      [-391, 577, 32],
      [-221, 487, 41],
      [-64, 405, 32],
      [58, 309, 27],
      [93, 146, 50],
      [95, -19, 66],
      [20, -125, 74],
      [-115, -164, 82],
      [-283, -111, 99],
      [-387, 15, 89],
      [-518, 103, 84],
      [-644, 242, 62],
      [-654, 397, 32],
    ],
  },
  narrows: {
    name: 'North Passage',
    briefing: 'Follow the fjord under the cliffs. Rise over the quay and return to the water.',
    radius: 13,
    gold: 91,
    marks: [
      [-439, -756, 49],
      [-405, -580, 62],
      [-393, -412, 58],
      [-360, -247, 48],
      [-290, -113, 29],
      [-218, 3, 32],
      [-85, 100, 51],
      [105, 202, 84],
      [221, 354, 106],
      [230, 550, 94],
      [127, 650, 85],
      [-71, 678, 63],
      [-244, 574, 29],
      [-353, 417, 35],
      [-374, 238, 26],
      [-495, 79, 44],
    ],
  },
  saffron: {
    name: 'Sun Dial',
    briefing: 'Line up the south road, clear the observatory and swing through the old quarter.',
    radius: 12,
    gold: 95,
    marks: [
      [0, 795, 61],
      [0, 627, 46],
      [0, 490, 56],
      [0, 325, 45],
      [0, 167, 51],
      [0, 0, 105],
      [0, -160, 82],
      [0, -295, 58],
      [128, -388, 76],
      [292, -356, 96],
      [434, -271, 104],
      [521, -123, 94],
      [518, 46, 99],
      [405, 151, 108],
      [246, 195, 95],
      [76, 195, 86],
      [-68, 89, 58],
      [-96, -63, 45],
    ],
  },
  lumen: {
    name: 'Glass Canyon',
    briefing: 'Thread the tower district. Brake early for two tight corners at the twin spires.',
    radius: 10,
    gold: 99,
    marks: [
      [0, -875, 63],
      [0, -721, 75],
      [0, -550, 109],
      [0, -397, 124],
      [0, -244, 107],
      [0, -104, 83],
      [92, -85, 78],
      [106, 53, 90],
      [106, 210, 102],
      [112, 378, 91],
      [288, 424, 97],
      [460, 412, 123],
      [542, 322, 136],
      [542, 164, 142],
      [542, 0, 131],
      [542, -166, 113],
      [542, -358, 84],
      [548, -575, 74],
    ],
  },
  delta: {
    name: 'Three Rivers',
    briefing: 'Stay low on the channels and pull up over the bridges.',
    radius: 12,
    gold: 98,
    marks: [
      [-615, 917, 27],
      [-501, 780, 23],
      [-365, 653, 28],
      [-274, 534, 39],
      [-261, 382, 24],
      [-269, 220, 29],
      [-269, 42, 58],
      [-279, -100, 34],
      [-333, -275, 27],
      [-381, -393, 24],
      [-327, -492, 23],
      [-155, -526, 28],
      [7, -575, 52],
      [193, -622, 33],
      [375, -682, 22],
      [516, -596, 36],
      [430, -426, 27],
      [329, -279, 21],
    ],
  },
  vesta: {
    name: 'Crown Express',
    briefing: 'Come in from the water, bank around the station and climb over the clock tower.',
    radius: 12,
    gold: 102,
    marks: [
      [784, 780, 27],
      [717, 609, 28],
      [634, 482, 35],
      [520, 392, 33],
      [385, 317, 45],
      [260, 233, 78],
      [134, 151, 84],
      [0, 96, 81],
      [-167, 103, 98],
      [-319, 78, 78],
      [-433, -15, 73],
      [-484, -159, 84],
      [-418, -306, 105],
      [-254, -353, 124],
      [-114, -282, 104],
      [0, -175, 82],
      [0, -32, 126],
      [0, 117, 114],
      [0, 303, 60],
      [0, 471, 33],
    ],
  },
  ferrum: {
    name: 'Night Shift',
    briefing: 'Run the industrial waterfront and turn inside the foundry stacks.',
    radius: 11,
    gold: 111,
    marks: [
      [-913, 511, 30],
      [-759, 514, 29],
      [-565, 526, 32],
      [-380, 556, 28],
      [-204, 588, 22],
      [-37, 617, 48],
      [145, 624, 50],
      [333, 578, 68],
      [505, 476, 72],
      [588, 332, 86],
      [540, 182, 84],
      [401, 82, 65],
      [256, 28, 54],
      [111, 0, 58],
      [0, -110, 76],
      [-119, -145, 96],
      [-291, -132, 90],
      [-405, -8, 64],
      [-507, 148, 77],
      [-670, 236, 65],
    ],
  },
  selene: {
    name: 'Island Circuit',
    briefing: 'Turn out across the lagoon. Clear the sails on the final approach.',
    radius: 12,
    gold: 121,
    marks: [
      [880, -67, 45],
      [707, -26, 38],
      [556, 48, 42],
      [427, 182, 44],
      [318, 343, 52],
      [204, 435, 46],
      [37, 453, 30],
      [-125, 463, 27],
      [-304, 451, 31],
      [-452, 389, 32],
      [-585, 230, 59],
      [-719, 129, 96],
      [-747, -35, 92],
      [-701, -186, 43],
      [-598, -305, 34],
      [-450, -386, 43],
      [-301, -355, 67],
      [-179, -210, 85],
      [0, 0, 90],
      [157, 134, 82],
      [321, 206, 73],
    ],
  },
  cedar: {
    name: 'Through the Gorge',
    briefing: 'Descend along the river, then climb to the gardens on the ridge.',
    radius: 11,
    gold: 110,
    marks: [
      [-954, -4, 77],
      [-795, 12, 72],
      [-652, 62, 74],
      [-487, 143, 83],
      [-326, 249, 64],
      [-180, 340, 57],
      [-16, 427, 48],
      [176, 483, 44],
      [381, 506, 52],
      [561, 479, 43],
      [714, 413, 74],
      [755, 279, 94],
      [668, 187, 117],
      [495, 185, 134],
      [329, 142, 118],
      [174, 72, 106],
      [0, 15, 100],
      [-94, -91, 77],
      [-104, -245, 72],
      [-135, -401, 115],
    ],
  },
  axis: {
    name: 'Above Concord',
    briefing: 'Follow the central avenue and climb to the highest gate in the Compact.',
    radius: 11,
    gold: 125,
    marks: [
      [0, 899, 47],
      [0, 751, 52],
      [0, 589, 60],
      [0, 435, 85],
      [0, 274, 106],
      [0, 103, 121],
      [96, 0, 154],
      [95, -164, 177],
      [161, -352, 184],
      [298, -463, 177],
      [457, -429, 165],
      [577, -292, 175],
      [585, -138, 193],
      [516, 8, 187],
      [374, 171, 204],
      [233, 210, 235],
      [116, 110, 282],
      [0, 0, 316],
      [-165, -165, 271],
      [-292, -292, 215],
      [-419, -419, 155],
      [-576, -576, 108],
    ],
  },
}
export type Waypoint = Point & { y: number }
export type Gate = Waypoint & { fx: number; fz: number; radius: number }
export function makeCourse(id: CityId, plaza: Point) {
  const spec = trials[id]
  const marks = spec.marks.map(([x, z, y]) => ({ x: x + plaza.x, y, z: z + plaza.z }))
  let length = 0
  const gates: Gate[] = marks.slice(1).map((p, i) => {
    const a = marks[i],
      b = marks[i + 2] ?? p
    const d = Math.hypot(p.x - a.x, p.z - a.z)
    length += Math.hypot(d, p.y - a.y)
    let fx = (p.x - a.x) / d,
      fz = (p.z - a.z) / d
    if (b !== p) {
      const after = Math.hypot(b.x - p.x, b.z - p.z)
      fx += (b.x - p.x) / after
      fz += (b.z - p.z) / after
    }
    const n = Math.hypot(fx, fz)
    return { ...p, fx: fx / n, fz: fz / n, radius: spec.radius }
  })
  return {
    id,
    name: spec.name,
    briefing: spec.briefing,
    start: marks[0],
    gates,
    length,
    limits: medalTimes(id),
  }
}
export type Course = ReturnType<typeof makeCourse>
export function medalTimes(id: CityId) {
  const gold = trials[id].gold
  return [gold, Math.ceil(gold * 1.24), Math.ceil(gold * 1.64)]
}
export function medal(id: CityId, time: number) {
  const [gold, silver, bronze] = medalTimes(id)
  const shown = Math.round(time * 100) / 100
  return shown <= gold ? 'Gold' : shown <= silver ? 'Silver' : shown <= bronze ? 'Bronze' : 'Complete'
}
export const clockTime = (t: number) => {
  const centis = Math.round(Math.max(0, t) * 100)
  return (
    Math.floor(centis / 6000) +
    ':' +
    String(Math.floor(centis / 100) % 60).padStart(2, '0') +
    '.' +
    String(centis % 100).padStart(2, '0')
  )
}
