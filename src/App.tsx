import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { openVault, listNotes, readNote, writeNote, createNote, VaultError,
         type NoteEntry, type NoteFile } from './lib/api'
import NoteList from './lib/NoteList'
import ConfirmDialog from './lib/ConfirmDialog'
import { confirmUnsaved, confirmConflict } from './lib/confirm'
import { getCurrentWindow } from '@tauri-apps/api/window'

// Code splitting: the editor (CodeMirror) and the preview (marked +
// DOMPurify) are the heavy dependencies and load only when a vault/note
// needs them, so the shell paints first. Explicit .tsx path: on Windows,
// './lib/Editor' is ambiguous with './lib/editor'.
const Editor = lazy(() => import('./lib/Editor.tsx'))
const Preview = lazy(() => import('./lib/Preview'))

export default function App() {
  const [vault, setVault] = useState<string | null>(null)
  const [notes, setNotes] = useState<NoteEntry[]>([])
  const [current, setCurrent] = useState<string | null>(null)   // vault-relative path
  const [note, setNote] = useState<NoteFile | null>(null)       // last read/saved version
  const [draft, setDraft] = useState('')                        // editor text
  const [loadKey, setLoadKey] = useState(0)                     // bumps on an explicit load
  const [error, setError] = useState('')
  const dirty = note !== null && draft !== note.text

  // Async flows re-read state through a ref after an await: the closure's
  // copies are stale once the user has typed or switched notes meanwhile.
  const live = useRef({ draft, note, current })
  live.current = { draft, note, current }

  // Note reads can overlap (a slow read of the old note, a fast one of the
  // new); only the latest may land.
  const readToken = useRef(0)
  // One write at a time: a second save joins the one in flight.
  const saveInFlight = useRef<Promise<boolean> | null>(null)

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

  // Show a note in the editor. The loadKey bump is the only signal the editor
  // accepts a new document from: a save echo changes `note` without it, and so
  // can never revert typing done while the save was in flight.
  function loadNote(n: NoteFile, path: string) {
    setNote(n)
    setDraft(n.text)
    setCurrent(path)
    setLoadKey((k) => k + 1)
  }

  // Write draft `d` of note `n` at path `cur`. The result is applied only if
  // that note is still the one on screen: a switch or reload during the write
  // must not have the old note's result land on the new state.
  async function doSave(cur: string, n: NoteFile, d: string): Promise<boolean> {
    try {
      const saved = await writeNote(cur, d, n)
      if (live.current.current !== cur) return true // moved on: drop the echo
      setNote(saved) // saved.text === d, so a diverged draft stays dirty
      setError('')
      return true
    } catch (e) {
      if (e instanceof VaultError && e.kind === 'Conflict') {
        try {
          const choice = await confirmConflict(`"${cur}" changed on disk since you opened it.`)
          if (live.current.current !== cur) return true
          if (choice === 'overwrite') {
            // Re-read for the fresh mtime only, keeping the draft: the next
            // save then overwrites instead of conflicting again.
            const fresh = await readNote(cur)
            if (live.current.current !== cur) return true
            setNote((prev) => (prev ? { ...prev, mtime_ms: fresh.mtime_ms } : prev))
            return false // the user presses save again
          }
          if (choice === 'reload') {
            const fresh = await readNote(cur)
            if (live.current.current !== cur) return true
            loadNote(fresh, cur)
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
    }
  }

  // Resolves to whether the note is saved. A call made while a write is in
  // flight waits for it (and saves again if newer typing appeared), so
  // canLeave never reports safe-to-leave before the write has landed.
  async function save(): Promise<boolean> {
    while (saveInFlight.current) {
      if (!(await saveInFlight.current)) return false
    }
    const { current: cur, note: n, draft: d } = live.current
    if (!cur || !n || d === n.text) return true
    const run = doSave(cur, n, d)
    saveInFlight.current = run
    try {
      return await run
    } finally {
      if (saveInFlight.current === run) saveInFlight.current = null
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
      loadNote(n, path)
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
            {note && (
              <Suspense fallback={null}>
                <Editor key={current ?? ''} value={note.text} loadKey={loadKey} onChange={setDraft} />
              </Suspense>
            )}
          </div>
          <div className="preview-pane">
            {vault && (
              <Suspense fallback={null}>
                <Preview source={draft} noteDir={noteDir} vaultRoot={vault} onOpenNote={choose} />
              </Suspense>
            )}
          </div>
        </div>
      </div>
    </>
  )
}
