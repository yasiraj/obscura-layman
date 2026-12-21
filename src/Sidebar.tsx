import { useState } from 'react'
import {
  Layers,
  Database,
  Wrench,
  ChevronDown,
  ChevronRight,
  Eye,
  EyeOff,
  X,
  PanelLeftClose,
  Settings,
  Plus,
  Radio,
  FileText,
  Ship,
  Plane,
  RadioTower,
  TriangleAlert,
  RotateCcw,
  CircleHelp,
  ArrowUpRight,
  ListFilter,
  LocateFixed,
  Radar,
  MapPin,
  Activity,
  Ellipsis,
  ChevronUp,
  OctagonAlert,
  CheckCircle2,
  Info,
} from 'lucide-react'
import { useMission } from './mission'
import type { Layer } from './model'
import { layers, initialLayers } from './catalog'
import { entities, byId, events, searchEntities } from './data'
import { Button, SearchBox, Entry, Fold, NoContent, Pop, Icon } from './ui'
import { BasemapMenu, tools } from './map/Map'
import { clock } from './geo'

export const sources = [
  {
    id: 'ais',
    name: 'Maritime AIS',
    icon: Ship,
    desc: 'Surface vessel positions, vessel names and registry details.',
    layer: 'vessels',
    rate: 15,
    owner: 'Maritime Authority',
  },
  {
    id: 'air',
    name: 'Regional ADS-B',
    icon: Plane,
    desc: 'Aircraft position, flight level, ground speed and call sign.',
    layer: 'aircraft',
    rate: 5,
    owner: 'Civil Aviation Office',
  },
  {
    id: 'guard',
    name: 'Rescue coordination',
    icon: Radio,
    desc: 'Unit locations and updates from the rescue coordination center.',
    layer: 'response',
    rate: 10,
    owner: 'Asteria Coast Guard',
  },
  {
    id: 'radar',
    name: 'CoastNet',
    icon: RadioTower,
    desc: 'Status and coverage of the coastal monitoring stations.',
    layer: 'stations',
    rate: 20,
    owner: 'Maritime Authority',
  },
  {
    id: 'ports',
    name: 'Harbor register',
    icon: Database,
    desc: 'Port authority locations, terminals and berthing information.',
    layer: 'ports',
    rate: 1800,
    owner: 'Westhaven Port Trust',
  },
  {
    id: 'notices',
    name: 'Maritime notices',
    icon: FileText,
    desc: 'Local hazard notices from the watch office and regional port staff.',
    layer: 'reports',
    rate: 60,
    owner: 'Hydrographic Office',
  },
  {
    id: 'zones',
    name: 'Advisory zones',
    icon: Radar,
    desc: 'Geographic boundaries for alerts, closures and recovery work.',
    layer: 'zones',
    rate: 300,
    owner: 'Maritime Authority',
  },
] as const
const groups: { name: string; keys: Layer[] }[] = [
  { name: 'Live tracks', keys: ['vessels', 'aircraft', 'response'] },
  { name: 'Operational layers', keys: ['reports', 'zones', 'stations', 'ports'] },
  { name: 'Map overlays', keys: ['coverage', 'tracks', 'annotations'] },
]
function LayerRow({ id, expanded, toggle }: { id: Layer; expanded: boolean; toggle: () => void }) {
  const m = useMission()
  const items = entities.filter((e) => e.layer === id)
  const count = id === 'annotations' ? m.marks.length : items.length
  const show = m.layers[id]
  const { title, icon: I, color } = layers[id]
  const selected = expanded && show && m.entity?.layer === id
  return (
    <div className={'tree-layer' + (!show ? ' disabled-layer' : '')}>
      <div className={'layer-line' + (selected ? ' highlighted' : '')}>
        <button
          className="layer-title"
          aria-expanded={count ? expanded : undefined}
          onClick={count ? toggle : () => m.toggleLayer(id)}
        >
          {count ? (
            expanded ? (
              <ChevronDown className="tree-chevron" />
            ) : (
              <ChevronRight className="tree-chevron" />
            )
          ) : (
            <span className="tree-gap" />
          )}
          <I size={16} color={color} strokeWidth={1.9} />
          <span>{title}</span>
          {count > 0 && <span className="layer-count">{count}</span>}
        </button>
        <Button
          label={(show ? 'Hide ' : 'Show ') + title}
          aria-pressed={show}
          onClick={() => m.toggleLayer(id)}
        >
          {show ? <Eye size={15} /> : <EyeOff size={15} />}
        </Button>
      </div>
      {expanded && (
        <div className="tree-sub">
          {items.map((e) => (
            <div className={'object-item' + (e.id === m.selectedId ? ' active' : '')} key={e.id}>
              <button onClick={() => m.locate(e.id, true)} title={e.name}>
                <Icon e={e} size={13} />
                <span>{e.name}</span>
              </button>
              <Button
                label={(m.hidden.includes(e.id) ? 'Show ' : 'Hide ') + e.name}
                onClick={() => {
                  if (m.hidden.includes(e.id)) m.reveal(e)
                  else {
                    if (m.selectedId === e.id) m.select(null)
                    m.setHidden([...m.hidden, e.id])
                  }
                }}
              >
                {m.hidden.includes(e.id) ? <EyeOff size={13} /> : <Eye size={13} />}
              </Button>
            </div>
          ))}
          {id === 'annotations' &&
            m.marks.map((obj) => (
              <div className="object-item" key={obj.id}>
                <button
                  onClick={() => {
                    m.setLayers({ ...m.layers, annotations: true })
                    m.setCamera({ x: obj.points[0][0], y: obj.points[0][1], z: 1.5 })
                    m.setFollow(null)
                    if (m.mobile) m.setLeft(false)
                  }}
                >
                  <MapPin size={13} color={obj.color} />
                  <span>{obj.name}</span>
                </button>
                <Button
                  label={'Edit ' + obj.name}
                  onClick={() => {
                    m.setDraft(obj)
                    m.setModal('annotation')
                  }}
                >
                  <Ellipsis size={14} />
                </Button>
              </div>
            ))}
        </div>
      )}
    </div>
  )
}
function ActivityFeed() {
  const m = useMission()
  const visible = events.filter((e) => e.at <= m.time)
  const alert = visible.filter((e) => ['critical', 'warning'].includes(e.severity)).slice(0, 1)
  const latest = [...new Set([...visible.slice(0, 2), ...alert, ...visible])].slice(0, 3)
  return (
    <div className={'feed ' + (m.showActivity ? '' : 'collapsed')}>
      <div className="feed-title">
        <button onClick={() => m.setShowActivity(!m.showActivity)} aria-expanded={m.showActivity}>
          <Activity size={15} />
          Activity feed
        </button>
        <Button label="Open activity timeline" onClick={() => m.navigate('timeline')}>
          <ArrowUpRight size={15} />
        </Button>
        <Button
          label={m.showActivity ? 'Collapse activity' : 'Expand activity'}
          onClick={() => m.setShowActivity(!m.showActivity)}
        >
          {m.showActivity ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
        </Button>
      </div>
      {m.showActivity && (
        <div className="feed-list">
          {latest.map((e) => {
            const I =
              e.severity === 'critical'
                ? OctagonAlert
                : e.severity === 'warning'
                  ? TriangleAlert
                  : e.severity === 'success'
                    ? CheckCircle2
                    : Radio
            return (
              <button className="feed-row" key={e.id} title={e.detail} onClick={() => m.openEvent(e.id)}>
                <I size={14} className={e.severity} />
                <span>{e.title}</span>
                <time>{clock(e.at, false)}</time>
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
function LayerTree() {
  const m = useMission()
  const [q, setQuery] = useState('')
  const [open, setOpen] = useState<Layer[]>([])
  const found = searchEntities(q).filter((e) => e.point)
  const query = q.trim()
  return (
    <>
      <div className="filter-line">
        <SearchBox
          placeholder="Search map layers"
          value={q}
          set={(v) => {
            setQuery(v)
            m.setBox(null)
          }}
        />
        <Pop label="Layer options" className="icon-btn" trigger={<ListFilter />}>
          {() => (
            <>
              <button onClick={() => m.editList()}>
                <Plus />
                Add layer
              </button>
              <button
                onClick={() => {
                  m.setLayers(initialLayers)
                  m.isolateList(null)
                  m.setHidden([])
                  setOpen([])
                }}
              >
                <RotateCcw />
                Reset visibility
              </button>
              <button
                onClick={() => {
                  m.setLayers(
                    Object.fromEntries(Object.keys(layers).map((k) => [k, false])) as typeof initialLayers,
                  )
                  m.select(null)
                }}
              >
                <EyeOff />
                Hide all layers
              </button>
              <button onClick={() => setOpen([])}>
                <PanelLeftClose />
                Collapse object lists
              </button>
            </>
          )}
        </Pop>
      </div>
      <div className="tree-scroll scroll">
        {m.box ? (
          <>
            <div className="box-title">
              {m.box.length} objects selected
              <Button label="Clear box selection" onClick={() => m.setBox(null)}>
                <X />
              </Button>
            </div>
            {m.box.length > 0 && (
              <button className="tool-line" onClick={() => m.editList(m.box!)}>
                <Plus />
                Save as layer
              </button>
            )}
            {m.box.map((id) => (
              <Entry key={id} e={byId.get(id)!} active={id === m.selectedId} />
            ))}
            {!m.box.length && <NoContent>Drag a box over map symbols to select them.</NoContent>}
          </>
        ) : query ? (
          <>
            <div className="mini-heading">Matching layers</div>
            {Object.entries(layers)
              .filter(([_, l]) => l.title.toLowerCase().includes(query.toLowerCase()))
              .map(([k]) => (
                <LayerRow
                  key={k}
                  id={k as Layer}
                  expanded={open.includes(k as Layer)}
                  toggle={() =>
                    setOpen((p) => (p.includes(k as Layer) ? p.filter((v) => v !== k) : [...p, k as Layer]))
                  }
                />
              ))}
            <div className="mini-heading">Map objects · {found.length}</div>
            {found.map((e) => (
              <Entry e={e} key={e.id} active={m.selectedId === e.id} onClick={() => m.locate(e.id, true)} />
            ))}
            {!found.length && <NoContent>No matching objects</NoContent>}
          </>
        ) : (
          <>
            {m.lists.length > 0 && (
              <Fold name="Object sets" className="layer-group">
                {m.lists.map((list) => (
                  <div className={'list-item ' + (m.activeList === list.id ? 'chosen' : '')} key={list.id}>
                    <button onClick={() => m.isolateList(m.activeList === list.id ? null : list)}>
                      <Layers size={14} color={list.color} />
                      <span>{list.name}</span>
                      <small>{list.ids.length}</small>
                    </button>
                    <Button label={'Edit ' + list.name} onClick={() => m.editList([], list)}>
                      <Ellipsis size={14} />
                    </Button>
                  </div>
                ))}
              </Fold>
            )}
            {groups.map(({ name, keys }) => (
              <Fold
                name={name}
                key={name}
                className="layer-group"
                end={
                  name === 'Live tracks' ? (
                    <span className={'stream-status' + (m.live ? '' : ' replay')}>
                      <i />
                      {m.live ? 'Live' : 'Replay'}
                    </span>
                  ) : name === 'Operational layers' ? (
                    <Button label="Add layer" onClick={() => m.editList()}>
                      <Plus size={15} />
                    </Button>
                  ) : (
                    <Button label="Overlay settings" onClick={() => m.setModal('settings')}>
                      <ListFilter size={14} />
                    </Button>
                  )
                }
              >
                {keys.map((k) => (
                  <LayerRow
                    key={k}
                    id={k}
                    expanded={open.includes(k)}
                    toggle={() => setOpen((o) => (o.includes(k) ? o.filter((x) => x !== k) : [...o, k]))}
                  />
                ))}
              </Fold>
            ))}
          </>
        )}
      </div>
      {!query && !m.box && <ActivityFeed />}
    </>
  )
}
function Sources() {
  const m = useMission(),
    [q, set] = useState('')
  const list = sources.filter((e) => e.name.toLowerCase().includes(q.trim().toLowerCase()))
  return (
    <>
      <div className="filter-line">
        <SearchBox placeholder="Find data sources" value={q} set={set} />
      </div>
      <div className="tree-scroll scroll">
        <div className="mini-heading">Exercise feeds · {list.length}</div>
        {list.map((s) => (
          <button
            key={s.id}
            className="entry"
            onClick={() => {
              m.setSource(s.id)
              m.setModal('source')
            }}
          >
            <s.icon color={layers[s.layer].color} />
            <span className="entry-copy">
              <strong>{s.name}</strong>
              <small>
                {entities.filter((e) => e.layer === s.layer).length} objects ·{' '}
                {s.rate >= 60 ? s.rate / 60 + ' min' : s.rate + ' sec'}
              </small>
            </span>
            <i className={'status-dot ' + (m.layers[s.layer] ? 'success' : 'quiet')} />
          </button>
        ))}
        {!list.length && <NoContent>No matching sources</NoContent>}
        <div className="source-note">
          <Info size={15} />
          Local exercise data
          <br />
          No external connection
        </div>
      </div>
    </>
  )
}
function ToolList() {
  const m = useMission()
  return (
    <div className="tree-scroll scroll">
      <div className="mini-heading">Map tools</div>
      {tools.map(([t, title, I, key]) => (
        <button
          className={'tool-line' + (t === m.tool ? ' chosen' : '')}
          key={t}
          onClick={() => m.activateTool(t)}
        >
          <I />
          {title}
          <kbd>{key}</kbd>
        </button>
      ))}
      <hr />
      <div className="mini-heading">Workspace</div>
      <button className="tool-line" onClick={() => m.setModal('snapshot')}>
        <MapPin />
        Save map view
      </button>
      <button className="tool-line" onClick={() => m.setModal('views')}>
        <ListFilter />
        Manage saved views
      </button>
      <button className="tool-line" onClick={() => m.setModal('help')}>
        <CircleHelp />
        Keyboard shortcuts
      </button>
      <button
        className="tool-line"
        onClick={() => {
          m.goHome()
          if (m.mobile) m.setLeft(false)
        }}
      >
        <LocateFixed />
        Reset map view<kbd>0</kbd>
      </button>
      {m.marks.length > 0 && (
        <>
          <hr />
          <div className="mini-heading">Annotations · {m.marks.length}</div>
          {m.marks.map((mark) => (
            <button
              className="tool-line"
              key={mark.id}
              onClick={() => {
                m.setDraft(mark)
                m.setModal('annotation')
              }}
            >
              <MapPin color={mark.color} />
              {mark.name}
            </button>
          ))}
        </>
      )}
    </div>
  )
}
export default function Sidebar() {
  const m = useMission()
  return (
    <aside className="sidebar" aria-label="Map sidebar">
      <div className="side-tabs">
        {(
          [
            ['layers', 'Layers', Layers],
            ['sources', 'Sources', Database],
            ['tools', 'Tools', Wrench],
          ] as const
        ).map(([id, title, I]) => (
          <button key={id} className={m.panel === id ? 'on' : ''} onClick={() => m.setPanel(id)}>
            <I size={15} />
            {title}
          </button>
        ))}
        {m.mobile && (
          <Button label="Close sidebar" onClick={() => m.setLeft(false)}>
            <X />
          </Button>
        )}
      </div>
      {m.panel === 'layers' ? <LayerTree /> : m.panel === 'sources' ? <Sources /> : <ToolList />}
      <div className="base-row">
        <BasemapMenu />
        <Button label="Map settings" onClick={() => m.setModal('settings')}>
          <Settings size={16} />
        </Button>
      </div>
      {!m.mobile && (
        <Button className="collapse-side" label="Collapse sidebar" onClick={() => m.setLeft(false)}>
          <ChevronLeftIcon />
        </Button>
      )}
    </aside>
  )
}
function ChevronLeftIcon() {
  return <ChevronRight style={{ transform: 'rotate(180deg)' }} size={14} />
}
