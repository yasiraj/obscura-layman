import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type {
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
  ReactNode,
} from 'react'
import {
  ChevronRight,
  Crosshair,
  EyeOff,
  Focus,
  GitFork,
  Keyboard,
  LayoutGrid,
  LocateFixed,
  Maximize,
  Network,
  Orbit,
  Pin,
  PinOff,
  RefreshCw,
  RotateCcw,
  Route,
  Search,
  Tags,
  Target,
  Undo2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import type { Entity, Link } from '../model'
import { KIND_ORDER, entityColor, kindMeta } from './kinds'
import type { Kind } from './kinds'
import {
  ALPHA_DECAY,
  ALPHA_MIN,
  LINK_DIST,
  boundsOf,
  forceStep,
  groupedLayout,
  hash01,
  hierarchyLayout,
  radialLayout,
  runForce,
} from './layout'
import type { GroupHeader, NodeState, Pt, SimEdge } from './layout'
import { findPath, searchObjects } from './path'
import { PathPanel } from './PathPanel'
import type { PathPair } from './PathPanel'
import './graph.css'

export interface GraphProps {
  entities: Entity[]
  links: Link[]
  selectedId: string | null
  onSelect: (id: string | null) => void
  onLocate: (id: string) => void
}

type LayoutMode = 'force' | 'radial' | 'hierarchy' | 'grouped'

interface View {
  x: number
  y: number
  k: number
}

interface GEdge {
  key: string
  source: string
  target: string
  label: string
}

interface Interaction {
  kind: 'node' | 'pan' | 'badge'
  id: string | null
  sx: number
  sy: number
  ox: number
  oy: number
  moved: boolean
}

interface MenuState {
  id: string
  x: number
  y: number
}

interface Tween {
  from: Map<string, Pt>
  to: Map<string, Pt>
  start: number
  dur: number
}

interface ViewTween {
  from: View
  to: View
  start: number
  dur: number
}

/** Everything a revealed path may disturb, so that undoing it puts the graph back exactly. */
interface PathSnapshot {
  layout: LayoutMode
  nonce: number
  positions: Map<string, Pt>
  headers: GroupHeader[]
  view: View
  size: { w: number; h: number }
  unfiltered: Kind[]
}

interface HistoryEntry {
  visible: Set<string>
  path?: PathSnapshot
}

/** Canvas width covered by the path panel, including its margins. */
const PATH_INSET = 304
const MINI = { w: 168, h: 108 }
const HALF = 17 // node box half-size in world units
const INITIAL_CAP = 44
const initialCap = () => (window.innerWidth < 620 ? 1 : INITIAL_CAP)
const MIN_K = 0.12
const MAX_K = 3
const LAYOUTS: { mode: LayoutMode; label: string; icon: typeof Orbit }[] = [
  { mode: 'force', label: 'Force-directed', icon: Orbit },
  { mode: 'radial', label: 'Radial from focus', icon: Target },
  { mode: 'hierarchy', label: 'Hierarchy from focus', icon: GitFork },
  { mode: 'grouped', label: 'Grouped by type', icon: LayoutGrid },
]

const easeInOut = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2)

