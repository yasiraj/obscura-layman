import { Box, Satellite, Video, Check, ChevronDown, Ship } from 'lucide-react'
import { useState } from 'react'
import { entities } from '../data'
import type { Entity } from '../model'
import type { CameraMode } from './simulation'
import { Pop, SearchBox } from '../ui'

export const modes = [
  ['drone', 'Drone', Video],
  ['orbital', 'Satellite', Satellite],
  ['external', 'External 3D', Box],
] as const
type TabsProps = {
  mode: CameraMode | null
  change: (mode: CameraMode) => void
  /** Whether the 1, 2 and 3 keys work where these tabs are shown. */
  shortcuts?: boolean
}
export function CameraTabs({ mode, change, shortcuts = true }: TabsProps) {
  return (
    <div role="group" className="im-tabs" aria-label="Camera">
      {modes.map(([id, name, I], i) => (
        <button
          key={id}
          title={shortcuts ? name + ' (' + (i + 1) + ')' : name}
          aria-pressed={mode === id}
          onClick={() => change(id)}
        >
          <I size={15} />
          {name}
        </button>
      ))}
    </div>
  )
}
const vessels = entities.filter((e) => e.kind === 'vessel')
export function VesselPicker({ e, choose }: { e: Entity; choose: (other: Entity) => void }) {
  const [query, set] = useState('')
  const items = vessels.filter((row) =>
    [row.name, row.id, row.subtitle, row.properties?.MMSI]
      .join(' ')
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  )
  return (
    <Pop
      align="left"
      label="Choose camera vessel"
      className="im-choose"
      trigger={
        <>
          <Ship size={16} style={{ color: e.color }} />
          <strong>{e.name}</strong>
          <ChevronDown size={14} />
        </>
      }
    >
      {(close) => (
        <div
          className="im-vessels"
          onKeyDown={(evt) => {
            if (evt.key === 'Enter' && evt.target instanceof HTMLInputElement && items.length) {
              set('')
              choose(items[0])
              close()
            }
          }}
        >
          <SearchBox value={query} set={set} auto placeholder="Filter vessels" />
          <div className="scroll">
            {items.map((a) => (
              <button
                key={a.id}
                onClick={() => {
                  set('')
                  choose(a)
                }}
                aria-pressed={a.id === e.id}
              >
                <Ship size={15} style={{ color: a.color }} />
                <span>
                  {a.name}
                  <small>
                    {a.subtitle} · {a.id}
                  </small>
                </span>
                {a.id === e.id && <Check className="push" size={15} />}
              </button>
            ))}
            {!items.length && <div className="empty">No vessels found</div>}
          </div>
        </div>
      )}
    </Pop>
  )
}
