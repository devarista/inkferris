import { useMemo, useRef, useState } from 'react'
import type { NoteEntry } from '../../lib/api'
import { EditIcon, FolderIcon, FolderPlusIcon, PlusIcon, SearchIcon, TrashIcon } from '../../components/icons'

type Props = {
  notes: NoteEntry[]; current: string | null
  dirtyPath?: string | null
  vault: string | null
  onOpen: (path: string) => void
  onCreate: (name: string, parent: string) => void
  onCreateFolder: (path: string) => void
  onRename: (path: string, newName: string) => void
  onMove: (path: string, newParent: string) => void
  onDelete: (path: string) => void
  onOpenVault: () => void
}

// What the inline input is for: a note at the vault root, a folder, or a note
// inside one folder. `folder` is the vault-relative parent for notes.
type Composing = { kind: 'note' | 'folder'; folder: string }

// The row being renamed in place, and the name typed so far.
type Renaming = { path: string; name: string }

// A vault-relative path split for display: last segment is the title, the
// rest is the folder shown beneath it.
function split(path: string): { title: string; dir: string } {
  const parts = path.split('/')
  const title = parts.pop() ?? path
  return { title: title.replace(/\.md$/i, ''), dir: parts.join('/') }
}

// First differing segment groups the list (notes/ before root files).
function groupOf(path: string): string {
  const i = path.indexOf('/')
  return i === -1 ? '' : path.slice(0, i)
}

