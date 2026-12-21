import { useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { Play, Pause, SkipBack, SkipForward, ChevronDown, ChevronUp, Clock3, ShieldCheck } from 'lucide-react'
import { useMission } from './mission'
import { Button, Pop, MarkerCheck } from './ui'
import { clock, day, duration, clamp } from './geo'
import { entities, events } from './data'
import { Flag } from './Header'

const sampleCount = 180
// Each two-minute bin counts simulated radio updates plus logged events.
const counts = Array.from({ length: sampleCount }, (_, i) => {
  const a = (i * duration) / sampleCount,
    b = ((i + 1) * duration) / sampleCount
  const reports = entities.reduce((sum, e) => {
    if (!e.track) return sum
    const period = e.kind === 'aircraft' ? 5 : e.layer === 'response' ? 10 : 15
    const lo = Math.max(a, e.start ?? 0),
      hi = Math.min(b, e.end ?? duration)
    return sum + Math.max(0, Math.ceil(hi / period) - Math.ceil(lo / period))
  }, 0)
  return { reports, events: events.filter((ev) => ev.at >= a && ev.at < b).length }
})
const peak = Math.max(...counts.map((b) => b.reports), 1)
const samples = counts.map(({ reports, events }) => ({
  reports,
  events,
  height: Math.min(100, 7 + (reports * 72) / peak + Math.min(21, events * 11)),
}))
const flagged = events.filter((e) => e.severity === 'critical' || e.severity === 'warning')
export default function Playback() {
  const m = useMission()
  const [hover, setHover] = useState<number | null>(null)
  const [range, setRange] = useState(duration)
  const [heldStart, hold] = useState<number | null>(null)
  const start = heldStart ?? clamp(Math.floor((m.time - range * 0.5) / 300) * 300, 0, duration - range)
  const bin =
    hover === null ? null : samples[clamp(Math.floor((hover / duration) * sampleCount), 0, sampleCount - 1)]
  const end = start + range
  const left = (t: number) => (100 * (t - start)) / range + '%'
  const prev = events.find((e) => e.at < m.time - 1)
  const next = events.filter((e) => e.at > m.time + 1).at(-1)
  const ticks = range === duration ? 7 : range === 10800 ? 7 : 5
  // Pointer positions map straight onto the plot. The native thumb would sit a few pixels off the cursor.
  // Close to an event diamond, both the hint and the seek use that event's exact time.
  const aim = (e: PointerEvent<HTMLInputElement>) => {
    const r = e.currentTarget.getBoundingClientRect()
    const at = Math.round(start + clamp((e.clientX - r.x) / r.width, 0, 1) * range)
    const near = flagged
      .filter((ev) => ev.at >= start && ev.at <= end)
      .sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at))[0]
    return near && (Math.abs(near.at - at) / range) * r.width <= 5 ? near.at : at
  }
  const hit = hover === null ? undefined : flagged.find((ev) => ev.at === hover)
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return
    // Step from the second shown on the clock. Pausing can leave a fraction behind it.
    const from = Math.floor(m.time)
    const step = e.shiftKey ? 10 : 60
    const to: Record<string, number> = {
      ArrowLeft: from - step,
      ArrowDown: from - step,
      ArrowRight: from + step,
      ArrowUp: from + step,
      PageDown: from - 600,
      PageUp: from + 600,
      Home: 0,
      End: duration,
    }
    if (e.key === ' ') m.togglePlay()
    else if (e.key in to) m.seek(to[e.key])
    else return
    e.preventDefault()
  }
  const history = m.time > m.now ? 'Preview' : 'Replay'
  return (
    <>
      {m.showTime && !m.focusMode && (
        <section className="playback" aria-label="Playback controls">
          <div className="transport">
            <div className="transport-clock">
              <Clock3 size={14} />
              <strong>{m.timestamp}</strong>
              <span>UTC</span>
            </div>
            <div className="transport-controls">
              <Button
                label="Previous event"
                title={'Previous event' + (prev ? ' · ' + clock(prev.at) + ' ' + prev.title : '')}
                onClick={() => m.seek(prev?.at || 0)}
              >
                <SkipBack size={13} fill="currentColor" />
              </Button>
              <Button className="play-btn" label={m.playing ? 'Pause playback' : 'Play'} onClick={m.togglePlay}>
                {m.playing ? <Pause size={14} fill="currentColor" /> : <Play size={14} fill="currentColor" />}
              </Button>
              <Button
                label="Next event"
                title={'Next event' + (next ? ' · ' + clock(next.at) + ' ' + next.title : '')}
                onClick={() => m.seek(next?.at ?? duration)}
              >
                <SkipForward size={13} fill="currentColor" />
              </Button>
              <Pop
                up
                label="Playback speed"
                className="speed-btn"
                trigger={
                  <>
                    {m.speed}×<ChevronDown size={12} />
                  </>
                }
              >
                {() => (
                  <>
                    <div className="menu-caption">Playback speed</div>
                    {[1, 5, 15, 30, 60, 300].map((s) => (
                      <button
                        key={s}
                        onClick={() => {
                          m.changeSpeed(s)
                        }}
                      >
                        <MarkerCheck ok={s === m.speed} />
                        {s}×
                      </button>
                    ))}
                  </>
                )}
              </Pop>
            </div>
          </div>
          <div className="time-plot">
            <div className="time-inner" style={{ '--progress': left(m.time) } as React.CSSProperties}>
              <div className="bars">
                {samples.map(({ height }, i) => {
                  const at = ((i + 0.5) * duration) / sampleCount
                  return at < start || at > end ? null : (
                    <span key={i} style={{ height: height + '%' }} className={at <= m.time ? 'past' : ''} />
                  )
                })}
              </div>
              <div className="rail" />
              {flagged
                .filter((ev) => ev.at >= start && ev.at <= end)
                .map((ev) => (
                  <b key={ev.id} className={'time-event ' + ev.severity} style={{ left: left(ev.at) }} />
                ))}
              {Array.from({ length: ticks }, (_, i) => (
                <div key={i} className={'time-tick tick-' + i} style={{ left: (i * 100) / (ticks - 1) + '%' }}>
                  <span>{clock(start + (i * range) / (ticks - 1), false)}</span>
                </div>
              ))}
              <div className="time-needle" style={{ left: left(m.time) }} />
              <input
                aria-label="Exercise time"
                type="range"
                min={start}
                max={end}
                value={m.time}
                aria-valuetext={m.timestamp + ' UTC'}
                onChange={(e) => {
                  if (heldStart === null) m.seek(+e.target.value)
                }}
                onKeyDown={onKey}
                onPointerDown={(e) => {
                  if (e.button) return
                  hold(start)
                  e.currentTarget.setPointerCapture(e.pointerId)
                  m.seek(aim(e))
                }}
                onLostPointerCapture={() => hold(null)}
                onPointerMove={(e) => {
                  const at = aim(e)
                  setHover(at)
                  if (heldStart !== null) m.seek(at)
                }}
                onPointerLeave={() => setHover(null)}
              />
              {hover !== null && (
                <div
                  className="time-hover"
                  style={{ left: clamp(((hover - start) / range) * 100, 10, 90) + '%' }}
                >
                  {clock(hover)} UTC
                  {!m.mobile && hit && <> · {hit.title}</>}
                  {!m.mobile && !hit && bin && (
                    <>
                      {' '}
                      · {bin.reports} reports · {bin.events} events
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
          <div className="time-right">
            <button
              className={'live-btn ' + (m.live ? 'at-live' : '')}
              onClick={m.goLive}
              title={m.live ? 'Simulated live time' : 'Return to simulated live time'}
            >
              <i />
              {m.live ? 'LIVE' : 'Go live'}
            </button>
            <Pop
              label="Timeline range"
              className="speed-btn"
              up
              trigger={
                <>
                  {range / 3600}h<ChevronDown size={12} />
                </>
              }
            >
              {() => (
                <>
                  {[3600, 10800, 21600].map((r) => (
                    <button key={r} onClick={() => setRange(r)}>
                      <MarkerCheck ok={range === r} />
                      {r / 3600} {r === 3600 ? 'hour' : 'hours'}
                    </button>
                  ))}
                </>
              )}
            </Pop>
          </div>
        </section>
      )}
      <footer className="status">
        <div className="nation">
          <Flag />
          Republic of Asteria
        </div>
        <span className="status-divider" />
        <button onClick={() => m.setModal('about')} className="exercise">
          <ShieldCheck size={12} />
          EXERCISE
        </button>
        <span className="status-divider wide-status" />
        <span className="wide-status">{m.live ? 'Simulated feeds' : history}</span>
        <span className="push" />
        <span className="status-date">{day}</span>
        <span className="status-divider" />
        <span className="mono">{m.showTime ? '08:00–14:00' : m.timestamp} UTC</span>
        <button
          className="collapse-time"
          aria-label={m.showTime ? 'Hide playback' : 'Show playback'}
          title={m.showTime ? 'Hide playback' : 'Show playback'}
          onClick={() => {
            m.setShowTime(!m.showTime)
            m.setFocusMode(false)
          }}
        >
          {m.showTime ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
        </button>
      </footer>
    </>
  )
}
