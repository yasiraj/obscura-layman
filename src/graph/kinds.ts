import { Anchor, Building2, FileText, Hexagon, Plane, RadioTower, Ship } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { Entity } from '../model'

export type Kind = Entity['kind']

export const KIND_ORDER: Kind[] = ['vessel', 'aircraft', 'port', 'station', 'organization', 'report', 'zone']

export interface KindMeta {
  label: string
  plural: string
  icon: LucideIcon
  /** Fallback accent when an entity has no color of its own. */
  color: string
}

export const KIND_META: Record<Kind, KindMeta> = {
  vessel: { label: 'Vessel', plural: 'Vessels', icon: Ship, color: '#4c90f0' },
  aircraft: { label: 'Aircraft', plural: 'Aircraft', icon: Plane, color: '#9d7fe8' },
  port: { label: 'Port', plural: 'Ports', icon: Anchor, color: '#2ec4b6' },
  station: { label: 'Station', plural: 'Stations', icon: RadioTower, color: '#f0b726' },
  organization: { label: 'Organization', plural: 'Organizations', icon: Building2, color: '#e07d4f' },
  report: { label: 'Report', plural: 'Reports', icon: FileText, color: '#abb3bf' },
  zone: { label: 'Zone', plural: 'Zones', icon: Hexagon, color: '#d6617a' },
}

export function kindMeta(kind: string): KindMeta {
  return (KIND_META as Record<string, KindMeta | undefined>)[kind] ?? KIND_META.report
}

export function entityColor(e: Entity): string {
  return e.color && e.color.trim() ? e.color : kindMeta(e.kind).color
}
