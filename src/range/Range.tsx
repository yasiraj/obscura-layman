import { useEffect, useRef, useState } from 'react'
import {
  CirclePlay,
  ArrowRight,
  Check,
  CheckCircle2,
  CircleStop,
  ClipboardList,
  Download,
  FlagTriangleRight,
  History,
  LoaderCircle,
  LocateFixed,
  LockKeyhole,
  Maximize,
  Minimize,
  Pause,
  Play,
  Radar,
  RotateCcw,
  Save,
  ScanLine,
  ShieldCheck,
  SkipBack,
  SkipForward,
  StepBack,
  Target,
  Volume2,
  VolumeX,
  X,
  Zap,
} from 'lucide-react'
import { Button, saveFile } from '../ui'
import { useMission } from '../mission'
import { CameraTabs } from '../imagery/controls'
import type { CameraMode } from '../imagery/simulation'
import { RangeCanvas } from './RangeCanvas'
import { cue } from './sound'
import { Chronology } from './Chronology'
import { neighbourEvent, replayRates, type ReplayRate } from './review'
import {
  Exercise,
  trainingPhases,
  loadResults,
  persistResults,
  props,
  trackTime,
  burstDuration,
  elapsedString,
  type PropId,
  type Result,
  type ExerciseFrame,
} from './exercise'
import './range.css'

const phaseIcons = [Radar, LocateFixed, ScanLine, Target, Zap, ClipboardList]
function exportDebrief(value: Result) {
  const item = props[value.prop]
  saveFile(
    'Asteria-Range-' + item.code + '-' + value.id + '.json',
    JSON.stringify(
      {
        exercise: 'Asteria · Range 04',
        mode: 'Fictional simulation',
        run: value.id,
        marker: item.code + ' ' + item.name,
        airframe: 'Skylark 04',
        result: 'Marker lit',
        effect: 'Virtual pulse',
        durationSeconds: value.elapsed,
        fireSeconds: value.fired,
        events: value.log,
      },
      null,
      2,
    ),
  )
}
function lastEvent(s: ExerciseFrame, i: number) {
  const key = trainingPhases[i].done
  return s.log.find((item) => item.label === key)
}
function RunList({
  results,
  reviewing,
  review,
  close,
}: {
  results: Result[]
  reviewing: string | null
  review: (r: Result) => void
  close: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const d = dialog.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      className="dialog rg-review"
      aria-label="Saved assessments"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="dialog-heading">
        <h2>Saved assessments</h2>
        <Button label="Close assessments" onClick={close}>
          <X />
        </Button>
      </div>
      <div className="dialog-body">
        <p>The latest 30 completed simulations are kept on this device.</p>
        {!results.length && (
          <div className="empty">Finish a drill and save the assessment to review it here.</div>
        )}
        {results.map((v, i) => (
          <article key={v.id} aria-current={v.id === reviewing ? 'true' : undefined}>
            <CheckCircle2 size={17} />
            <div>
              <b>
                {props[v.prop].code} · {props[v.prop].name}
              </b>
              <small>
                Run {results.length - i} · {elapsedString(v.elapsed)} · Marker lit
                {v.id === reviewing && ' · Reviewing now'}
              </small>
            </div>
            <span className="push" />
            <button className="btn" onClick={() => review(v)}>
              <History />
              Replay
            </button>
            <Button label={'Export run ' + (results.length - i)} onClick={() => exportDebrief(v)}>
              <Download />
            </Button>
          </article>
        ))}
      </div>
    </dialog>
  )
}

