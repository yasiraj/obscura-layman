/** The ten cities of the Meridian Compact. Coordinates in metres, north toward -Z. */
import type { City, Paths } from '../contract'
import type { ObstacleTest } from './lowFlight'
export const cities = [
  {
    id: 'caldera',
    name: 'Caldera Bay',
    region: 'Western Reach',
    landmark: 'Tideglass Arena',
    terrain: 'Volcanic crescent bay, stadium and waterfront terraces',
    seed: 3179,
    extent: 4800,
    tone: '#de915a',
  },
  {
    id: 'narrows',
    name: 'The Narrows',
    region: 'North Passage',
    landmark: 'Beacon Exchange',
    terrain: 'A deep fjord, split quays and steep pine slopes',
    seed: 827,
    extent: 5200,
    tone: '#729fa9',
  },
  {
    id: 'saffron',
    name: 'Saffron',
    region: 'Sun Coast',
    landmark: 'Grand Observatory',
    terrain: 'Desert escarpment, sandstone trading quarters and a dry riverbed',
    seed: 6721,
    extent: 4800,
    tone: '#e0b475',
  },
  {
    id: 'lumen',
    name: 'Lumen',
    region: 'Eastern Seaboard',
    landmark: 'Parallax Towers',
    terrain: 'Glass towers on a dense peninsula, luminous waterfront',
    seed: 3301,
    extent: 5000,
    tone: '#739ecc',
  },
  {
    id: 'delta',
    name: 'Miro Delta',
    region: 'South Basin',
    landmark: 'Rivergate Works',
    terrain: 'Braided channels and low green floodplain islands',
    seed: 1303,
    extent: 5400,
    tone: '#7fb99b',
  },
  {
    id: 'vesta',
    name: 'Vesta',
    region: 'High Country',
    landmark: 'Crown Station',
    terrain: 'A mountain lake and an alpine city in a long valley',
    seed: 4801,
    extent: 5200,
    tone: '#a7bdc6',
  },
  {
    id: 'ferrum',
    name: 'Ferrum',
    region: 'Iron Coast',
    landmark: 'Foundry Nine',
    terrain: 'Industrial estuary, freight yards and heavy docklands',
    seed: 7757,
    extent: 5600,
    tone: '#c98468',
  },
  {
    id: 'selene',
    name: 'Selene',
    region: 'Outer Isles',
    landmark: 'Opera House',
    terrain: 'White coastal districts on a chain of lagoon islands',
    seed: 2039,
    extent: 5000,
    tone: '#69b9c5',
  },
  {
    id: 'cedar',
    name: 'Cedar Falls',
    region: 'Forest Belt',
    landmark: 'Canopy Gardens',
    terrain: 'Forest ridges cut by a river gorge and parkland',
    seed: 5623,
    extent: 5400,
    tone: '#8caf7d',
  },
  {
    id: 'axis',
    name: 'Axis Prime',
    region: 'Capital Territory',
    landmark: 'Concord Spire',
    terrain: 'Capital boulevards and a monumental central district on a wide river',
    seed: 9341,
    extent: 6000,
    tone: '#b0a1c2',
  },
] as const
export type CitySpec = (typeof cities)[number]
export type CityId = CitySpec['id']
export type Point = { x: number; z: number }
export type Lot = Point & {
  /** base height, width, depth, building height, clockwise heading (radians) */
  y: number
  w: number
  d: number
  h: number
  heading: number
  style: 'tower' | 'office' | 'old' | 'home' | 'factory'
  seed: number
}
export type MetroPlan = {
  spec: CitySpec
  height(x: number, z: number): number
  roads: Paths
  walks: Paths
  /** World locations at street level, on or adjacent to the main connected roads. */
  places: City['places']
  /** A clear 140m x 140m plaza for the signature landmark. */
  plaza: Point & { y: number }
  lots: Lot[]
}
export type MetroCity = City & {
  plan: MetroPlan
  /** Room for a rescue scene without displacing vessels already at sea. */
  rescueClear(x: number, z: number): boolean
  obstacle: ObstacleTest
}