export default function NoteList({ notes, current, dirtyPath, vault, onOpen, onCreate, onCreateFolder, onRename, onMove, onDelete, onOpenVault }: Props) {
  const [query, setQuery] = useState('')
  const [composing, setComposing] = useState<Composing | null>(null)
  const [newName, setNewName] = useState('')
  const [renaming, setRenaming] = useState<Renaming | null>(null)
  // The row being dragged, and the drop zone it is over (a folder path, or
  // '·root' for the top-level zone).
  const [dragging, setDragging] = useState<string | null>(null)
  const [over, setOver] = useState<string | null>(null)
  // The row whose delete is waiting for its in-row confirmation.
  const [confirming, setConfirming] = useState<string | null>(null)
  const input = useRef<HTMLInputElement>(null)
  const renameInput = useRef<HTMLInputElement>(null)

  // Folders get their own rows; the grouped list below holds notes only.
  const files = useMemo(() => notes.filter((n) => n.kind === 'file'), [notes])
  const folders = useMemo(() => notes.filter((n) => n.kind === 'dir'), [notes])

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase()
    const kept = q ? files.filter((n) => n.path.toLowerCase().includes(q)) : files
    const map = new Map<string, NoteEntry[]>()
    for (const n of kept) {
      const g = groupOf(n.path)
      const list = map.get(g)
      if (list) list.push(n)
      else map.set(g, [n])
    }
    return [...map.entries()]
  }, [files, query])

  function startCompose(kind: Composing['kind'], folder = '') {
    setComposing({ kind, folder })
    setNewName('')
    requestAnimationFrame(() => input.current?.focus())
  }

  // Rename starts from the displayed name: the last segment, minus `.md` for
  // a file (the extension comes back on commit, so it is not editable here).
  function startRename(entry: NoteEntry) {
    const title = entry.path.split('/').pop() ?? entry.path
    setRenaming({ path: entry.path, name: entry.kind === 'file' ? title.replace(/\.md$/i, '') : title })
    requestAnimationFrame(() => { renameInput.current?.focus(); renameInput.current?.select() })
  }

  function commitRename() {
    if (!renaming) return
    const name = renaming.name.trim()
    const oldTitle = (renaming.path.split('/').pop() ?? '').replace(/\.md$/i, '')
    setRenaming(null)
    if (!name || name === oldTitle) return
    onRename(renaming.path, name)
  }

  // Drag and drop: a row drags its vault-relative path; a folder row (or the
  // root zone, the empty area of the list) accepts it. A folder cannot take
  // itself, nor one of its own descendants (the Rust side refuses that too:
  // this only keeps the outline from promising a drop that would then fail),
  // and a drop into the folder the entry already lives in is a no-op.
  const ROOT_ZONE = '·root'
  const parentOf = (p: string) => p.split('/').slice(0, -1).join('/')
  const canDrop = (target: string) => {
    if (dragging === null || dragging === target) return false
    const dest = target === ROOT_ZONE ? '' : target
    if (dest === parentOf(dragging)) return false
    return !(target !== ROOT_ZONE && dragging.startsWith(`${target}/`))
  }

  function dragStart(e: React.DragEvent, path: string) {
    setDragging(path)
    e.dataTransfer?.setData('text/plain', path)
    if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
  }

  function dragEnd() {
    setDragging(null)
    setOver(null)
  }

  // Drops land on the innermost zone: a folder row stops the event, so the
  // root zone underneath it does not also take the drop.
  function dragOver(e: React.DragEvent, target: string) {
    e.stopPropagation()
    if (!canDrop(target)) return
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
    setOver(target)
  }

  function drop(e: React.DragEvent, target: string) {
    e.stopPropagation()
    e.preventDefault()
    const path = dragging
    setDragging(null)
    setOver(null)
    if (path === null || !canDrop(target)) return
    onMove(path, target === ROOT_ZONE ? '' : target)
  }

  // Delete asks in the row itself: a modal for every trash would be heavy,
  // and the OS trash is recoverable anyway.
  const deleteActions = (entry: NoteEntry) =>
    confirming === entry.path ? (
      <>
        <button
          className="row-action confirm-yes" onClick={() => { setConfirming(null); onDelete(entry.path) }}
          title={`Move ${entry.path} to trash`} aria-label={`Confirm delete ${entry.path}`}
        >
          <TrashIcon size={13} />
        </button>
        <button
          className="row-action confirm-no" onClick={() => setConfirming(null)}
          title="Keep it" aria-label={`Cancel delete ${entry.path}`}
        >
          ×
        </button>
      </>
    ) : (
      <button
        className="row-action" onClick={() => setConfirming(entry.path)}
        title={`Delete ${entry.path}`} aria-label={`Delete ${entry.path}`}
      >
        <TrashIcon size={13} />
      </button>
    )

  const renameField = (
    <input
      ref={renameInput} className="rename-input" value={renaming?.name ?? ''}
      onChange={(e) => setRenaming((r) => (r ? { ...r, name: e.target.value } : r))}
      onBlur={() => setRenaming(null)}
      onKeyDown={(e) => {
        if (e.key === 'Enter') { e.preventDefault(); commitRename() }
        if (e.key === 'Escape') setRenaming(null)
      }}
      aria-label="New name"
      spellCheck={false}
    />
  )

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const name = newName.trim()
    if (!composing) return
    setComposing(null)
    if (!name) return
    if (composing.kind === 'folder') onCreateFolder(name)
    else onCreate(name, composing.folder)
  }

  const vaultName = vault ? vault.replace(/\\/g, '/').split('/').filter(Boolean).pop() : null
  const placeholder = composing?.kind === 'folder' ? 'folder name' : 'note name'

  return (
    <div className="rail-inner">
      <div className="brand">
        <span className="mark">Ink<b>ferris</b></span>
        <span className="dot" />
      </div>

      <div className="vault-row">
        <button className="vault-name" onClick={onOpenVault} title={vault ?? 'Open a folder of Markdown notes'}>
          <FolderIcon />
          <span className="path">{vaultName ?? 'No vault open'}</span>
        </button>
      </div>

      <div className="filter">
        <SearchIcon />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter notes"
          aria-label="Filter notes"
          spellCheck={false}
        />
        {query ? <kbd style={{ cursor: 'pointer' }} onClick={() => setQuery('')}>×</kbd> : <kbd>/</kbd>}
      </div>

      <div className="rail-actions">
        {composing ? (
          <form onSubmit={submit} style={{ flex: 1, display: 'flex', gap: 6 }}>
            <input
              ref={input} className="new-input" value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onBlur={(e) => { if (!e.currentTarget.form?.contains(e.relatedTarget as Node)) setComposing(null) }}
              onKeyDown={(e) => { if (e.key === 'Escape') setComposing(null) }}
              placeholder={placeholder}
              aria-label={placeholder}
              style={{
                flex: 1, minWidth: 0, height: 30, padding: '0 10px', font: 'inherit', fontSize: 12.5,
                color: 'var(--ink)', background: 'var(--paper)', border: '1px solid var(--ferric)',
                borderRadius: 'var(--r-md)', outline: 'none',
              }}
            />
            <button className="btn primary" type="submit">Add</button>
          </form>
        ) : (
          <>
            <button className="btn new-note" onClick={() => startCompose('note')} disabled={!vault}>
              <PlusIcon /> New note
            </button>
            <button
              className="btn icon" onClick={() => startCompose('folder')} disabled={!vault}
              title="New folder" aria-label="New folder"
            >
              <FolderPlusIcon />
            </button>
          </>
        )}
      </div>

      <nav
        className={`note-list${over === ROOT_ZONE ? ' drop-target' : ''}`}
        aria-label="Notes"
        onDragOver={(e) => dragOver(e, ROOT_ZONE)}
        onDragLeave={() => setOver((o) => (o === ROOT_ZONE ? null : o))}
        onDrop={(e) => drop(e, ROOT_ZONE)}
      >
        {!vault && (
          <div className="rail-empty">
            <p>No vault open.</p>
            <p className="hint">A vault is just a folder of Markdown files. Nothing is imported or converted.</p>
          </div>
        )}
        {vault && notes.length === 0 && (
          <div className="rail-empty">
            <p>This vault has no notes yet.</p>
            <p className="hint">Create one with “New note”, or drop .md files into the folder.</p>
          </div>
        )}
        {vault && notes.length > 0 && groups.length === 0 && query && (
          <div className="rail-empty">
            <p>Nothing matches “{query}”.</p>
          </div>
        )}
        {folders.map((f) => (
          <div
            key={f.path}
            className={`folder-item${over === f.path ? ' drop-target' : ''}${dragging === f.path ? ' dragging' : ''}`}
            title={f.path}
            draggable={renaming?.path !== f.path}
            onDragStart={(e) => dragStart(e, f.path)}
            onDragEnd={dragEnd}
            onDragOver={(e) => dragOver(e, f.path)}
            onDragLeave={() => setOver((o) => (o === f.path ? null : o))}
            onDrop={(e) => drop(e, f.path)}
          >
            <span className="name">
              <FolderIcon size={13} />
              {renaming?.path === f.path ? renameField : <span>{f.path}</span>}
            </span>
            {renaming?.path !== f.path && (
              <>
                <button
                  className="row-action" onClick={() => startRename(f)}
                  title={`Rename ${f.path}`} aria-label={`Rename ${f.path}`}
                >
                  <EditIcon size={13} />
                </button>
                <button
                  className="row-action" onClick={() => startCompose('note', f.path)}
                  title={`New note in ${f.path}`} aria-label={`New note in ${f.path}`}
                >
                  <PlusIcon size={13} />
                </button>
                {deleteActions(f)}
              </>
            )}
          </div>
        ))}
        {groups.map(([group, list]) => (
          <div key={group || '·root'}>
            {group && <div className="note-group">{group}/</div>}
            {list.map((n) => {
              const { title, dir } = split(n.path)
              const active = n.path === current
              const editing = renaming?.path === n.path
              // While renaming, the row is a plain div: an input inside a
              // button is invalid, and the button would swallow its events.
              if (editing) {
                return (
                  <div key={n.path} className={`note-item${active ? ' active' : ''}`} title={n.path}>
                    <span className="title">{renameField}</span>
                    {dir && <span className="dir">{dir}</span>}
                  </div>
                )
              }
              return (
                <div
                  key={n.path}
                  className={`note-row${over === n.path ? ' drop-target' : ''}${dragging === n.path ? ' dragging' : ''}`}
                  draggable
                  onDragStart={(e) => dragStart(e, n.path)}
                  onDragEnd={dragEnd}
                  // A note is not a folder: it takes the drag only to stop the
                  // root zone underneath from claiming it (a drop onto a note
                  // must not silently mean "move to the vault root").
                  onDragOver={(e) => e.stopPropagation()}
                  onDrop={(e) => { e.stopPropagation(); dragEnd() }}
                >
                  <button
                    className={`note-item${active ? ' active' : ''}`}
                    onClick={() => onOpen(n.path)}
                    onDoubleClick={() => startRename(n)}
                    onKeyDown={(e) => { if (e.key === 'F2') { e.preventDefault(); startRename(n) } }}
                    aria-current={active ? 'true' : undefined}
                    title={n.path}
                  >
                    <span className="title">
                      <span>{title}</span>
                      {dirtyPath === n.path && <span className="dirty" aria-label="unsaved changes" />}
                    </span>
                    {dir && <span className="dir">{dir}</span>}
                  </button>
                  <span className="row-actions">{deleteActions(n)}</span>
                </div>
              )
            })}
          </div>
        ))}
      </nav>

      <div className="rail-foot">
        <span>{files.length} note{files.length === 1 ? '' : 's'}</span>
        <span><kbd>Ctrl</kbd> <kbd>B</kbd> rail</span>
      </div>
    </div>
  )
}
