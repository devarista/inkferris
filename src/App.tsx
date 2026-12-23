import { useEffect, useRef, useState } from 'react'
import { openVault, listNotes, readNote, writeNote, createNote, VaultError,
         type NoteEntry, type NoteFile } from './lib/api'
// Explicit .tsx: on Windows, './lib/Editor' is ambiguous with './lib/editor'.
import Editor from './lib/Editor.tsx'
import Preview from './lib/Preview'
import NoteList from './lib/NoteList'
import ConfirmDialog from './lib/ConfirmDialog'
import { confirmUnsaved, confirmConflict } from './lib/confirm'
import { getCurrentWindow } from '@tauri-apps/api/window'

export default function App() {
  const [vault, setVault] = useState<string | null>(null)
  const [notes, setNotes] = useState<NoteEntry[]>([])
  const [current, setCurrent] = useState<string | null>(null)   // vault-relative path
  const [note, setNote] = useState<NoteFile | null>(null)       // last read/saved version
  const [draft, setDraft] = useState('')                        // editor text
  const [error, setError] = useState('')
  const dirty = note !== null && draft !== note.text

  // Async flows re-read state through a ref after an await: the closure's
  // copies are stale once the user has typed or switched notes meanwhile.
  const live = useRef({ draft, note, current })
  live.current = { draft, note, current }

  // Note reads can overlap (a slow read of the old note, a fast one of the
  // new); only the latest may land.
  const readToken = useRef(0)
  // Guards save() against a second Ctrl+S while the first is still awaiting:
  // both would write the same expected mtime and one would see a false conflict.
  const saving = useRef(false)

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
    const { current: cur, note: n, draft: d } = live.current
    if (!cur || !n || d === n.text || saving.current) return true
    saving.current = true
    try {
      const saved = await writeNote(cur, d, n)
      setNote(saved)
      setError('')
      return true
    } catch (e) {
      if (e instanceof VaultError && e.kind === 'Conflict') {
        try {
          const choice = await confirmConflict(`"${cur}" changed on disk since you opened it.`)
          if (choice === 'overwrite') {
            // Re-read for the fresh mtime only, keeping the draft: the next
            // save then overwrites instead of conflicting again.
            const fresh = await readNote(cur)
            setNote({ ...n, mtime_ms: fresh.mtime_ms })
            return false // the user presses save again
          }
          if (choice === 'reload') {
            const fresh = await readNote(cur)
            setNote(fresh)
            setDraft(fresh.text)
            setError('')
            return true
          }
          // Cancel: keep the draft and the stale mtime, so the next save
          // re-prompts rather than silently overwriting.
          return false
        } catch (e2) {
          setError(message(e2))
          return false
        }
      }
      setError(message(e))
      return false
    } finally {
      saving.current = false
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
      // The Rust root is set already: drop the old vault's note first, so a
      // failing listNotes cannot leave an editor bound to another vault.
      setVault(root)
      setCurrent(null); setNote(null); setDraft('')
      setError('')
      setNotes(await listNotes())
    } catch (e) { setError(message(e)) }
  }

  // Read and show a note. No unsaved-edit guard: callers decide first.
  async function openNote(path: string): Promise<void> {
    const token = ++readToken.current
    try {
      const n = await readNote(path)
      if (token !== readToken.current) return // a newer read won
      setNote(n)
      setDraft(n.text)
      setCurrent(path)
      setError('')
    } catch (e) {
      if (token === readToken.current) setError(message(e))
    }
  }

  async function choose(path: string) {
    if (path === current || !(await canLeave())) return
    await openNote(path)
  }

  async function create(name: string) {
    if (!(await canLeave())) return
    try {
      const path = await createNote(name)
      setNotes(await listNotes())
      await openNote(path) // the guard above already ran; do not prompt twice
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
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        // save() reports failures through the error bar; never float the promise.
        latest.current.save().catch((err) => console.error('save', err))
      }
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
            {vault && <Preview source={draft} noteDir={noteDir} vaultRoot={vault} onOpenNote={choose} />}
          </div>
        </div>
      </div>
    </>
  )
}
