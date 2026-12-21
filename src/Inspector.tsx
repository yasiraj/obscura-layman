import { useState } from 'react'
import { defaults as defaultOptics } from './imagery/simulation'
import {
  Play,
  PictureInPicture2,
  X,
  LocateFixed,
  ArrowUpRight,
  Bookmark,
  BookmarkCheck,
  Ellipsis,
  FileText,
  Link as Chain,
  History,
  Crosshair,
  Plus,
  Navigation,
  Network,
  MapPinned,
  Maximize2,
  ClipboardList,
  MapPin,
  ChevronRight,
  Gauge,
  Route,
  ListChecks,
} from 'lucide-react'
import { useMission } from './mission'
import { Button, Copy, Entry, Fields, Fold, Icon, ImageView, NoContent, Pop } from './ui'
import { events } from './data'
import { kinds } from './catalog'
import type { Entity } from './model'
import { clock, coords, area, km, length, day, position } from './geo'
import { Flag } from './Header'
import { sources } from './Sidebar'

export function ObjectProperties({ e, full = false }: { e: Entity; full?: boolean }) {
  const m = useMission()
  const pos = position(e, m.time)
  const info = Object.entries(e.properties || {})
  const src = sources.find((s) => s.layer === e.layer)
  const source = () => {
    if (src) {
      m.setSource(src.id)
      m.setModal('source')
    }
  }
  return (
    <>
      {e.description && <p className="description">{e.description}</p>}
      {e.track && (
        <div className="motion-readings">
          <div>
            <small>
              <Gauge size={13} />
              Speed
            </small>
            <b>
              {pos.speed?.toFixed(1)}
              <i> kn</i>
            </b>
          </div>
          <div>
            <small>
              <Navigation size={13} />
              Heading
            </small>
            <b>{Math.round(pos.course || 0) % 360}°</b>
          </div>
          <div>
            <small>
              <Route size={13} />
              Distance
            </small>
            <b>
              {m.unit(length(pos.trail) * km).split(' ')[0]}
              <i> {m.units}</i>
            </b>
          </div>
        </div>
      )}
      {pos.point && (
        <Fold name={e.track ? 'Position' : 'Location'} className="prop-section">
          <Fields
            rows={[
              [
                'Latitude',
                <Copy value={coords(pos.point)[0]}>
                  <span className="mono">{coords(pos.point)[0]}</span>
                </Copy>,
              ],
              [
                'Longitude',
                <Copy value={coords(pos.point)[1]}>
                  <span className="mono">{coords(pos.point)[1]}</span>
                </Copy>,
              ],
              ...(e.polygon ? [['Area', area(e.polygon).toFixed(1) + ' km²'] as [string, string]] : []),
              ...(e.kind === 'vessel' || e.kind === 'aircraft'
                ? [
                    [
                      'Last update',
                      <span className="mono">
                        {clock(Math.floor(m.time / (src?.rate || 5)) * (src?.rate || 5))} UTC
                      </span>,
                    ] as [string, React.ReactNode],
                  ]
                : []),
            ]}
          />
        </Fold>
      )}
      <Fold
        name={e.kind === 'vessel' ? 'Vessel details' : kinds[e.kind].title + ' details'}
        className="prop-section"
      >
        <Fields
          rows={info
            .filter(([label]) => label !== 'Source')
            .map(([k, v]) => {
              const other = m.related(e.id).find((r) => r.entity.name === v)?.entity
              return [
                k,
                k === 'Flag' && v === 'Asteria' ? (
                  <span className="text-icon">
                    <Flag />
                    Asteria
                  </span>
                ) : other ? (
                  <button className="text-link" onClick={() => m.focusObject(other.id)}>
                    {v}
                    <ArrowUpRight size={12} />
                  </button>
                ) : (
                  v
                ),
              ]
            })}
        />
      </Fold>
      {src && (
        <Fold name="Data source" start={full} className="prop-section">
          <button className="entry" onClick={source}>
            <src.icon />
            <span className="entry-copy">
              <strong>{src.name}</strong>
              <small>{src.owner}</small>
            </span>
            <ChevronRight size={15} />
          </button>
        </Fold>
      )}
    </>
  )
}

