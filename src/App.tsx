import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react'
import { openVault, setVault as setVaultRoot, listNotes, readNote, writeNote, createNote, createFolder, renameEntry,
         moveEntry, deleteEntry, VaultError,
         type NoteEntry, type NoteFile } from './lib/api'
import { baseName, isNotePath, normalizePath, parentPath, relativeTo } from './lib/osPath'
import NoteList from './features/vault/NoteList'
import { movedPath, renamedPath } from './features/vault/tree'
import ConfirmDialog from './components/ConfirmDialog'
import { confirmUnsaved, confirmConflict, confirmTrash } from './lib/confirm'
import { getCurrentWindow } from '@tauri-apps/api/window'
import { AlertIcon, CloseIcon, EditIcon, PanelIcon, ReadIcon, SaveIcon } from './components/icons'

// Code splitting: the editor (CodeMirror) and the preview (marked +
// DOMPurify) are the heavy dependencies and load only when a vault/note
// needs them, so the shell paints first.
const Editor = lazy(() => import('./features/editor/Editor'))
const Preview = lazy(() => import('./features/preview/Preview'))

type Mode = 'read' | 'edit'

export default function App() {
  const [vault, setVault] = useState<string | null>(null)
  const [notes, setNotes] = useState<NoteEntry[]>([])
  const [current, setCurrent] = useState<string | null>(null)   // vault-relative path
  const [note, setNote] = useState<NoteFile | null>(null)       // last read/saved version
  const [draft, setDraft] = useState('')                        // editor text
  const [loadKey, setLoadKey] = useState(0)                     // bumps on an explicit load
  const [error, setError] = useState('')
  const [mode, setMode] = useState<Mode>('read')
  const [railOpen, setRailOpen] = useState(true)
  const [dropActive, setDropActive] = useState(false)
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

  async function create(name: string, parent = '') {
    if (!(await canLeave())) return
    try {
      const path = await createNote(name, parent)
      setNotes(await listNotes())
      await openNote(path) // the guard above already ran; do not prompt twice
      setMode('edit')      // a brand-new note is empty: land where it can be written
    } catch (e) { setError(message(e)) }
  }

  async function makeFolder(path: string) {
    try {
      await createFolder(path)
      setNotes(await listNotes())
    } catch (e) { setError(message(e)) }
  }

  // Rename a note or folder. The open note is affected when it is the renamed
  // entry itself or lives under a renamed folder: guard its unsaved edits
  // first, then re-open it at the path the rename produced.
  async function rename(path: string, newName: string) {
    const affected = current !== null && (current === path || current.startsWith(`${path}/`))
    if (affected && !(await canLeave())) return
    try {
      const renamed = await renameEntry(path, newName)
      setNotes(await listNotes())
      // Always re-open at the renamed path, even if the new name no longer
      // lists as a note (a file renamed off .md): the file is still there, and
      // openNote surfaces a real error if it cannot be read. Clearing the
      // editor here would silently drop the user's note instead.
      if (affected && current !== null) await openNote(renamedPath(current, path, renamed))
    } catch (e) { setError(message(e)) }
  }

  // Move a note or folder into another folder. Like a rename, an open note
  // inside the moved entry is guarded for unsaved edits and re-opened at the
  // path the move produced.
  async function move(path: string, newParent: string) {
    const affected = current !== null && (current === path || current.startsWith(`${path}/`))
    if (affected && !(await canLeave())) return
    try {
      const moved = await moveEntry(path, newParent)
      setNotes(await listNotes())
      if (affected && current !== null) await openNote(movedPath(current, path, moved))
    } catch (e) { setError(message(e)) }
  }

  // Delete a note or folder to the OS trash. An open note inside the deleted
  // entry gets the unsaved-edits dialog first (the trash is recoverable, but an
  // unsaved draft is not); afterwards the editor is cleared, since its file is
  // gone from the vault.
  async function remove(path: string) {
    const affected = current !== null && (current === path || current.startsWith(`${path}/`))
    if (affected && !(await canLeave())) return
    const choice = await confirmTrash(`Move "${path}" to the trash?`)
    if (choice === 'cancel') return
    try {
      await deleteEntry(path)
      setNotes(await listNotes())
      if (affected) { setCurrent(null); setNote(null); setDraft('') }
    } catch (e) { setError(message(e)) }
  }

  // Open a path dropped from the OS (absolute, native separators). A folder
  // becomes the vault; a .md file opens as a note, with its folder becoming
  // the vault first if the note lives elsewhere. The file is opened in place,
  // never copied. No unsaved-edit guard: the caller (drop) decides first.
  async function openPathFromOs(absPath: string) {
    const first = normalizePath(absPath)
    try {
      if (!isNotePath(first)) {
        // Anything that is not a note is treated as a folder, and set_vault
        // rejects it plainly if it is not a directory. It returns the
        // canonical path, which is the vault the app shows and compares.
        const root = await setVaultRoot(first)
        // The Rust root is set already: clear the old vault's note before
        // listing, so a failing listNotes cannot leave an editor bound to
        // another vault.
        setVault(root)
        setCurrent(null); setNote(null); setDraft('')
        setError('')
        setNotes(await listNotes())
        return
      }
      // Open it right away: a note already inside the open vault (at its root
      // or under a subfolder) keeps that vault and opens by a vault-relative
      // path. Only with no vault, or a note outside it, does the note's folder
      // become the vault.
      const inside = vault ? relativeTo(parentPath(first), vault) : null
      if (inside === null) {
        const root = await setVaultRoot(parentPath(first))
        setVault(root)
        setCurrent(null); setNote(null); setDraft('')
        setNotes(await listNotes())
        await openNote(baseName(first))
        return
      }
      await openNote([inside, baseName(first)].filter(Boolean).join('/'))
    } catch (e) { setError(message(e)) }
  }

  // openPathFromOs reports a failure through the error bar; canLeave() can
  // reject or throw on its own (a save that fails on conflict-cancel or a
  // write error), and that must not vanish either.
  async function drop(paths: string[]) {
    if (!paths.length) return
    try {
      if (!(await canLeave())) return
      await openPathFromOs(paths[0])
    } catch (e) { setError(message(e)) }
  }

  // The keydown, close and drop handlers always see the latest state, without
  // re-subscribing (and re-registering the Tauri listeners) on every keystroke.
  const latest = useRef({ save, canLeave, mode, setMode, setRailOpen, drop })
  latest.current = { save, canLeave, mode, setMode, setRailOpen, drop }

  useEffect(() => {
    let unlisten: (() => void) | undefined
    let unlistenDrop: (() => void) | undefined
    let disposed = false
    getCurrentWindow().onCloseRequested(async (event) => {
      if (!(await latest.current.canLeave())) event.preventDefault()
    }).then((u) => {
      if (disposed) u()
      else unlisten = u
    })
    getCurrentWindow().onDragDropEvent((event) => {
      const p = event.payload
      // The overlay is shown only while a drag is over the window: any other
      // payload (leave, drop, or one this app does not know) hides it, so it
      // can never stay stuck on screen.
      setDropActive(p.type === 'enter' || p.type === 'over')
      if (p.type === 'drop') {
        // The OS path is absolute; open it (never copy it).
        void latest.current.drop(p.paths).catch((err) => console.error('drop', err))
      }
    }).then((u) => {
      if (disposed) u()
      else unlistenDrop = u
    })
    // A drag that leaves the window while it loses focus may never send its
    // own leave event.
    const blur = () => setDropActive(false)
    window.addEventListener('blur', blur)
    const key = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey
      const k = e.key.toLowerCase()
      if (mod && k === 's') {
        e.preventDefault()
        // save() reports failures through the error bar; never float the promise.
        latest.current.save().catch((err) => console.error('save', err))
      }
      if (mod && k === 'b') {
        e.preventDefault()
        latest.current.setRailOpen((o) => !o)
      }
      if (mod && k === 'e') {
        e.preventDefault()
        latest.current.setMode(latest.current.mode === 'edit' ? 'read' : 'edit')
      }
    }
    window.addEventListener('keydown', key)
    return () => {
      disposed = true
      unlisten?.()
      unlistenDrop?.()
      window.removeEventListener('keydown', key)
      window.removeEventListener('blur', blur)
    }
  }, [])

  // The palette follows the OS: light in daylight, dark at night.
  useEffect(() => {
    const root = document.documentElement
    // A theme already set on the element (by a host or a preview harness) wins.
    const pinned = () => root.hasAttribute('data-theme-pinned')
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const apply = () => {
      if (!pinned()) root.setAttribute('data-theme', mq.matches ? 'dark' : 'light')
    }
    apply()
    mq.addEventListener('change', apply)
    return () => mq.removeEventListener('change', apply)
  }, [])

  const noteTitle = useMemo(() => current ? (current.split('/').pop() ?? '').replace(/\.md$/i, '') : '', [current])
  const segments = useMemo(() => current ? current.split('/') : [], [current])

  const canEdit = note !== null
  const shown: Mode = canEdit ? mode : 'read'

  return (
    <>
      <ConfirmDialog />
      {dropActive && (
        <div className="drop-overlay" aria-hidden="true">
          <div className="drop-card">Drop a folder to open it as the vault, or a note to open it</div>
        </div>
      )}
      <div className={`app${railOpen ? '' : ' rail-hidden'}`}>
        <aside className="rail">
          <NoteList
            notes={notes} current={current} vault={vault}
            dirtyPath={dirty ? current : null}
            onOpen={choose} onCreate={create} onCreateFolder={makeFolder} onRename={rename}
            onMove={move} onDelete={remove} onOpenVault={openFolder}
          />
        </aside>
        <div className="rail-scrim" onClick={() => setRailOpen(false)} />

        <div className="main">
          <header className="topbar">
            <button className="btn icon" onClick={() => setRailOpen((o) => !o)} title="Toggle notes rail (Ctrl+B)" aria-label="Toggle notes rail">
              <PanelIcon />
            </button>
            <div className="crumbs">
              {current ? segments.map((s, i) => (
                <span key={i} style={{ display: 'contents' }}>
                  {i > 0 && <span className="sep">/</span>}
                  <span className={`seg${i === segments.length - 1 ? ' here' : ''}`}>
                    {i === segments.length - 1 ? noteTitle : s}
                  </span>
                </span>
              )) : (
                <span className="seg">{vault ? 'Pick a note' : 'No vault open'}</span>
              )}
            </div>

            {canEdit && (
              <div className="segmented" role="group" aria-label="View">
                <button aria-pressed={shown === 'read'} onClick={() => setMode('read')} title="Read (Ctrl+E)">
                  <ReadIcon size={13} /> Read
                </button>
                <button aria-pressed={shown === 'edit'} onClick={() => setMode('edit')} title="Edit source (Ctrl+E)">
                  <EditIcon size={13} /> Edit
                </button>
              </div>
            )}

            <span className={`save-state${dirty ? '' : ' saved'}`}>
              <span className="flag" />
              {dirty ? 'Unsaved' : note ? 'Saved' : ''}
            </span>
            <button className="btn" onClick={() => save()} disabled={!dirty} title="Save (Ctrl+S)">
              <SaveIcon /> Save
            </button>
          </header>

          {error && (
            <div className="error-bar" role="alert">
              <AlertIcon />
              <span>{error}</span>
              <button onClick={() => setError('')} aria-label="Dismiss error"><CloseIcon size={14} /></button>
            </div>
          )}

          {!vault ? (
            <div className="page-scroll">
              <div className="welcome">
                <p className="eyebrow">Local-first notebook</p>
                <h1>Your notes, as plain files on your desk.</h1>
                <p>Inkferris reads and writes ordinary Markdown files in a folder you own. No database, no account, no sync: open a vault and start writing.</p>
                <button className="btn primary" onClick={openFolder} style={{ height: 34, padding: '0 16px' }}>
                  Open a vault
                </button>
                <div className="keys" style={{ marginTop: 28 }}>
                  <span className="k"><kbd>Ctrl</kbd> <kbd>S</kbd></span><span>Save the current note</span>
                  <span className="k"><kbd>Ctrl</kbd> <kbd>E</kbd></span><span>Switch between reading and editing</span>
                  <span className="k"><kbd>Ctrl</kbd> <kbd>B</kbd></span><span>Show or hide the notes rail</span>
                </div>
              </div>
            </div>
          ) : !note ? (
            <div className="page-scroll">
              <div className="welcome">
                <p className="eyebrow">{notes.length} note{notes.length === 1 ? '' : 's'} in this vault</p>
                <h1>Pick something to read.</h1>
                <p>Choose a note from the rail on the left, or start a fresh one. The rendered page is the default view; click it (or press <kbd>Ctrl</kbd>+<kbd>E</kbd>) to edit the Markdown behind it.</p>
              </div>
            </div>
          ) : shown === 'read' ? (
            <div className="page-scroll">
              <div className={`page${canEdit ? ' editable' : ''}`} key={current ?? ''}>
                <Suspense fallback={null}>
                  <Preview source={draft} noteDir={noteDir} vaultRoot={vault} onOpenNote={choose} onEdit={() => setMode('edit')} />
                </Suspense>
                {canEdit && <span className="edit-hint"><EditIcon size={12} /> Click to edit</span>}
              </div>
            </div>
          ) : (
            <div className="editor-wrap">
              <div className="editor-bar">
                <span className="file"><EditIcon size={12} /><span>{current}</span></span>
                <span className="spacer" />
                <span>Markdown source · <kbd>Ctrl</kbd>+<kbd>E</kbd> to preview</span>
              </div>
              {/* Keyed by note: a new note gets a fresh view, so undo cannot
                  restore the previous note's text into this one. */}
              <Suspense fallback={null}>
                <Editor
                  key={current ?? ''} value={note.text} loadKey={loadKey}
                  onChange={setDraft}
                  onSave={() => latest.current.save().catch((err) => console.error('save', err))}
                />
              </Suspense>
            </div>
          )}
        </div>
      </div>
    </>
  )
}
