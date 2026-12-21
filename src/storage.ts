import { byId } from './data'
import { layerNames } from './model'
import { duration } from './geo'
const fields: Record<string, readonly string[]> = {
  views: ['name', 'camera', 'layers', 'baseMap', 'selectedId'],
  notes: ['id', 'body', 'entityId', 'at'],
  objectSets: ['id', 'ids', 'name', 'color'],
  tasks: ['id', 'title', 'owner', 'done', 'entityId'],
  marks: ['id', 'type', 'points', 'name', 'color'],
  links: ['source', 'target', 'label'],
}
const string = (v: unknown): v is string => typeof v === 'string'
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
export const id = (v: unknown) => string(v) && byId.has(v)
const point = (v: unknown) => Array.isArray(v) && v.length === 2 && v.every(Number.isFinite)
export const base = (v: unknown) => v === 'daylight' || v === 'tactical' || v === 'satellite'
export const layers = (v: unknown) =>
  record(v) && Object.keys(v).length === layerNames.length && layerNames.every((k) => typeof v[k] === 'boolean')
export const camera = (v: unknown) =>
  record(v) &&
  Object.keys(v).length === 3 &&
  Number.isFinite(v.x) &&
  Number.isFinite(v.y) &&
  Number.isFinite(v.z) &&
  Number(v.z) > 0
export const historyRange = (v: unknown) => typeof v === 'number' && [900, 1800, 3600, 10800, 21600].includes(v)
const color = (v: unknown) => string(v) && /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(v)
export function validItem(key: string, v: unknown) {
  if (key === 'bookmarks') return id(v)
  if (key === 'read') return string(v)
  if (!record(v) || !Object.hasOwn(fields, key) || !Object.keys(v).every((k) => fields[key].includes(k)))
    return false
  if (key === 'views')
    return (
      string(v.name) &&
      camera(v.camera) &&
      layers(v.layers) &&
      base(v.baseMap) &&
      (v.selectedId === null || id(v.selectedId))
    )
  if (key === 'links') return id(v.source) && id(v.target) && string(v.label)
  if (!string(v.id) || !v.id.trim()) return false
  if (key === 'objectSets') return string(v.name) && color(v.color) && Array.isArray(v.ids) && v.ids.every(id)
  if (key === 'marks') {
    if (!Array.isArray(v.points)) return false
    const count = v.points.length
    const validShape =
      (v.type === 'pin' && count === 1) ||
      (v.type === 'ring' && count === 2) ||
      (v.type === 'line' && count >= 2) ||
      (v.type === 'polygon' && count >= 3)
    return validShape && string(v.name) && color(v.color) && v.points.every(point)
  }
  if (v.entityId !== null && !id(v.entityId)) return false
  if (key === 'notes') return string(v.body) && typeof v.at === 'number' && v.at >= 0 && v.at <= duration
  if (key === 'tasks') return string(v.title) && string(v.owner) && typeof v.done === 'boolean'
  return false
}
// Invalid or older saved values cannot block the rest of the exercise.
export function restore<T>(key: string, raw: string | null, fallback: T): T {
  if (raw === null) return fallback
  try {
    const value: unknown = JSON.parse(raw)
    if (Array.isArray(fallback))
      return Array.isArray(value) ? (value.filter((v) => validItem(key, v)) as T) : fallback
    if (typeof value !== typeof fallback) return fallback
    if (key === 'layers' && !layers(value)) return fallback
    if (key === 'basemap' && !base(value)) return fallback
    if (key === 'historyRange' && !historyRange(value)) return fallback
    if (key === 'units' && value !== 'km' && value !== 'nmi') return fallback
    return value as T
  } catch {
    return fallback
  }
}
