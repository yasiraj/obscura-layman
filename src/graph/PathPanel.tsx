import { useEffect, useId, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, RefObject } from 'react'
import { ArrowDown, ArrowUp, Focus, Route, Search, Undo2, Unlink, X } from 'lucide-react'
import type { Entity } from '../model'
import { entityColor, kindMeta } from './kinds'
import { searchObjects } from './path'
import type { PathResult } from './path'

export interface PathPair {
  from: string
  to: string
  /** Objects that had to be brought onto the graph for this path. */
  added: string[]
  /** Plural names of type filters that had to be switched back on. */
  unfiltered: string[]
}

interface Props {
  entities: Entity[]
  byId: Map<string, Entity>
  selectedId: string | null
  displayed: Set<string>
  pair: PathPair | null
  result: PathResult | null
  canUndo: boolean
  inputRef: RefObject<HTMLInputElement | null>
  onFind: (from: string, to: string) => void
  onSelect: (id: string) => void
  onRestart: () => void
  onShow: () => void
  onUndo: () => void
  onClose: () => void
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? '' : 's'}`

export function PathPanel(props: Props) {
  const { byId, pair, result, onClose } = props
  return (
    <section
      className="gx-path"
      aria-label="Find path"
      onPointerDown={(e) => e.stopPropagation()}
      onContextMenu={(e) => e.stopPropagation()}
    >
      <header className="gx-path-head">
        <Route size={14} aria-hidden />
        <h2>Find path</h2>
        <button
          className="gx-btn gx-btn--icon"
          onClick={onClose}
          title="Close path (Esc)"
          aria-label="Close path"
        >
          <X size={14} aria-hidden />
        </button>
      </header>
      {pair && result ? (
        <Result {...props} pair={pair} result={result} />
      ) : (
        <Picker {...props} start={props.selectedId ? byId.get(props.selectedId) : undefined} />
      )}
    </section>
  )
}

function ObjectName({ e }: { e: Entity }) {
  const meta = kindMeta(e.kind)
  return (
    <>
      <meta.icon size={14} color={entityColor(e)} aria-hidden />
      <span className="gx-path-name">{e.name}</span>
    </>
  )
}

function Picker({ entities, displayed, start, inputRef, onFind, onClose }: Props & { start?: Entity }) {
  const listId = useId()
  const listRef = useRef<HTMLDivElement>(null)
  const [query, setQuery] = useState('')
  const [active, setActive] = useState(0)
  const results = useMemo(() => searchObjects(entities, query, 20), [entities, query])

  useEffect(() => inputRef.current?.focus({ preventScroll: true }), [inputRef])
  useEffect(() => {
    listRef.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' })
  }, [active, results])

  const choose = (e: Entity | undefined) => {
    if (e && start) onFind(start.id, e.id)
  }
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const step = e.key === 'ArrowDown' ? 1 : -1
      setActive((i) => Math.max(0, Math.min(results.length - 1, i + step)))
    } else if (e.key === 'Enter') {
      e.preventDefault()
      choose(results[active])
    } else if (e.key === 'Escape') {
      e.preventDefault()
      if (query) {
        setQuery('')
        setActive(0)
      } else onClose()
    }
  }

  return (
    <div className="gx-path-pick">
      <div className="gx-path-label">From selection</div>
      <div className={`gx-path-start${start ? '' : ' gx-path-start--empty'}`}>
        {start ? <ObjectName e={start} /> : 'Select an object on the graph'}
      </div>
      <label className="gx-path-label" htmlFor={`${listId}-input`}>
        To
      </label>
      <div className="gx-search gx-path-search">
        <Search size={13} className="gx-search-icon" aria-hidden />
        <input
          id={`${listId}-input`}
          ref={inputRef}
          className="gx-search-input"
          role="combobox"
          aria-label="Path destination"
          aria-expanded={!!query.trim()}
          aria-controls={listId}
          aria-activedescendant={results[active] ? `${listId}-${results[active].id}` : undefined}
          placeholder="Search for the second object…"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setActive(0)
          }}
          onKeyDown={onKeyDown}
          spellCheck={false}
          autoComplete="off"
        />
      </div>
      {query.trim() ? (
        <div className="gx-path-options" id={listId} ref={listRef} role="listbox" aria-label="Destinations">
          {results.length === 0 && <div className="gx-results-empty">No matching objects</div>}
          {results.map((e, i) => (
            <button
              key={e.id}
              id={`${listId}-${e.id}`}
              role="option"
              tabIndex={-1}
              aria-selected={i === active}
              disabled={!start}
              className={`gx-result gx-path-option${i === active ? ' gx-result--active' : ''}`}
              title={e.name}
              onMouseEnter={() => setActive(i)}
              onMouseDown={(ev) => ev.preventDefault()}
              onClick={() => choose(e)}
            >
              <ObjectName e={e} />
              <span className="gx-result-sub">
                {e.id === start?.id ? 'Start' : displayed.has(e.id) ? 'On graph' : 'Off graph'}
              </span>
            </button>
          ))}
        </div>
      ) : (
        <p className="gx-path-note">Finds the shortest chain of links, following them in either direction.</p>
      )}
    </div>
  )
}

function Result({
  byId,
  selectedId,
  displayed,
  pair,
  result,
  canUndo,
  onSelect,
  onRestart,
  onShow,
  onUndo,
}: Props & { pair: PathPair; result: PathResult }) {
  const name = (id: string) => byId.get(id)?.name ?? id
  const added = new Set(pair.added)
  const missing = result.status === 'found' ? result.ids.filter((id) => !displayed.has(id)).length : 0
  return (
    <>
      {result.status === 'found' ? (
        <>
          <div className="gx-path-summary" role="status">
            <b>{count(result.hops.length, 'link')} apart</b>
            {result.routes > 1 && <span>One of {result.routes} equally short paths</span>}
            {pair.added.length > 0 && <span>{count(pair.added.length, 'object')} added to the graph</span>}
            {pair.unfiltered.length > 0 && <span>Filter turned off for {pair.unfiltered.join(', ')}</span>}
          </div>
          <ol className="gx-path-chain" aria-label="Relationship sequence">
            {result.ids.map((id, i) => {
              const e = byId.get(id)
              const hop = result.hops[i]
              return (
                <li key={id}>
                  <button
                    className={`gx-path-node${id === selectedId ? ' gx-path-node--sel' : ''}`}
                    onClick={() => onSelect(id)}
                    aria-current={id === selectedId || undefined}
                    title={`Inspect ${name(id)}`}
                  >
                    <span className="gx-path-n">{i + 1}</span>
                    {e ? <ObjectName e={e} /> : <span className="gx-path-name">{id}</span>}
                    {!displayed.has(id) ? (
                      <span className="gx-path-tag">Not shown</span>
                    ) : added.has(id) ? (
                      <span className="gx-path-tag">Added</span>
                    ) : null}
                  </button>
                  {hop?.links.map((l) => {
                    const [a, b] = l.forward ? [hop.from, hop.to] : [hop.to, hop.from]
                    const text = `${name(a)} → ${l.label} → ${name(b)}`
                    return (
                      <div key={l.key} className="gx-path-link" title={text}>
                        {l.forward ? <ArrowDown size={13} aria-hidden /> : <ArrowUp size={13} aria-hidden />}
                        <span aria-hidden>{l.label}</span>
                        <span className="gx-path-sr">{text}</span>
                      </div>
                    )
                  })}
                </li>
              )
            })}
          </ol>
          <p className="gx-path-note">Arrows point the way each link was recorded.</p>
        </>
      ) : (
        <div className="gx-path-message" role="status">
          <Unlink size={16} aria-hidden />
          {result.status === 'same' ? (
            <div>
              <b>Same object</b>
              <p>{name(pair.from)} is both the start and the destination. Choose a different second object.</p>
            </div>
          ) : (
            <div>
              <b>No path</b>
              <p>
                No chain of links connects {name(pair.from)} and {name(pair.to)}.
              </p>
            </div>
          )}
        </div>
      )}
      <footer className="gx-path-foot">
        {result.status === 'found' && (
          <button className="gx-btn" onClick={onShow}>
            <Focus size={13} aria-hidden /> {missing ? `Show ${missing} missing` : 'Fit path'}
          </button>
        )}
        <button className="gx-btn" onClick={onRestart}>
          <Search size={13} aria-hidden /> New path
        </button>
        {canUndo && (
          <button className="gx-btn" onClick={onUndo} title="Restore the graph as it was and close (⌘Z)">
            <Undo2 size={13} aria-hidden /> Undo
          </button>
        )}
      </footer>
    </>
  )
}