function truncate(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1).trimEnd()}…` : s
}

function pickSeed(entities: Entity[], selectedId: string | null, byId: Map<string, Entity>): string | null {
  if (selectedId && byId.has(selectedId)) return selectedId
  return (entities.find((e) => e.kind === 'vessel') ?? entities[0])?.id ?? null
}

/** Seed + all 1-hop neighbours + the best-connected 2-hop neighbours, capped. */
function neighbourhood(seed: string, adj: Map<string, Set<string>>, cap: number): Set<string> {
  const set = new Set<string>([seed])
  const hop1 = [...(adj.get(seed) ?? [])]
  for (const id of hop1) {
    if (cap === 1 && set.size >= 9) break
    set.add(id)
  }
  const score = new Map<string, number>()
  for (const a of hop1) {
    for (const b of adj.get(a) ?? []) {
      if (!set.has(b)) score.set(b, (score.get(b) ?? 0) + 1)
    }
  }
  const ranked = [...score.entries()].sort(
    (a, b) =>
      b[1] - a[1] || (adj.get(b[0])?.size ?? 0) - (adj.get(a[0])?.size ?? 0) || a[0].localeCompare(b[0]),
  )
  for (const [id] of ranked) {
    if (set.size >= cap) break
    set.add(id)
  }
  return set
}

export default function Graph({ entities, links, selectedId, onSelect, onLocate }: GraphProps) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, '')
  const rootRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const searchRef = useRef<HTMLInputElement>(null)

  // ---------- Data ----------
  const byId = useMemo(() => new Map(entities.map((e) => [e.id, e])), [entities])
  const { adj, edges } = useMemo(() => {
    const adjacency = new Map<string, Set<string>>()
    const list: GEdge[] = []
    const seen = new Set<string>()
    for (const l of links) {
      if (l.source === l.target || !byId.has(l.source) || !byId.has(l.target)) continue
      const key = `${l.source}␟${l.target}␟${l.label}`
      if (seen.has(key)) continue
      seen.add(key)
      list.push({ key, source: l.source, target: l.target, label: l.label })
      if (!adjacency.has(l.source)) adjacency.set(l.source, new Set())
      if (!adjacency.has(l.target)) adjacency.set(l.target, new Set())
      adjacency.get(l.source)?.add(l.target)
      adjacency.get(l.target)?.add(l.source)
    }
    return { adj: adjacency, edges: list }
  }, [links, byId])

  // ---------- Working set & UI state ----------
  const [visible, setVisible] = useState<Set<string>>(() => {
    const seed = pickSeed(entities, selectedId, byId)
    return seed ? neighbourhood(seed, adj, initialCap()) : new Set()
  })
  const [hiddenKinds, setHiddenKinds] = useState<Set<Kind>>(() => new Set())
  const [layout, setLayout] = useState<LayoutMode>('force')
  const [layoutNonce, setLayoutNonce] = useState(0)
  const [showEdgeLabels, setShowEdgeLabels] = useState(true)
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 })
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [hoverId, setHoverId] = useState<string | null>(null)
  const [hoverEdge, setHoverEdge] = useState<string | null>(null)
  const [menu, setMenu] = useState<MenuState | null>(null)
  const [query, setQuery] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [activeResult, setActiveResult] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [canUndo, setCanUndo] = useState(false)
  const [headers, setHeaders] = useState<GroupHeader[]>([])
  const [pathOpen, setPathOpen] = useState(false)
  const [pathPair, setPathPair] = useState<PathPair | null>(null)
  const [, setFrame] = useState(0)

  // ---------- Mutable engine state ----------
  const posRef = useRef(new Map<string, NodeState>())
  const viewRef = useRef(view)
  const sizeRef = useRef(size)
  const alphaRef = useRef(0)
  const tweenRef = useRef<Tween | null>(null)
  const viewTweenRef = useRef<ViewTween | null>(null)
  const rafRef = useRef<number | null>(null)
  const interRef = useRef<Interaction | null>(null)
  const historyRef = useRef<HistoryEntry[]>([])
  const visibleRef = useRef(visible)
  const pendingFitRef = useRef(true)
  const fullRunRef = useRef(true)
  const freshRef = useRef(new Set<string>())
  const focusRef = useRef<string | null>(selectedId)
  const displayedRef = useRef<string[]>([])
  const simEdgesRef = useRef<{ s: string; t: string }[]>([])
  const layoutRef = useRef(layout)
  const pathInputRef = useRef<HTMLInputElement>(null)
  const pathInsetRef = useRef(0)
  const pathIdsRef = useRef<string[] | null>(null)
  const revealRef = useRef<string[] | null>(null)
  const restoreRef = useRef<PathSnapshot | null>(null)
  visibleRef.current = visible
  layoutRef.current = layout
  pathInsetRef.current = pathOpen ? PATH_INSET : 0

  const bump = useCallback(() => setFrame((f) => (f + 1) % 1_000_000), [])
  const applyView = useCallback((v: View) => {
    viewRef.current = v
    setView(v)
  }, [])

  // ---------- Derived (displayed) graph ----------
  const displayedIds = useMemo(
    () =>
      [...visible]
        .filter((id) => {
          const e = byId.get(id)
          return e && !hiddenKinds.has(e.kind)
        })
        .sort(),
    [visible, byId, hiddenKinds],
  )
  const displayedSet = useMemo(() => new Set(displayedIds), [displayedIds])
  const displayedEdges = useMemo(
    () => edges.filter((e) => displayedSet.has(e.source) && displayedSet.has(e.target)),
    [edges, displayedSet],
  )
  const displayedAdj = useMemo(() => {
    const m = new Map<string, Set<string>>()
    for (const e of displayedEdges) {
      if (!m.has(e.source)) m.set(e.source, new Set())
      if (!m.has(e.target)) m.set(e.target, new Set())
      m.get(e.source)?.add(e.target)
      m.get(e.target)?.add(e.source)
    }
    return m
  }, [displayedEdges])
  displayedRef.current = displayedIds
  simEdgesRef.current = displayedEdges.map((e) => ({ s: e.source, t: e.target }))

  // Recomputed when links change, so an association added while the path is open is respected.
  const pathResult = useMemo(
    () => (pathPair ? findPath(edges, pathPair.from, pathPair.to) : null),
    [edges, pathPair],
  )
  const path = useMemo(() => {
    if (pathResult?.status !== 'found') return null
    return {
      ids: pathResult.ids,
      step: new Map(pathResult.ids.map((id, i) => [id, i + 1])),
      edges: new Set(pathResult.hops.flatMap((h) => h.links.map((l) => l.key))),
    }
  }, [pathResult])
  pathIdsRef.current = path?.ids ?? null

  const filteredOut = visible.size - displayedIds.length
  const sortKey = useCallback((id: string) => `${byId.get(id)?.kind ?? ''}|${byId.get(id)?.name ?? id}`, [byId])

  const hiddenNeighbours = useCallback(
    (id: string): string[] => [...(adj.get(id) ?? [])].filter((n) => !visible.has(n)),
    [adj, visible],
  )

  // ---------- Animation loop ----------
  const loop = useCallback(
    (now: number) => {
      rafRef.current = null
      let active = false

      const tw = tweenRef.current
      if (tw) {
        const t = Math.min(1, (now - tw.start) / tw.dur)
        const e = easeInOut(t)
        for (const [id, to] of tw.to) {
          const p = posRef.current.get(id)
          if (!p) continue
          const from = tw.from.get(id) ?? to
          p.x = from.x + (to.x - from.x) * e
          p.y = from.y + (to.y - from.y) * e
        }
        if (t < 1) active = true
        else tweenRef.current = null
      }

      if (layoutRef.current === 'force' && alphaRef.current > ALPHA_MIN && !tweenRef.current) {
        const ids = displayedRef.current
        const index = new Map(ids.map((id, i) => [id, i]))
        const nodes = ids.map((id) => posRef.current.get(id)).filter((p): p is NodeState => !!p)
        if (nodes.length === ids.length) {
          const se: SimEdge[] = []
          for (const e of simEdgesRef.current) {
            const s = index.get(e.s)
            const t = index.get(e.t)
            if (s !== undefined && t !== undefined) se.push({ s, t })
          }
          for (let i = 0; i < 2; i++) {
            forceStep(nodes, se, alphaRef.current)
            alphaRef.current *= 1 - ALPHA_DECAY
          }
        }
        if (alphaRef.current > ALPHA_MIN) active = true
        else for (const p of posRef.current.values()) p.mobility = 1
      }

      const vt = viewTweenRef.current
      if (vt) {
        const t = Math.min(1, (now - vt.start) / vt.dur)
        const e = easeInOut(t)
        // Interpolate zoom geometrically for a smooth feel.
        const k = vt.from.k * Math.pow(vt.to.k / vt.from.k, e)
        applyView({ x: vt.from.x + (vt.to.x - vt.from.x) * e, y: vt.from.y + (vt.to.y - vt.from.y) * e, k })
        if (t < 1) active = true
        else viewTweenRef.current = null
      }

      bump()
      if (active) rafRef.current = requestAnimationFrame((t) => loopRef.current(t))
    },
    [applyView, bump],
  )
  const loopRef = useRef(loop)
  loopRef.current = loop
  const ensureLoop = useCallback(() => {
    if (rafRef.current === null) rafRef.current = requestAnimationFrame((t) => loopRef.current(t))
  }, [])
  useEffect(
    () => () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current)
    },
    [],
  )

  // ---------- View helpers ----------
  const animateView = useCallback(
    (to: View, dur = 420) => {
      viewTweenRef.current = { from: { ...viewRef.current }, to, start: performance.now(), dur }
      ensureLoop()
    },
    [ensureLoop],
  )

  const fitTo = useCallback(
    (points: Pt[], animate = true) => {
      const { w, h } = sizeRef.current
      const b = boundsOf(points)
      if (!b || w < 10 || h < 10) return
      const left = w - pathInsetRef.current > 320 ? pathInsetRef.current : 0
      const room = w - left
      const padX = room < 520 ? 10 : room < 750 ? 35 : 65
      const padTop = w < 360 ? 105 : w < 640 ? 86 : 64
      const bw = b.maxX - b.minX + (w < 640 ? 146 : 140) // room for labels
      const bh = b.maxY - b.minY + 80
      const cx = (b.minX + b.maxX) / 2
      const cy = (b.minY + b.maxY) / 2 + 10
      const frame = (padBottom: number): View => {
        const k = Math.max(
          MIN_K,
          Math.min(w < 640 ? 1.03 : 1.35, (room - padX * 2) / bw, (h - padTop - padBottom) / bh),
        )
        return { k, x: left + room / 2 - cx * k, y: padTop + (h - padTop - padBottom) / 2 - cy * k }
      }
      let to = frame(w < 360 ? 100 : w < 640 ? 85 : 70)
      // The path panel squeezes objects to the right; lift them if the minimap would cover one.
      const covered = (p: Pt) =>
        to.x + p.x * to.k > w - MINI.w - 60 && to.y + (p.y + HALF + 30) * to.k > h - MINI.h - 16
      if (left && points.some(covered)) to = frame(MINI.h + 36)
      if (animate) animateView(to)
      else applyView(to)
    },
    [animateView, applyView],
  )

  const fit = useCallback(() => {
    const pts = displayedRef.current.map((id) => posRef.current.get(id)).filter((p): p is NodeState => !!p)
    fitTo(pts)
  }, [fitTo])

  /** Where the objects are, or where a running transition is taking them. */
  const settledPoints = useCallback(
    (ids: string[]) =>
      ids.map((id) => tweenRef.current?.to.get(id) ?? posRef.current.get(id)).filter((p): p is Pt => !!p),
    [],
  )

  const centerOn = useCallback(
    (id: string, minK?: number) => {
      const p = posRef.current.get(id)
      if (!p) return
      const { w, h } = sizeRef.current
      const k = Math.max(viewRef.current.k, minK ?? 0)
      animateView({ k, x: w / 2 - p.x * k, y: h / 2 - p.y * k })
    },
    [animateView],
  )

  const zoomBy = useCallback(
    (factor: number, cx?: number, cy?: number, animate = true) => {
      const v = viewTweenRef.current?.to ?? viewRef.current
      const { w, h } = sizeRef.current
      const px = cx ?? w / 2
      const py = cy ?? h / 2
      const k = Math.max(MIN_K, Math.min(MAX_K, v.k * factor))
      const wx = (px - v.x) / v.k
      const wy = (py - v.y) / v.k
      const to = { k, x: px - wx * k, y: py - wy * k }
      if (animate) animateView(to, 220)
      else {
        viewTweenRef.current = null
        applyView(to)
      }
    },
    [animateView, applyView],
  )

  // ---------- Size ----------
  useLayoutEffect(() => {
    const el = rootRef.current
    if (!el) return
    const update = () => {
      const r = el.getBoundingClientRect()
      const next = { w: Math.round(r.width), h: Math.round(r.height) }
      const prev = sizeRef.current
      sizeRef.current = next
      setSize(next)
      if (
        next.w > 0 &&
        posRef.current.size &&
        (Math.abs(prev.w - next.w) > 30 || Math.abs(prev.h - next.h) > 60)
      ) {
        // Preserve pins, but re-fit after a sidebar or orientation change.
        const shown = displayedRef.current
        const chain = pathIdsRef.current?.filter((id) => shown.includes(id)) ?? []
        if (chain.length) viewTweenRef.current = null
        fitTo(settledPoints(chain.length ? chain : shown), false)
      }
    }
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [fitTo, settledPoints])

  // ---------- Working-set mutations ----------
  const commit = useCallback((next: Set<string>, path?: PathSnapshot) => {
    const prev = visibleRef.current
    if (!path && next.size === prev.size && [...next].every((id) => prev.has(id))) return
    historyRef.current.push({ visible: prev, path })
    if (historyRef.current.length > 40) historyRef.current.shift()
    setCanUndo(true)
    for (const id of next) if (!prev.has(id)) freshRef.current.add(id)
    setVisible(next)
  }, [])

  const undo = useCallback(() => {
    const prev = historyRef.current.pop()
    setCanUndo(historyRef.current.length > 0)
    if (!prev) return
    setVisible(prev.visible)
    const snapshot = prev.path
    if (!snapshot) return
    restoreRef.current = snapshot
    if (snapshot.unfiltered.length) setHiddenKinds((h) => new Set([...h, ...snapshot.unfiltered]))
    setPathPair(null)
    setPathOpen(false)
    rootRef.current?.focus({ preventScroll: true })
    bump()
  }, [bump])

  const expand = useCallback(
    (id: string, kind?: Kind) => {
      const add = [...(adj.get(id) ?? [])].filter(
        (n) => !visibleRef.current.has(n) && (!kind || byId.get(n)?.kind === kind),
      )
      if (!add.length) return
      focusRef.current = id
      commit(new Set([...visibleRef.current, ...add]))
      if (kind) setHiddenKinds((h) => (h.has(kind) ? new Set([...h].filter((k) => k !== kind)) : h))
    },
    [adj, byId, commit],
  )

  const hide = useCallback(
    (id: string) => {
      const next = new Set(visibleRef.current)
      next.delete(id)
      commit(next)
      if (id === selectedId) onSelect(null)
    },
    [commit, onSelect, selectedId],
  )

  const isolate = useCallback(
    (id: string) => {
      const keep = new Set<string>([id])
      for (const n of adj.get(id) ?? []) if (visibleRef.current.has(n)) keep.add(n)
      focusRef.current = id
      commit(keep)
      pendingFitRef.current = true
    },
    [adj, commit],
  )

  const reset = useCallback(() => {
    const seed = pickSeed(entities, selectedId, byId)
    if (!seed) return
    for (const p of posRef.current.values()) p.fixed = false
    posRef.current.clear()
    focusRef.current = seed
    pendingFitRef.current = true
    fullRunRef.current = true
    setHiddenKinds(new Set())
    commit(neighbourhood(seed, adj, initialCap()))
    setLayoutNonce((n) => n + 1)
  }, [adj, byId, commit, entities, selectedId])

  const addToGraph = useCallback(
    (id: string) => {
      const e = byId.get(id)
      if (!e) return
      if (!visibleRef.current.has(id)) commit(new Set([...visibleRef.current, id]))
      if (hiddenKinds.has(e.kind)) setHiddenKinds((h) => new Set([...h].filter((k) => k !== e.kind)))
      onSelect(id)
      requestAnimationFrame(() => requestAnimationFrame(() => centerOn(id, 0.8)))
    },
    [byId, centerOn, commit, hiddenKinds, onSelect],
  )

  // ---------- Path between two objects ----------
  /** Bring a chain onto the graph as one undoable change, then frame it. */
  const revealPath = useCallback(
    (ids: string[]) => {
      const added = ids.filter((id) => !visibleRef.current.has(id))
      const kinds = new Set(ids.map((id) => byId.get(id)?.kind))
      const unfiltered = [...hiddenKinds].filter((kd) => kinds.has(kd))
      if (added.length || unfiltered.length) {
        revealRef.current = ids
        commit(new Set([...visibleRef.current, ...added]), {
          layout,
          nonce: layoutNonce,
          positions: new Map([...posRef.current].map(([id, p]) => [id, { x: p.x, y: p.y }])),
          headers,
          view: viewRef.current,
          size: sizeRef.current,
          unfiltered,
        })
        if (unfiltered.length) setHiddenKinds((h) => new Set([...h].filter((kd) => !unfiltered.includes(kd))))
      } else fitTo(settledPoints(ids))
      return { added, unfiltered: unfiltered.map((kd) => kindMeta(kd).plural) }
    },
    [byId, commit, fitTo, headers, hiddenKinds, layout, layoutNonce, settledPoints],
  )

  const openPath = useCallback(() => {
    setMenu(null)
    setPathPair(null)
    setPathOpen(true)
    pathInputRef.current?.focus({ preventScroll: true })
  }, [])

  const closePath = useCallback(() => {
    setPathPair(null)
    setPathOpen(false)
    rootRef.current?.focus({ preventScroll: true })
  }, [])

  const runPath = useCallback(
    (from: string, to: string) => {
      const found = findPath(edges, from, to)
      const change = found.status === 'found' ? revealPath(found.ids) : { added: [], unfiltered: [] }
      setPathPair({ from, to, ...change })
      // The search field is about to unmount; keep graph shortcuts working.
      rootRef.current?.focus({ preventScroll: true })
    },
    [edges, revealPath],
  )

  const showPath = useCallback(() => {
    if (!path) return
    const change = revealPath(path.ids)
    if (change.added.length || change.unfiltered.length) setPathPair((p) => p && { ...p, ...change })
  }, [path, revealPath])

  const togglePin = useCallback(
    (id: string) => {
      const p = posRef.current.get(id)
      if (!p) return
      p.fixed = !p.fixed
      if (!p.fixed && layoutRef.current === 'force') {
        alphaRef.current = Math.max(alphaRef.current, 0.25)
        ensureLoop()
      }
      bump()
    },
    [bump, ensureLoop],
  )

  const chooseLayout = useCallback((mode: LayoutMode) => {
    focusRef.current = null
    pendingFitRef.current = true
    if (mode === 'force') fullRunRef.current = false
    setLayout(mode)
    setLayoutNonce((n) => n + 1)
  }, [])

  const rerunLayout = useCallback(() => {
    for (const p of posRef.current.values()) p.fixed = false
    pendingFitRef.current = true
    if (layoutRef.current === 'force') {
      fullRunRef.current = true
      // Re-seed positions so the run is a genuinely fresh one.
      posRef.current.clear()
    }
    setLayoutNonce((n) => n + 1)
  }, [])

  // Reseed if the dataset arrives later or is swapped out.
  useEffect(() => {
    const valid = [...visibleRef.current].filter((id) => byId.has(id))
    if (valid.length === visibleRef.current.size && valid.length > 0) return
    if (valid.length > 0) {
      setVisible(new Set(valid))
      return
    }
    const seed = pickSeed(entities, selectedId, byId)
    if (!seed) return
    posRef.current.clear()
    historyRef.current = []
    setCanUndo(false)
    focusRef.current = seed
    pendingFitRef.current = true
    fullRunRef.current = true
    setVisible(neighbourhood(seed, adj, initialCap()))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [byId, adj])

  // External selection: bring the object (and its 1-hop) into the graph and pan to it if off-screen.
  const lastSelRef = useRef<string | null>(selectedId)
  useEffect(() => {
    if (selectedId === lastSelRef.current) return
    lastSelRef.current = selectedId
    if (!selectedId || !byId.has(selectedId)) return
    const e = byId.get(selectedId) as Entity
    if (!visibleRef.current.has(selectedId)) {
      focusRef.current = selectedId
      commit(new Set([...visibleRef.current, selectedId, ...(adj.get(selectedId) ?? [])]))
      if (hiddenKinds.has(e.kind)) setHiddenKinds((h) => new Set([...h].filter((k) => k !== e.kind)))
      requestAnimationFrame(() => requestAnimationFrame(() => centerOn(selectedId)))
      return
    }
    const p = posRef.current.get(selectedId)
    if (!p) return
    const v = viewRef.current
    const sx = v.x + p.x * v.k
    const sy = v.y + p.y * v.k
    const { w, h } = sizeRef.current
    if (sx < 40 || sy < 60 || sx > w - 40 || sy > h - 60) centerOn(selectedId)
  }, [selectedId, byId, adj, commit, centerOn, hiddenKinds])

  // ---------- Layout engine ----------
  const layoutKey = `${layout}|${layoutNonce}|${displayedIds.join(',')}|${displayedEdges.length}`
  useLayoutEffect(() => {
    const ids = displayedRef.current
    const pos = posRef.current
    if (!ids.length) {
      setHeaders([])
      return
    }

    // 1. Place objects that have no position yet, next to an already-placed neighbour.
    const unplaced = ids.filter((id) => !pos.has(id))
    const v = viewRef.current
    const { w, h } = sizeRef.current
    const viewCenter = pos.size && w ? { x: (w / 2 - v.x) / v.k, y: (h / 2 - v.y) / v.k } : { x: 0, y: 0 }
    let remaining = unplaced
    let guard = 0
    while (remaining.length && guard++ < 50) {
      const next: string[] = []
      const fan = new Map<string, number>()
      for (const id of remaining) {
        const anchor = [...(adj.get(id) ?? [])].find((n) => pos.has(n))
        if (!anchor) {
          next.push(id)
          continue
        }
        const a = pos.get(anchor) as NodeState
        const i = fan.get(anchor) ?? 0
        fan.set(anchor, i + 1)
        const ang = hash01(anchor) * Math.PI * 2 + i * 2.399963 // golden-angle fan
        const r = LINK_DIST * (0.8 + 0.12 * Math.sqrt(i))
        pos.set(id, {
          x: a.x + Math.cos(ang) * r,
          y: a.y + Math.sin(ang) * r,
          vx: 0,
          vy: 0,
          fixed: false,
          mobility: 1,
        })
      }
      if (next.length === remaining.length) {
        // Disconnected from everything placed: spiral around the view centre (or origin).
        next.forEach((id, i) => {
          const ang = i * 2.399963 + hash01(id)
          const r = (pos.size ? 60 : 0) + 46 * Math.sqrt(i + 1)
          pos.set(id, {
            x: viewCenter.x + Math.cos(ang) * r,
            y: viewCenter.y + Math.sin(ang) * r,
            vx: 0,
            vy: 0,
            fixed: false,
            mobility: 1,
          })
        })
        break
      }
      remaining = next
    }

    const revealed = revealRef.current
    const restore = restoreRef.current
    revealRef.current = null
    restoreRef.current = null
    const slideTo = (target: Map<string, Pt>) => {
      const from = new Map(ids.map((id) => [id, { x: pos.get(id)!.x, y: pos.get(id)!.y }]))
      alphaRef.current = 0
      freshRef.current.clear()
      tweenRef.current = { from, to: target, start: performance.now(), dur: 520 }
      ensureLoop()
    }

    // Undoing a path: put objects back where they were, except any pinned in the meantime.
    if (restore && restore.layout === layout && restore.nonce === layoutNonce) {
      const target = new Map<string, Pt>()
      for (const id of ids) {
        const old = restore.positions.get(id)
        if (old && !pos.get(id)!.fixed) target.set(id, old)
      }
      setHeaders(restore.headers)
      slideTo(target)
      const old = restore.view
      animateView({ ...old, x: old.x + (w - restore.size.w) / 2, y: old.y + (h - restore.size.h) / 2 })
      return
    }

    // Revealing a path in a force layout: settle only the new objects around the existing arrangement.
    if (revealed && layout === 'force' && !fullRunRef.current) {
      const settling = alphaRef.current > ALPHA_MIN
      const arriving = new Set([...freshRef.current, ...unplaced])
      const trial = ids.map((id): NodeState => {
        const p = pos.get(id)!
        return { ...p, vx: 0, vy: 0, mobility: 1, fixed: p.fixed || (!settling && !arriving.has(id)) }
      })
      const index = new Map(ids.map((id, i) => [id, i]))
      runForce(
        trial,
        simEdgesRef.current.map((e) => ({ s: index.get(e.s)!, t: index.get(e.t)! })),
        240,
        0.6,
      )
      slideTo(new Map(trial.flatMap((p, i) => (p.fixed ? [] : [[ids[i], { x: p.x, y: p.y }] as const]))))
      fitTo(settledPoints(revealed))
      return
    }

    const shouldFit = pendingFitRef.current && w > 0
    if (shouldFit) pendingFitRef.current = false
    const root =
      focusRef.current && displayedRef.current.includes(focusRef.current) ? focusRef.current : selectedId

    if (layout === 'force') {
      setHeaders([])
      tweenRef.current = null
      const nodes = ids.map((id) => pos.get(id) as NodeState)
      if (fullRunRef.current) {
        fullRunRef.current = false
        const index = new Map(ids.map((id, i) => [id, i]))
        const se: SimEdge[] = simEdgesRef.current.map((e) => ({
          s: index.get(e.s) as number,
          t: index.get(e.t) as number,
        }))
        for (const p of nodes) p.mobility = 1
        if (w > 0 && w < 620 && nodes.length <= 9) {
          // On a portrait screen give the first neighbourhood room for readable labels.
          const focus = root && ids.includes(root) ? root : ids[0]
          const peers = ids.filter((id) => id !== focus)
          const center = pos.get(focus)!
          center.x = center.y = center.vx = center.vy = 0
          const ry = Math.min(220, Math.max(101, (h - (w < 360 ? 306 : 265)) / 2))
          const rx = Math.min(154, Math.max(94, (w - 148) / 2))
          peers.forEach((id, i) => {
            const node = pos.get(id)!
            const angle = (Math.PI * 2 * i) / peers.length
            node.x = rx * Math.sin(angle)
            node.y = -ry * Math.cos(angle)
            node.vx = node.vy = 0
          })
        } else runForce(nodes, se, 320, 1)
        alphaRef.current = 0
        if (shouldFit) fitTo(nodes, false)
        freshRef.current.clear()
        bump()
      } else {
        const fresh = freshRef.current
        const hasFresh = ids.some((id) => fresh.has(id))
        for (const id of ids) {
          const p = pos.get(id) as NodeState
          p.mobility = hasFresh && !fresh.has(id) ? 0.3 : 1
        }
        fresh.clear()
        alphaRef.current = Math.max(alphaRef.current, shouldFit ? 0.7 : 0.45)
        ensureLoop()
        if (shouldFit) window.setTimeout(fit, 650)
      }
      return
    }

    alphaRef.current = 0
    freshRef.current.clear()
    let target: Map<string, Pt>
    if (layout === 'radial') {
      target = radialLayout(ids, displayedAdj, root, sortKey)
      setHeaders([])
    } else if (layout === 'hierarchy') {
      target = hierarchyLayout(ids, displayedAdj, root, sortKey)
      setHeaders([])
    } else {
      const g = groupedLayout(
        ids,
        (id) => byId.get(id)?.kind ?? 'report',
        KIND_ORDER,
        (id) => byId.get(id)?.name ?? id,
      )
      target = g.pos
      setHeaders(g.headers)
    }
    const from = new Map<string, Pt>()
    for (const id of ids) {
      const p = pos.get(id) as NodeState
      if (revealed && p.fixed) target.set(id, { x: p.x, y: p.y })
      else p.fixed = false
      p.vx = 0
      p.vy = 0
      from.set(id, { x: p.x, y: p.y })
    }
    tweenRef.current = { from, to: target, start: performance.now(), dur: 520 }
    ensureLoop()
    if (revealed) fitTo(settledPoints(revealed))
    else if (shouldFit) fitTo([...target.values()])
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layoutKey])

  // A reveal or restore only applies to the commit that requested it.
  useEffect(() => {
    revealRef.current = null
    restoreRef.current = null
  })

  // ---------- Pointer & wheel ----------
  const toLocal = (clientX: number, clientY: number) => {
    const r = svgRef.current?.getBoundingClientRect()
    return { x: clientX - (r?.left ?? 0), y: clientY - (r?.top ?? 0) }
  }

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      setMenu(null)
      const r = svg.getBoundingClientRect()
      if (e.shiftKey && !e.ctrlKey) {
        const v = viewRef.current
        viewTweenRef.current = null
        applyView({ ...v, x: v.x - e.deltaX - e.deltaY, y: v.y })
        return
      }
      const delta = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY
      const factor = Math.exp(-delta * (e.ctrlKey ? 0.01 : 0.0016))
      zoomBy(factor, e.clientX - r.left, e.clientY - r.top, false)
    }
    svg.addEventListener('wheel', onWheel, { passive: false })
    return () => svg.removeEventListener('wheel', onWheel)
  }, [applyView, zoomBy])

  const fingers = useRef(new Map<number, Pt>())
  const pinch = useRef<{ start: number; world: Pt; k: number } | null>(null)
  const onPointerDown = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return
    rootRef.current?.focus({ preventScroll: true })
    setMenu(null)
    setSearchOpen(false)
    viewTweenRef.current = null
    if (e.pointerType === 'touch') {
      const f = fingers.current
      f.set(e.pointerId, toLocal(e.clientX, e.clientY))
      e.currentTarget.setPointerCapture(e.pointerId)
      if (f.size >= 2) {
        const [a, b] = [...f.values()]
        const v = viewRef.current
        pinch.current = {
          start: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
          world: { x: ((a.x + b.x) / 2 - v.x) / v.k, y: ((a.y + b.y) / 2 - v.y) / v.k },
          k: v.k,
        }
        interRef.current = null
        setHoverId(null)
        return
      }
    }
    const target = e.target as Element
    const badge = target.closest('[data-badge]')
    const nodeEl = target.closest('[data-node]')
    const id = nodeEl?.getAttribute('data-node') ?? null
    const p = id ? posRef.current.get(id) : undefined
    interRef.current = {
      kind: badge ? 'badge' : id ? 'node' : 'pan',
      id,
      sx: e.clientX,
      sy: e.clientY,
      ox: id && p ? p.x : viewRef.current.x,
      oy: id && p ? p.y : viewRef.current.y,
      moved: false,
    }
    svgRef.current?.setPointerCapture(e.pointerId)
  }

  const onPointerMove = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (fingers.current.has(e.pointerId)) fingers.current.set(e.pointerId, toLocal(e.clientX, e.clientY))
    if (pinch.current && fingers.current.size >= 2) {
      const [a, b] = [...fingers.current.values()]
      const p = pinch.current
      const k = Math.max(MIN_K, Math.min(MAX_K, (p.k * Math.hypot(b.x - a.x, b.y - a.y)) / p.start))
      applyView({ x: (a.x + b.x) / 2 - p.world.x * k, y: (a.y + b.y) / 2 - p.world.y * k, k })
      return
    }
    const it = interRef.current
    if (!it) return
    const dx = e.clientX - it.sx
    const dy = e.clientY - it.sy
    if (!it.moved && Math.hypot(dx, dy) < 4) return
    if (!it.moved) {
      it.moved = true
      setDragging(true)
      setHoverId(null)
    }
    if (it.kind === 'pan') {
      applyView({ ...viewRef.current, x: it.ox + dx, y: it.oy + dy })
    } else if (it.id) {
      const p = posRef.current.get(it.id)
      if (!p) return
      const k = viewRef.current.k
      p.x = it.ox + dx / k
      p.y = it.oy + dy / k
      p.vx = 0
      p.vy = 0
      p.fixed = true
      if (layoutRef.current === 'force') {
        alphaRef.current = Math.max(alphaRef.current, 0.08)
        ensureLoop()
      }
      bump()
    }
  }

  const onPointerUp = (e: ReactPointerEvent<SVGSVGElement>) => {
    fingers.current.delete(e.pointerId)
    if (fingers.current.size < 2) pinch.current = null
    if (e.pointerType === 'touch') setHoverId(null)
    if (e.type === 'pointercancel') interRef.current = null
    const it = interRef.current
    interRef.current = null
    if (svgRef.current?.hasPointerCapture(e.pointerId)) svgRef.current.releasePointerCapture(e.pointerId)
    setDragging(false)
    if (!it || it.moved) return
    if (it.kind === 'badge' && it.id) {
      onSelect(it.id)
      expand(it.id)
    } else if (it.kind === 'node' && it.id) onSelect(it.id)
    else onSelect(null)
  }

  const onContextMenu = (e: ReactMouseEvent<SVGSVGElement>) => {
    const nodeEl = (e.target as Element).closest('[data-node]')
    e.preventDefault()
    const id = nodeEl?.getAttribute('data-node')
    if (!id) {
      setMenu(null)
      return
    }
    const local = toLocal(e.clientX, e.clientY)
    onSelect(id)
    setMenu({ id, x: local.x, y: local.y })
  }

  const onDoubleClick = (e: ReactMouseEvent<SVGSVGElement>) => {
    // Pointer capture can retarget dblclick to the SVG after pointerup.
    const hit = document.elementFromPoint(e.clientX, e.clientY) ?? (e.target as Element)
    const id = hit.closest('[data-node]')?.getAttribute('data-node')
    if (id && svgRef.current?.contains(hit)) expand(id)
    else {
      const l = toLocal(e.clientX, e.clientY)
      zoomBy(1.6, l.x, l.y)
    }
  }

  const onPointerOver = (e: ReactPointerEvent<SVGSVGElement>) => {
    if (interRef.current?.moved) return
    const t = e.target as Element
    const id = t.closest('[data-node]')?.getAttribute('data-node') ?? null
    setHoverId(id)
    setHoverEdge(id ? null : (t.closest('[data-edge]')?.getAttribute('data-edge') ?? null))
  }

  // ---------- Keyboard ----------
  const selInGraph = selectedId && displayedSet.has(selectedId) ? selectedId : null
  const onKeyDown = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    const tag = (e.target as HTMLElement).tagName
    if (tag === 'INPUT' || tag === 'TEXTAREA') return
    const mod = e.metaKey || e.ctrlKey
    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault()
      undo()
      return
    }
    if (mod || e.altKey) return
    switch (e.key) {
      case 'f':
      case 'F':
        fit()
        break
      case '+':
      case '=':
        zoomBy(1.25)
        break
      case '-':
      case '_':
        zoomBy(0.8)
        break
      case '/':
        e.preventDefault()
        searchRef.current?.focus()
        break
      case 'Escape':
        if (menu) setMenu(null)
        else if (pathOpen) {
          e.preventDefault()
          closePath()
        } else onSelect(null)
        break
      case 't':
      case 'T':
        e.preventDefault()
        openPath()
        break
      case 'e':
      case 'E':
        if (selInGraph) expand(selInGraph)
        break
      case 'i':
      case 'I':
        if (selInGraph) isolate(selInGraph)
        break
      case 'l':
      case 'L':
        if (selectedId) onLocate(selectedId)
        break
      case 'c':
      case 'C':
        if (selInGraph) centerOn(selInGraph)
        break
      case 'p':
      case 'P':
        if (selInGraph) togglePin(selInGraph)
        break
      case 'Delete':
      case 'Backspace':
        if (selInGraph) {
          e.preventDefault()
          hide(selInGraph)
        }
        break
      default:
        return
    }
  }

  // Close the context menu on outside interaction.
  useEffect(() => {
    if (!menu) return
    const close = (e: PointerEvent) => {
      if (!(e.target as Element).closest?.('.gx-menu')) setMenu(null)
    }
    window.addEventListener('pointerdown', close, true)
    return () => window.removeEventListener('pointerdown', close, true)
  }, [menu])

  // ---------- Search ----------
  const results = useMemo(() => searchObjects(entities, query), [entities, query])
  const matchSet = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return null
    return new Set(displayedIds.filter((id) => byId.get(id)?.name.toLowerCase().includes(q)))
  }, [query, displayedIds, byId])

  const onSearchKey = (e: ReactKeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSearchOpen(true)
      setActiveResult((i) => Math.min(results.length - 1, i + 1))
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setActiveResult((i) => Math.max(0, i - 1))
    } else if (e.key === 'Enter') {
      const r = results[activeResult]
      if (r) {
        addToGraph(r.id)
        setSearchOpen(false)
      }
    } else if (e.key === 'Escape') {
      if (query) setQuery('')
      else (e.target as HTMLInputElement).blur()
      setSearchOpen(false)
    }
  }

  // ---------- Render prep ----------
  const k = view.k
  const focusId = hoverId ?? (dragging ? null : selInGraph)
  const focusNeighbours = useMemo(() => {
    if (!focusId) return null
    const s = new Set<string>([focusId])
    for (const n of displayedAdj.get(focusId) ?? []) s.add(n)
    return s
  }, [focusId, displayedAdj])
  const dimByHover = !!hoverId && !dragging

  // Parallel edge offsets
  const edgeGeom = useMemo(() => {
    const groups = new Map<string, GEdge[]>()
    for (const e of displayedEdges) {
      const key = e.source < e.target ? `${e.source}|${e.target}` : `${e.target}|${e.source}`
      const arr = groups.get(key) ?? []
      arr.push(e)
      groups.set(key, arr)
    }
    const offset = new Map<string, number>()
    for (const arr of groups.values()) {
      arr.forEach((e, i) => {
        const o = (i - (arr.length - 1) / 2) * 30
        // Normalise direction so offsets don't cancel for reversed edges.
        offset.set(e.key, e.source < e.target ? o : -o)
      })
    }
    return offset
  }, [displayedEdges])

  const showLabelsAtZoom = k >= 0.42
  // Thin out relationship labels when the graph is dense: only long edges keep theirs.
  const labelMinLen = useMemo(() => {
    let n = 0
    for (const e of displayedEdges) {
      const a = posRef.current.get(e.source)
      const b = posRef.current.get(e.target)
      if (a && b && Math.hypot(b.x - a.x, b.y - a.y) * k > 90) n++
    }
    return n > 60 ? 260 : n > 36 ? 150 : 90
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [displayedEdges, k, layout, layoutNonce])
  const showSubtitles = k >= 0.85

  const selectedEntity = selectedId ? byId.get(selectedId) : undefined
  const kindCounts = useMemo(() => {
    const m = new Map<Kind, number>()
    for (const id of visible) {
      const e = byId.get(id)
      if (e) m.set(e.kind, (m.get(e.kind) ?? 0) + 1)
    }
    return m
  }, [visible, byId])
  const presentKinds = useMemo(() => {
    const kinds = new Set(entities.map((e) => e.kind))
    return KIND_ORDER.filter((kd) => kinds.has(kd))
  }, [entities])

  const edgeEls = displayedEdges.map((e) => {
    const a = posRef.current.get(e.source)
    const b = posRef.current.get(e.target)
    if (!a || !b) return null
    const off = edgeGeom.get(e.key) ?? 0
    const dx = b.x - a.x
    const dy = b.y - a.y
    const len = Math.hypot(dx, dy) || 1
    const nx = -dy / len
    const ny = dx / len
    const cx = (a.x + b.x) / 2 + nx * off
    const cy = (a.y + b.y) / 2 + ny * off
    // Trim ends to the node boxes (approximate along the tangent).
    const trim = (px: number, py: number, qx: number, qy: number, d: number) => {
      const l = Math.hypot(qx - px, qy - py) || 1
      return { x: px + ((qx - px) / l) * d, y: py + ((qy - py) / l) * d }
    }
    const startP = trim(a.x, a.y, off ? cx : b.x, off ? cy : b.y, HALF + 4)
    const endP = trim(b.x, b.y, off ? cx : a.x, off ? cy : a.y, HALF + 7)
    const d = off
      ? `M${startP.x},${startP.y} Q${cx},${cy} ${endP.x},${endP.y}`
      : `M${startP.x},${startP.y} L${endP.x},${endP.y}`
    const mx = off ? 0.25 * a.x + 0.5 * cx + 0.25 * b.x : (a.x + b.x) / 2
    const my = off ? 0.25 * a.y + 0.5 * cy + 0.25 * b.y : (a.y + b.y) / 2
    let ang = (Math.atan2(dy, dx) * 180) / Math.PI
    if (ang > 90) ang -= 180
    if (ang < -90) ang += 180
    const touchesFocus = !!focusId && (e.source === focusId || e.target === focusId)
    const touchesSel = !!selInGraph && (e.source === selInGraph || e.target === selInGraph)
    const isHover = hoverEdge === e.key
    const hi = touchesFocus || isHover
    const onPath = !!path?.edges.has(e.key)
    const dim = !onPath && !isHover && (dimByHover || !!path) && !(dimByHover && touchesFocus)
    const labelVisible =
      isHover ||
      onPath ||
      (showEdgeLabels &&
        showLabelsAtZoom &&
        (size.w > 480 ? touchesFocus || len * k > labelMinLen : len * k > 162) &&
        !(dimByHover && !touchesFocus) &&
        !dim)
    const cls = [
      'gx-edge',
      hi ? 'gx-edge--hi' : '',
      touchesSel && !hi ? 'gx-edge--sel' : '',
      dim ? 'gx-edge--dim' : '',
      onPath ? 'gx-edge--path' : '',
    ]
      .filter(Boolean)
      .join(' ')
    return {
      key: e.key,
      onPath,
      path: (
        <g key={e.key} className={cls} data-edge={e.key}>
          <path className="gx-edge-hit" d={d} />
          <path
            className="gx-edge-line"
            d={d}
            markerEnd={`url(#${uid}-${onPath ? 'arrow-path' : hi || touchesSel ? 'arrow-hi' : 'arrow'})`}
          />
        </g>
      ),
      label: labelVisible ? (
        <text
          key={e.key}
          className={`gx-edge-label${hi ? ' gx-edge-label--hi' : ''}${onPath ? ' gx-edge-label--path' : ''}`}
          transform={`translate(${mx},${my}) rotate(${ang})`}
          dy={-4}
        >
          {truncate(e.label, 28)}
        </text>
      ) : null,
    }
  })

  // The path paints last so unrelated links never cross over it.
  const paintOrder = path
    ? [...edgeEls.filter((x) => !x?.onPath), ...edgeEls.filter((x) => x?.onPath)]
    : edgeEls

  const nodeEls = displayedIds.map((id) => {
    const e = byId.get(id) as Entity
    const p = posRef.current.get(id)
    if (!p) return null
    const meta = kindMeta(e.kind)
    const Icon = meta.icon
    const color = entityColor(e)
    const isSel = id === selectedId
    const isHover = id === hoverId
    const hiddenN = hiddenNeighbours(id).length
    const isMatch = !!matchSet && matchSet.has(id)
    const step = path?.step.get(id)
    const dim = !step && (dimByHover ? !focusNeighbours?.has(id) : matchSet ? !isMatch : !!path && !isSel)
    const cls = [
      'gx-node',
      isSel ? 'gx-node--sel' : '',
      isHover ? 'gx-node--hover' : '',
      dim ? 'gx-node--dim' : '',
      isMatch ? 'gx-node--match' : '',
      step ? 'gx-node--path' : '',
    ]
      .filter(Boolean)
      .join(' ')
    return (
      <g
        key={id}
        className={cls}
        data-node={id}
        role="button"
        aria-label={e.name}
        tabIndex={0}
        onKeyDown={(ev) => {
          if (ev.key === 'Enter' || ev.key === ' ') {
            ev.preventDefault()
            ev.stopPropagation()
            onSelect(id)
          }
        }}
        transform={`translate(${p.x},${p.y})`}
        style={{ ['--gx-c' as string]: color }}
      >
        {isSel && (
          <rect
            className="gx-node-halo"
            x={-HALF - 5}
            y={-HALF - 5}
            width={HALF * 2 + 10}
            height={HALF * 2 + 10}
            rx={6}
          />
        )}
        <rect className="gx-node-box" x={-HALF} y={-HALF} width={HALF * 2} height={HALF * 2} rx={4} />
        <rect
          className="gx-node-tint"
          x={-HALF + 1}
          y={-HALF + 1}
          width={HALF * 2 - 2}
          height={HALF * 2 - 2}
          rx={3}
        />
        <Icon
          size={18}
          x={-9}
          y={-9}
          width={18}
          height={18}
          strokeWidth={1.75}
          color={color}
          className="gx-node-icon"
          aria-hidden
        />
        {p.fixed && <circle className="gx-node-pin" cx={-HALF + 1} cy={-HALF + 1} r={3} />}
        {hiddenN > 0 && (
          <g className="gx-badge" data-badge="1" transform={`translate(${HALF - 2},${-HALF - 2})`}>
            <title>{`Expand ${hiddenN} hidden link${hiddenN === 1 ? '' : 's'}`}</title>
            <rect x={-1} y={-7} width={hiddenN > 9 ? 24 : 19} height={14} rx={7} />
            <text x={hiddenN > 9 ? 11 : 8.5} y={0.5}>
              +{hiddenN}
            </text>
          </g>
        )}
        {step && (
          <g className="gx-node-step" transform={`translate(${-HALF + 1},${HALF - 1})`}>
            <circle r={7} />
            <text y={0.5}>{step}</text>
          </g>
        )}
        {(showLabelsAtZoom || isSel || isHover || step) && (
          <text className="gx-node-label" y={HALF + 14}>
            {truncate(e.name, 26)}
          </text>
        )}
        {(showSubtitles || isSel || isHover) && e.subtitle && (
          <text className="gx-node-sub" y={HALF + 27}>
            {truncate(e.subtitle, 30)}
          </text>
        )}
      </g>
    )
  })

  // Hover card
  const hoverEntity = hoverId && !dragging && !menu ? byId.get(hoverId) : undefined
  const hoverPos = hoverId ? posRef.current.get(hoverId) : undefined
  let hoverCard: ReactNode = null
  if (hoverEntity && hoverPos) {
    const sx = view.x + hoverPos.x * k
    const sy = view.y + hoverPos.y * k
    const right = sx + 230 < size.w
    const meta = kindMeta(hoverEntity.kind)
    const inGraph = displayedAdj.get(hoverEntity.id)?.size ?? 0
    const total = adj.get(hoverEntity.id)?.size ?? 0
    hoverCard = (
      <div
        className="gx-hovercard"
        style={{
          left: right ? sx + (HALF + 10) * k : undefined,
          right: right ? undefined : size.w - sx + (HALF + 10) * k,
          top: Math.max(48, sy - 24),
        }}
      >
        <div className="gx-hovercard-title">
          <meta.icon size={13} color={entityColor(hoverEntity)} aria-hidden />
          <span>{hoverEntity.name}</span>
        </div>
        <div className="gx-hovercard-sub">
          {meta.label}
          {hoverEntity.subtitle ? ` · ${hoverEntity.subtitle}` : ''}
        </div>
        <div className="gx-hovercard-stats">
          <span>
            <b>{inGraph}</b> shown
          </span>
          <span>
            <b>{total - inGraph}</b> not shown
          </span>
          <span className="gx-hovercard-id">{hoverEntity.id}</span>
        </div>
      </div>
    )
  }

  // Context menu
  let menuEl: ReactNode = null
  if (menu) {
    const e = byId.get(menu.id)
    if (e) {
      const meta = kindMeta(e.kind)
      const hidden = hiddenNeighbours(e.id)
      const byKind = new Map<Kind, number>()
      for (const n of hidden) {
        const kd = byId.get(n)?.kind
        if (kd) byKind.set(kd, (byKind.get(kd) ?? 0) + 1)
      }
      const pinned = posRef.current.get(e.id)?.fixed ?? false
      const left = Math.min(menu.x, size.w - 232)
      const top = Math.min(menu.y, size.h - (276 + byKind.size * 26))
      const run = (fn: () => void) => () => {
        fn()
        setMenu(null)
      }
      menuEl = (
        <div
          className="gx-menu"
          style={{ left: Math.max(6, left), top: Math.max(6, top) }}
          role="menu"
          onContextMenu={(ev) => ev.preventDefault()}
        >
          <div className="gx-menu-head">
            <meta.icon size={14} color={entityColor(e)} aria-hidden />
            <div>
              <div className="gx-menu-title">{e.name}</div>
              <div className="gx-menu-sub">{meta.label}</div>
            </div>
          </div>
          <button
            className="gx-menu-item"
            role="menuitem"
            disabled={!hidden.length}
            onClick={run(() => expand(e.id))}
          >
            <Network size={14} aria-hidden /> Expand all links
            <span className="gx-menu-hint">{hidden.length || ''} E</span>
          </button>
          {byKind.size > 0 && (
            <div className="gx-menu-group">
              <div className="gx-menu-label">Search around</div>
              {KIND_ORDER.filter((kd) => byKind.has(kd)).map((kd) => {
                const km = kindMeta(kd)
                return (
                  <button
                    key={kd}
                    className="gx-menu-item gx-menu-item--sub"
                    role="menuitem"
                    onClick={run(() => expand(e.id, kd))}
                  >
                    <km.icon size={13} aria-hidden /> {km.plural}
                    <span className="gx-menu-hint">
                      {byKind.get(kd)} <ChevronRight size={11} aria-hidden />
                    </span>
                  </button>
                )
              })}
            </div>
          )}
          <div className="gx-menu-sep" />
          <button className="gx-menu-item" role="menuitem" onClick={run(() => onLocate(e.id))}>
            <LocateFixed size={14} aria-hidden /> Locate on map
            <span className="gx-menu-hint">L</span>
          </button>
          <button className="gx-menu-item" role="menuitem" onClick={run(() => centerOn(e.id))}>
            <Crosshair size={14} aria-hidden /> Center in view
            <span className="gx-menu-hint">C</span>
          </button>
          <button className="gx-menu-item" role="menuitem" onClick={run(() => togglePin(e.id))}>
            {pinned ? <PinOff size={14} aria-hidden /> : <Pin size={14} aria-hidden />}{' '}
            {pinned ? 'Unpin position' : 'Pin position'}
            <span className="gx-menu-hint">P</span>
          </button>
          <div className="gx-menu-sep" />
          <button className="gx-menu-item" role="menuitem" onClick={run(openPath)}>
            <Route size={14} aria-hidden /> Find path from here
            <span className="gx-menu-hint">T</span>
          </button>
          <button className="gx-menu-item" role="menuitem" onClick={run(() => isolate(e.id))}>
            <Focus size={14} aria-hidden /> Isolate neighbourhood
            <span className="gx-menu-hint">I</span>
          </button>
          <button className="gx-menu-item gx-menu-item--danger" role="menuitem" onClick={run(() => hide(e.id))}>
            <EyeOff size={14} aria-hidden /> Remove from graph
            <span className="gx-menu-hint">Del</span>
          </button>
        </div>
      )
    }
  }

  // Minimap
  const mini = MINI
  const worldPts = displayedIds.map((id) => posRef.current.get(id)).filter((p): p is NodeState => !!p)
  const wb = boundsOf(worldPts)
  let minimap: ReactNode = null
  if (wb && size.w > 560 && size.h > 380) {
    const vb = {
      minX: -view.x / k,
      minY: -view.y / k,
      maxX: (size.w - view.x) / k,
      maxY: (size.h - view.y) / k,
    }
    const ux = Math.min(wb.minX - 60, vb.minX)
    const uy = Math.min(wb.minY - 60, vb.minY)
    const uw = Math.max(wb.maxX + 60, vb.maxX) - ux
    const uh = Math.max(wb.maxY + 60, vb.maxY) - uy
    const s = Math.min(mini.w / uw, mini.h / uh)
    const ox = (mini.w - uw * s) / 2
    const oy = (mini.h - uh * s) / 2
    const mx = (x: number) => ox + (x - ux) * s
    const my = (y: number) => oy + (y - uy) * s
    const panTo = (ev: ReactPointerEvent<SVGSVGElement>) => {
      const r = ev.currentTarget.getBoundingClientRect()
      const wx = (ev.clientX - r.left - ox) / s + ux
      const wy = (ev.clientY - r.top - oy) / s + uy
      viewTweenRef.current = null
      applyView({ k, x: size.w / 2 - wx * k, y: size.h / 2 - wy * k })
    }
    minimap = (
      <svg
        className="gx-minimap"
        width={mini.w}
        height={mini.h}
        onPointerDown={(ev) => {
          ev.currentTarget.setPointerCapture(ev.pointerId)
          panTo(ev)
        }}
        onPointerMove={(ev) => {
          if (ev.currentTarget.hasPointerCapture(ev.pointerId)) panTo(ev)
        }}
        aria-label="Overview"
      >
        {displayedEdges.map((e) => {
          const a = posRef.current.get(e.source)
          const b = posRef.current.get(e.target)
          return a && b ? (
            <line
              key={e.key}
              x1={mx(a.x)}
              y1={my(a.y)}
              x2={mx(b.x)}
              y2={my(b.y)}
              className={`gx-mini-edge${path?.edges.has(e.key) ? ' gx-mini-edge--path' : ''}`}
            />
          ) : null
        })}
        {displayedIds.map((id) => {
          const p = posRef.current.get(id)
          const e = byId.get(id)
          return p && e ? (
            <circle
              key={id}
              cx={mx(p.x)}
              cy={my(p.y)}
              r={id === selectedId ? 3 : 2}
              fill={id === selectedId ? '#8abbff' : entityColor(e)}
            />
          ) : null
        })}
        <rect
          className="gx-mini-view"
          x={mx(vb.minX)}
          y={my(vb.minY)}
          width={(vb.maxX - vb.minX) * s}
          height={(vb.maxY - vb.minY) * s}
        />
      </svg>
    )
  }

  const gridSize = Math.max(12, 24 * k)
  const canAct = !!selInGraph
  const selHidden = selInGraph ? hiddenNeighbours(selInGraph).length : 0

  return (
    <div
      ref={rootRef}
      className={`gx-root${dragging ? ' gx-root--dragging' : ''}`}
      tabIndex={0}
      onKeyDown={onKeyDown}
      aria-label="Relationship graph"
    >
      <svg
        ref={svgRef}
        className="gx-canvas"
        width={size.w}
        height={size.h}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerOver={(e) => {
          if (e.pointerType !== 'touch') onPointerOver(e)
        }}
        onPointerLeave={() => {
          setHoverId(null)
          setHoverEdge(null)
        }}
        onContextMenu={onContextMenu}
        onDoubleClick={onDoubleClick}
      >
        <defs>
          <pattern
            id={`${uid}-grid`}
            width={gridSize}
            height={gridSize}
            patternUnits="userSpaceOnUse"
            x={view.x % gridSize}
            y={view.y % gridSize}
          >
            <circle cx={1} cy={1} r={k > 0.5 ? 1 : 0.7} className="gx-grid-dot" />
          </pattern>
          <marker
            id={`${uid}-arrow`}
            viewBox="0 0 10 10"
            refX={9}
            refY={5}
            markerWidth={5.5}
            markerHeight={5.5}
            orient="auto-start-reverse"
          >
            <path d="M0,1 L9,5 L0,9 z" className="gx-arrow" />
          </marker>
          <marker
            id={`${uid}-arrow-hi`}
            viewBox="0 0 10 10"
            refX={9}
            refY={5}
            markerWidth={5.5}
            markerHeight={5.5}
            orient="auto-start-reverse"
          >
            <path d="M0,1 L9,5 L0,9 z" className="gx-arrow gx-arrow--hi" />
          </marker>
          <marker
            id={`${uid}-arrow-path`}
            viewBox="0 0 10 10"
            refX={9}
            refY={5}
            markerWidth={5.5}
            markerHeight={5.5}
            orient="auto-start-reverse"
          >
            <path d="M0,1 L9,5 L0,9 z" className="gx-arrow gx-arrow--path" />
          </marker>
        </defs>
        <rect className="gx-grid" width="100%" height="100%" fill={`url(#${uid}-grid)`} />
        <g transform={`translate(${view.x},${view.y}) scale(${k})`}>
          {layout === 'grouped' &&
            headers.map((hd) => {
              const km = kindMeta(hd.key)
              return (
                <g key={hd.key} className="gx-group-head" transform={`translate(${hd.x},${hd.y})`}>
                  <text y={0}>{km.plural.toUpperCase()}</text>
                  <text y={14} className="gx-group-count">
                    {hd.count}
                  </text>
                </g>
              )
            })}
          <g className="gx-edges">{paintOrder.map((x) => x?.path)}</g>
          <g className="gx-edge-labels">{paintOrder.map((x) => x?.label)}</g>
          <g className="gx-nodes">{nodeEls}</g>
        </g>
      </svg>

      {/* Toolbar */}
      <div className="gx-toolbar" onPointerDown={(e) => e.stopPropagation()}>
        <div className="gx-search">
          <Search size={13} className="gx-search-icon" aria-hidden />
          <input
            ref={searchRef}
            className="gx-search-input"
            placeholder="Search objects to add…"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setActiveResult(0)
              setSearchOpen(true)
            }}
            onFocus={() => setSearchOpen(true)}
            onBlur={() => window.setTimeout(() => setSearchOpen(false), 120)}
            onKeyDown={onSearchKey}
            aria-label="Search objects"
            spellCheck={false}
          />
          {query && (
            <button className="gx-search-clear" onClick={() => setQuery('')} aria-label="Clear search">
              <X size={12} />
            </button>
          )}
          {searchOpen && query.trim() && (
            <div className="gx-results" role="listbox">
              {results.length === 0 && <div className="gx-results-empty">No matching objects</div>}
              {results.map((r, i) => {
                const meta = kindMeta(r.kind)
                const inG = visible.has(r.id)
                return (
                  <button
                    key={r.id}
                    role="option"
                    aria-selected={i === activeResult}
                    className={`gx-result${i === activeResult ? ' gx-result--active' : ''}`}
                    onMouseEnter={() => setActiveResult(i)}
                    onMouseDown={(ev) => ev.preventDefault()}
                    onClick={() => {
                      addToGraph(r.id)
                      setSearchOpen(false)
                    }}
                  >
                    <meta.icon size={13} color={entityColor(r)} aria-hidden />
                    <span className="gx-result-name">{r.name}</span>
                    <span className="gx-result-sub">{r.subtitle || meta.label}</span>
                    <span className={`gx-result-tag${inG ? ' gx-result-tag--in' : ''}`}>
                      {inG ? 'In graph' : 'Add'}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>

        <div className="gx-sep" />
        <button
          className="gx-btn"
          disabled={!canAct || selHidden === 0}
          onClick={() => selInGraph && expand(selInGraph)}
          title="Expand all links of selection (E, or double-click)"
        >
          <Network size={14} aria-hidden />
          <span className="gx-btn-text">Expand</span>
          {canAct && selHidden > 0 && <span className="gx-count">{selHidden}</span>}
        </button>
        <button
          className="gx-btn"
          disabled={!canAct}
          onClick={() => selInGraph && isolate(selInGraph)}
          title="Isolate selection and its neighbours (I)"
        >
          <Focus size={14} aria-hidden />
          <span className="gx-btn-text">Isolate</span>
        </button>
        <button
          className={`gx-btn${pathOpen ? ' gx-btn--on' : ''}`}
          onClick={pathOpen ? closePath : openPath}
          aria-pressed={pathOpen}
          aria-label="Find path"
          title="Find how the selection connects to another object (T)"
        >
          <Route size={14} aria-hidden />
          <span className="gx-btn-text">Find path</span>
        </button>
        <button
          className="gx-btn gx-btn--icon"
          disabled={!canAct}
          onClick={() => selInGraph && hide(selInGraph)}
          title="Remove selection from graph (Delete)"
        >
          <EyeOff size={14} aria-hidden />
        </button>
        <button
          className="gx-btn gx-btn--icon"
          disabled={!canUndo}
          onClick={undo}
          title="Undo graph change (⌘Z)"
        >
          <Undo2 size={14} aria-hidden />
        </button>
        <button className="gx-btn gx-btn--icon" onClick={reset} title="Reset to neighbourhood of selection">
          <RotateCcw size={14} aria-hidden />
        </button>

        <div className="gx-sep" />
        <div className="gx-seg" role="radiogroup" aria-label="Layout">
          {LAYOUTS.map((l) => (
            <button
              key={l.mode}
              role="radio"
              aria-checked={layout === l.mode}
              className={`gx-seg-btn${layout === l.mode ? ' gx-seg-btn--on' : ''}`}
              onClick={() => chooseLayout(l.mode)}
              title={l.label}
            >
              <l.icon size={14} aria-hidden />
            </button>
          ))}
        </div>
        <button className="gx-btn gx-btn--icon" onClick={rerunLayout} title="Re-run layout (unpins all)">
          <RefreshCw size={14} aria-hidden />
        </button>
        <button
          className={`gx-btn gx-btn--icon${showEdgeLabels ? ' gx-btn--on' : ''}`}
          onClick={() => setShowEdgeLabels((s) => !s)}
          aria-pressed={showEdgeLabels}
          title="Show relationship labels"
        >
          <Tags size={14} aria-hidden />
        </button>

        <div className="gx-spacer" />
        <button
          className="gx-btn gx-btn--primary"
          disabled={!selectedEntity}
          onClick={() => selectedEntity && onLocate(selectedEntity.id)}
          title="Locate selection on map (L)"
        >
          <LocateFixed size={14} aria-hidden />
          <span className="gx-btn-text">Locate on map</span>
        </button>
      </div>

      {/* Zoom controls */}
      <div className="gx-zoom" onPointerDown={(e) => e.stopPropagation()}>
        <button className="gx-btn gx-btn--icon" onClick={() => zoomBy(1.3)} title="Zoom in (+)">
          <ZoomIn size={14} aria-hidden />
        </button>
        <button className="gx-btn gx-btn--icon" onClick={() => zoomBy(1 / 1.3)} title="Zoom out (−)">
          <ZoomOut size={14} aria-hidden />
        </button>
        <button className="gx-btn gx-btn--icon" onClick={fit} title="Fit to view (F)">
          <Maximize size={14} aria-hidden />
        </button>
        <button
          className="gx-btn gx-btn--icon"
          disabled={!canAct}
          onClick={() => selInGraph && centerOn(selInGraph, 1)}
          title="Center on selection (C)"
        >
          <Crosshair size={14} aria-hidden />
        </button>
        <div className="gx-zoom-level">{Math.round(k * 100)}%</div>
      </div>

      {/* Footer: type filters and status */}
      <div className="gx-footer" onPointerDown={(e) => e.stopPropagation()}>
        <div className="gx-filters" role="group" aria-label="Filter by type">
          {presentKinds.map((kd) => {
            const km = kindMeta(kd)
            const off = hiddenKinds.has(kd)
            const n = kindCounts.get(kd) ?? 0
            return (
              <button
                key={kd}
                className={`gx-chip${off ? ' gx-chip--off' : ''}`}
                style={{ ['--gx-c' as string]: km.color }}
                onClick={() =>
                  setHiddenKinds((h) => {
                    const next = new Set(h)
                    if (next.has(kd)) next.delete(kd)
                    else next.add(kd)
                    return next
                  })
                }
                aria-pressed={!off}
                title={`${off ? 'Show' : 'Hide'} ${km.plural.toLowerCase()}`}
              >
                <km.icon size={12} aria-hidden />
                <span className="gx-chip-text">{km.plural}</span>
                <span className="gx-chip-n">{n}</span>
              </button>
            )
          })}
        </div>
        <div className="gx-status">
          <span>
            <b>{displayedIds.length}</b> objects
          </span>
          <span>
            <b>{displayedEdges.length}</b> links
          </span>
          {filteredOut > 0 && <span className="gx-status-warn">{filteredOut} filtered</span>}
          <span
            className="gx-keys"
            title="Drag: move · Wheel: zoom · Double-click: expand · Right-click: actions · / search · F fit · E expand · I isolate · T find path · L locate · P pin · Del remove · ⌘Z undo"
          >
            <Keyboard size={13} aria-hidden />
          </span>
        </div>
      </div>

      {minimap && (
        <div className="gx-minimap-wrap" onPointerDown={(e) => e.stopPropagation()}>
          {minimap}
        </div>
      )}

      {pathOpen && (
        <PathPanel
          entities={entities}
          byId={byId}
          selectedId={selectedId}
          displayed={displayedSet}
          pair={pathPair}
          result={pathResult}
          canUndo={!!historyRef.current.at(-1)?.path}
          inputRef={pathInputRef}
          onFind={runPath}
          onSelect={onSelect}
          onRestart={openPath}
          onShow={showPath}
          onUndo={undo}
          onClose={closePath}
        />
      )}

      {displayedIds.length === 0 && (
        <div className="gx-empty">
          {entities.length === 0
            ? 'No objects loaded'
            : visible.size > 0
              ? 'All objects are hidden by type filters'
              : 'Graph is empty — search to add objects'}
        </div>
      )}

      {hoverCard}
      {menuEl}
    </div>
  )
}
