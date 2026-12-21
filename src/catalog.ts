import type { Layer, Kind, BaseMap } from './model'
import {
  Anchor,
  Plane,
  Ship,
  RadioTower,
  FileText,
  Building2,
  Hexagon,
  CircleDashed,
  Grid3x3,
  LifeBuoy,
  Route,
  Type,
  PencilLine,
  TriangleAlert,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import satellite from './assets/satellite.webp'
import tactical from './assets/tactical.webp'
import daylight from './assets/daylight.webp'

export const maps: Record<BaseMap, { title: string; src: string; desc: string }> = {
  satellite: { title: 'Satellite', src: satellite, desc: 'True color and shaded relief' },
  tactical: { title: 'Dark terrain', src: tactical, desc: 'High contrast coastal relief' },
  daylight: { title: 'Light terrain', src: daylight, desc: 'Daylight shaded relief' },
}
import { colors } from './colors'
export { colors }
export const kinds: Record<Kind, { title: string; plural: string; icon: LucideIcon }> = {
  vessel: { title: 'Vessel', plural: 'Vessels', icon: Ship },
  aircraft: { title: 'Aircraft', plural: 'Aircraft', icon: Plane },
  port: { title: 'Port', plural: 'Ports', icon: Anchor },
  station: { title: 'Station', plural: 'Stations', icon: RadioTower },
  organization: { title: 'Organization', plural: 'Organizations', icon: Building2 },
  zone: { title: 'Zone', plural: 'Zones', icon: Hexagon },
  report: { title: 'Report', plural: 'Reports', icon: FileText },
}
export const layers: Record<Layer, { title: string; icon: LucideIcon; color: string; short?: string }> = {
  vessels: { title: 'Vessels', icon: Ship, color: colors.vessel },
  aircraft: { title: 'Aircraft', icon: Plane, color: colors.air },
  response: { title: 'Response units', icon: LifeBuoy, color: colors.rescue },
  stations: { title: 'Coastal sensors', icon: RadioTower, color: colors.sensor },
  ports: { title: 'Ports & terminals', icon: Anchor, color: colors.port },
  reports: { title: 'Incident reports', icon: TriangleAlert, color: colors.warning },
  zones: { title: 'Operational zones', icon: Hexagon, color: colors.hazard },
  coverage: { title: 'Sensor coverage', icon: CircleDashed, color: colors.sensor },
  tracks: { title: 'Track history', icon: Route, color: colors.vessel },
  annotations: { title: 'Annotations', icon: PencilLine, color: colors.warning },
  grid: { title: 'Coordinate grid', icon: Grid3x3, color: '#99aaba' },
  labels: { title: 'Map labels', icon: Type, color: '#afbfd1' },
}
export const initialLayers = Object.fromEntries(Object.keys(layers).map((k) => [k, true])) as Record<
  Layer,
  boolean
>
