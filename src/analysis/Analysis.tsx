import {
  memo,
  useCallback,
  useDeferredValue,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react'
import type {
  CSSProperties,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from 'react'
import {
  ChevronDown,
  ChevronRight,
  Clock3,
  Crosshair,
  FilterX,
  ListFilter,
  LocateFixed,
  Search,
  SearchX,
  X,
} from 'lucide-react'
import type { Entity, Kind, MissionEvent } from '../model'
import { KIND_META, SEVERITY_META, entityAccent, isLocatable } from './meta'
import {
  DAY_LABEL,
  KIND_ORDER,
  SEVERITIES,
  SPAN,
  T_MAX,
  T_MIN,
  buildBins,
  buildGroups,
  buildTicks,
  clampTime,
  filterEvents,
  formatClock,
  formatRelative,
  labelRoom,
  pct,
  sortEvents,
  upperBound,
} from './timeline'
import type { Bin, LaneGroup, Severity, Tick } from './timeline'
import './analysis.css'

export interface AnalysisProps {
  entities: Entity[]
  events: MissionEvent[]
  selectedId: string | null
  time: number
  onSeek: (time: number) => void
  onSelect: (id: string | null) => void
  /** Shows an object on the map, at the given time when one is passed. */
  onLocate: (id: string, inspect?: boolean, zoom?: number, at?: number) => void
}

/** View state kept while the user visits another workspace, so coming back resumes the same work. */
const session = {
  query: '',
  severities: new Set() as ReadonlySet<Severity>,
  kind: 'all' as Kind | 'all',
  onlySelected: false,
  collapsed: new Set() as ReadonlySet<string>,
  windowSec: 0,
  follow: true,
  center: 0,
  eventId: null as string | null,
  selectedId: null as string | null,
}

/** Visible window presets in seconds; the first one fits the whole exercise. */
const ZOOMS: { sec: number; label: string }[] = [
  { sec: SPAN, label: '6h' },
  { sec: 7200, label: '2h' },
  { sec: 3600, label: '1h' },
  { sec: 1800, label: '30m' },
]

const NARROW = 560

type Hover = { ev: MissionEvent; x: number; y: number; flip: boolean } | null

/** Scrolls `child` into view inside `box` only (never moves outer page scroll). */
function revealIn(box: HTMLElement, child: HTMLElement, topInset = 0, pad = 8): void {
  const b = box.getBoundingClientRect()
  const c = child.getBoundingClientRect()
  const top = b.top + topInset
  if (c.top < top) box.scrollTop -= top - c.top + pad
  else if (c.bottom > b.bottom) box.scrollTop += c.bottom - b.bottom + pad
}

export default function Analysis({
  entities,
  events,
  selectedId,
  time,
  onSeek,
  onSelect,
  onLocate,
}: AnalysisProps) {
  const t = clampTime(Number.isFinite(time) ? time : 0)

  const byId = useMemo(() => new Map(entities.map((e) => [e.id, e])), [entities])
  const sorted = useMemo(() => sortEvents(events), [events])
  const evById = useMemo(() => new Map(sorted.map((e) => [e.id, e])), [sorted])

  /* ---------- Filters ---------- */
  const [query, setQuery] = useState(session.query)
  const deferredQuery = useDeferredValue(query)
  const [severities, setSeverities] = useState(session.severities)
  const [kind, setKind] = useState(session.kind)
  const [onlySelected, setOnlySelected] = useState(
    session.onlySelected && !!selectedId && session.selectedId === selectedId,
  )
  const [prevSelected, setPrevSelected] = useState(selectedId)
  if (prevSelected !== selectedId) {
    setPrevSelected(selectedId)
    if (!selectedId) setOnlySelected(false)
  }
  const onlyEntity = onlySelected && selectedId ? selectedId : null

  const baseFiltered = useMemo(
    () => filterEvents(sorted, byId, { query: deferredQuery, severities: new Set(), kind, onlyEntity }),
    [sorted, byId, deferredQuery, kind, onlyEntity],
  )
  const filtered = useMemo(
    () => (severities.size ? baseFiltered.filter((e) => severities.has(e.severity)) : baseFiltered),
    [baseFiltered, severities],
  )
  const sevCounts = useMemo(() => {
    const c: Record<Severity, number> = { critical: 0, warning: 0, info: 0, success: 0 }
    for (const e of baseFiltered) c[e.severity] += 1
    return c
  }, [baseFiltered])
  const kindsPresent = useMemo(() => {
    const s = new Set<Kind>()
    for (const e of sorted) {
      const k = byId.get(e.entityId)?.kind
      if (k) s.add(k)
    }
    return KIND_ORDER.filter((k) => s.has(k))
  }, [sorted, byId])
  const filtersActive = query.trim() !== '' || severities.size > 0 || kind !== 'all' || onlyEntity !== null
  const clearFilters = useCallback(() => {
    setQuery('')
    setSeverities(new Set())
    setKind('all')
    setOnlySelected(false)
  }, [])
  const toggleSeverity = (s: Severity) =>
    setSeverities((prev) => {
      const next = new Set(prev)
      if (next.has(s)) next.delete(s)
      else next.add(s)
      return next
    })

  const groups = useMemo(() => buildGroups(filtered, byId), [filtered, byId])
  const laneCount = useMemo(() => groups.reduce((n, g) => n + g.lanes.length, 0), [groups])
  const [collapsed, setCollapsed] = useState(session.collapsed)
  const toggleGroup = useCallback((k: string) => {
    setCollapsed((prev) => {
      const next = new Set(prev)
      if (next.has(k)) next.delete(k)
      else next.add(k)
      return next
    })
  }, [])

  /* ---------- Selection & time sync ---------- */
  // Arriving at an event's exact time with its object selected resumes that event.
  const [activeEventId, setActiveEventId] = useState<string | null>(
    () => sorted.find((e) => e.entityId === selectedId && e.at === Math.floor(t))?.id ?? session.eventId,
  )
  const activeCandidate = activeEventId ? (evById.get(activeEventId) ?? null) : null
  // The active event only stays active while its entity is the app-wide selection.
  const activeEvent = activeCandidate && activeCandidate.entityId === selectedId ? activeCandidate : null
  const activeId = activeEvent?.id ?? null

  const pastCount = upperBound(sorted, t)
  // Changes only when the playhead crosses an event, so memoised lanes stay cheap.
  const cutoff = pastCount ? sorted[pastCount - 1].at : -1
  const listSplit = upperBound(filtered, t)

  const live = useRef({ onSeek, onSelect, onLocate, evById })
  useLayoutEffect(() => {
    live.current = { onSeek, onSelect, onLocate, evById }
  })

  const activate = useCallback((ev: MissionEvent) => {
    setActiveEventId(ev.id)
    live.current.onSelect(ev.entityId)
    live.current.onSeek(ev.at)
  }, [])
  const selectLane = useCallback((id: string) => live.current.onSelect(id), [])
  const locate = useCallback((id: string) => live.current.onLocate(id), [])
  // An event is located where and when it happened, not where its object is now.
  const locateEvent = useCallback((ev: MissionEvent) => {
    session.eventId = ev.id
    setActiveEventId(ev.id)
    live.current.onSeek(ev.at)
    live.current.onLocate(ev.entityId, false, undefined, ev.at)
  }, [])

  /* ---------- Layout / zoom ---------- */
  const rootRef = useRef<HTMLDivElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const headRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const hoverLineRef = useRef<HTMLDivElement>(null)
  const hoverTagRef = useRef<HTMLDivElement>(null)

  const [viewW, setViewW] = useState(900)
  const [rootW, setRootW] = useState(1200)
  useLayoutEffect(() => {
    const el = scrollRef.current
    const root = rootRef.current
    if (!el || !root) return
    const measure = () => {
      if (el.clientWidth > 0) setViewW(el.clientWidth)
      if (root.clientWidth > 0) setRootW(root.clientWidth)
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    ro.observe(root)
    return () => ro.disconnect()
  }, [])
  const narrow = rootW < NARROW
  const labelW = viewW < 520 ? 116 : viewW < 760 ? 164 : 208
  const trackW = Math.max(120, viewW - labelW)
  const [windowSec, setWindowSec] = useState(session.windowSec || SPAN)
  const innerW = Math.round((trackW * SPAN) / windowSec)
  const zoomed = windowSec < SPAN
  const ticks = useMemo(() => buildTicks(innerW), [innerW])
  const binSize = windowSec <= 3600 ? 300 : 600
  const hist = useMemo(() => buildBins(filtered, binSize), [filtered, binSize])

  const [follow, setFollow] = useState(session.follow)
  const expectLeft = useRef<number | null>(null)
  const lastLeft = useRef(0)
  const intentAt = useRef(0)
  const scrubbing = useRef(false)
  const anchor = useRef<{ t: number; frac: number } | null>(
    zoomed ? (follow ? { t, frac: 0.3 } : { t: session.center, frac: 0.5 }) : null,
  )
  useEffect(() => {
    Object.assign(session, { query, severities, kind, onlySelected, collapsed, windowSec, follow, selectedId })
    if (activeId) session.eventId = activeId
  }, [query, severities, kind, onlySelected, collapsed, windowSec, follow, selectedId, activeId])

  const setLeft = (el: HTMLDivElement, left: number) => {
    el.scrollLeft = Math.max(0, left)
    expectLeft.current = el.scrollLeft
    lastLeft.current = el.scrollLeft
  }

  const setZoom = (sec: number) => {
    const el = scrollRef.current
    if (el) {
      const center = ((el.scrollLeft + trackW / 2) / innerW) * SPAN
      anchor.current = follow ? { t, frac: 0.3 } : { t: center, frac: 0.5 }
    }
    setWindowSec(sec)
  }

  // Keep the zoom anchor in place after the inner width changes.
  useLayoutEffect(() => {
    const el = scrollRef.current
    const a = anchor.current
    // Wait for the measured width, or a restored window would land in the wrong place.
    if (!el || !a || el.clientWidth !== viewW) return
    anchor.current = null
    setLeft(el, (a.t / SPAN) * innerW - trackW * a.frac)
  }, [innerW, trackW, viewW])

  // Follow the playhead by paging when it nears the edge of the visible window.
  useLayoutEffect(() => {
    const el = scrollRef.current
    if (!el || !follow || scrubbing.current || innerW <= trackW + 1) return
    const x = (t / SPAN) * innerW
    const left = el.scrollLeft
    if (x < left + trackW * 0.04 || x > left + trackW * 0.9) setLeft(el, x - trackW * 0.2)
  }, [t, follow, innerW, trackW])

  const markIntent = () => {
    intentAt.current = performance.now()
  }
  const onScroll = () => {
    const el = scrollRef.current
    if (!el) return
    const left = el.scrollLeft
    if (Math.abs(left - lastLeft.current) < 1) return
    lastLeft.current = left
    session.center = ((left + trackW / 2) / innerW) * SPAN
    if (expectLeft.current !== null && Math.abs(left - expectLeft.current) <= 2) {
      expectLeft.current = null
      return
    }
    if (performance.now() - intentAt.current < 900) setFollow(false)
  }

  // Reveal a newly activated event horizontally when the chart is zoomed.
  useLayoutEffect(() => {
    const el = scrollRef.current
    const ev = activeId ? evById.get(activeId) : undefined
    if (!el || !ev || innerW <= trackW + 1) return
    const x = (ev.at / SPAN) * innerW
    if (x < el.scrollLeft + 8 || x > el.scrollLeft + trackW - 40) setLeft(el, x - trackW * 0.3)
  }, [activeId])

  // Bring the selected entity's lane into view (vertical only).
  useEffect(() => {
    const box = scrollRef.current
    if (!box || !selectedId) return
    const row = box.querySelector<HTMLElement>(`[data-lane="${CSS.escape(selectedId)}"]`)
    if (row) revealIn(box, row, headRef.current?.offsetHeight ?? 0)
  }, [selectedId, groups])

  // Keep the active event visible in the list.
  useEffect(() => {
    const box = listRef.current
    if (!box || !activeId) return
    const row = box.querySelector<HTMLElement>(`[data-ev="${CSS.escape(activeId)}"]`)
    if (row) revealIn(box, row)
  }, [activeId])

  const [tab, setTab] = useState<'chart' | 'list'>('chart')
  const jumpListToNow = useCallback(() => {
    const box = listRef.current
    const marker = box?.querySelector<HTMLElement>('.an-now')
    if (!box || !marker) return
    box.scrollTop +=
      marker.getBoundingClientRect().top - box.getBoundingClientRect().top - box.clientHeight * 0.35
  }, [])
  const listShown = filtered.length > 0
  // Centre the list on the playhead when it first appears (mount, narrow tab switch, results back).
  useEffect(() => {
    if (listShown) jumpListToNow()
  }, [jumpListToNow, listShown, tab])

  /* ---------- Pointer: scrub, seek, hover ---------- */
  const timeAt = (clientX: number): number => {
    const c = contentRef.current
    if (!c) return t
    const x = clientX - c.getBoundingClientRect().left - labelW
    return clampTime(Math.round((x / innerW) * SPAN))
  }
  const lastPointer = useRef<string>('mouse')
  const raf = useRef(0)
  const pendingSeek = useRef<number | null>(null)
  const seekSoon = (v: number) => {
    pendingSeek.current = v
    if (raf.current) return
    raf.current = requestAnimationFrame(() => {
      raf.current = 0
      if (pendingSeek.current !== null) live.current.onSeek(pendingSeek.current)
      pendingSeek.current = null
    })
  }
  useEffect(() => () => cancelAnimationFrame(raf.current), [])

  const inTrack = (target: EventTarget | null): boolean => {
    const el = target as Element | null
    if (!el || !el.closest) return false
    if (el.closest('[data-ev], .an-label, button')) return false
    return !!el.closest('.an-track, .an-axis, .an-hist')
  }

  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    lastPointer.current = e.pointerType
    markIntent()
    if (e.button !== 0 || !inTrack(e.target)) return
    const onHeader = !!(e.target as Element).closest('.an-axis, .an-hist')
    // Touch drags scroll the lanes; touch scrubbing happens on the axis header.
    if (e.pointerType === 'touch' && !onHeader) return
    e.preventDefault()
    scrubbing.current = true
    e.currentTarget.setPointerCapture(e.pointerId)
    seekSoon(timeAt(e.clientX))
  }
  const showHover = (clientX: number) => {
    const line = hoverLineRef.current
    const tag = hoverTagRef.current
    if (!line || !tag) return
    const v = timeAt(clientX)
    const x = (v / SPAN) * innerW
    line.style.transform = `translateX(${x}px)`
    line.style.opacity = '1'
    tag.style.transform = `translateX(${x}px)`
    tag.style.opacity = '1'
    tag.textContent = formatClock(v)
  }
  const hideHover = () => {
    if (hoverLineRef.current) hoverLineRef.current.style.opacity = '0'
    if (hoverTagRef.current) hoverTagRef.current.style.opacity = '0'
  }
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (scrubbing.current) {
      seekSoon(timeAt(e.clientX))
      showHover(e.clientX)
      return
    }
    if (e.pointerType === 'mouse' && inTrack(e.target)) showHover(e.clientX)
    else hideHover()
  }
  const endScrub = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrubbing.current) return
    scrubbing.current = false
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
  }

  const [hover, setHover] = useState<Hover>(null)
  const onPointerOver = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return
    const mk = (e.target as Element).closest<HTMLElement>('[data-ev]')
    const ev = mk ? evById.get(mk.dataset.ev ?? '') : undefined
    const root = rootRef.current
    if (!mk || !ev || !root) {
      if (hover) setHover(null)
      return
    }
    if (hover?.ev.id === ev.id) return
    const r = root.getBoundingClientRect()
    const m = mk.getBoundingClientRect()
    const x = m.left - r.left + 6
    setHover({ ev, x, y: m.bottom - r.top + 6, flip: x > r.width - 300 })
  }

  const onContentClick = (e: ReactMouseEvent<HTMLDivElement>) => {
    const target = e.target as Element
    const mk = target.closest<HTMLElement>('[data-ev]')
    if (mk) {
      const ev = evById.get(mk.dataset.ev ?? '')
      if (ev) activate(ev)
      return
    }
    if (lastPointer.current === 'touch' && inTrack(target)) live.current.onSeek(timeAt(e.clientX))
  }

  /* ---------- Chart keyboard: Left and Right step through the shown events ---------- */
  const onChartKey = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    markIntent()
    const id = (e.target as Element).closest<HTMLElement>('.an-mk')?.dataset.ev
    if (!id || !['ArrowLeft', 'ArrowRight'].includes(e.key)) return
    e.preventDefault()
    const shown = groups.flatMap((g) => g.events).sort((a, b) => a.at - b.at || a.id.localeCompare(b.id))
    const ev = shown[shown.findIndex((x) => x.id === id) + (e.key === 'ArrowRight' ? 1 : -1)]
    if (!ev) return
    activate(ev)
    requestAnimationFrame(() => {
      scrollRef.current
        ?.querySelector<HTMLElement>(`.an-mk[data-ev="${CSS.escape(ev.id)}"]`)
        ?.focus({ preventScroll: true })
    })
  }

  /* ---------- List keyboard ---------- */
  const onListKey = (e: ReactKeyboardEvent<HTMLUListElement>) => {
    if (!filtered.length) return
    const keys = ['ArrowDown', 'ArrowUp', 'Home', 'End']
    if (!keys.includes(e.key)) return
    e.preventDefault()
    const cur = activeId ? filtered.findIndex((x) => x.id === activeId) : -1
    let next: number
    if (e.key === 'Home') next = 0
    else if (e.key === 'End') next = filtered.length - 1
    else if (cur < 0)
      next = e.key === 'ArrowDown' ? Math.min(listSplit, filtered.length - 1) : Math.max(0, listSplit - 1)
    else next = Math.max(0, Math.min(filtered.length - 1, cur + (e.key === 'ArrowDown' ? 1 : -1)))
    const ev = filtered[next]
    activate(ev)
    requestAnimationFrame(() => {
      listRef.current?.querySelector<HTMLElement>(`[data-ev="${CSS.escape(ev.id)}"] .an-row-main`)?.focus()
    })
  }

  const selectedEntity = selectedId ? (byId.get(selectedId) ?? null) : null
  const noEvents = sorted.length === 0
  const playX = pct(t)
  const playPx = (t / SPAN) * innerW
  const flagShift = playPx < 34 ? '0' : innerW - playPx < 34 ? '-100%' : '-50%'
  // Hour labels under the playhead flag would show as clipped digits.
  const flagLeft = playPx - (playPx < 34 ? 0 : innerW - playPx < 34 ? 68 : 34)
  const covered = ticks.filter((tk) => {
    const x = (tk.t / SPAN) * innerW
    return tk.label && x + 44 > flagLeft && x < flagLeft + 68
  })

  const emptyMessage = noEvents ? (
    <div className="an-empty">
      <Clock3 size={18} aria-hidden />
      <strong>No mission events recorded</strong>
      <span>Exercise log entries will appear here as units report in.</span>
    </div>
  ) : filtered.length === 0 ? (
    <div className="an-empty">
      <SearchX size={18} aria-hidden />
      <strong>No events match the current filters</strong>
      <button type="button" className="an-btn" onClick={clearFilters}>
        <FilterX size={13} aria-hidden /> Clear filters
      </button>
    </div>
  ) : null

  return (
    <div
      ref={rootRef}
      className={`an-root${narrow ? ' an-root--narrow' : ''} an-root--tab-${tab}`}
      data-testid="analysis"
    >
      {/* ---------- Toolbar ---------- */}
      <div className="an-toolbar" role="toolbar" aria-label="Event filters">
        <label className="an-search">
          <Search size={13} aria-hidden />
          <input
            type="search"
            value={query}
            placeholder="Search events or units"
            aria-label="Search mission events"
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setQuery('')
            }}
            disabled={noEvents}
          />
          {query && (
            <button
              type="button"
              className="an-icon-btn"
              aria-label="Clear search"
              onClick={() => setQuery('')}
            >
              <X size={12} aria-hidden />
            </button>
          )}
        </label>
        <div className="an-chips" role="group" aria-label="Severity">
          {SEVERITIES.map((s) => {
            const m = SEVERITY_META[s]
            const Icon = m.icon
            const on = severities.has(s)
            return (
              <button
                key={s}
                type="button"
                className={`an-chip${on ? ' is-on' : ''}`}
                style={{ '--sev': m.color } as CSSProperties}
                aria-pressed={on}
                onClick={() => toggleSeverity(s)}
                disabled={noEvents}
              >
                <Icon size={12} aria-hidden className="an-chip-icon" />
                <span className="an-chip-label">{m.label}</span>
                <span className="an-chip-count">{sevCounts[s]}</span>
              </button>
            )
          })}
        </div>
        <label className="an-select">
          <ListFilter size={13} aria-hidden />
          <select
            value={kind}
            aria-label="Entity type"
            onChange={(e) => setKind(e.target.value as Kind | 'all')}
            disabled={noEvents}
          >
            <option value="all">All units</option>
            {kindsPresent.map((k) => (
              <option key={k} value={k}>
                {KIND_META[k].plural}
              </option>
            ))}
          </select>
          <ChevronDown size={12} aria-hidden className="an-select-caret" />
        </label>
        {selectedEntity && (
          <button
            type="button"
            className={`an-chip an-chip--scope${onlySelected ? ' is-on' : ''}`}
            aria-pressed={onlySelected}
            onClick={() => setOnlySelected((v) => !v)}
            title={`Show only events for ${selectedEntity.name}`}
          >
            <Crosshair size={12} aria-hidden />
            <span className="an-chip-label an-ellipsis">Only {selectedEntity.name}</span>
          </button>
        )}
        {filtersActive && (
          <button type="button" className="an-btn an-btn--ghost" onClick={clearFilters}>
            <FilterX size={13} aria-hidden />
            <span>Clear</span>
          </button>
        )}
      </div>

      {/* ---------- Narrow tab switch ---------- */}
      <div className="an-tabs" role="tablist" aria-label="Analysis view">
        <button type="button" role="tab" aria-selected={tab === 'chart'} onClick={() => setTab('chart')}>
          Timeline
        </button>
        <button type="button" role="tab" aria-selected={tab === 'list'} onClick={() => setTab('list')}>
          Events <span className="an-count">{filtered.length}</span>
        </button>
      </div>

      <div className="an-body">
        {/* ---------- Swimlane chart ---------- */}
        <section className="an-pane an-pane--chart" aria-label="Mission timeline">
          <header className="an-pane-head">
            <h2>Timeline</h2>
            <span className="an-meta">
              {laneCount} {laneCount === 1 ? 'unit' : 'units'} · {filtered.length} events
            </span>
            <div className="an-spacer" />
            <div className="an-seg" role="group" aria-label="Visible window">
              {ZOOMS.map((z) => (
                <button
                  key={z.sec}
                  type="button"
                  aria-pressed={windowSec === z.sec}
                  onClick={() => setZoom(z.sec)}
                  title={z.sec === SPAN ? 'Fit the full exercise' : `Show ${z.label} at a time`}
                >
                  {z.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className={`an-btn an-btn--ghost an-follow${follow ? ' is-on' : ''}`}
              aria-pressed={follow}
              disabled={!zoomed}
              onClick={() => setFollow((v) => !v)}
              title="Keep the playhead in view"
            >
              <LocateFixed size={13} aria-hidden />
              <span>Follow</span>
            </button>
          </header>

          <div
            ref={scrollRef}
            className="an-scroll"
            onScroll={onScroll}
            onWheel={markIntent}
            onKeyDown={onChartKey}
            onTouchStart={markIntent}
          >
            <div
              ref={contentRef}
              className="an-content"
              style={{ width: labelW + innerW, '--label-w': `${labelW}px` } as CSSProperties}
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={endScrub}
              onPointerCancel={endScrub}
              onPointerLeave={hideHover}
              onPointerOver={onPointerOver}
              onPointerOut={(e) => {
                if (!e.relatedTarget || !(e.currentTarget as Element).contains(e.relatedTarget as Node))
                  setHover(null)
              }}
              onClick={onContentClick}
            >
              <div className="an-under" style={{ left: labelW, width: innerW }} aria-hidden>
                <div className="an-elapsed" style={{ width: playX }} />
                <GridLines ticks={ticks} />
              </div>

              <div ref={headRef} className="an-head">
                <div className="an-hrow an-hrow--axis">
                  <div className="an-label an-corner">
                    <span className="an-day">{DAY_LABEL}</span>
                    <span className="an-faint">UTC</span>
                  </div>
                  <div className="an-axis" style={{ width: innerW }}>
                    <AxisTicks ticks={ticks} hideFrom={covered[0]?.t ?? -1} hideTo={covered.at(-1)?.t ?? -1} />
                    <div className="an-axis-elapsed" style={{ width: playX }} />
                    <div
                      className="an-play-flag"
                      style={{ left: playX, transform: `translateX(${flagShift})` }}
                    >
                      {formatClock(t)}
                    </div>
                    <div ref={hoverTagRef} className="an-hover-tag" aria-hidden />
                  </div>
                </div>
                <div className="an-hrow an-hrow--hist">
                  <div className="an-label an-corner">
                    <span>Activity</span>
                    <span className="an-faint">{binSize / 60} min</span>
                  </div>
                  <div className="an-hist" style={{ width: innerW }}>
                    <HistBars bins={hist.bins} max={hist.max} size={binSize} />
                  </div>
                </div>
              </div>

              <Lanes
                groups={groups}
                collapsed={collapsed}
                innerW={innerW}
                cutoff={cutoff}
                selectedId={selectedId}
                activeId={activeId}
                onToggleGroup={toggleGroup}
                onLane={selectLane}
                onLocate={locate}
              />

              <div className="an-over" style={{ left: labelW, width: innerW }} aria-hidden>
                <div className="an-playhead" style={{ left: playX }} />
                <div ref={hoverLineRef} className="an-hover-line" />
              </div>
            </div>
          </div>
          {emptyMessage && <div className="an-empty-wrap">{emptyMessage}</div>}
        </section>

        {/* ---------- Event list ---------- */}
        <section className="an-pane an-pane--list" aria-label="Mission events">
          <header className="an-pane-head">
            <h2>Events</h2>
            <span className="an-meta">
              {filtered.length === sorted.length ? sorted.length : `${filtered.length} of ${sorted.length}`}
              {' · '}
              {listSplit} elapsed
            </span>
            <div className="an-spacer" />
            <button
              type="button"
              className="an-btn an-btn--ghost"
              onClick={jumpListToNow}
              disabled={!filtered.length}
              title="Scroll to the current time"
            >
              <Clock3 size={13} aria-hidden />
              <span>Now</span>
            </button>
          </header>
          {filtered.length === 0 ? (
            <div className="an-list-empty">{emptyMessage}</div>
          ) : (
            <ul ref={listRef} className="an-list" aria-label="Events, oldest first" onKeyDown={onListKey}>
              {filtered.map((ev, i) => (
                <ListItem
                  key={ev.id}
                  ev={ev}
                  entity={byId.get(ev.entityId) ?? null}
                  past={ev.at <= t}
                  active={ev.id === activeId}
                  entitySelected={ev.entityId === selectedId}
                  rel={ev.id === activeId ? formatRelative(ev.at - t) : null}
                  nowBefore={i === listSplit}
                  nowAfter={i === filtered.length - 1 && listSplit === filtered.length}
                  nowLabel={
                    i === listSplit || (i === filtered.length - 1 && listSplit === filtered.length)
                      ? formatClock(t)
                      : ''
                  }
                  onActivate={activate}
                  onLocate={locateEvent}
                />
              ))}
            </ul>
          )}
        </section>
      </div>

      {hover && (
        <div
          className={`an-tip${hover.flip ? ' is-flip' : ''}`}
          style={{ left: hover.x, top: hover.y }}
          role="tooltip"
        >
          <div className="an-tip-head">
            <span className="an-sev-dot" style={{ background: SEVERITY_META[hover.ev.severity].color }} />
            <span className="an-mono">{formatClock(hover.ev.at)}</span>
            <span className="an-faint">{formatRelative(hover.ev.at - t)}</span>
          </div>
          <strong>{hover.ev.title}</strong>
          <span className="an-tip-ent">{byId.get(hover.ev.entityId)?.name ?? hover.ev.entityId}</span>
          {hover.ev.detail && <p>{hover.ev.detail}</p>}
        </div>
      )}
    </div>
  )
}

/* ====================================================================== */

const GridLines = memo(function GridLines({ ticks }: { ticks: Tick[] }) {
  return (
    <>
      {ticks.map((tk) => (
        <div key={tk.t} className={`an-grid${tk.major ? ' is-major' : ''}`} style={{ left: pct(tk.t) }} />
      ))}
    </>
  )
})

const AxisTicks = memo(function AxisTicks({
  ticks,
  hideFrom,
  hideTo,
}: {
  ticks: Tick[]
  hideFrom: number
  hideTo: number
}) {
  return (
    <>
      {ticks.map((tk) => (
        <div key={tk.t} className={`an-tick${tk.major ? ' is-major' : ''}`} style={{ left: pct(tk.t) }}>
          {tk.label && tk.t < T_MAX && (tk.t < hideFrom || tk.t > hideTo) && <span>{tk.label}</span>}
        </div>
      ))}
    </>
  )
})

const HistBars = memo(function HistBars({ bins, max, size }: { bins: Bin[]; max: number; size: number }) {
  if (!max) return null
  return (
    <>
      {bins.map((b) =>
        b.total ? (
          <div
            key={b.from}
            className="an-bin"
            style={{ left: pct(b.from), width: pct(T_MIN + size) }}
            title={`${formatClock(b.from, false)}–${formatClock(Math.min(T_MAX, b.from + size), false)}: ${b.total} events`}
          >
            <div className="an-bin-stack" style={{ height: `${Math.max(14, (b.total / max) * 100)}%` }}>
              {SEVERITIES.map((s) =>
                b.counts[s] ? (
                  <div
                    key={s}
                    style={{ flexGrow: b.counts[s], background: SEVERITY_META[s].color }}
                    className="an-bin-seg"
                  />
                ) : null,
              )}
            </div>
          </div>
        ) : null,
      )}
    </>
  )
})

interface LanesProps {
  groups: LaneGroup[]
  collapsed: ReadonlySet<string>
  innerW: number
  cutoff: number
  selectedId: string | null
  activeId: string | null
  onToggleGroup: (kind: string) => void
  onLane: (id: string) => void
  onLocate: (id: string) => void
}

const Lanes = memo(function Lanes({
  groups,
  collapsed,
  innerW,
  cutoff,
  selectedId,
  activeId,
  onToggleGroup,
  onLane,
  onLocate,
}: LanesProps) {
  return (
    <div className="an-lanes" role="list">
      {groups.map((g) => {
        const meta = KIND_META[g.kind]
        const Icon = meta.icon
        const isCollapsed = collapsed.has(g.kind)
        const Caret = isCollapsed ? ChevronRight : ChevronDown
        return (
          <div key={g.kind} className="an-group" role="listitem">
            <div className="an-row an-row--group">
              <div className="an-label">
                <button
                  type="button"
                  className="an-group-btn"
                  aria-expanded={!isCollapsed}
                  onClick={() => onToggleGroup(g.kind)}
                >
                  <Caret size={12} aria-hidden className="an-caret" />
                  <Icon size={12} aria-hidden style={{ color: meta.color }} />
                  <span className="an-ellipsis">{meta.plural}</span>
                  <span className="an-count">{g.events.length}</span>
                </button>
              </div>
              <div className="an-track" style={{ width: innerW }}>
                {isCollapsed &&
                  g.events.map((ev) => (
                    <Marker
                      key={ev.id}
                      ev={ev}
                      room={0}
                      past={ev.at <= cutoff}
                      active={ev.id === activeId}
                      related={ev.entityId === selectedId}
                    />
                  ))}
              </div>
            </div>
            {!isCollapsed && (
              <div role="list" aria-label={meta.plural}>
                {g.lanes.map((lane) => (
                  <LaneRow
                    key={lane.id}
                    lane={lane}
                    innerW={innerW}
                    cutoff={cutoff}
                    selected={lane.id === selectedId}
                    activeId={lane.id === selectedId ? activeId : null}
                    onLane={onLane}
                    onLocate={onLocate}
                  />
                ))}
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
})

interface LaneRowProps {
  lane: LaneGroup['lanes'][number]
  innerW: number
  cutoff: number
  selected: boolean
  activeId: string | null
  onLane: (id: string) => void
  onLocate: (id: string) => void
}

const LaneRow = memo(function LaneRow({
  lane,
  innerW,
  cutoff,
  selected,
  activeId,
  onLane,
  onLocate,
}: LaneRowProps) {
  const rooms = useMemo(() => labelRoom(lane.events, innerW), [lane.events, innerW])
  const ent = lane.entity
  const accent = entityAccent(ent)
  const name = ent?.name ?? lane.id
  return (
    <div className={`an-row${selected ? ' is-selected' : ''}`} data-lane={lane.id} role="listitem">
      <div className="an-label">
        <button
          type="button"
          className="an-lane-btn"
          onClick={() => onLane(lane.id)}
          aria-pressed={selected}
          title={ent?.subtitle ? `${name} — ${ent.subtitle}` : name}
        >
          <span className="an-swatch" style={{ background: accent }} />
          <span className="an-ellipsis">{name}</span>
          <span className="an-count">{lane.events.length}</span>
        </button>
        {isLocatable(ent) && (
          <button
            type="button"
            className="an-icon-btn an-lane-locate"
            aria-label={`Locate ${name} on map`}
            title="Locate on map"
            onClick={() => onLocate(lane.id)}
          >
            <LocateFixed size={12} aria-hidden />
          </button>
        )}
      </div>
      <div className="an-track" style={{ width: innerW }}>
        <div
          className="an-span"
          style={{
            left: pct(lane.from),
            width: pct(T_MIN + Math.max(lane.to - lane.from, 1)),
            background: accent,
          }}
        />
        {lane.events.map((ev, i) => (
          <Marker
            key={ev.id}
            ev={ev}
            room={rooms[i]}
            past={ev.at <= cutoff}
            active={ev.id === activeId}
            related={selected}
          />
        ))}
      </div>
    </div>
  )
})

const Marker = memo(function Marker({
  ev,
  room,
  past,
  active,
  related,
}: {
  ev: MissionEvent
  room: number
  past: boolean
  active: boolean
  related: boolean
}) {
  return (
    <button
      type="button"
      tabIndex={active ? 0 : -1}
      data-ev={ev.id}
      className={`an-mk an-mk--${ev.severity}${past ? '' : ' is-future'}${active ? ' is-active' : ''}${related ? ' is-related' : ''}`}
      style={{ left: pct(ev.at) }}
      aria-label={`${formatClock(ev.at)} ${SEVERITY_META[ev.severity].label}: ${ev.title}`}
    >
      <span className="an-mk-glyph" />
      {room > 0 && (
        <span className="an-mk-label" style={{ maxWidth: room }}>
          {ev.title}
        </span>
      )}
    </button>
  )
})

interface ListItemProps {
  ev: MissionEvent
  entity: Entity | null
  past: boolean
  active: boolean
  entitySelected: boolean
  rel: string | null
  nowBefore: boolean
  nowAfter: boolean
  nowLabel: string
  onActivate: (ev: MissionEvent) => void
  onLocate: (ev: MissionEvent) => void
}

const ListItem = memo(function ListItem({
  ev,
  entity,
  past,
  active,
  entitySelected,
  rel,
  nowBefore,
  nowAfter,
  nowLabel,
  onActivate,
  onLocate,
}: ListItemProps) {
  const sev = SEVERITY_META[ev.severity]
  const SevIcon = sev.icon
  const kind = KIND_META[entity?.kind ?? 'unlinked']
  const KindIcon = kind.icon
  const locatable = isLocatable(entity)
  const now = (
    <div className="an-now" aria-hidden>
      <span>Now</span>
      <span className="an-mono">{nowLabel}</span>
    </div>
  )
  return (
    <li
      data-ev={ev.id}
      className={`an-item${past ? '' : ' is-future'}${active ? ' is-active' : ''}${entitySelected ? ' is-related' : ''}`}
    >
      {nowBefore && now}
      <div className="an-item-body">
        <button
          type="button"
          className="an-row-main"
          aria-current={active ? 'true' : undefined}
          onClick={() => onActivate(ev)}
        >
          <SevIcon size={13} aria-label={sev.label} className="an-item-sev" style={{ color: sev.color }} />
          <span className="an-item-time an-mono">{formatClock(ev.at)}</span>
          <span className="an-item-title">{ev.title}</span>
          <span className="an-item-ent">
            <KindIcon size={11} aria-hidden style={{ color: entityAccent(entity) }} />
            <span className="an-item-name">{entity?.name ?? ev.entityId}</span>
            {ev.detail && !active && <span className="an-item-preview">{ev.detail}</span>}
            {rel && <span className="an-item-rel">{rel}</span>}
          </span>
          {ev.detail && active && <span className="an-item-detail">{ev.detail}</span>}
        </button>
        {locatable && (
          <button
            type="button"
            className="an-icon-btn an-item-locate"
            aria-label={`Locate ${entity?.name ?? ev.entityId} on map`}
            title={`Show on map at ${formatClock(ev.at)}`}
            onClick={() => onLocate(ev)}
          >
            <LocateFixed size={13} aria-hidden />
          </button>
        )}
      </div>
      {nowAfter && now}
    </li>
  )
})
