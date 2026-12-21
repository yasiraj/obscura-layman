import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { ReactNode, Dispatch, SetStateAction } from 'react'
import { links, byId, mainId, related, events } from './data'
import { Playhead } from './playhead'
import type { Optics } from './imagery/simulation'
import { restore } from './storage'
import { commitBackup, type Workspace } from './workspace'
import { initialLayers } from './catalog'
import { clamp, clock, duration, home, initialTime, position } from './geo'
import type { View, BaseMap, Camera, Tool, Layer, Mark, Note, Link, Entity, Point, ObjectSet } from './model'

export type PinnedFeed = { vessel: Entity; optics: Optics }
export type Panel = 'layers' | 'sources' | 'tools'
type Modal =
  | 'search'
  | 'help'
  | 'settings'
  | 'photo'
  | 'note'
  | 'correlate'
  | 'detail'
  | 'annotation'
  | 'addLayer'
  | 'about'
  | 'views'
  | 'snapshot'
  | 'workspace'
  | 'activity'
  | 'restore'
  | 'source'
  | 'task'
  | null
export type Viewpoint = {
  name: string
  camera: Camera
  layers: typeof initialLayers
  baseMap: BaseMap
  selectedId: string | null
}
export type Task = { id: string; title: string; owner: string; done: boolean; entityId: string | null }
export const defaults: Task[] = [
  {
    id: 'TK-01',
    title: 'Confirm the eastbound passage with Port Selene',
    owner: 'Harbor office',
    done: true,
    entityId: 'VES-001',
  },
  {
    id: 'TK-02',
    title: 'Review the latest debris survey',
    owner: 'Coast Guard',
    done: false,
    entityId: 'REP-001',
  },
  {
    id: 'TK-03',
    title: 'Recover the instrument buoy near Orin Island',
    owner: 'Rescue 07',
    done: false,
    entityId: 'ZON-002',
  },
]
export const uid = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8)
export function useStored<T>(key: string, fallback: T): [T, Dispatch<SetStateAction<T>>] {
  const id = 'asteria.v1.' + key
  const [value, set] = useState<T>(() => {
    try {
      return restore(key, localStorage.getItem(id), fallback)
    } catch {
      return fallback
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(id, JSON.stringify(value))
    } catch {
      /* Volatile state keeps private windows usable. */
    }
  }, [value, id])
  return [value, set]
}

function readRoute() {
  const [route, id] = window.location.hash.slice(1).split('/')
  const view = (
    ['map', 'imagery', 'range', 'graph', 'objects', 'timeline', 'briefing'].includes(route) ? route : 'map'
  ) as View
  const selectedId = id === 'none' ? null : byId.has(id) ? id : mainId
  return { view, selectedId: view === 'imagery' && byId.get(id)?.kind !== 'vessel' ? mainId : selectedId }
}
const smallScreen = () => window.matchMedia('(max-width: 930px)').matches
const dataReady = () => {
  try {
    localStorage.setItem('asteria.test', '1')
    localStorage.removeItem('asteria.test')
    return true
  } catch {
    return false
  }
}

