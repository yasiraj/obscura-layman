import { useState, useRef, useEffect } from 'react'
import { Archive, FileCheck2, Download, FolderOpen, Undo2, TriangleAlert } from 'lucide-react'
import { useMission } from './mission'
import { clock } from './geo'
import { byId } from './data'
import { Dialog, saveFile } from './ui'
import { maxFileBytes, parseWorkspace, type Workspace } from './workspace'
import { portableBackup, takePendingBackup } from './mac'
import './workspace.css'

type Preview = { file: string; snapshot: Workspace; undo: boolean }

function counts({ data }: Workspace) {
  return [
    ['Notes', data.notes.length],
    ['Tasks', data.tasks.length],
    ['Saved objects', data.bookmarks.length],
    ['Annotations', data.marks.length],
    ['Saved views', data.views.length],
    ['Custom layers', data.objectSets.length],
    ['Added links', data.links.length],
  ] as const
}

export default function WorkspaceDialog() {
  const m = useMission()
  const current = m.saveWorkspace()
  const [pending, preview] = useState<Preview | null>(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  const close = () => m.setModal(null)
  const save = () => {
    try {
      const { name, text } = portableBackup(m.saveWorkspace())
      setError('')
      void saveFile(name, text)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not prepare the workspace backup.')
    }
  }
  const choose = async (file: File) => {
    setBusy(true)
    setError('')
    preview(null)
    try {
      if (file.size > maxFileBytes) throw Error('The selected file exceeds the 8 MB limit.')
      preview({ file: file.name, snapshot: parseWorkspace(await file.text()), undo: false })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The selected backup could not be read.')
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    const file = takePendingBackup()
    if (file) void choose(file)
  }, [])
  const apply = () => {
    if (!pending) return
    try {
      m.applyWorkspace(pending.snapshot, pending.undo)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The browser could not save these changes.')
    }
  }
  const next = pending?.snapshot
  const info = next ?? current
  const currentCounts = counts(current)
  return (
    <Dialog
      title="Workspace backup"
      width={508}
      footer={
        <>
          <button type="button" className={pending ? 'btn' : 'btn primary'} onClick={save}>
            <Download />
            Save backup
          </button>
          <span className="push" />
          {pending ? (
            <>
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setError('')
                  preview(null)
                }}
              >
                Cancel
              </button>
              <button type="button" className="btn primary" onClick={apply}>
                {pending.undo ? 'Undo restore' : 'Restore backup'}
              </button>
            </>
          ) : (
            <>
              <button type="button" className="btn" disabled={busy} onClick={() => input.current?.click()}>
                <FolderOpen />
                {busy ? 'Reading…' : 'Choose backup'}
              </button>
              <button type="button" className="btn" onClick={close}>
                Done
              </button>
            </>
          )}
        </>
      }
    >
      <div className="backup-body">
        <input
          hidden
          ref={input}
          type="file"
          accept=".json,application/json"
          aria-label="Workspace backup file"
          onChange={(event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (file) void choose(file)
          }}
        />
        <div className="backup-heading">
          {next ? <FileCheck2 size={21} /> : <Archive size={21} />}
          <div>
            <strong>{pending?.file ?? 'Operation Breakwater'}</strong>
            <small>
              <time>{clock(info.time)} UTC</time>
              <span>·</span>
              {byId.get(info.selectedId ?? '')?.name ?? 'Map overview'}
            </small>
          </div>
        </div>
        {next && (
          <p>
            Saved {new Date(next.savedAt).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}{' '}
            local time.
          </p>
        )}
        <table>
          <thead>
            <tr>
              <th>Workspace data</th>
              <th>Current</th>
              {next && <th>After restore</th>}
            </tr>
          </thead>
          <tbody>
            {counts(info).map(([name, amount], i) => (
              <tr key={name}>
                <th scope="row">{name}</th>
                <td>{currentCounts[i][1]}</td>
                {next && <td className={currentCounts[i][1] !== amount ? 'changed' : ''}>{amount}</td>}
              </tr>
            ))}
          </tbody>
        </table>
        <p>
          {pending
            ? 'Restoring replaces your current edits and settings, then opens the map paused at the saved time. Save a copy of your current work first if you need it.'
            : 'Save your map position, time, settings and edits in one JSON file. Choose a backup to review it before restoring.'}
        </p>
        <p className="backup-sub">
          Range assessments stay separate.{' '}
          {m.storage
            ? 'The last restore can be undone until you reload.'
            : 'This browser keeps changes for the current tab only.'}
        </p>
        {!pending && m.beforeRestore && (
          <button
            className="text-btn"
            onClick={() => {
              setError('')
              preview({ snapshot: m.beforeRestore!, undo: true, file: 'Workspace before the last restore' })
            }}
          >
            <Undo2 size={14} />
            Review previous workspace
          </button>
        )}
        {error && (
          <div className="backup-error" role="alert">
            <TriangleAlert size={16} />
            {error}
          </div>
        )}
      </div>
    </Dialog>
  )
}
