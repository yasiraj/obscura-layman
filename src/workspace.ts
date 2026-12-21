import { events, links } from './data'
import { duration } from './geo'
import { base, camera, historyRange, id, layers, validItem } from './storage'
import type { BaseMap, Camera, Layer, Link, Mark, Note, ObjectSet } from './model'
import type { Task, Viewpoint } from './mission'

export type SavedData = {
  notes: Note[]
  tasks: Task[]
  bookmarks: string[]
  views: Viewpoint[]
  marks: Mark[]
  links: Link[]
  objectSets: ObjectSet[]
  read: string[]
  basemap: BaseMap
  layers: Record<Layer, boolean>
  units: 'km' | 'nmi'
  historyRange: number
  showTime: boolean
  showActivity: boolean
  coordinates: boolean
  fullLabels: boolean
}
export type Workspace = {
  format: 'asteria.breakwater'
  version: 1
  savedAt: string
  time: number
  camera: Camera
  selectedId: string | null
  hidden: string[]
  activeList: string | null
  data: SavedData
}

export const maxFileBytes = 8 * 1024 * 1024
const lists = ['notes', 'tasks', 'bookmarks', 'views', 'marks', 'links', 'objectSets', 'read'] as const
const toggles = ['showTime', 'showActivity', 'coordinates', 'fullLabels'] as const
// This allowlist keeps an uploaded document from choosing storage keys.
const keys = [...lists, ...toggles, 'units', 'layers', 'basemap', 'historyRange'] as const
const eventIDs = new Set(events.map((e) => e.id))
const record = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)
const unique = (values: unknown[]) => values.length === new Set(values).size
const pairs = (items: Link[]) => items.map(({ source, target }) => [source, target].sort().join('/'))
const registryPairs = new Set(pairs(links))
export function parseWorkspace(raw: string): Workspace {
  if (raw.length > maxFileBytes || new TextEncoder().encode(raw).byteLength > maxFileBytes)
    throw Error('Choose a workspace file smaller than 8 MB.')
  let doc: unknown
  try {
    doc = JSON.parse(raw)
  } catch {
    throw Error('This file does not contain valid JSON. Choose an Asteria workspace backup.')
  }
  if (!record(doc) || doc.format !== 'asteria.breakwater' || doc.version !== 1)
    throw Error(
      'Choose an Operation Breakwater workspace backup. Briefing and assessment exports are separate files.',
    )
  if (
    !record(doc.data) ||
    typeof doc.savedAt !== 'string' ||
    !Number.isFinite(Date.parse(doc.savedAt)) ||
    typeof doc.time !== 'number' ||
    doc.time < 0 ||
    doc.time > duration ||
    !camera(doc.camera) ||
    (doc.selectedId !== null && !id(doc.selectedId)) ||
    !Array.isArray(doc.hidden) ||
    !doc.hidden.every(id)
  )
    throw Error('The backup has incomplete map or time information.')
  const data = doc.data
  if (
    Object.keys(data).length !== keys.length ||
    !base(data.basemap) ||
    !layers(data.layers) ||
    !historyRange(data.historyRange) ||
    !toggles.every((k) => typeof data[k] === 'boolean') ||
    (data.units !== 'nmi' && data.units !== 'km')
  )
    throw Error('The backup contains incomplete workspace settings.')
  // Restoring a portable file is all or nothing. Local startup can instead
  // salvage individual records from an older browser cache.
  for (const k of lists) {
    const rows = data[k]
    if (!Array.isArray(rows) || !rows.every((row) => validItem(k, row)))
      throw Error('The backup contains invalid records in ' + k + '. No changes were made.')
  }
  const d = data as SavedData
  const active = doc.activeList
  if (
    (active !== null && !d.objectSets.some((l) => l.id === active)) ||
    d.objectSets.some((l) => !l.ids.length || !unique(l.ids)) ||
    d.links.some((l) => l.source === l.target) ||
    !unique(pairs(d.links)) ||
    pairs(d.links).some((pair) => registryPairs.has(pair)) ||
    !unique(d.read) ||
    d.read.some((ref) => !eventIDs.has(ref)) ||
    !unique(d.bookmarks) ||
    !unique(d.views.map((v) => v.name.toLowerCase())) ||
    [d.tasks, d.notes, d.marks, d.objectSets].some((rows) => !unique(rows.map((row) => row.id)))
  )
    throw Error('The backup has duplicate records or broken links. No changes were made.')
  return doc as Workspace
}

// Write the smaller replacements first to free space. On a quota failure,
// restore every prior value before notifying React or changing the selection.
export function commitBackup(store: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>, data: SavedData) {
  const edits = keys
    .map((k) => {
      const key = 'asteria.v1.' + k,
        before = store.getItem(key),
        after = JSON.stringify(data[k])
      return { key, before, after, delta: after.length - (before?.length ?? 0) }
    })
    .filter((e) => e.after !== e.before)
    .sort((a, b) => a.delta - b.delta)
  let written = 0
  try {
    for (const entry of edits) {
      store.setItem(entry.key, entry.after)
      written++
    }
  } catch {
    for (const { key, before } of edits.slice(0, written).reverse()) {
      if (before === null) store.removeItem(key)
      else store.setItem(key, before)
    }
    throw Error('The browser could not save the backup. Check available storage and try again.')
  }
}