function Example({ close, tryIt }: { close: () => void; tryIt: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    const d = dialog.current!
    d.showModal()
    return () => d.close()
  }, [])
  return (
    <dialog
      ref={dialog}
      aria-label="Example range drill"
      className="im-archive"
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <header>
        <CirclePlay />
        <strong>Example drill</strong>
        <span className="im-archive-name">Range 04 · Skipper</span>
        <span className="push" />
        <Button label="Close example" onClick={close}>
          <X />
        </Button>
      </header>
      <div className="im-film">
        {missing ? (
          <div className="im-message">
            <p>Open the app beside its recordings folder to play this example.</p>
          </div>
        ) : (
          <video
            controls
            autoPlay
            muted
            playsInline
            aria-label="Range example"
            src="./recordings/Asteria-Range-04.mp4"
            onError={() => setMissing(true)}
          />
        )}
      </div>
      <footer>
        <span className="im-flag">SIMULATION</span>
        <span className="muted">20 s · 1080p · 30 fps</span>
        <span className="push" />
        <a className="btn" download="Asteria-Range-04.mp4" href="./recordings/Asteria-Range-04.mp4">
          <Download />
          MP4
        </a>
        <button className="btn primary" onClick={tryIt}>
          <Play />
          Try this marker
        </button>
      </footer>
    </dialog>
  )
}