function useStateMachine() {
  const [mobile, setMobile] = useState(smallScreen)
  const [storage] = useState(dataReady)
  const [beforeRestore, setBeforeRestore] = useState<Workspace | null>(null)
  const [workspaceRevision, setWorkspaceRevision] = useState(0)
  const [view, setView] = useState<View>(readRoute().view)
  const [selectedId, setSelectedId] = useState<string | null>(readRoute().selectedId)
  const entity = selectedId ? byId.get(selectedId) : undefined
  const [leftOpen, setLeft] = useState(!smallScreen())
  const [mobileInspect, setMobileInspect] = useState(false)
  const [panel, setPanel] = useState<Panel>('layers')
  const [modal, setModal] = useState<Modal>(null)
  const [tool, setTool] = useState<Tool>('select')
  const [draft, setDraft] = useState<Mark | null>(null)
  const [focusMode, setFocusMode] = useState(false)
  const [camera, setCamera] = useState<Camera>(home)
  const [feed, setFeed] = useState<PinnedFeed | null>(null)
  const [baseMap, setBase] = useStored<BaseMap>('basemap', 'satellite')
  const [layers, setLayers] = useStored('layers', initialLayers)
  const [hidden, setHidden] = useState<string[]>([])
  const [saved, setSaved] = useStored<Viewpoint[]>('views', [])
  const [marks, setMarks] = useStored<Mark[]>('marks', [])
  const [notes, setNotes] = useStored<Note[]>('notes', [])
  const [tasks, setTasks] = useStored<Task[]>('tasks', defaults)
  const [bookmarks, setBookmarks] = useStored<string[]>('bookmarks', [])
  const [extraLinks, setExtraLinks] = useStored<Link[]>('links', [])
  const [lists, setLists] = useStored<ObjectSet[]>('objectSets', [])
  const [activeList, setActiveList] = useState<string | null>(null)
  const [listDraft, setListDraft] = useState<ObjectSet | null>(null)
  const [read, setRead] = useStored<string[]>('read', [])
  const [units, setUnits] = useStored<'km' | 'nmi'>('units', 'km')
  const [showTime, setShowTime] = useStored('showTime', true)
  const [showActivity, setShowActivity] = useStored('showActivity', true)
  const [showNames, setShowNames] = useStored('fullLabels', false)
  const [showPosition, setShowPosition] = useStored('coordinates', true)
  const [source, setSource] = useState('ais')
  const [box, setBox] = useState<string[] | null>(null)
  const [playing, setPlaying] = useState(true)
  const [live, setLive] = useState(true)
  const [time, setTime] = useState(initialTime)
  const [speed, setSpeed] = useState(1)
  const [now, setNow] = useState(initialTime)
  const [follow, setFollow] = useState<string | null>(null)
  const [historyRange, setHistoryRange] = useStored('historyRange', 3600 * 3)
  const [notice, setNotice] = useState('')
  const [activeNote, setActiveNote] = useState<Note | null>(null)
  const [task, setTask] = useState<Task | null>(null)
  const [head] = useState(() => new Playhead())
  const noticeTimer = useRef<number | undefined>(undefined)
  const notify = useCallback((text: string) => {
    setNotice(text)
    window.clearTimeout(noticeTimer.current)
    noticeTimer.current = window.setTimeout(() => setNotice(''), 3200)
  }, [])
  const unit = (km: number, precision = 1) =>
    (units === 'km' ? km : km / 1.852).toFixed(precision) + ' ' + units
  const connections = useRef<{ extra: Link[]; value: Link[] }>({
    extra: extraLinks,
    value: [...links, ...extraLinks],
  })
  if (connections.current.extra !== extraLinks)
    connections.current = { extra: extraLinks, value: [...links, ...extraLinks] }
  const allLinks = connections.current.value
  useEffect(() => {
    const query = window.matchMedia('(max-width: 930px)')
    const resize = () => {
      setMobile(query.matches)
      setLeft(!query.matches)
      setMobileInspect(false)
    }
    query.addEventListener('change', resize)
    return () => query.removeEventListener('change', resize)
  }, [])
  useEffect(() => {
    const tick = () => {
      setNow(Math.floor(head.now()))
      if (!playing) return
      const current = Math.floor(head.sample())
      setTime(current)
      if (current >= duration) {
        head.pause()
        setPlaying(false)
        setLive(false)
      }
    }
    const timer = window.setInterval(tick, 125)
    return () => window.clearInterval(timer)
  }, [head, playing])
  const seek = useCallback(
    (t: number) => {
      setTime(head.seek(clamp(t, 0, duration)))
      setLive(false)
      setPlaying(false)
    },
    [head],
  )
  function changeSpeed(v: number) {
    setTime(head.change(v))
    setSpeed(v)
    setLive(false)
  }
  function goLive() {
    const t = head.goLive()
    setNow(Math.floor(t))
    setTime(t)
    setLive(true)
    setPlaying(true)
    setSpeed(1)
  }
  function togglePlay() {
    if (playing) {
      setTime(head.pause())
      setLive(false)
      setPlaying(false)
    } else {
      setTime(head.play())
      setPlaying(true)
    }
  }
  const route = useCallback((v: View, id: string | null, replace = false) => {
    const h = '#' + v + '/' + (id || 'none')
    if (window.location.hash !== h) {
      try {
        if (replace) history.replaceState(null, '', h)
        else history.pushState(null, '', h)
      } catch {
        window.location.hash = h
      }
    }
  }, [])
  useEffect(() => {
    const changed = () => {
      const r = readRoute()
      setView(r.view)
      setSelectedId(r.selectedId)
      setModal(null)
      setMobileInspect(false)
      setFollow(null)
      setFocusMode(false)
      setTool('select')
    }
    window.addEventListener('hashchange', changed)
    return () => window.removeEventListener('hashchange', changed)
  }, [])
  const select = useCallback(
    (id: string | null) => {
      setSelectedId(id)
      route(view, id)
      setFollow((f) => (f === id ? f : null))
      if (mobile) {
        setMobileInspect(!!id)
        if (id) setLeft(false)
      }
      if (id) setFocusMode(false)
    },
    [route, view, mobile],
  )
  function navigate(v: View, id = selectedId, open = false) {
    if (v === 'imagery' && (!id || byId.get(id)?.kind !== 'vessel')) id = mainId
    setView(v)
    setSelectedId(id)
    setModal(null)
    setFocusMode(false)
    setTool('select')
    setFollow((f) => (id === f ? f : null))
    route(v, id)
    if (mobile) {
      setMobileInspect(open && !!id)
      setLeft(false)
    }
  }
  function openView(v: View) {
    if (v === 'map' && view !== 'map' && entity?.point) locate(entity.id, false, Math.max(1, camera.z))
    else navigate(v)
  }
  function editList(ids: string[] = [], list?: ObjectSet) {
    setListDraft(list || { name: '', ids, color: '#ffc35b', id: uid() })
    setModal('addLayer')
  }
  function isolateList(set: ObjectSet | null, fit = true) {
    setActiveList(set?.id || null)
    if (!set) return
    const group = set.ids.map((id) => byId.get(id)!).filter((e) => e?.point)
    const enabled = Object.fromEntries(group.map((e) => [e.layer, true]))
    setLayers((l) => ({ ...l, ...enabled }))
    setHidden((ids) => ids.filter((id) => !set.ids.includes(id)))
    if (fit && group.length) {
      const points = group.map((e) => position(e, time).point!)
      const xs = points.map((p) => p[0]),
        ys = points.map((p) => p[1])
      const l = Math.min(...xs),
        r = Math.max(...xs),
        t = Math.min(...ys),
        b = Math.max(...ys)
      setCamera({
        x: (l + r) / 2,
        y: (t + b) / 2,
        z: Math.min(2, (mobile ? 400 : 670) / (r - l || 1), 525 / (b - t || 1)),
      })
    }
    setFollow(null)
    navigate('map', selectedId && set.ids.includes(selectedId) ? selectedId : group[0]?.id || null)
  }
  function reveal(e: Entity) {
    if (activeList && !lists.find((l) => l.id === activeList)?.ids.includes(e.id)) setActiveList(null)
    if (e.layer) setLayers((l) => ({ ...l, [e.layer!]: true }))
    setHidden((ids) => ids.filter((id) => id !== e.id))
  }
  function locate(id: string, inspect = false, zoom?: number, t = time) {
    const e = byId.get(id)
    if (!e) return
    const p = position(e, t).point
    if (!p) {
      navigate('graph', id, inspect)
      notify('No position on file. Showing linked objects.')
      return
    }
    reveal(e)
    navigate('map', id, inspect)
    setFollow(null)
    setCamera((cur) => ({ x: p[0], y: p[1], z: zoom ?? Math.max(cur.z, e.kind === 'zone' ? 1.1 : 1.35) }))
  }
  function openEvent(id: string) {
    const ev = events.find((v) => v.id === id)
    if (!ev) return
    setRead((r) => (r.includes(id) ? r : [...r, id]))
    seek(ev.at)
    locate(ev.entityId, true, 1.35, ev.at)
  }
  function goHome() {
    setCamera(home)
    setActiveList(null)
    setFollow(null)
    setTool('select')
    setBox(null)
  }
  function activateTool(t: Tool) {
    setTool(t)
    setFollow(null)
    setModal(null)
    if (mobile) {
      setLeft(false)
      setMobileInspect(false)
    }
  }
  function annotate(points: Point[], type: Mark['type']) {
    setDraft({ points, type, id: uid(), name: '', color: '#ffc35b' })
    setModal('annotation')
  }
  function note(n: Note | null = null) {
    setActiveNote(n)
    setModal('note')
  }
  function editTask(t: Task | null = null) {
    setTask(t)
    setModal('task')
  }
  function toggleLayer(l: Layer) {
    setLayers((prev) => ({ ...prev, [l]: !prev[l] }))
    if (layers[l] && entity?.layer === l) select(null)
  }
  function favorite(id: string) {
    setBookmarks((b) => (b.includes(id) ? b.filter((item) => item !== id) : [...b, id]))
    notify(bookmarks.includes(id) ? 'Removed from saved objects' : 'Saved to Objects')
  }
  function applyView(p: Viewpoint) {
    setActiveList(null)
    setLayers(p.layers)
    setBase(p.baseMap)
    setCamera(p.camera)
    setFollow(null)
    setHidden([])
    navigate('map', p.selectedId)
  }
  function startFollow(id: string) {
    if (follow === id) {
      setFollow(null)
      return
    }
    locate(id, false, camera.z)
    setFollow(id)
    notify('Following ' + byId.get(id)?.name + ' · Pan the map to stop')
  }
  function focusObject(id: string) {
    if (view === 'range') {
      if (byId.get(id)?.point) locate(id, true)
      else navigate('graph', id, true)
    } else if (view === 'imagery') {
      const obj = byId.get(id)
      if (obj?.kind === 'vessel') navigate('imagery', id)
      else if (obj?.point) locate(id, true)
      else navigate('graph', id, true)
    } else if (view === 'map' && byId.get(id)?.point) locate(id, true, Math.max(camera.z, 1))
    else {
      setModal(null)
      select(id)
    }
  }
  function setDrawer(tab: Panel) {
    setPanel(tab)
    setLeft(true)
    setMobileInspect(false)
    setFocusMode(false)
  }
  function saveWorkspace(): Workspace {
    const t = head.sample()
    const focus = follow ? byId.get(follow) : undefined
    const p = focus ? position(focus, t).point : null
    return {
      format: 'asteria.breakwater',
      version: 1,
      savedAt: new Date().toISOString(),
      time: t,
      camera: p ? { x: p[0], y: p[1], z: camera.z } : camera,
      selectedId,
      hidden,
      activeList: lists.some((l) => l.id === activeList) ? activeList : null,
      data: {
        notes,
        tasks,
        marks,
        bookmarks,
        views: saved,
        objectSets: lists,
        links: extraLinks,
        read,
        units,
        historyRange,
        layers,
        basemap: baseMap,
        showTime,
        showActivity,
        fullLabels: showNames,
        coordinates: showPosition,
      },
    }
  }
  function applyWorkspace(next: Workspace, undo = false) {
    const prior = saveWorkspace()
    const d = next.data
    if (storage) commitBackup(localStorage, d)
    setBeforeRestore(undo ? null : prior)
    setBookmarks(d.bookmarks)
    setNotes(d.notes)
    setTasks(d.tasks)
    setMarks(d.marks)
    setLists(d.objectSets)
    setSaved(d.views)
    setExtraLinks(d.links)
    setRead(d.read)
    setBase(d.basemap)
    setLayers(d.layers)
    setUnits(d.units)
    setHistoryRange(d.historyRange)
    setShowNames(d.fullLabels)
    setShowPosition(d.coordinates)
    setShowActivity(d.showActivity)
    setShowTime(d.showTime)
    setHidden(next.hidden)
    setCamera(next.camera)
    setActiveList(next.activeList)
    setFollow(null)
    setFeed(null)
    setBox(null)
    setDraft(null)
    setPanel('layers')
    setWorkspaceRevision((n) => n + 1)
    changeSpeed(1)
    seek(next.time)
    navigate('map', next.selectedId)
    notify(
      undo
        ? 'Previous workspace restored'
        : storage
          ? 'Workspace restored · Playback paused'
          : 'Workspace opened for this tab only',
    )
  }
  const active = entity ? position(entity, time) : undefined
  const inspected = !!entity && !focusMode && (!mobile || mobileInspect)
  const unread = events.filter(
    (e) => e.at <= now && (e.severity === 'critical' || e.severity === 'warning') && !read.includes(e.id),
  )
  return {
    lists,
    setLists,
    activeList,
    isolateList,
    saveWorkspace,
    applyWorkspace,
    beforeRestore,
    workspaceRevision,
    listDraft,
    editList,
    view,
    selectedId,
    entity,
    active,
    inspected,
    mobile,
    mobileInspect,
    setMobileInspect,
    leftOpen,
    setLeft,
    panel,
    setPanel,
    setDrawer,
    modal,
    setModal,
    tool,
    activateTool,
    focusMode,
    setFocusMode,
    camera,
    setCamera,
    feed,
    setFeed,
    baseMap,
    setBase,
    layers,
    setLayers,
    toggleLayer,
    hidden,
    setHidden,
    saved,
    setSaved,
    applyView,
    marks,
    setMarks,
    notes,
    setNotes,
    bookmarks,
    setBookmarks,
    units,
    setUnits,
    unit,
    showTime,
    setShowTime,
    showActivity,
    setShowActivity,
    showNames,
    setShowNames,
    showPosition,
    setShowPosition,
    playing,
    live,
    time,
    now,
    speed,
    changeSpeed,
    sampleTime: head.sample,
    seek,
    goLive,
    togglePlay,
    follow,
    setFollow,
    startFollow,
    historyRange,
    setHistoryRange,
    notice,
    notify,
    select,
    navigate,
    openView,
    reveal,
    locate,
    goHome,
    focusObject,
    favorite,
    allLinks,
    setExtraLinks,
    extraLinks,
    related: (id: string) => related(id, allLinks),
    unread,
    read,
    setRead,
    openEvent,
    draft,
    setDraft,
    annotate,
    note,
    activeNote,
    box,
    setBox,
    source,
    setSource,
    tasks,
    setTasks,
    editTask,
    task,
    timestamp: clock(time),
    storage,
  }
}
type MissionState = ReturnType<typeof useStateMachine>
const Context = createContext<MissionState | null>(null)
export function Mission({ children }: { children: ReactNode }) {
  const value = useStateMachine()
  return <Context.Provider value={value}>{children}</Context.Provider>
}
export function useMission() {
  const ctx = useContext(Context)
  if (!ctx) throw Error('Missing mission state')
  return ctx
}