function ActivityList({ e }: { e: Entity }) {
  const m = useMission()
  const all = [
    ...events.filter((ev) => ev.entityId === e.id).map((ev) => ({ ...ev, note: false })),
    ...m.notes
      .filter((n) => n.entityId === e.id)
      .map((n) => ({
        id: n.id,
        detail: n.body,
        at: n.at,
        title: 'Analyst note',
        note: true,
        severity: 'note',
      })),
  ].sort((a, b) => b.at - a.at)
  return (
    <div className="obj-activity">
      <div className="mini-heading">{day} · UTC</div>
      {all.map((ev) => (
        <button
          className={'log-row' + (ev.at > m.time ? ' later' : '')}
          key={ev.id}
          onClick={() => {
            if (ev.note) m.note(m.notes.find((n) => n.id === ev.id))
            else {
              m.seek(ev.at)
              if (m.view === 'map' && e.point) m.locate(e.id, false, undefined, ev.at)
            }
          }}
        >
          <i className={'status-dot ' + ev.severity} />
          <span>
            <time>{clock(ev.at)}</time>
            <strong>{ev.title}</strong>
            <span>{ev.detail}</span>
          </span>
        </button>
      ))}
      {!all.length && <NoContent>No events for this object</NoContent>}
    </div>
  )
}
export function Linked({ e }: { e: Entity }) {
  const m = useMission()
  return (
    <div className="linked">
      <div className="mini-heading">
        Related objects
        <button className="text-btn" onClick={() => m.setModal('correlate')}>
          <Plus size={13} />
          Link
        </button>
      </div>
      {m.related(e.id).map(({ entity, label, inbound, link }) => (
        <div className="link-row" key={entity.id + label}>
          <Entry e={entity} sub={(inbound ? '← ' : '→ ') + label} onClick={() => m.focusObject(entity.id)} />
          {m.extraLinks.includes(link) && (
            <Button label="Remove link" onClick={() => m.setExtraLinks((ls) => ls.filter((l) => l !== link))}>
              <X size={14} />
            </Button>
          )}
        </div>
      ))}
      {!m.related(e.id).length && <NoContent>No linked objects</NoContent>}
    </div>
  )
}
export default function Inspector({ e }: { e: Entity }) {
  const m = useMission()
  const [tab, setTab] = useState<'Overview' | 'Activity' | 'Links'>('Overview')
  const pos = position(e, m.time)
  const linked = m.related(e.id)
  const saved = m.bookmarks.includes(e.id)
  const active = m.follow === e.id
  const close = () => {
    if (m.mobile) m.setMobileInspect(false)
    else m.select(null)
  }
  const primary = m.view === 'map' && e.track
  return (
    <aside className="inspector" aria-label="Selection">
      <div className="inspector-title">
        <span>Selection</span>
        {e.point && (
          <Button label="Center on map" onClick={() => m.locate(e.id)}>
            <LocateFixed size={16} />
          </Button>
        )}
        <Button label="Expand object" onClick={() => m.setModal('detail')}>
          <Maximize2 size={15} />
        </Button>
        <i />
        <Button label="Close selection" onClick={close}>
          <X size={18} />
        </Button>
      </div>
      <div className="inspector-content scroll">
        <div className="obj-head">
          <Icon e={e} size={21} box />
          <div className="obj-name">
            <h2>{e.name}</h2>
            <small>{e.subtitle}</small>
          </div>
          <Button
            label={saved ? 'Remove from saved objects' : 'Save object'}
            className={saved ? 'saved' : ''}
            onClick={() => m.favorite(e.id)}
          >
            {saved ? <BookmarkCheck size={17} /> : <Bookmark size={17} />}
          </Button>
          <Pop label="Object actions" className="icon-btn" trigger={<Ellipsis size={18} />}>
            {() => (
              <>
                <button onClick={() => m.setModal('detail')}>
                  <Maximize2 />
                  Full object view
                </button>
                <button onClick={() => m.setModal('correlate')}>
                  <Chain />
                  Link an object
                </button>
                <button onClick={() => m.note()}>
                  <FileText />
                  New note
                </button>
                <button onClick={() => m.editTask()}>
                  <ListChecks />
                  Create task
                </button>
                <button onClick={() => m.navigate('timeline', e.id)}>
                  <History />
                  Open timeline
                </button>
                {e.point && (
                  <>
                    <hr />
                    <button onClick={() => m.locate(e.id, false, 2.3)}>
                      <MapPinned />
                      Zoom to object
                    </button>
                    <button
                      onClick={() => {
                        m.setHidden([...m.hidden, e.id])
                        m.select(null)
                        m.notify('Object hidden. Restore it in Layers.')
                      }}
                    >
                      <X />
                      Hide on map
                    </button>
                  </>
                )}
              </>
            )}
          </Pop>
        </div>
        <div className="obj-tags">
          <span
            className={
              'object-state ' +
              ((e.status === 'Open' && e.kind === 'report') || e.status === 'Restricted' ? 'warn' : '')
            }
          >
            <i />
            {pos.status}
          </span>
          <span className="id-text">{e.id}</span>
        </div>
        {e.photo && (
          <div className="photo-wrap">
            <ImageView e={e} />
            {e.kind === 'vessel' && (
              <button
                className={'photo-watch' + (m.view === 'map' ? ' with-pin' : '')}
                title="Open synchronized drone, satellite and 3D views"
                onClick={() => m.navigate('imagery', e.id)}
              >
                <Play size={11} fill="currentColor" />
                View footage
              </button>
            )}
            {m.view === 'map' && e.kind === 'vessel' && (
              <button
                className="photo-watch feed-pin"
                title={m.feed?.vessel.id === e.id ? 'Unpin footage from map' : 'Pin footage to map'}
                aria-label={m.feed?.vessel.id === e.id ? 'Unpin footage from map' : 'Pin footage to map'}
                aria-pressed={m.feed?.vessel.id === e.id}
                onClick={() =>
                  m.setFeed(m.feed?.vessel.id === e.id ? null : { vessel: e, optics: defaultOptics })
                }
              >
                <PictureInPicture2 size={14} />
              </button>
            )}
          </div>
        )}
        <div className="obj-actions">
          {primary ? (
            <button className={'btn ' + (active ? 'primary' : '')} onClick={() => m.startFollow(e.id)}>
              <Crosshair />
              {active ? 'Following' : 'Follow'}
            </button>
          ) : e.point ? (
            <button className="btn" onClick={() => m.locate(e.id)}>
              <MapPin />
              Show on map
            </button>
          ) : (
            <button className="btn" onClick={() => m.setModal('correlate')}>
              <Chain />
              Link object
            </button>
          )}
          {m.view !== 'graph' ? (
            <button className="btn" onClick={() => m.navigate('graph', e.id)}>
              <Network />
              Open graph
            </button>
          ) : (
            <button className="btn" onClick={() => m.navigate('objects', e.id)}>
              <ClipboardList />
              View in table
            </button>
          )}
        </div>
        <div className="obj-tabs">
          {(['Overview', 'Activity', 'Links'] as const).map((k) => (
            <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>
              {k}
              {k === 'Links' && <span className="tab-badge">{linked.length}</span>}
            </button>
          ))}
        </div>
        {tab === 'Overview' ? (
          <>
            <ObjectProperties e={e} />
            <Fold
              name="Linked objects"
              className="prop-section"
              start={false}
              end={<span className="tab-badge">{linked.length}</span>}
            >
              <Linked e={e} />
            </Fold>
          </>
        ) : tab === 'Activity' ? (
          <ActivityList e={e} />
        ) : (
          <Linked e={e} />
        )}
      </div>
      <footer className="obj-footer">
        <button onClick={() => m.note()}>
          <Plus size={15} />
          Add note
        </button>
        <button onClick={() => m.navigate('briefing', e.id)} title="Open briefing">
          <FileText size={14} />
          Briefing
          <ArrowUpRight size={12} />
        </button>
      </footer>
    </aside>
  )
}
