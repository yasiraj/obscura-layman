import { useRef, useState } from 'react'
import type { FormEvent } from 'react'
import { Check, Network, MapPin, Plus, Trash2, ArrowRight, X, Box, EyeOff, Eye } from 'lucide-react'
import { useMission, uid } from './mission'
import WorkspaceDialog from './WorkspaceDialog'
import { day, clock, coords, length, km, area } from './geo'
import { entities, byId, searchEntities, events } from './data'
import { kinds, maps, initialLayers, layers } from './catalog'
import { Dialog, Button, SearchBox, Entry, Icon, Checkbox, Fields, ImageView, NoContent } from './ui'
import { ObjectProperties, Linked } from './Inspector'
import { sources } from './Sidebar'
import { Logo } from './branding/Logo'
import type { BaseMap, Entity, Mark } from './model'
import './dialogs.css'

function Actions({
  ok,
  disabled,
  remove,
  cancel = 'Cancel',
}: {
  ok: string
  disabled?: boolean
  remove?: () => void
  cancel?: string
}) {
  const m = useMission()
  const [confirm, set] = useState(false)
  return (
    <div className="form-actions">
      {remove && (
        <button
          type="button"
          className="btn danger"
          onClick={() => (confirm ? remove() : set(true))}
          onBlur={() => set(false)}
        >
          <Trash2 />
          {confirm ? 'Confirm delete' : 'Delete'}
        </button>
      )}
      <span className="push" />
      <button type="button" className="btn" onClick={() => m.setModal(null)}>
        {cancel}
      </button>
      <button type="submit" className="btn primary" disabled={disabled}>
        {ok}
      </button>
    </div>
  )
}
function GlobalSearch() {
  const m = useMission()
  const [q, search] = useState('')
  const [kind, filter] = useState('all')
  const [index, setIndex] = useState(0)
  const results = searchEntities(q).filter((e) => kind === 'all' || e.kind === kind)
  const rows =
    q || kind !== 'all'
      ? results
      : [
          ...new Set([
            ...m.bookmarks.map((id) => byId.get(id)!),
            ...(m.entity ? [m.entity] : []),
            ...['VES-001', 'ZON-001', 'PRT-002', 'AIR-001', 'REP-001', 'STN-001', 'ORG-003'].map((id) =>
              byId.get(id)!,
            ),
          ]),
        ]
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const open = (e: Entity) => {
    if (!e) return
    if (m.view === 'briefing') m.navigate('objects', e.id, true)
    else if (m.view === 'map' && !e.point) m.navigate('graph', e.id, true)
    else m.focusObject(e.id)
  }
  return (
    <Dialog title="Search Obscura Layman" width={610}>
      <div
        className="global-search"
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            const n = (index + (e.key === 'ArrowDown' ? 1 : rows.length - 1)) % Math.max(rows.length, 1)
            setIndex(n)
            refs.current[n]?.scrollIntoView({ block: 'nearest' })
          }
          if (e.key === 'Enter' && e.target instanceof HTMLInputElement && rows[index]) {
            e.preventDefault()
            open(rows[index])
          }
        }}
      >
        <SearchBox
          value={q}
          set={(v) => {
            search(v)
            setIndex(0)
          }}
          placeholder="Search objects, locations, reports and IDs"
          auto
        />
        <div className="filter-chips">
          {['all', ...Object.keys(kinds)].map((k) => (
            <button
              key={k}
              className={kind === k ? 'chosen' : ''}
              onClick={() => {
                filter(k)
                setIndex(0)
              }}
            >
              {k === 'all' ? 'All' : kinds[k as Entity['kind']].plural}
            </button>
          ))}
        </div>
        <div className="mini-heading">
          {q || kind !== 'all' ? rows.length + ' results' : 'Suggested objects'}
        </div>
        <div className="results scroll">
          {rows.map((e, i) => (
            <button
              type="button"
              ref={(el) => {
                refs.current[i] = el
              }}
              className={'entry ' + (i === index ? 'selected' : '')}
              key={e.id}
              onMouseMove={() => setIndex(i)}
              onClick={() => open(e)}
            >
              <Icon e={e} box />
              <span className="entry-copy">
                <strong>{e.name}</strong>
                <small>{e.subtitle}</small>
              </span>
              <span className="id-text">{e.id}</span>
              <ArrowRight size={14} />
            </button>
          ))}
          {!rows.length && <NoContent>No results for “{q}”</NoContent>}
        </div>
        <div className="dialog-hints">
          <kbd>↑</kbd>
          <kbd>↓</kbd> Navigate <kbd>Enter</kbd> Open <kbd>Esc</kbd> Close
        </div>
      </div>
    </Dialog>
  )
}
function NotesForm() {
  const m = useMission()
  const n = m.activeNote
  const [body, setBody] = useState(n?.body || '')
  const [id, setId] = useState(n ? n.entityId || '' : m.view === 'briefing' ? '' : m.selectedId || '')
  const [at] = useState(n?.at ?? m.time)
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!body.trim()) return
    const note = { id: n?.id || uid(), body: body.trim(), entityId: id || null, at }
    m.setNotes((old) => (n ? old.map((item) => (item.id === n.id ? note : item)) : [note, ...old]))
    m.notify('Note saved to briefing')
    m.setModal(null)
  }
  return (
    <Dialog title={n ? 'Edit note' : 'Add note'}>
      <form onSubmit={submit} className="edit-form">
        <label>
          Note
          <textarea
            required
            placeholder="Record an observation…"
            rows={5}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={4000}
          />
        </label>
        <ObjectSelect value={id} set={setId} />
        <p className="muted">
          {day} · {clock(at)} UTC · Alex Kade
        </p>
        <Actions
          ok="Save note"
          disabled={!body.trim()}
          remove={
            n
              ? () => {
                  m.setNotes((old) => old.filter((o) => o.id !== n.id))
                  m.setModal(null)
                  m.notify('Note deleted')
                }
              : undefined
          }
        />
      </form>
    </Dialog>
  )
}
function ObjectSelect({ value, set }: { value: string; set: (id: string) => void }) {
  return (
    <label>
      Linked object
      <select value={value} onChange={(e) => set(e.target.value)}>
        <option value="">Entire operation</option>
        {entities.map((e) => (
          <option key={e.id} value={e.id}>
            {e.name} · {e.id}
          </option>
        ))}
      </select>
    </label>
  )
}
function TaskForm() {
  const m = useMission(),
    t = m.task
  const [title, setTitle] = useState(t?.title || '')
  const [owner, setOwner] = useState(t?.owner || 'Watch team')
  const [id, setId] = useState(t ? t.entityId || '' : m.view === 'briefing' ? '' : m.selectedId || '')
  return (
    <Dialog title={t ? 'Edit task' : 'New task'}>
      <form
        className="edit-form"
        onSubmit={(ev) => {
          ev.preventDefault()
          if (!title.trim() || !owner.trim()) return
          const task = {
            id: t?.id || uid(),
            title: title.trim(),
            owner: owner.trim(),
            entityId: id || null,
            done: !!t?.done,
          }
          m.setTasks((old) => (t ? old.map((a) => (a.id === t.id ? task : a)) : [...old, task]))
          m.notify('Task saved to briefing')
          m.setModal(null)
        }}
      >
        <label>
          Task
          <input
            required
            maxLength={145}
            value={title}
            onChange={(ev) => setTitle(ev.target.value)}
            placeholder="Describe the task"
          />
        </label>
        <label>
          Assigned team
          <input required maxLength={55} value={owner} onChange={(ev) => setOwner(ev.target.value)} />
        </label>
        <ObjectSelect value={id} set={setId} />
        <span className="muted">Local exercise only. No message will be sent.</span>
        <Actions
          ok="Save task"
          disabled={!title.trim() || !owner.trim()}
          remove={
            t
              ? () => {
                  m.setTasks((old) => old.filter((v) => v.id !== t.id))
                  m.setModal(null)
                  m.notify('Task deleted')
                }
              : undefined
          }
        />
      </form>
    </Dialog>
  )
}
function Correlate({ e }: { e: Entity }) {
  const m = useMission(),
    [q, setQuery] = useState('')
  const [target, set] = useState('')
  const [label, setLabel] = useState('Related to')
  const existing = m.related(e.id).map((l) => l.entity.id)
  const choices = searchEntities(q).filter((x) => x.id !== e.id && !existing.includes(x.id))
  return (
    <Dialog title="Link an object" width={480}>
      <form
        className="edit-form"
        onSubmit={(ev) => {
          ev.preventDefault()
          if (!target || !label.trim()) return
          m.setExtraLinks((ls) => [...ls, { source: e.id, target, label: label.trim() }])
          m.setModal(null)
          m.notify('Linked ' + e.name + ' and ' + byId.get(target)?.name)
        }}
      >
        <div className="linked-source">
          <Icon e={e} box />
          {e.name}
        </div>
        <label>
          Relationship
          <input required maxLength={55} value={label} onChange={(ev) => setLabel(ev.target.value)} />
        </label>
        {target ? (
          <div className="linked-source">
            <Icon e={byId.get(target)!} box />
            {byId.get(target)!.name}
            <Button className="push" label="Clear target" onClick={() => set('')}>
              <X />
            </Button>
          </div>
        ) : (
          <>
            <SearchBox value={q} set={setQuery} placeholder="Find an object to link" />
            <div className="small-results scroll">
              {choices.map((x) => (
                <Entry key={x.id} e={x} onClick={() => set(x.id)} />
              ))}
              {!choices.length && <NoContent>No new objects match this search</NoContent>}
            </div>
          </>
        )}
        <Actions ok="Create link" disabled={!target || !label.trim()} />
      </form>
    </Dialog>
  )
}
function ColorPick({ color, set }: { color: string; set: (v: string) => void }) {
  const choices = ['#ffc35b', '#72c6ff', '#64dfad', '#ff7374', '#bc9dff', '#fafbff']
  return (
    <div className="color-picker">
      <span>Color</span>
      {choices.map((c) => (
        <button
          key={c}
          type="button"
          aria-pressed={color === c}
          aria-label={'Color ' + c}
          style={{ backgroundColor: c }}
          onClick={() => set(c)}
        >
          {color === c && <Check size={15} />}
        </button>
      ))}
    </div>
  )
}
function MarkForm({ draft }: { draft: Mark }) {
  const m = useMission()
  const [name, set] = useState(draft.name),
    [color, pick] = useState(draft.color)
  const edit = m.marks.some((o) => o.id === draft.id)
  return (
    <Dialog title={(edit ? 'Edit ' : 'Add ') + draft.type}>
      <form
        className="edit-form"
        onSubmit={(ev) => {
          ev.preventDefault()
          if (!name.trim()) return
          const obj = { ...draft, name: name.trim(), color }
          m.setMarks((old) => (edit ? old.map((m) => (m.id === obj.id ? obj : m)) : [...old, obj]))
          m.setLayers({ ...m.layers, annotations: true })
          m.activateTool('select')
          m.notify('Annotation saved')
        }}
      >
        <label>
          Label
          <input
            placeholder="Name this annotation"
            value={name}
            onChange={(ev) => set(ev.target.value)}
            required
            maxLength={55}
          />
        </label>
        <ColorPick color={color} set={pick} />
        <div className="location-preview">
          <MapPin size={15} />
          {coords(draft.points[0]).join('  ')}
          {draft.type !== 'pin' && (
            <span className="push">
              {draft.type === 'polygon'
                ? area(draft.points).toFixed(2) + ' km²'
                : m.unit(length(draft.points) * km)}
            </span>
          )}
        </div>
        <Actions
          ok="Save annotation"
          disabled={!name.trim()}
          remove={
            edit
              ? () => {
                  m.setMarks((old) => old.filter((o) => o.id !== draft.id))
                  m.activateTool('select')
                  m.notify('Annotation deleted')
                }
              : undefined
          }
        />
      </form>
    </Dialog>
  )
}
function SetForm() {
  const m = useMission(),
    draft = m.listDraft!
  const [name, setName] = useState(draft.name),
    [color, pick] = useState(draft.color)
  const [ids, setIds] = useState(draft.ids),
    [q, search] = useState('')
  const choices = searchEntities(q).filter((e) => e.point)
  const all = choices.length > 0 && choices.every((e) => ids.includes(e.id))
  const edit = m.lists.some((l) => l.id === draft.id)
  return (
    <Dialog title={edit ? 'Edit map layer' : 'Add map layer'} width={500}>
      <form
        className="edit-form"
        onSubmit={(ev) => {
          ev.preventDefault()
          if (!name.trim() || !ids.length) return
          const list = { ...draft, name: name.trim(), ids, color }
          m.setLists((old) => (edit ? old.map((item) => (item.id === draft.id ? list : item)) : [...old, list]))
          m.setBox(null)
          m.setLeft(!m.mobile)
          m.setPanel('layers')
          m.isolateList(list)
          m.notify('Showing ' + ids.length + ' objects in ' + name.trim())
        }}
      >
        <label>
          Layer name
          <input
            value={name}
            onChange={(ev) => setName(ev.target.value)}
            maxLength={50}
            required
            placeholder="e.g. Inbound vessels"
          />
        </label>
        <ColorPick color={color} set={pick} />
        <SearchBox placeholder="Filter map objects" value={q} set={search} />
        <div className="set-heading">
          {ids.length} selected
          <button
            type="button"
            className="text-btn"
            disabled={!choices.length}
            onClick={() => {
              const candidates = choices.map((e) => e.id)
              setIds(all ? ids.filter((id) => !candidates.includes(id)) : [...new Set([...ids, ...candidates])])
            }}
          >
            {all ? 'Deselect matching' : 'Select matching'} ({choices.length})
          </button>
        </div>
        <div className="small-results scroll">
          {choices.map((e) => (
            <label className="choice" key={e.id}>
              <input
                type="checkbox"
                checked={ids.includes(e.id)}
                onChange={() => setIds(ids.includes(e.id) ? ids.filter((i) => i !== e.id) : [...ids, e.id])}
              />
              <Icon e={e} size={15} />
              {e.name}
              <small>{e.id}</small>
            </label>
          ))}
          {!choices.length && <NoContent>No matching map objects</NoContent>}
        </div>
        <Actions
          ok={edit ? 'Update layer' : 'Add to map'}
          disabled={!ids.length || !name.trim()}
          remove={
            edit
              ? () => {
                  m.setLists((ls) => ls.filter((l) => l.id !== draft.id))
                  if (m.activeList === draft.id) m.isolateList(null)
                  m.setModal(null)
                }
              : undefined
          }
        />
      </form>
    </Dialog>
  )
}
function ViewForm() {
  const m = useMission()
  const [name, set] = useState('')
  const duplicate = m.saved.some((p) => p.name.toLowerCase() === name.trim().toLowerCase())
  return (
    <Dialog title="Save map view">
      <form
        className="edit-form"
        onSubmit={(ev) => {
          ev.preventDefault()
          if (!name.trim() || duplicate) return
          const p = m.follow && m.active?.point
          m.setSaved((s) => [
            {
              name: name.trim(),
              camera: p ? { x: p[0], y: p[1], z: m.camera.z } : m.camera,
              layers: m.layers,
              baseMap: m.baseMap,
              selectedId: m.selectedId,
            },
            ...s,
          ])
          m.setModal(null)
          m.notify('View saved to Operation Breakwater')
        }}
      >
        <label>
          View name
          <input
            required
            placeholder="Name this view"
            maxLength={55}
            value={name}
            onChange={(ev) => set(ev.target.value)}
          />
        </label>
        {duplicate && <span className="warning">That view name is already in use.</span>}
        <p className="muted">Saves the map position, zoom, basemap, layers and selection in this browser.</p>
        <Actions ok="Save view" disabled={!name.trim() || duplicate} />
      </form>
    </Dialog>
  )
}
function SavedViews() {
  const m = useMission()
  const [confirm, set] = useState('')
  return (
    <Dialog
      title="Saved map views"
      footer={
        <button className="btn primary" onClick={() => m.setModal('snapshot')}>
          <Plus />
          Save current view
        </button>
      }
    >
      {m.saved.map((p) => (
        <div key={p.name} className="saved-view">
          <button className="entry" onClick={() => m.applyView(p)}>
            <img src={maps[p.baseMap].src} alt="" />
            <span className="entry-copy">
              <strong>{p.name}</strong>
              <small>
                {maps[p.baseMap].title} · {p.selectedId ? byId.get(p.selectedId)?.name : 'No selection'}
              </small>
            </span>
            <ArrowRight size={15} />
          </button>
          <button
            className="text-btn"
            aria-label={'Delete ' + p.name}
            onClick={() => {
              if (confirm === p.name) m.setSaved((s) => s.filter((v) => v.name !== p.name))
              else set(p.name)
            }}
          >
            {confirm === p.name ? 'Delete?' : <Trash2 size={15} />}
          </button>
        </div>
      ))}
      {!m.saved.length && <NoContent>No saved views yet. Save a position to return to it later.</NoContent>}
    </Dialog>
  )
}
function SettingsForm() {
  const m = useMission()
  return (
    <Dialog
      title="Workspace settings"
      footer={
        <>
          <button
            className="btn"
            onClick={() => {
              m.setBase('satellite')
              m.setUnits('km')
              m.setLayers(initialLayers)
              m.setHidden([])
              m.setShowActivity(true)
              m.setShowTime(true)
              m.setShowPosition(true)
              m.setShowNames(false)
              m.goHome()
              m.setHistoryRange(10800)
              m.setModal(null)
              m.notify('Map defaults restored')
            }}
          >
            Restore defaults
          </button>
          <span className="push" />
          <button className="btn primary" onClick={() => m.setModal(null)}>
            Done
          </button>
        </>
      }
    >
      <div className="settings-group">
        <h3>Basemap</h3>
        <div className="theme-options">
          {Object.entries(maps).map(([key, map]) => (
            <button key={key} aria-pressed={m.baseMap === key} onClick={() => m.setBase(key as BaseMap)}>
              <img src={map.src} alt="" />
              {map.title}
            </button>
          ))}
        </div>
        <label>
          Distance units
          <select value={m.units} onChange={(e) => m.setUnits(e.target.value as 'km' | 'nmi')}>
            <option value="km">Kilometers</option>
            <option value="nmi">Nautical miles</option>
          </select>
        </label>
        <label>
          Selected track history
          <select value={m.historyRange} onChange={(e) => m.setHistoryRange(+e.target.value)}>
            {[900, 1800, 3600, 10800, 21600].map((v) => (
              <option value={v} key={v}>
                {v < 3600 ? v / 60 + ' minutes' : v === 3600 ? '1 hour' : v / 3600 + ' hours'}
              </option>
            ))}
          </select>
        </label>
        <Checkbox active={m.layers.grid} set={() => m.toggleLayer('grid')} label="Coordinate grid" />
        <Checkbox active={m.layers.labels} set={() => m.toggleLayer('labels')} label="Map labels" />
        <Checkbox
          active={m.showNames}
          set={() => {
            if (!m.showNames && !m.layers.labels) m.toggleLayer('labels')
            m.setShowNames(!m.showNames)
          }}
          label="Show all object labels"
        />
        <Checkbox
          active={m.showPosition}
          set={() => m.setShowPosition(!m.showPosition)}
          label="Cursor coordinates"
        />
        <Checkbox active={m.showTime} set={() => m.setShowTime(!m.showTime)} label="Playback controls" />
        <Checkbox
          active={m.showActivity}
          set={() => m.setShowActivity(!m.showActivity)}
          label="Activity feed"
        />
        <p className="muted">
          {m.storage
            ? 'Preferences and exercise edits are stored in this browser.'
            : 'Storage is unavailable. Edits last for this tab only.'}
        </p>
      </div>
    </Dialog>
  )
}
function SourceDetail() {
  const m = useMission()
  const src = sources.find((s) => s.id === m.source)!
  const results = entities.filter((e) => e.layer === src.layer)
  return (
    <Dialog
      title={src.name}
      footer={
        <>
          <button className="btn" onClick={() => m.toggleLayer(src.layer)}>
            {m.layers[src.layer] ? <EyeOff /> : <Eye />}
            {m.layers[src.layer] ? 'Hide' : 'Show'} on map
          </button>
          <span className="push" />
          <button className="btn primary" onClick={() => m.setModal(null)}>
            Done
          </button>
        </>
      }
    >
      <div className="source-brief">
        <p>{src.desc}</p>
        <Fields
          rows={[
            ['Provider', src.owner],
            ['Mode', 'Simulated'],
            ['Refresh', src.rate >= 60 ? src.rate / 60 + ' min' : src.rate + ' s'],
            ['Last update', clock(Math.floor(m.time / src.rate) * src.rate) + ' UTC'],
            ['Map layer', layers[src.layer].title],
          ]}
        />
        <div className="mini-heading">{results.length} objects</div>
        <div className="small-results scroll">
          {results.map((e) => (
            <Entry key={e.id} e={e} onClick={() => m.locate(e.id, true)} small />
          ))}
        </div>
      </div>
    </Dialog>
  )
}
function Help() {
  const items = [
    ['Search Obscura Layman', '⌘ / Ctrl + K'],
    ['Play or pause time', 'Space'],
    ['Map layers', '['],
    ['Select & pan', 'V'],
    ['Box select', 'B'],
    ['Add a pin', 'P'],
    ['Line / polygon / circle', 'L / A / C'],
    ['Measure distance', 'M'],
    ['Complete a line or area', 'Enter'],
    ['Zoom in / out', '+ / −'],
    ['Reset map or camera', '0'],
    ['Camera angle', '1 / 2 / 3'],
    ['Show or hide telemetry', 'H'],
    ['Save camera frame', 'C'],
    ['Step through a recording', '← / →'],
    ['Compare recordings', '4'],
    ['Find a path in Graph', 'T'],
    ['Step 1 minute on the time bar', '← / →'],
    ['Step 10 seconds on the time bar', 'Shift + ← / →'],
    ['Step 10 minutes on the time bar', 'PgUp / PgDn'],
    ['Focus mode', 'F'],
    ['Cancel or close', 'Esc'],
  ]
  return (
    <Dialog title="Help & shortcuts" width={490}>
      <div className="about">
        <p>
          Select a map symbol to inspect it. In Graph, choose Find path and search for another object. The
          arrows show the direction of each relationship. Undo returns to the previous graph.
        </p>
        <p>
          Drag to pan, use the wheel to zoom, and select a tool for map annotations. The map and imagery share a
          UTC clock. To save your edits for another browser, open Operation Breakwater and choose Workspace
          backup.
        </p>
        <p>
          <b>Imagery</b> opens a 3D reconstruction for the selected vessel. In Angles, click either preview to
          make it the main view. Choose Recordings to compare the three views of MV Meridian or open any frame
          in 3D. Pin a camera to the map to keep it playing while you inspect another object. Drag the window by
          its title to move it.
        </p>
        <p>
          <b>Range</b> is an independent game with its own timer. Pick a practice marker and follow the six
          stages. Auto changes the camera at each step. Choose an angle to take manual control. Escape cancels
          an active attempt. In a replay, choose an event in the chronology to jump to that moment.
        </p>
        <div className="shortcut-list">
          {items.map(([label, key]) => (
            <div key={label}>
              {label}
              <kbd>{key}</kbd>
            </div>
          ))}
        </div>
      </div>
    </Dialog>
  )
}
function About() {
  return (
    <Dialog title="Exercise information" width={520}>
      <div className="about">
        <div className="about-title" role="img" aria-label="Obscura Layman">
          <Logo />
        </div>
        <h3>Fictional scenario: Operation Breakwater</h3>
        <p>
          The Republic of Asteria is a fictional coastal government. This local simulation covers six hours of
          civilian vessel traffic, weather notices and search and rescue coordination on 18 June 2026.
        </p>
        <p>
          The clock starts at 12:42:16 UTC. “Live” advances through a scripted exercise. Names, positions,
          alerts and links are synthetic. Object photos are generated references. All changes stay on this
          device.
        </p>
        <p>
          Obscura Layman is an independent demonstration. It has no connection to a government network, an
          operational system or live sensors.
        </p>
        <p>
          Imagery uses a virtual survey aircraft with a selectable vessel and time. The aircraft moves into a
          new orbit when you choose another vessel. The white-hot view is a display effect.
        </p>
        <p>
          Range is a separate simulation for three uncrewed markers. Its controls only affect the local
          animation. Completed runs are saved separately from the maritime briefing.
        </p>
        <h3>Imagery & terrain</h3>
        <p>
          Contains modified{' '}
          <a href="https://registry.opendata.aws/sentinel-2-l2a-cogs/" target="_blank" rel="noreferrer">
            Copernicus Sentinel data
          </a>{' '}
          (2025). Terrain by{' '}
          <a href="https://registry.opendata.aws/terrain-tiles/" target="_blank" rel="noreferrer">
            Mapzen
          </a>
          , derived from USGS, NOAA and data licensed under the Open Government Licence – Canada. The mirrored,
          warped coastline and local coordinates are for the exercise only.
        </p>
      </div>
    </Dialog>
  )
}
function FullObject({ e }: { e: Entity }) {
  const m = useMission()
  return (
    <Dialog
      title={e.name + ' · ' + e.id}
      width={770}
      footer={
        <>
          <button className="btn" onClick={() => m.note()}>
            <Plus />
            Add note
          </button>
          <span className="push" />
          <button className="btn" onClick={() => m.navigate('graph', e.id)}>
            <Network />
            Graph
          </button>
          {e.point && (
            <button className="btn primary" onClick={() => m.locate(e.id)}>
              <MapPin />
              Map
            </button>
          )}
        </>
      }
    >
      <div className="full-object">
        <div>
          <ImageView e={e} large />
          <ObjectProperties e={e} full />
        </div>
        <div>
          <Linked e={e} />
          <div className="mini-heading">Activity</div>
          {events
            .filter((ev) => ev.entityId === e.id)
            .map((ev) => (
              <button key={ev.id} className="brief-alert" onClick={() => m.openEvent(ev.id)}>
                <i className={'status-dot ' + ev.severity} />
                <div>
                  <strong>{ev.title}</strong>
                  <small>{clock(ev.at)} UTC</small>
                </div>
              </button>
            ))}
          {!events.some((ev) => ev.entityId === e.id) && <NoContent>No recorded activity</NoContent>}
        </div>
      </div>
    </Dialog>
  )
}
export default function Dialogs() {
  const m = useMission(),
    e = m.entity
  switch (m.modal) {
    case 'search':
      return <GlobalSearch />
    case 'note':
      return <NotesForm />
    case 'task':
      return <TaskForm />
    case 'correlate':
      return e && <Correlate e={e} />
    case 'annotation':
      return m.draft && <MarkForm draft={m.draft} />
    case 'addLayer':
      return m.listDraft && <SetForm />
    case 'settings':
      return <SettingsForm />
    case 'source':
      return <SourceDetail />
    case 'views':
      return <SavedViews />
    case 'workspace':
      return <WorkspaceDialog />
    case 'snapshot':
      return <ViewForm />
    case 'help':
      return <Help />
    case 'about':
      return <About />
    case 'detail':
      return e && <FullObject e={e} />
    case 'photo':
      return (
        e && (
          <Dialog title={e.name + ' · Imagery'} width={905}>
            <ImageView e={e} large />
            <div className="image-caption">
              {e.subtitle} · Exercise reference imagery<span>Generated illustration</span>
            </div>
            {e.kind === 'vessel' && (
              <button className="btn primary" onClick={() => m.navigate('imagery', e.id)}>
                <Box />
                View 3D footage
              </button>
            )}
          </Dialog>
        )
      )
    default:
      return null
  }
}
