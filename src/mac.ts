import { useEffect, useLayoutEffect } from 'react'
import type { useMission } from './mission'
import type { View } from './model'
import type { Workspace } from './workspace'
import { maxFileBytes } from './workspace'

type Message = Record<string, string | boolean>
type Bridge = { postMessage: (body: Message) => Promise<boolean> }
type Command = { name: string; file?: string; contents?: string }
type Mission = ReturnType<typeof useMission>

// Only the Mac host registers this handler. The same compiled application
// continues to work as a portable file without any native privileges.
const host = (
  window as Window & {
    webkit?: { messageHandlers?: { breakwater?: Bridge } }
  }
).webkit?.messageHandlers?.breakwater
export const onMac = !!host
export async function nativeMessage(message: Message) {
  if (!host) return false
  try {
    return await host.postMessage(message)
  } catch {
    // The host displays an error sheet if a requested operation failed.
    return false
  }
}

export function printBriefing() {
  if (host) void nativeMessage({ action: 'print' })
  else window.print()
}

export function portableBackup(snapshot: Workspace) {
  const stamp = snapshot.savedAt.slice(0, 19).replaceAll(':', '').replace('T', '-')
  const text = JSON.stringify(snapshot)
  if (new Blob([text]).size > maxFileBytes)
    throw Error('This workspace exceeds 8 MB. Reduce its size before saving a portable backup.')
  return { name: 'Obscura-Layman-' + stamp + '.json', text }
}

const routes = new Set<View>(['map', 'imagery', 'range', 'graph', 'objects', 'timeline', 'briefing'])
let pendingImport: File | null = null
export function takePendingBackup() {
  const file = pendingImport
  pendingImport = null
  return file
}
function runCommand(m: Mission, command: Command) {
  // A Mac shortcut must never discard an open form or a recording review.
  if (m.modal || document.querySelector('dialog[open]')) return
  const { name } = command
  if (routes.has(name as View)) {
    m.openView(name as View)
    return
  }
  if (name === 'search' || name === 'settings' || name === 'help' || name === 'about') m.setModal(name)
  if (name === 'focus') m.setFocusMode(!m.focusMode)
  if (m.view === 'range') return
  if (name === 'backup') m.setModal('workspace')
  if (name === 'import' && command.file && command.contents !== undefined) {
    pendingImport = new File([command.contents], command.file, { type: 'application/json' })
    m.setModal('workspace')
  }
  if (name === 'save') {
    try {
      const { name: filename, text } = portableBackup(m.saveWorkspace())
      void nativeMessage({ action: 'save', name: filename, text }).then((saved) => {
        if (saved) m.notify('Workspace backup saved')
      })
    } catch {
      m.setModal('workspace')
    }
  }
  if (name === 'note') m.note()
  if (name === 'print') {
    if (m.view !== 'briefing') m.navigate('briefing')
    // Allow the report to lay out before asking WebKit for a print operation.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (document.querySelector('.briefing')) printBriefing()
      }),
    )
  }
}

export function useMacApp(m: Mission) {
  useLayoutEffect(() => {
    if (!host) return
    const handler = (event: Event) => runCommand(m, (event as CustomEvent<Command>).detail)
    window.addEventListener('breakwater-command', handler)
    return () => window.removeEventListener('breakwater-command', handler)
  })

  useEffect(() => {
    if (!host) return
    const sync = () =>
      void nativeMessage({
        action: 'state',
        view: m.view,
        id: m.selectedId ?? 'none',
        modal: !!document.querySelector('dialog[open]'),
        focus: m.focusMode,
      })
    sync()
    // The recordings and history dialogs have local state independent of the mission.
    const observer = new MutationObserver((records) => {
      if (
        records.some(
          (record) =>
            record.target instanceof HTMLDialogElement ||
            [...record.addedNodes, ...record.removedNodes].some((n) => n instanceof HTMLDialogElement),
        )
      )
        sync()
    })
    observer.observe(document.body, {
      attributes: true,
      attributeFilter: ['open'],
      childList: true,
      subtree: true,
    })
    return () => observer.disconnect()
  }, [m.view, m.selectedId, m.modal, m.focusMode])

  useEffect(() => {
    if (!host) return
    const movie = (event: MouseEvent) => {
      const link = event.target instanceof Element && event.target.closest<HTMLAnchorElement>('a[download]')
      if (!link || !link.download.endsWith('.mp4')) return
      event.preventDefault()
      void nativeMessage({ action: 'movie', name: link.download })
    }
    document.addEventListener('click', movie, true)
    return () => document.removeEventListener('click', movie, true)
  }, [])
}
