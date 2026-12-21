import { useEffect, useRef } from 'react'
import { elapsedString, type ExerciseFrame } from './exercise'
import { eventIndexAt } from './review'

/** Every recorded event of the run under review. Selecting one only moves the replay clock. */
export function Chronology({ frame, seek }: { frame: ExerciseFrame; seek: (at: number) => void }) {
  const list = useRef<HTMLOListElement>(null)
  const current = eventIndexAt(frame.log, frame.t)
  useEffect(() => {
    list.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' })
  }, [current, frame.savedId])
  return (
    <section className="rg-log rg-chronology" aria-label="Event chronology">
      <div className="rg-row">
        <strong>Event chronology</strong>
        <small>Select to seek</small>
      </div>
      <ol ref={list}>
        {frame.log.map((e, i) => (
          <li key={i} className={i < current ? 'rg-past' : ''}>
            <button type="button" aria-current={i === current ? 'step' : undefined} onClick={() => seek(e.at)}>
              <i />
              <span>{e.label}</span>
              <time>{elapsedString(e.at)}</time>
            </button>
          </li>
        ))}
      </ol>
    </section>
  )
}
