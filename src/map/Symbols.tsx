import type { Entity } from '../model'
import { Anchor, RadioTower } from 'lucide-react'

// All glyphs are in screen space. Heading and label placement stay independent of zoom.
export function SymbolMark({
  e,
  course = 0,
  selected = false,
  dim = false,
}: {
  e: Entity
  course?: number
  selected?: boolean
  dim?: boolean
}) {
  const rescue = e.layer === 'response',
    ship = e.kind === 'vessel',
    plane = e.kind === 'aircraft'
  const c = e.color,
    fill = selected ? '#64cbff' : c
  return (
    <g opacity={dim ? 0.55 : 1} className="symbol-mark">
      {selected && (
        <>
          <circle r="24" fill="#339aff" opacity=".16" />
          <circle r="19" fill="#228dea" opacity=".28" stroke="#69c4ff" strokeWidth="1" />
          <path
            d="M-13-20h-7v7M13-20h7v7M-13 20h-7v-7M13 20h7v-7"
            fill="none"
            stroke="#c5edff"
            strokeWidth="2.2"
          />
        </>
      )}
      {ship && (
        <g transform={'rotate(' + course + ') scale(' + (selected ? 1.28 : rescue ? 1.06 : 1) + ')'}>
          <path d="M0 -6V-20" stroke={fill} strokeWidth="1.1" strokeOpacity=".84" />
          <path
            d="M0 -10 5.1 5.5 4.3 8H-4.3L-5.1 5.5Z"
            fill={fill}
            stroke="#061526"
            strokeWidth="1.35"
            strokeLinejoin="round"
          />
          <path d="M-2.1 4h4.2" fill="none" stroke="#143451" strokeWidth="1.4" />
          {rescue && <path d="M-2 0H2M0-2V2" stroke="#06332a" strokeWidth="1.25" />}
        </g>
      )}
      {plane && (
        <g transform={'rotate(' + course + ') scale(' + (selected ? 1.23 : 1) + ')'}>
          <path d="M0-11V-29" stroke={c} strokeWidth="1.15" strokeOpacity=".75" />
          <path
            d="M0-13C1.5-13 2-10 2-8L2-4 11.5 2V5L2 2 1.6 8 5 10.7V12L0 11.2-5 12V10.7L-1.6 8-2 2-11.5 5V2L-2-4-2-8C-2-10-1.5-13 0-13Z"
            fill={c}
            stroke="#0a1429"
            strokeWidth="1.45"
            strokeLinejoin="round"
          />
        </g>
      )}
      {e.kind === 'port' && (
        <>
          <rect x="-10" y="-10" width="20" height="20" rx="3" fill="#102537" stroke={c} strokeWidth="1.1" />
          <Anchor x={-7} y={-7} color={c} size={14} strokeWidth={2.15} />
        </>
      )}
      {e.kind === 'station' && (
        <>
          <circle r="10.5" fill="#0c2c32" stroke={c} strokeWidth="1.2" />
          <RadioTower x={-7} y={-7} size={14} color={c} strokeWidth={2.1} />
        </>
      )}
      {e.kind === 'report' && (
        <>
          <path d="M0-10 10 0 0 10-10 0Z" fill={c} stroke="#241b19" strokeWidth="1.35" strokeLinejoin="round" />
          <path d="M0-4V1M0 3V4.5" stroke="#321c16" strokeWidth="2.15" strokeLinecap="round" />
        </>
      )}
      {e.kind === 'zone' && <circle r="5" fill={c} stroke="white" />}
    </g>
  )
}
