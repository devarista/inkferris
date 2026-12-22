import { useEffect, useRef, useState } from 'react'
import { openVault, listNotes, readNote, writeNote, createNote, VaultError,
         type NoteEntry, type NoteFile } from './lib/api'
// Explicit .tsx: on Windows, './lib/Editor' is ambiguous with './lib/editor'.
import Editor from './lib/Editor.tsx'
import Preview from './lib/Preview'
import NoteList from './lib/NoteList'
import ConfirmDialog from './lib/ConfirmDialog'
import { confirmUnsaved } from './lib/confirm'
import { getCurrentWindow } from '@tauri-apps/api/window'

export default function App() {
  const [vault, setVault] = useState<string | null>(null)
  const [notes, setNotes] = useState<NoteEntry[]>([])
  const [current, setCurrent] = useState<string | null>(null)   // vault-relative path
  const [note, setNote] = useState<NoteFile | null>(null)       // last read/saved version
  const [draft, setDraft] = useState('')                        // editor text
  const [error, setError] = useState('')
  const dirty = note !== null && draft !== note.text

  const noteDir = current && vault
    ? vault.replace(/\\/g, '/') + '/' + current.split('/').slice(0, -1).join('/')
    : vault ?? ''

  function message(e: unknown): string {
    if (e instanceof VaultError) {
      if (e.kind === 'NotUtf8') return 'This file is not UTF-8 text, so it cannot be opened safely.'
      return e.message
    }
    return String(e)
  }

  async function save(): Promise<boolean> {
    if (!current || !note || !dirty) return true
    try {
      setNote(await writeNote(current, draft, note))
      setError('')
      return true
    } catch (e) {
      if (e instanceof VaultError && e.kind === 'Conflict') {
        if (confirm(`"${current}" changed on disk since you opened it.\nOverwrite with your version?`)) {
          setNote({ ...note, mtime_ms: (await readNote(current)).mtime_ms })
          return false // the user presses save again; state now has the fresh mtime
        }
        const fresh = await readNote(current)
        setNote(fresh)
        setDraft(fresh.text)
        return true
      }
      setError(message(e))
      return false
    }
  }

  async function canLeave(): Promise<boolean> {
    if (!dirty) return true
    const choice = await confirmUnsaved(`"${current}" has unsaved changes.`)
    if (choice === 'cancel') return false
    if (choice === 'discard') return true
    return save()
  }

  async function openFolder() {
    if (!(await canLeave())) return
    try {
      const root = await openVault()
      if (!root) return
      setVault(root)
      setNotes(await listNotes())
      setCurrent(null); setNote(null); setDraft('')
      setError('')
    } catch (e) { setError(message(e)) }
  }

  async function choose(path: string) {
    if (path === current || !(await canLeave())) return
    try {
      const n = await readNote(path)
      setNote(n)
      setDraft(n.text)
      setCurrent(path)
      setError('')
    } catch (e) { setError(message(e)) }
  }

  async function create(name: string) {
    if (!(await canLeave())) return
    try {
      const path = await createNote(name)
      setNotes(await listNotes())
      await choose(path)
    } catch (e) { setError(message(e)) }
  }

  // The keydown and close handlers always see the latest state, without
  // re-subscribing (and re-registering the Tauri listener) on every keystroke.
  const latest = useRef({ save, canLeave })
  latest.current = { save, canLeave }

  useEffect(() => {
    let unlisten: (() => void) | undefined
    let disposed = false
    getCurrentWindow().onCloseRequested(async (event) => {
      if (!(await latest.current.canLeave())) event.preventDefault()
    }).then((u) => {
      if (disposed) u()
      else unlisten = u
    })
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); latest.current.save() }
    }
    window.addEventListener('keydown', key)
    return () => { disposed = true; unlisten?.(); window.removeEventListener('keydown', key) }
  }, [])

  return (
    <>
      <ConfirmDialog />
      <div className="app">
        <header>
          <button onClick={openFolder}>Open Vault</button>
          <span className="name">{current ?? (vault ? 'pick a note' : 'no vault open')}{dirty ? ' *' : ''}</span>
          <button onClick={() => save()} disabled={!dirty}>Save</button>
        </header>
        {error && <p className="error">{error}</p>}
        <div className="body">
          {vault && <NoteList notes={notes} current={current} onOpen={choose} onCreate={create} />}
          <div className="editor-pane">
            {/* Keyed by note: a new note gets a fresh view, so undo cannot
                restore the previous note's text into this one. */}
            {note && <Editor key={current ?? ''} value={note.text} onChange={setDraft} />}
          </div>
          <div className="preview-pane">
            {vault && <Preview source={draft} noteDir={noteDir} vaultRoot={vault} />}
          </div>
        </div>
      </div>
    </>
  )
}
