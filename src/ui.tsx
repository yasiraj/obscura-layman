import { nativeMessage, onMac } from './mac'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import type { ReactNode, ButtonHTMLAttributes, CSSProperties } from 'react'
import {
  X,
  ChevronDown,
  ChevronRight,
  Search,
  Maximize2,
  Check,
  MapPin,
  ArrowUpRight,
  FileText,
} from 'lucide-react'
import { useMission } from './mission'
import { kinds } from './catalog'
import type { Entity } from './model'
import ship from './assets/meridian.jpg'
import registry from './assets/registry.jpg'
import { day, clock } from './geo'

export function Button({
  label,
  className = '',
  children,
  ...attrs
}: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" title={label} aria-label={label} className={'icon-btn ' + className} {...attrs}>
      {children}
    </button>
  )
}
export function SearchBox({
  value,
  set,
  placeholder,
  auto = false,
}: {
  value: string
  set: (s: string) => void
  placeholder: string
  auto?: boolean
}) {
  return (
    <label className="search-box">
      <Search size={15} />
      <input
        value={value}
        aria-label={placeholder}
        placeholder={placeholder}
        autoFocus={auto}
        onChange={(e) => set(e.target.value)}
      />
      {value && (
        <Button label="Clear search" onClick={() => set('')}>
          <X size={14} />
        </Button>
      )}
    </label>
  )
}
export function Pop({
  label,
  trigger,
  children,
  className = '',
  align = 'right',
  up = false,
}: {
  label: string
  trigger: ReactNode
  children: (close: () => void) => ReactNode
  className?: string
  align?: 'right' | 'left'
  up?: boolean
}) {
  const [open, set] = useState(false)
  const host = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const away = (e: PointerEvent) => {
      if (!host.current?.contains(e.target as Node)) set(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        set(false)
        host.current?.querySelector('button')?.focus()
      }
    }
    document.addEventListener('pointerdown', away)
    document.addEventListener('keydown', escape, true)
    return () => {
      document.removeEventListener('pointerdown', away)
      document.removeEventListener('keydown', escape, true)
    }
  }, [open])
  useLayoutEffect(() => {
    if (!open || !box.current) return
    const r = box.current.getBoundingClientRect()
    const dx = r.left < 6 ? 6 - r.left : r.right > window.innerWidth - 6 ? window.innerWidth - 6 - r.right : 0
    const dy = r.top < 6 ? 6 - r.top : r.bottom > window.innerHeight - 6 ? window.innerHeight - 6 - r.bottom : 0
    box.current.style.transform = 'translate(' + dx + 'px,' + dy + 'px)'
  }, [open])
  return (
    <div className={'pop ' + (open ? 'open' : '')} ref={host}>
      <button
        className={className}
        type="button"
        title={label}
        aria-label={label}
        aria-expanded={open}
        onClick={() => set(!open)}
      >
        {trigger}
      </button>
      {open && (
        <div
          ref={box}
          className={'popup ' + align + (up ? ' up' : '')}
          onClick={(e) => {
            if ((e.target as HTMLElement).closest('button:not([data-keep])')) set(false)
          }}
        >
          {children(() => set(false))}
        </div>
      )}
    </div>
  )
}
export function Fold({
  name,
  icon,
  children,
  start = true,
  end,
  className = '',
}: {
  name: string
  icon?: ReactNode
  children: ReactNode
  start?: boolean
  end?: ReactNode
  className?: string
}) {
  const [open, set] = useState(start)
  return (
    <section className={'fold ' + className}>
      <div className="fold-heading">
        <button onClick={() => set(!open)} aria-expanded={open}>
          {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
          {icon}
          {name}
        </button>
        {end}
      </div>
      {open && children}
    </section>
  )
}
export function Icon({ e, size = 16, box = false }: { e: Entity; size?: number; box?: boolean }) {
  const I = kinds[e.kind]?.icon || FileText
  const icon = <I size={size} color={e.color} strokeWidth={1.8} />
  return box ? (
    <span
      className="obj-icon"
      style={{ color: e.color, backgroundColor: e.color + '1c', borderColor: e.color + '42' }}
    >
      {icon}
    </span>
  ) : (
    icon
  )
}
export function Entry({
  e,
  title,
  sub,
  onClick,
  active = false,
  small = false,
  extra,
}: {
  e: Entity
  title?: string
  sub?: string
  onClick?: () => void
  active?: boolean
  small?: boolean
  extra?: ReactNode
}) {
  const m = useMission()
  return (
    <button
      type="button"
      className={'entry' + (active ? ' selected' : '') + (small ? ' small' : '')}
      onClick={onClick || (() => m.focusObject(e.id))}
    >
      <Icon e={e} box={!small} />
      <span className="entry-copy">
        <strong>{title || e.name}</strong>
        {!small && <small>{sub || e.subtitle}</small>}
      </span>
      {extra || <ChevronRight size={14} className="quiet" />}
    </button>
  )
}
export function ImageView({ e, large = false }: { e: Entity; large?: boolean }) {
  const { setModal, time } = useMission()
  const index = ['bulk', 'tanker', 'ferry', 'rescue', 'plane', 'port'].indexOf(e.photo || '')
  const styles: CSSProperties =
    index < 0
      ? { backgroundImage: 'url(' + ship + ')' }
      : {
          backgroundImage: 'url(' + registry + ')',
          backgroundSize: '202% 304%',
          backgroundPosition:
            (index % 2 ? '99.5%' : '0.5%') + ' ' + [0.5, 50, 99.5][Math.floor(index / 2)] + '%',
        }
  if (!e.photo) return null
  return large ? (
    <div
      className="photo-lg"
      style={{ ...styles, aspectRatio: index < 0 ? '2.5' : '2.25' }}
      role="img"
      aria-label={e.subtitle}
    />
  ) : (
    <button className="photo" aria-label="Expand imagery" onClick={() => setModal('photo')}>
      <div className="photo-inner" style={styles} />
      <span className="photo-expand">
        <Maximize2 size={13} />
      </span>
      <span className="photo-time">
        {e.kind === 'vessel'
          ? 'REFERENCE'
          : 'EO-01  ' + clock(Math.max(0, Math.floor(time / 900) * 900 - 186)) + ' Z'}
      </span>
    </button>
  )
}
export function Fields({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="fields">
      {rows.map(([key, value]) => (
        <div key={key}>
          <dt>{key}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  )
}
export function NoContent({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>
}
export function Dialog({
  title,
  children,
  width = 450,
  footer,
}: {
  title: string
  children: ReactNode
  width?: number
  footer?: ReactNode
}) {
  const { setModal } = useMission()
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = dialog.current!
    el.showModal()
    el.querySelector<HTMLElement>('input:not([type=checkbox]),textarea,[data-initial]')?.focus()
    return () => el.close()
  }, [])
  return (
    <dialog
      className="dialog"
      aria-label={title}
      style={{ width }}
      ref={dialog}
      onCancel={() => setModal(null)}
      onPointerDown={(ev) => {
        if (ev.target === ev.currentTarget) {
          const r = ev.currentTarget.getBoundingClientRect()
          if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom)
            setModal(null)
        }
      }}
    >
      <div className="dialog-heading">
        <h2>{title}</h2>
        <Button label="Close dialog" onClick={() => setModal(null)}>
          <X />
        </Button>
      </div>
      <div className="dialog-body">{children}</div>
      {footer && <div className="dialog-footer">{footer}</div>}
    </dialog>
  )
}
export function Checkbox({ active, set, label }: { active: boolean; set: () => void; label: string }) {
  return (
    <button role="switch" aria-checked={active} className="switch-row" onClick={set}>
      {label}
      <span className={'switch ' + (active ? 'checked' : '')} />
    </button>
  )
}
export function Copy({ value, children }: { value: string; children: ReactNode }) {
  const m = useMission()
  return (
    <button
      className="copy"
      title="Copy to clipboard"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value)
          m.notify('Copied to clipboard')
        } catch {
          const f = document.createElement('textarea')
          f.value = value
          document.body.append(f)
          f.select()
          const ok = document.execCommand('copy')
          f.remove()
          m.notify(ok ? 'Copied to clipboard' : value)
        }
      }}
    >
      {children}
    </button>
  )
}
export async function saveFile(name: string, data: string, type = 'application/json') {
  if (onMac) return nativeMessage({ action: 'save', name, text: data })
  const url = URL.createObjectURL(new Blob([data], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.append(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 2000)
  return true
}
export function MarkerCheck({ ok }: { ok: boolean }) {
  return ok ? <Check size={15} /> : <span style={{ width: 15 }} />
}
export function SmallAction({ entity }: { entity: Entity }) {
  const m = useMission()
  return (
    <Button label={entity.point ? 'Locate on map' : 'Show relationships'} onClick={() => m.locate(entity.id)}>
      {entity.point ? <MapPin /> : <ArrowUpRight />}
    </Button>
  )
}
export function ExerciseFooter() {
  return <div className="footnote">Asteria · {day} · Simulation data</div>
}
