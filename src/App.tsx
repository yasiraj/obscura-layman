import { useEffect, useState } from 'react'
import { Header, Nav } from './Header'
import { useMission } from './mission'
import { useMacApp } from './mac'
import Sidebar from './Sidebar'
import Inspector from './Inspector'
import OperationalMap from './map/Map'
import Graph from './graph/Graph'
import Analysis from './analysis/Analysis'
import Playback from './Playback'
import { entities, events } from './data'
import { X, Check } from 'lucide-react'
import { Button } from './ui'
import Dialogs from './Dialogs'
import Objects from './Objects'
import Briefing from './Briefing'
import Imagery from './imagery/Imagery'
import { MapCamera } from './imagery/MapCamera'
import Range from './range/Range'

export function App() {
  const m = useMission()
  useMacApp(m)
  const [opened, setOpened] = useState(new Set([m.view]))
  useEffect(() => {
    if (!opened.has(m.view)) setOpened(new Set([...opened, m.view]))
  }, [m.view, opened])
  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      if (m.modal || e.defaultPrevented) return
      const target = e.target as HTMLElement
      if (e.key === 'Escape') {
        if (m.focusMode) m.setFocusMode(false)
        else if (m.tool !== 'select') m.activateTool('select')
        else if (m.mobile && m.leftOpen) m.setLeft(false)
        else if (m.mobileInspect) m.setMobileInspect(false)
        else if (target.matches('input,textarea,select')) target.blur()
        else if (m.view === 'imagery' || m.view === 'range') m.navigate('map')
        else if (!target.closest('.gx-root')) m.select(null)
        return
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault()
        m.setModal('search')
        return
      }
      if (e.ctrlKey || e.metaKey || e.altKey || target.matches('input,textarea,select,[contenteditable]'))
        return
      if (e.key === '/' && !target.closest('.gx-root')) {
        e.preventDefault()
        m.setModal('search')
      }
      if (e.key === '?') m.setModal('help')
      if (m.view !== 'range' && e.key === ' ' && !target.closest('button,[role=button],.gx-root,.an-root')) {
        e.preventDefault()
        m.togglePlay()
      }
      if (e.key === '[' && m.view === 'map') {
        m.setMobileInspect(false)
        m.setLeft(!m.leftOpen)
      }
      if (e.key === ']' && m.entity && m.view !== 'imagery' && m.view !== 'range')
        m.mobile ? m.setMobileInspect(!m.mobileInspect) : m.select(null)
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  })
  const side = m.view === 'map' && m.leftOpen && !m.focusMode
  const inspect = m.inspected && m.view !== 'briefing' && m.view !== 'imagery' && m.view !== 'range'
  return (
    <div className={'shell' + (m.focusMode ? ' focus-shell' : '')}>
      {!m.focusMode && <Header />}
      <div className="work">
        {m.mobile && (side || inspect) && (
          <button
            className="shade"
            aria-label="Dismiss panel"
            onClick={() => {
              m.setLeft(false)
              m.setMobileInspect(false)
            }}
          />
        )}
        {side && <Sidebar />}
        <main className="canvas-host">
          {m.view === 'map' && <OperationalMap key={m.workspaceRevision} />}
          {m.view === 'map' && m.feed && <MapCamera feed={m.feed} />}
          {m.view === 'imagery' && m.entity && <Imagery e={m.entity} />}
          {m.view === 'range' && <Range />}
          {(m.view === 'graph' || opened.has('graph')) && (
            <section className="persistent" style={{ display: m.view === 'graph' ? 'block' : 'none' }}>
              <Graph
                key={m.workspaceRevision}
                entities={entities}
                links={m.allLinks}
                selectedId={m.view === 'graph' ? m.selectedId : null}
                onSelect={m.select}
                onLocate={m.locate}
              />
            </section>
          )}
          {(m.view === 'objects' || opened.has('objects')) && (
            <section className="persistent" hidden={m.view !== 'objects'}>
              <Objects key={m.workspaceRevision} />
            </section>
          )}
          {m.view === 'timeline' && (
            <Analysis
              entities={entities}
              events={events}
              selectedId={m.selectedId}
              time={m.time}
              onSelect={m.select}
              onSeek={m.seek}
              onLocate={m.locate}
            />
          )}
          {m.view === 'briefing' && <Briefing />}
        </main>
        {inspect && m.entity && <Inspector key={m.entity.id} e={m.entity} />}
      </div>
      {!m.focusMode && m.view !== 'range' && <Playback />}
      {m.mobile && !m.focusMode && <Nav bottom />}
      {m.modal && <Dialogs key={m.modal} />}
      {m.notice && (
        <div className="toast" role="status">
          <Check size={16} />
          {m.notice}
          <Button label="Dismiss message" onClick={() => m.notify('')}>
            <X size={14} />
          </Button>
        </div>
      )}
    </div>
  )
}
