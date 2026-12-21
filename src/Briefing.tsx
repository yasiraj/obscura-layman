import {
  ArrowDownToLine,
  ChevronDown,
  ChevronRight,
  Circle,
  CircleCheckBig,
  FileText,
  MessageSquareText,
  Pencil,
  Plus,
  Radio,
  ListChecks,
  OctagonAlert,
  ExternalLink,
  Map as MapIcon,
  Bookmark,
  Printer,
} from 'lucide-react'
import { useMission } from './mission'
import { byId, events } from './data'
import { Button, Entry, Icon, NoContent, Pop, saveFile } from './ui'
import { printBriefing } from './mac'
import { Flag } from './Header'
import { clock, day, position, coords } from './geo'
import { maps } from './catalog'

export default function Briefing() {
  const m = useMission()

  const complete = m.tasks.filter((t) => t.done).length
  const notices = events.filter((e) => e.at <= m.time && ['critical', 'warning'].includes(e.severity))
  const focus = byId.get('VES-001')!
  const fix = position(focus, m.time)
  const summary =
    'MV Meridian is ' +
    fix.status?.toLowerCase() +
    ' at ' +
    coords(fix.point!, 3).join(', ') +
    '. ' +
    (fix.speed
      ? 'The vessel is making ' +
        fix.speed.toFixed(1) +
        ' kn on a heading of ' +
        Math.round(fix.course!) +
        '° for Port Selene.'
      : 'Its next port of call is Port Selene.')
  const north =
    m.time < 16711
      ? 'A drifting obstruction was reported in the north channel. The exclusion zone is in effect.'
      : 'The latest air survey confirmed debris in the north channel. Exclusion Zone 01 remains in effect.'
  const recovery =
    m.time < 16004
      ? 'West channel visibility is under observation.'
      : 'Asteria Coast Guard is coordinating the search for buoy B-42 west of Orin Island.'
  const linkedName = (id: string | null) => (id ? byId.get(id)?.name : 'Mission')
  const download = async (format: 'json' | 'md') => {
    const data = {
      operation: 'Operation Breakwater',
      agency: 'Republic of Asteria',
      classification: 'Exercise',
      date: day,
      time: m.timestamp + ' UTC',
      summary: [north, recovery, summary],
      alerts: notices,
      tasks: m.tasks,
      notes: m.notes,
      annotations: m.marks,
      links: m.extraLinks,
      savedObjects: m.bookmarks.map((id) => byId.get(id)?.name),
      mapLayers: m.lists,
    }
    const md = [
      '# Operation Breakwater',
      'Republic of Asteria · EXERCISE · ' + day + ' · ' + m.timestamp + ' UTC',
      '## Situation',
      ...data.summary,
      '## Priority events',
      ...notices.map((n) => '- ' + clock(n.at) + ' · ' + n.title + ' — ' + n.detail),
      '## Tasks',
      ...m.tasks.map(
        (t) =>
          '- [' + (t.done ? 'x' : ' ') + '] ' + t.title + ' (' + t.owner + ', ' + linkedName(t.entityId) + ')',
      ),
      '## Notes',
      ...m.notes.map((n) => '- ' + clock(n.at) + ' · ' + linkedName(n.entityId) + ' — ' + n.body),
      '## Annotations',
      ...m.marks.map(
        (mark) =>
          '- ' + mark.name + ' (' + mark.type + ') ' + mark.points.map((p) => coords(p).join(' ')).join(' → '),
      ),
      '## Saved objects',
      ...data.savedObjects.map((s) => '- ' + s),
      '## Added relationships',
      ...m.extraLinks.map((l) => '- ' + linkedName(l.source) + ' → ' + l.label + ' → ' + linkedName(l.target)),
      '## Saved layers',
      ...m.lists.map((l) => '- ' + l.name + ' · ' + l.ids.join(', ')),
      'All data in this exercise is fictional.',
    ].join('\n\n')
    const saved = await saveFile(
      'Breakwater-briefing.' + format,
      format === 'json' ? JSON.stringify(data, null, 2) : md,
      format === 'json' ? 'application/json' : 'text/markdown',
    )
    if (saved) m.notify('Briefing exported as ' + (format === 'json' ? 'JSON' : 'Markdown'))
  }
  return (
    <article className="briefing scroll">
      <div className="brief-wrap">
        <div className="brief-title">
          <span className="brief-meta">
            <Flag />
            Republic of Asteria <span>/</span> Maritime Operations Center
          </span>
          <Pop
            label="Export briefing"
            className="btn"
            trigger={
              <>
                <ArrowDownToLine />
                Export
                <ChevronDown size={13} />
              </>
            }
          >
            {() => (
              <>
                <button onClick={() => download('md')}>
                  <FileText />
                  Markdown briefing
                </button>
                <button onClick={() => download('json')}>
                  <ArrowDownToLine />
                  JSON with annotations
                </button>
                <button onClick={printBriefing}>
                  <Printer />
                  Print briefing
                </button>
              </>
            )}
          </Pop>
        </div>
        <h1>Operation Breakwater</h1>
        <div className="brief-time">
          <span>Situation report</span> <span>·</span> {day} <span>·</span> {m.timestamp} UTC <span>·</span>{' '}
          Exercise
        </div>
        <div className="brief-cols">
          <div className="brief-main">
            <section>
              <h2>
                <Radio />
                Current situation
              </h2>
              <div className="sit-text">
                <p>
                  {north} {recovery}
                </p>
                <p>{summary}</p>
              </div>
              <div className="brief-pins">
                {['ZON-001', 'ZON-002', 'VES-001'].map((id) => (
                  <button key={id} className="tag-link" onClick={() => m.locate(id)}>
                    <Icon size={14} e={byId.get(id)!} />
                    {byId.get(id)!.name}
                    <ExternalLink size={11} />
                  </button>
                ))}
              </div>
            </section>
            <section>
              <h2>
                <ListChecks />
                Task list{' '}
                <span className="tab-badge">
                  {complete}/{m.tasks.length}
                </span>
                <button className="text-btn push" onClick={() => m.editTask()}>
                  <Plus size={14} />
                  New task
                </button>
              </h2>
              <div className="task-meter">
                <div style={{ width: (100 * complete) / Math.max(m.tasks.length, 1) + '%' }} />
              </div>
              {m.tasks.map((t) => (
                <div className={'task-item ' + (t.done ? 'done' : '')} key={t.id}>
                  <button
                    className="task-checkbox"
                    aria-pressed={t.done}
                    aria-label={(t.done ? 'Reopen ' : 'Complete ') + t.title}
                    onClick={() =>
                      m.setTasks((ts) =>
                        ts.map((item) => (item.id === t.id ? { ...item, done: !item.done } : item)),
                      )
                    }
                  >
                    {t.done ? <CircleCheckBig size={17} /> : <Circle size={17} />}
                  </button>
                  <div>
                    <strong>{t.title}</strong>
                    <small>
                      {t.owner}
                      {t.entityId && (
                        <>
                          {' '}
                          ·{' '}
                          <button className="text-link" onClick={() => m.navigate('objects', t.entityId, true)}>
                            {linkedName(t.entityId)}
                          </button>
                        </>
                      )}
                    </small>
                  </div>
                  <Button label={'Edit task ' + t.title} onClick={() => m.editTask(t)}>
                    <Pencil size={14} />
                  </Button>
                </div>
              ))}
              {!m.tasks.length && <NoContent>No tasks for this operation</NoContent>}
            </section>
            <section>
              <h2>
                <MessageSquareText />
                Analyst notes <span className="tab-badge">{m.notes.length}</span>
                <button className="text-btn push" onClick={() => m.note()}>
                  <Plus size={14} />
                  New note
                </button>
              </h2>
              {m.notes.length ? (
                m.notes.map((n) => (
                  <div key={n.id} className="brief-note">
                    <div>
                      <time>{clock(n.at)} UTC</time> · {linkedName(n.entityId)}
                      <Button label="Edit note" onClick={() => m.note(n)}>
                        <Pencil size={14} />
                      </Button>
                    </div>
                    <p>{n.body}</p>
                  </div>
                ))
              ) : (
                <div className="brief-empty">
                  Notes added to the operation or a selected object appear here.
                </div>
              )}
            </section>
          </div>
          <div className="brief-side">
            <button
              className="overview-link"
              onClick={() => {
                m.navigate('map', 'VES-001')
                m.goHome()
                m.reveal(focus)
              }}
            >
              <img src={maps.satellite.src} alt="Asterian Strait" />
              <div
                className="context-point"
                style={{ left: (fix.point![0] / 2240) * 100 + '%', top: (fix.point![1] / 1740) * 100 + '%' }}
              >
                <div />
                MV Meridian
              </div>
              <span>
                <MapIcon size={15} /> View operational map
                <ChevronRight size={15} />
              </span>
            </button>
            <section>
              <h2>
                <OctagonAlert />
                Priority events
              </h2>
              {notices.slice(0, 5).map((n) => (
                <button key={n.id} className="brief-alert" onClick={() => m.openEvent(n.id)}>
                  <i className={'status-dot ' + n.severity} />
                  <div>
                    <strong>{n.title}</strong>
                    <small>
                      {clock(n.at)} UTC ·{' '}
                      {linkedName(n.entityId) === n.title
                        ? byId.get(n.entityId)?.subtitle
                        : linkedName(n.entityId)}
                    </small>
                  </div>
                  <ChevronRight size={14} />
                </button>
              ))}
              <button className="text-btn" onClick={() => m.navigate('timeline')}>
                Open timeline
                <ChevronRight size={13} />
              </button>
            </section>
            {!!m.bookmarks.length && (
              <section>
                <h2>
                  <Bookmark />
                  Saved objects
                </h2>
                {m.bookmarks.map((id) => (
                  <Entry key={id} e={byId.get(id)!} onClick={() => m.navigate('objects', id, true)} />
                ))}
              </section>
            )}
          </div>
        </div>
      </div>
    </article>
  )
}
