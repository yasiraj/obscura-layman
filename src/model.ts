export type Kind = 'vessel' | 'aircraft' | 'port' | 'station' | 'organization' | 'report' | 'zone'
export type Point = [number, number]
export type Entity = {
  id: string
  name: string
  kind: Kind
  subtitle: string
  color: string
  point?: Point
  course?: number
  speed?: number
  track?: Point[]
  status?: string
  photo?: string
  layer?: Layer
  radius?: number
  label?: string
  start?: number
  end?: number
  priority?: number
  properties?: Record<string, string>
  description?: string
  polygon?: Point[]
}
export type Link = { source: string; target: string; label: string }
export type MissionEvent = {
  id: string
  entityId: string
  at: number
  title: string
  detail: string
  severity: 'info' | 'warning' | 'critical' | 'success'
}
export type View = 'map' | 'imagery' | 'range' | 'graph' | 'objects' | 'timeline' | 'briefing'
export const layerNames = [
  'vessels',
  'aircraft',
  'response',
  'stations',
  'ports',
  'reports',
  'zones',
  'coverage',
  'tracks',
  'grid',
  'labels',
  'annotations',
] as const
export type Layer = (typeof layerNames)[number]
export type BaseMap = 'satellite' | 'tactical' | 'daylight'
export type Tool = 'select' | 'measure' | 'pin' | 'line' | 'polygon' | 'ring' | 'box'
export type Mark = {
  id: string
  type: Exclude<Tool, 'select' | 'box' | 'measure'>
  points: Point[]
  name: string
  color: string
}
export type Camera = { x: number; y: number; z: number }
export type Note = { id: string; entityId: string | null; at: number; body: string }
export type ObjectSet = { id: string; name: string; ids: string[]; color: string }
