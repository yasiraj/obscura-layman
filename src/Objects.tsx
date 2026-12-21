import { useState } from 'react'
import {
  Database,
  ArrowDown,
  ArrowUp,
  ChevronsUpDown,
  ArrowDownToLine,
  Bookmark,
  Network,
  LocateFixed,
  Table2,
  Layers,
  ChevronDown,
  Filter,
  X,
  BookmarkCheck,
} from 'lucide-react'
import { useMission } from './mission'
import { entities, searchEntities, byId } from './data'
import type { Entity, Kind } from './model'
import { kinds } from './catalog'
import { Button, SearchBox, Icon, Pop, NoContent, saveFile, MarkerCheck } from './ui'
import { clock, coords, day, position } from './geo'
import './workspaces.css'

const headers = ['Name', 'Type', 'Object ID', 'Status', 'Position', 'Links'] as const
type Key = (typeof headers)[number]

export default function Objects() {
  const m = useMission()
  const [q, setQuery] = useState('')
  const [kind, setKind] = useState<Kind | 'all' | 'saved'>('all')
  const [setId, changeList] = useState('')
  const [status, setStatus] = useState('')
  const [selection, setSelection] = useState<string[]>([])
  const [sort, order] = useState<{ key: Key; dir: number }>({ key: 'Object ID', dir: 0 })
  const matched = searchEntities(q)
  const subset = m.lists.find((l) => l.id === setId)
  const types = Object.keys(kinds) as Kind[]
  const totalByKind = (k: typeof kind) =>
    matched.filter((e) => k === 'all' || (k === 'saved' ? m.bookmarks.includes(e.id) : e.kind === k)).length
  const preferred = ['vessel', 'aircraft', 'port', 'station', 'report', 'organization', 'zone']
  const objects = matched
    .filter((e) =>
      subset
        ? subset.ids.includes(e.id)
        : kind === 'all' || (kind === 'saved' ? m.bookmarks.includes(e.id) : e.kind === kind),
    )
    .map((e) => {
      const p = position(e, m.time)
      return {
        e,
        Name: e.name,
        Type: kinds[e.kind].title,
        'Object ID': e.id,
        Status: p.status || 'Unknown',
        Position: p.point ? coords(p.point, 3).join(', ') : '—',
        Links: m.related(e.id).length,
      }
    })
  if (!q.trim() && !sort.dir) objects.sort((a, b) => preferred.indexOf(a.e.kind) - preferred.indexOf(b.e.kind))
  const statuses = [...new Set(objects.map((x) => x.Status))]
  const rows = objects.filter((x) => !status || x.Status === status)
  if (sort.dir)
    rows.sort(
      (a, b) => sort.dir * String(a[sort.key]).localeCompare(String(b[sort.key]), 'en', { numeric: true }),
    )
  const all = rows.length > 0 && rows.every((r) => selection.includes(r.e.id))
  function toggleType(k: typeof kind, listId = '') {
    setKind(k)
    changeList(listId)
    setStatus('')
  }
  function toggleRow(e: Entity) {
    setSelection((items) => (items.includes(e.id) ? items.filter((v) => v !== e.id) : [...items, e.id]))
  }
  function selectAll() {
    const ids = new Set(rows.map((r) => r.e.id))
    setSelection((items) => (all ? items.filter((id) => !ids.has(id)) : [...new Set([...items, ...ids])]))
  }
  function clear() {
    toggleType('all')
    setQuery('')
  }
  async function download() {
    const selected = selection.length ? selection.map((id) => byId.get(id)!) : rows.map((r) => r.e)
    const values = selected.map((e) => {
      const { point, status, course, speed } = position(e, m.time)
      return [
        e.name,
        e.id,
        kinds[e.kind].title,
        e.subtitle,
        status,
        ...(point ? coords(point) : ['', '']),
        course?.toFixed(1),
        speed,
        m.related(e.id).length,
        day,
        m.timestamp,
      ]
    })
    const content = [
      [
        'Name',
        'Object ID',
        'Type',
        'Description',
        'Status',
        'Latitude',
        'Longitude',
        'Heading',
        'Speed (kn)',
        'Links',
        'Exercise date',
        'UTC',
      ],
      ...values,
    ]
      .map((row) => row.map((x) => '"' + String(x ?? '').replaceAll('"', '""') + '"').join(','))
      .join('\r\n')
    const saved = await saveFile('Asteria-objects.csv', content, 'text/csv;charset=utf-8')
    if (saved) m.notify('Exported ' + values.length + ' objects')
  }
  const visibleIds = (selection.length ? selection : rows.map((r) => r.e.id)).filter(
    (id) => byId.get(id)?.point,
  )
  return (
    <div className="objects">
      <div className="objects-head">
        <h1>
          <Database size={18} />
          Object Explorer
        </h1>
        <SearchBox value={q} set={setQuery} placeholder="Search names, IDs, callsigns or properties" />
        <div className="obj-head-btns">
          <button
            className="btn"
            disabled={!visibleIds.length}
            onClick={() => m.editList(visibleIds)}
            title="Save geographic objects as a map layer"
          >
            <Layers />
            <span>Save layer</span>
          </button>
          <button
            className="btn"
            disabled={!selection.length && !rows.length}
            onClick={download}
            aria-label="Export CSV"
            title="Export selected or filtered rows as CSV"
          >
            <ArrowDownToLine />
            <span>Export CSV</span>
          </button>
        </div>
      </div>
      <div className="obj-layout">
        <div className="object-nav scroll">
          <div className="mini-heading">Collections</div>
          {(['all', 'saved', ...types] as const).map((k, i) => {
            const I = k === 'all' ? Table2 : k === 'saved' ? Bookmark : kinds[k].icon
            return (
              <button
                key={k}
                className={(kind === k && !subset ? 'chosen ' : '') + (i === 2 ? 'sep' : '')}
                onClick={() => toggleType(k)}
              >
                <I size={15} />
                {k === 'saved' ? 'Saved' : k === 'all' ? 'All objects' : kinds[k].plural}
                <small>{totalByKind(k)}</small>
              </button>
            )
          })}
          {m.lists.length > 0 && <div className="mini-heading">Map layers</div>}
          {m.lists.map((s) => (
            <button
              key={s.id}
              className={subset?.id === s.id ? 'chosen' : ''}
              onClick={() => toggleType('all', s.id)}
            >
              <Layers size={15} color={s.color} />
              {s.name}
              <small>{s.ids.length}</small>
            </button>
          ))}
        </div>
        <div className="record-browser">
          <div className="table-actions">
            <strong>
              {selection.length
                ? selection.length + ' selected'
                : rows.length + ' object' + (rows.length === 1 ? '' : 's')}
            </strong>
            {selection.length > 0 && (
              <Button label="Clear selected rows" onClick={() => setSelection([])}>
                <X size={14} />
              </Button>
            )}
            <span className="push" />
            <Pop
              label="Filter by status"
              className="btn"
              trigger={
                <>
                  <Filter />
                  {status || 'Status'}
                  <ChevronDown size={13} />
                </>
              }
            >
              {() => (
                <>
                  <button onClick={() => setStatus('')}>
                    <MarkerCheck ok={!status} />
                    All statuses
                  </button>
                  {statuses.map((s) => (
                    <button key={s} onClick={() => setStatus(s)}>
                      <MarkerCheck ok={status === s} />
                      {s}
                    </button>
                  ))}
                </>
              )}
            </Pop>
            {(kind !== 'all' || q || status || subset) && (
              <button className="text-btn" onClick={clear}>
                Clear
              </button>
            )}
          </div>
          <div className="table-scroll scroll">
            <table>
              <thead>
                <tr>
                  <th>
                    <input
                      type="checkbox"
                      aria-label="Select all visible rows"
                      checked={all}
                      onChange={selectAll}
                    />
                  </th>
                  {headers.map((k) => {
                    const active = sort.key === k && sort.dir !== 0
                    const I = !active ? ChevronsUpDown : sort.dir > 0 ? ArrowUp : ArrowDown
                    return (
                      <th key={k} aria-sort={active ? (sort.dir > 0 ? 'ascending' : 'descending') : 'none'}>
                        <button onClick={() => order({ key: k, dir: active ? (sort.dir > 0 ? -1 : 0) : 1 })}>
                          {k}
                          <I size={12} />
                        </button>
                      </th>
                    )
                  })}
                  <th aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {rows.map(({ e, Status, Position, Links, Type }) => (
                  <tr
                    key={e.id}
                    data-row={e.id}
                    aria-selected={m.selectedId === e.id}
                    onClick={() => m.select(e.id)}
                    className={selection.includes(e.id) ? 'checked' : ''}
                  >
                    <td>
                      <input
                        aria-label={'Select row ' + e.name}
                        type="checkbox"
                        checked={selection.includes(e.id)}
                        onClick={(ev) => ev.stopPropagation()}
                        onChange={() => toggleRow(e)}
                      />
                    </td>
                    <td>
                      <button
                        className="table-name"
                        onClick={(ev) => {
                          ev.stopPropagation()
                          m.select(e.id)
                        }}
                      >
                        <Icon e={e} />
                        <span>{e.name}</span>
                        {m.bookmarks.includes(e.id) && <BookmarkCheck size={13} color="#6ab2ff" />}
                      </button>
                    </td>
                    <td>{Type}</td>
                    <td className="mono">{e.id}</td>
                    <td>
                      <span
                        className={
                          'status-dot ' +
                          (['Restricted', 'Caution'].includes(Status)
                            ? 'warning'
                            : ['At anchor', 'On ground'].includes(Status)
                              ? 'quiet'
                              : 'success')
                        }
                      />
                      {Status}
                    </td>
                    <td className="mono">{Position}</td>
                    <td>{Links}</td>
                    <td onClick={(ev) => ev.stopPropagation()}>
                      <div className="table-row-actions">
                        {e.point && (
                          <Button label={'Locate ' + e.name} onClick={() => m.locate(e.id)}>
                            <LocateFixed size={15} />
                          </Button>
                        )}
                        <Button label={'Graph ' + e.name} onClick={() => m.navigate('graph', e.id)}>
                          <Network size={15} />
                        </Button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!rows.length && (
              <NoContent>
                {kind === 'saved' && !m.bookmarks.length
                  ? 'Use the bookmark on a record to save it here.'
                  : 'No objects match the current filters.'}
                <br />
                <button className="text-btn" onClick={clear}>
                  Show all objects
                </button>
              </NoContent>
            )}
          </div>
          <div className="records-footer">
            {rows.length} of {entities.length} objects · {m.allLinks.length} links
            <span>{clock(m.time)} UTC</span>
          </div>
        </div>
      </div>
    </div>
  )
}