export default function Range() {
  const m = useMission()
  const [session] = useState(() => new Exercise())
  const [s, update] = useState(() => session.snapshot())
  const [ready, setReady] = useState<'3d' | 'board' | null>(null)
  const [angle, setAngle] = useState<CameraMode>('external')
  const [automatic, setAuto] = useState(true)
  const [results, setResults] = useState(loadResults)
  const [log, setLog] = useState(false)
  const [example, setExample] = useState(false)
  const demoPaused = useRef(false)
  const [sound, setSound] = useState(false)
  const audio = useRef<AudioContext | null>(null)
  const active = props[s.prop],
    phase = trainingPhases[s.phase]
  const shownPhase = s.replay
    ? Math.min(s.hit ? 5 : 4, trainingPhases.filter((_, i) => (lastEvent(s, i)?.at ?? Infinity) <= s.t).length)
    : s.phase
  const autoAngle: CameraMode =
    shownPhase === 1 ? 'orbital' : shownPhase === 2 || shownPhase === 3 ? 'drone' : 'external'
  const displayAngle = automatic ? autoAngle : angle
  const setCamera = (value: CameraMode) => {
    setAngle(value)
    setAuto(false)
  }
  const finished = s.done && !s.replay
  const busy = s.inFlight || s.tracking !== null
  const canSelect = (s.phase === 0 || finished) && !s.replay
  const reviewable = s.phase >= 5
  const showResult = results.find((row) => row.id === s.savedId)
  const sync = () => update(session.snapshot())
  const toggle = () => {
    session.toggle()
    sync()
  }
  const select = (i: PropId) => {
    session.choose(i)
    sync()
  }
  const showExample = () => {
    demoPaused.current = s.paused
    if (!s.paused) toggle()
    setExample(true)
  }
  const review = (v?: Result) => {
    setLog(false)
    session.replay(v)
    sync()
  }
  const seek = (at: number) => {
    session.scrub(at)
    sync()
  }
  const stepEvent = (direction: -1 | 1) => {
    const target = neighbourEvent(s.log, session.tick().t, direction)
    if (target) seek(target.at)
  }
  const setRate = (rate: ReplayRate) => {
    session.setRate(rate)
    sync()
  }
  const exitReview = () => {
    session.exitReplay()
    sync()
  }
  const cancel = () => {
    if (session.abort()) {
      m.notify('Simulation aborted · Controls cleared')
      sync()
    }
  }
  const advance = () => {
    if (!ready || busy || s.replay) return
    if (finished) {
      select(((s.prop + 1) % 3) as PropId)
      return
    }
    const saved = session.advance(s.phase)
    if (saved) {
      const next = [saved, ...results].slice(0, 30)
      setResults(next)
      m.notify(
        persistResults(next)
          ? 'Assessment saved · Available in Run history'
          : 'Assessment kept for this session only',
      )
    }
    sync()
  }
  const toggleSound = async () => {
    if (sound) {
      setSound(false)
      return
    }
    try {
      if (!audio.current) audio.current = new AudioContext()
      await audio.current.resume()
      setSound(true)
      cue(audio.current, 'ready')
    } catch {
      m.notify('Audio is unavailable in this browser')
    }
  }
  useEffect(
    () => () => {
      audio.current?.close().catch(() => {})
    },
    [],
  )
  const old = useRef(s)
  useEffect(() => {
    // Entering or leaving a review jumps the clock; only a crossing in play makes a sound.
    const continuous = s.replay === old.current.replay && s.fired === old.current.fired
    const fired = s.inFlight && old.current.fired === null
    if (sound && audio.current && !s.paused && s.t >= old.current.t && (continuous || fired)) {
      if (s.inFlight && !old.current.inFlight) cue(audio.current, 'launch')
      if (s.hit && !old.current.hit) cue(audio.current, 'hit')
    }
    old.current = s
  }, [s, sound])
  useEffect(() => {
    const key = (ev: KeyboardEvent) => {
      if (ev.defaultPrevented || ev.metaKey || ev.altKey || ev.ctrlKey || m.modal || log || example) return
      const k = ev.key.toLowerCase()
      // The replay slider keeps its own arrow keys but still allows play/pause and exit.
      if (
        ev.target instanceof HTMLInputElement &&
        !(ev.target.type === 'range' && (k === ' ' || k === 'escape'))
      )
        return
      if (k === 'f') m.setFocusMode(!m.focusMode)
      else if (k === ' ' && !(ev.target instanceof HTMLButtonElement)) toggle()
      else if (k === 'escape' && !m.focusMode && s.replay) exitReview()
      else if (k === 'escape' && !m.focusMode && s.phase > 0 && s.phase < 5) cancel()
      else if (s.replay && (k === 'arrowleft' || k === 'arrowright')) stepEvent(k === 'arrowleft' ? -1 : 1)
      else if (ready === '3d' && ['1', '2', '3'].includes(k))
        setCamera((['drone', 'orbital', 'external'] as const)[+k - 1])
      else return
      ev.preventDefault()
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  })
  const Current = phaseIcons[Math.min(s.phase, 5)]
  const eventLog = s.log.slice(-4).reverse()
  const reviewedRun = results.findIndex((row) => row.id === s.savedId)
  const percent =
    s.tracking !== null
      ? (s.t - s.tracking) / trackTime
      : s.fired !== null
        ? (s.t - s.fired) / burstDuration
        : 0
  return (
    <div
      className="rg-root"
      data-phase={
        finished ? 'complete' : s.replay ? 'replay' : s.inFlight ? 'pulse' : phase?.name.toLowerCase()
      }
      data-marker={active.code}
    >
      <div className="rg-main">
        <header className="im-top">
          <div className="rg-title">
            <FlagTriangleRight size={17} />
            Training range
          </div>
          <span className="im-divider" />
          {ready !== 'board' ? (
            <CameraTabs mode={displayAngle} change={setCamera} />
          ) : (
            <span className="im-flag">2D SCHEMATIC</span>
          )}
          {ready === '3d' && (
            <button
              className="rg-auto"
              title="Change camera automatically as the exercise advances"
              aria-pressed={automatic}
              onClick={() => {
                setAngle(displayAngle)
                setAuto(!automatic)
              }}
            >
              <i />
              Auto
            </button>
          )}
          <span className="push" />
          <button
            className="btn rg-archive-btn"
            onClick={() => setLog(true)}
            disabled={!canSelect && !s.replay}
            title={canSelect ? 'Saved assessments' : 'Finish or reset the current run to review history'}
          >
            <History />
            Run history <span>{results.length}</span>
          </button>
          <Button
            label={sound ? 'Mute range sounds' : 'Enable range sounds'}
            aria-pressed={sound}
            onClick={toggleSound}
          >
            {sound ? <Volume2 /> : <VolumeX />}
          </Button>
          <Button
            label={m.focusMode ? 'Exit focus (F)' : 'Focus range (F)'}
            onClick={() => m.setFocusMode(!m.focusMode)}
          >
            {m.focusMode ? <Minimize /> : <Maximize />}
          </Button>
        </header>
        <RangeCanvas session={session} camera={displayAngle} onUpdate={update} onReady={setReady} />
        <div className="rg-controls">
          <Button
            label={s.paused ? 'Play range' : 'Pause range'}
            disabled={finished || !ready}
            onClick={toggle}
          >
            {s.paused ? <Play fill="currentColor" /> : <Pause fill="currentColor" />}
          </Button>
          <time>{elapsedString(s.t)}</time>
          <span className="im-divider" />
          {s.replay ? (
            <>
              <span className="rg-replay-state">REPLAY</span>
              <Button
                label="Previous event"
                disabled={!neighbourEvent(s.log, s.t, -1)}
                onClick={() => stepEvent(-1)}
              >
                <SkipBack />
              </Button>
              <Button label="Next event" disabled={!neighbourEvent(s.log, s.t, 1)} onClick={() => stepEvent(1)}>
                <SkipForward />
              </Button>
              <input
                key={(s.savedId ?? 'open') + s.range.join('/')}
                aria-label="Replay time"
                aria-valuetext={elapsedString(s.t)}
                type="range"
                min={s.range[0]}
                max={s.range[1]}
                step={0.01}
                value={s.t}
                onChange={(evt) => seek(+evt.target.value)}
              />
              <div className="rg-rates" role="group" aria-label="Replay speed">
                {replayRates.map((rate) => (
                  <button
                    key={rate}
                    type="button"
                    aria-label={'Replay speed ' + rate + '×'}
                    aria-pressed={s.rate === rate}
                    onClick={() => setRate(rate)}
                  >
                    {rate}×
                  </button>
                ))}
              </div>
              <button className="btn" onClick={exitReview}>
                <X />
                Exit replay
              </button>
            </>
          ) : (
            <>
              <span className={'rg-status ' + (s.hit ? 'success' : s.phase === 4 ? 'warning' : 'muted')}>
                <i className="status-dot" />
                {s.hit
                  ? 'Marker lit'
                  : s.inFlight
                    ? 'Pulse in flight'
                    : s.phase === 4
                      ? 'Simulator armed'
                      : 'Exercise mode'}
              </span>
              <span className="push" />
              {reviewable && (
                <button className="btn" onClick={() => review()}>
                  <History />
                  Replay shot
                </button>
              )}
              <button className="rg-reset" onClick={() => select(s.prop)}>
                <RotateCcw size={14} />
                Reset run
              </button>
            </>
          )}
        </div>
        <div className="rg-board">
          <div className="rg-row">
            <strong>Range markers</strong>
            <small>Uncrewed · Training only</small>
          </div>
          <div className="rg-props">
            {props.map((q, i) => (
              <button
                key={q.code}
                disabled={!canSelect}
                aria-pressed={i === s.prop}
                onClick={() => select(i as PropId)}
              >
                <svg width="54" height="34" viewBox="0 0 60 38" aria-hidden="true">
                  <g transform="rotate(-22,30,19)">
                    <rect x="5" y="9" width="50" height="20" rx="5" fill="#0b1118" stroke={q.tint} />
                    <rect x="8" y="12" width="44" height="14" rx="1" fill={q.tint} />
                    {[-1, 1].map((a) => (
                      <path
                        key={a}
                        d={'M' + (30 + 14 * a) + ' 12v14'}
                        stroke="white"
                        strokeWidth="3"
                        strokeDasharray="3 2"
                      />
                    ))}
                    <circle cx="30" cy="19" r="8" fill="#253c50" stroke="white" />
                    <circle cx="30" cy="19" r="4" fill={q.tint} stroke="white" />
                  </g>
                </svg>
                <span>
                  <strong>
                    {q.code} <span>{q.name}</span>
                  </strong>
                  <small>{q.type}</small>
                </span>
                {i === s.prop && <CheckCircle2 className="push" size={15} />}
              </button>
            ))}
          </div>
        </div>
      </div>
      <aside className="rg-panel" aria-label="Kill chain">
        <div className="im-head">
          <ShieldCheck size={17} />
          Kill chain
          <span className="push" />
          <span className="im-flag">SIMULATION</span>
        </div>
        <div className="rg-body scroll">
          <div className="rg-unit">
            <div>
              <strong>
                {active.code} · {active.name}
              </strong>
              <small>{active.type}</small>
            </div>
            <span className="push" />
            <span className="mono">{Math.min(shownPhase + 1, 6)} / 6</span>
          </div>
          <ol className="rg-sequence">
            {trainingPhases.map((step, i) => {
              const Icon = phaseIcons[i]
              const stamp = lastEvent(s, i)
              const done = i < shownPhase
              const now = shownPhase === i
              return (
                <li
                  key={step.name}
                  className={done ? 'rg-done' : now ? 'rg-current' : ''}
                  aria-current={now ? 'step' : undefined}
                >
                  <span className="rg-icon">{done ? <Check size={15} /> : <Icon size={15} />}</span>
                  <div>
                    <b>{step.name}</b>
                    {now && (
                      <small>
                        {s.inFlight
                          ? 'Virtual pulse in flight.'
                          : s.tracking !== null
                            ? 'Following the marker…'
                            : s.replay
                              ? 'Recorded exercise · Reviewing this step.'
                              : step.goal}
                      </small>
                    )}
                  </div>
                  {done && stamp ? (
                    <time>{elapsedString(stamp.at)}</time>
                  ) : !now ? (
                    <LockKeyhole size={13} />
                  ) : (
                    <i className="status-dot" />
                  )}
                </li>
              )
            })}
          </ol>
          {s.replay ? (
            <Chronology frame={s} seek={seek} />
          ) : (
            <section className="rg-log">
              <div className="rg-row">
                <strong>Event log</strong>
                <small>Elapsed</small>
              </div>
              <div role="log">
                {!eventLog.length && <small>Ready for a new run</small>}
                {eventLog.map((e, i) => (
                  <div className="rg-event" key={i}>
                    <i />
                    <span>{e.label}</span>
                    <time>{elapsedString(e.at)}</time>
                  </div>
                ))}
              </div>
              {s.phase === 0 && (
                <button className="rg-example" onClick={showExample}>
                  <CirclePlay size={15} />
                  Watch example <span className="push" />
                  20 s
                </button>
              )}
            </section>
          )}
        </div>
        <footer className="rg-actions">
          {s.replay ? (
            <>
              <p>
                Review mode · Controls locked
                <br />
                {s.origin
                  ? 'Returns to your ' +
                    props[s.origin.prop].code +
                    (s.origin.saved ? ' result' : ' unsaved result')
                  : reviewedRun >= 0
                    ? 'Saved run ' + (results.length - reviewedRun)
                    : 'Result not saved yet'}
              </p>
              <button className="btn primary" onClick={exitReview}>
                <StepBack />
                Return to assessment
              </button>
            </>
          ) : (
            <>
              {finished && (
                <p className="rg-saved">
                  <CheckCircle2 size={15} />
                  Assessment saved{' '}
                  {showResult && (
                    <button className="text-link" onClick={() => exportDebrief(showResult)}>
                      <Download size={13} /> Export JSON
                    </button>
                  )}
                </p>
              )}
              {busy ? (
                <button className="rg-progress" disabled>
                  <span style={{ width: Math.max(0, Math.min(100, percent * 100)) + '%' }} />
                  <LoaderCircle size={15} className="im-spinner" />
                  {s.inFlight ? 'Pulse in flight' : 'Tracking marker'}
                </button>
              ) : (
                <button
                  className={'btn primary rg-go ' + (s.phase === 4 ? 'rg-fire' : '')}
                  disabled={!ready}
                  onClick={advance}
                  key={s.phase}
                >
                  {finished ? <ArrowRight /> : s.phase === 5 ? <Save /> : <Current />}
                  {finished ? 'Next marker' : phase.action}
                </button>
              )}
              {s.phase > 0 && s.phase < 5 && (
                <button className="btn rg-abort" onClick={cancel}>
                  <CircleStop />
                  Abort run
                </button>
              )}
              {s.phase === 0 && <p>Virtual effects only · Local exercise</p>}
            </>
          )}
        </footer>
      </aside>
      {example && (
        <Example
          close={() => {
            setExample(false)
            if (!demoPaused.current) toggle()
          }}
          tryIt={() => {
            setExample(false)
            setAuto(true)
            select(1)
          }}
        />
      )}
      {log && (
        <RunList
          results={results}
          reviewing={s.replay ? s.savedId : null}
          review={review}
          close={() => setLog(false)}
        />
      )}
    </div>
  )
}
