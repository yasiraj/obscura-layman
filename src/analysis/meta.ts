import {
  AlertOctagon,
  AlertTriangle,
  Anchor,
  Building2,
  CircleCheck,
  CircleDashed,
  FileText,
  Hexagon,
  Info,
  Plane,
  RadioTower,
  Ship,
} from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { Entity } from '../model'
import type { LaneGroup, Severity } from './timeline'

export interface SeverityMeta {
  label: string
  icon: LucideIcon
  color: string
}

export const SEVERITY_META: Record<Severity, SeverityMeta> = {
  critical: { label: 'Critical', icon: AlertOctagon, color: '#ef6b6f' },
  warning: { label: 'Warning', icon: AlertTriangle, color: '#f0b726' },
  info: { label: 'Info', icon: Info, color: '#7fb3df' },
  success: { label: 'Resolved', icon: CircleCheck, color: '#3fbf86' },
}

export interface KindMeta {
  label: string
  plural: string
  icon: LucideIcon
  color: string
}

export const KIND_META: Record<LaneGroup['kind'], KindMeta> = {
  vessel: { label: 'Vessel', plural: 'Vessels', icon: Ship, color: '#4c90f0' },
  aircraft: { label: 'Aircraft', plural: 'Aircraft', icon: Plane, color: '#9d7fe8' },
  station: { label: 'Station', plural: 'Stations', icon: RadioTower, color: '#f0b726' },
  port: { label: 'Port', plural: 'Ports', icon: Anchor, color: '#2ec4b6' },
  organization: { label: 'Organization', plural: 'Organizations', icon: Building2, color: '#e07d4f' },
  report: { label: 'Report', plural: 'Reports', icon: FileText, color: '#abb3bf' },
  zone: { label: 'Zone', plural: 'Zones', icon: Hexagon, color: '#d6617a' },
  unlinked: { label: 'Unlinked', plural: 'Unlinked', icon: CircleDashed, color: '#8a9bab' },
}

export function entityAccent(e: Entity | null | undefined): string {
  if (!e) return KIND_META.unlinked.color
  return e.color && e.color.trim() ? e.color : (KIND_META[e.kind]?.color ?? KIND_META.unlinked.color)
}

/** Whether the map can meaningfully locate this entity. */
export function isLocatable(e: Entity | null | undefined): boolean {
  return !!e && (!!e.point || !!e.polygon?.length || !!e.track?.length)
}
