import { useEffect, useMemo, useRef, useState } from 'react'
import type { NoteEntry } from '../../lib/api'
import { buildTree, isInside, type TreeNode } from './tree'
import { ChevronIcon, EditIcon, FolderIcon, FolderPlusIcon, PlusIcon, SearchIcon, TrashIcon } from '../../components/icons'

type Props = {
  notes: NoteEntry[]; current: string | null
  dirtyPath?: string | null
  vault: string | null
  onOpen: (path: string) => void
  onCreate: (name: string, parent: string) => void
  onCreateFolder: (path: string) => void
  // May return a promise (App's handlers do): the fold state follows the
  // rename/move only once it settled, since a refused one keeps the old path.
  onRename: (path: string, newName: string) => unknown
  onMove: (path: string, newParent: string) => unknown
  onDelete: (path: string) => void
  onOpenVault: () => void
}

// What the inline input is for: a note at the vault root, a folder, or a note
// inside one folder. `folder` is the vault-relative parent for notes.
type Composing = { kind: 'note' | 'folder'; folder: string }

// The row being renamed in place, and the name typed so far.
type Renaming = { path: string; name: string }

// A row shows only the last segment; the tree around it carries the folders.
function titleOf(path: string): string {
  return (path.split('/').pop() ?? path).replace(/\.md$/i, '')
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
  // Folders start open; this remembers the ones the user folded away. Keyed
  // to one vault: another vault's folders are different entries, so the set
  // is reset when the vault changes (setting state during render is React's
  // documented way to reset state on a prop change).
  const [foldedIn, setFoldedIn] = useState<{ vault: string | null; folded: ReadonlySet<string> }>({ vault, folded: new Set() })
  if (foldedIn.vault !== vault) setFoldedIn({ vault, folded: new Set() })
  const folded = foldedIn.folded
  const setFolded = (update: (prev: ReadonlySet<string>) => ReadonlySet<string>) =>
    setFoldedIn((prev) => ({ ...prev, folded: update(prev.folded) }))
  const input = useRef<HTMLInputElement>(null)
  const renameInput = useRef<HTMLInputElement>(null)
  const confirmYes = useRef<HTMLButtonElement>(null)

  // A new in-row confirmation takes the focus (the trash button it replaces
  // unmounts, so focus would otherwise fall to the body and the confirm
  // buttons would only be reachable by mouse).
  useEffect(() => {
    if (confirming !== null) confirmYes.current?.focus()
  }, [confirming])

  const files = useMemo(() => notes.filter((n) => n.kind === 'file'), [notes])
  const tree = useMemo(() => buildTree(notes), [notes])

  // A filter narrows the tree to matching notes (and the folders holding
  // them) and forces every folder open, so a match can never hide inside a
  // folded branch.
  const q = query.trim().toLowerCase()
  const kept = useMemo(() => (q ? files.filter((n) => n.path.toLowerCase().includes(q)) : files), [files, q])
  const visible = (n: TreeNode): boolean =>
    !q || (n.kind === 'file' ? n.path.toLowerCase().includes(q) : n.children.some(visible))
  const isOpen = (path: string) => q !== '' || !folded.has(path)

  // A rename or move keeps the folder's identity: carry its fold state (and
  // the state of everything folded under it) to the new path, so the folder
  // does not pop open. The event handlers know both ends exactly, so they map
  // it directly rather than guessing from the new listing; and only once the
  // operation succeeded, since a refused one leaves the path as it was.
  function remapAfter(result: unknown, from: string, to: string) {
    const remap = () => setFolded((prev) => {
      const next = new Set<string>()
      for (const f of prev) {
        if (f === from) next.add(to)
        else if (isInside(f, from)) next.add(to + f.slice(from.length))
        else next.add(f)
      }
      return next
    })
    // The parent reports a failed operation through the error bar, not a
    // rejected promise; a rejection here must not escape as unhandled either.
    Promise.resolve(result).then(remap, () => {})
  }

  function toggle(path: string) {
    setFolded((prev) => {
      const next = new Set(prev)
      if (next.has(path)) next.delete(path)
      else next.add(path)
      return next
    })
  }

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
    if (!name || name.toLowerCase() === oldTitle.toLowerCase()) return
    const parent = renaming.path.split('/').slice(0, -1).join('/')
    remapAfter(onRename(renaming.path, name), renaming.path, parent ? `${parent}/${name}` : name)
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
    // A folder cannot land in itself or under itself (the Rust side refuses
    // that too: this only keeps the outline from promising a drop that fails).
    return !(target !== ROOT_ZONE && (isInside(dragging, target) || isInside(target, dragging)))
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
  // root zone underneath it does not also take the drop. A drag from outside
  // the app (OS files, dragging === null) is not ours: it must bubble on to
  // the document-level drop handling untouched.
  function dragOver(e: React.DragEvent, target: string) {
    if (dragging === null) return
    e.stopPropagation()
    if (!canDrop(target)) return
    e.preventDefault()
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
    setOver(target)
  }

  function drop(e: React.DragEvent, target: string) {
    if (dragging === null) return
    e.stopPropagation()
    e.preventDefault()
    const path = dragging
    setDragging(null)
    setOver(null)
    if (!canDrop(target)) return
    const dest = target === ROOT_ZONE ? '' : target
    const name = path.split('/').pop() ?? path
    remapAfter(onMove(path, dest), path, dest ? `${dest}/${name}` : name)
  }

  // Delete asks in the row itself: a modal for every trash would be heavy,
  // and the OS trash is recoverable anyway.
  const deleteActions = (entry: NoteEntry) =>
    confirming === entry.path ? (
      <>
        <button
          ref={confirmYes}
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

  // One tree row per entry. A folder row folds its branch with the chevron;
  // its children (folders and notes) render nested beneath it.
  function folderRow(node: TreeNode): React.ReactNode {
    const open = isOpen(node.path)
    const renamingThis = renaming?.path === node.path
    const children = node.children.filter(visible)
    return (
      <li key={node.path} className="tree-item">
        <div
          className={`folder-item${open ? ' open' : ''}${over === node.path ? ' drop-target' : ''}${dragging === node.path ? ' dragging' : ''}${confirming === node.path ? ' confirming' : ''}`}
          title={node.path}
          draggable={!renamingThis}
          onDragStart={(e) => dragStart(e, node.path)}
          onDragEnd={dragEnd}
          onDragOver={(e) => dragOver(e, node.path)}
          onDragLeave={() => setOver((o) => (o === node.path ? null : o))}
          onDrop={(e) => drop(e, node.path)}
        >
          <button
            className="chevron" onClick={() => toggle(node.path)}
            // While a filter forces folders open, folding would be undone by
            // the next keystroke: the chevron says so instead of pretending.
            disabled={q !== ''}
            aria-expanded={open} aria-label={`${open ? 'Collapse' : 'Expand'} ${node.path}`}
            title={q !== '' ? 'Clear the filter to fold folders' : open ? 'Collapse' : 'Expand'}
          >
            <ChevronIcon size={12} />
          </button>
          <span className="name">
            <FolderIcon size={13} />
            {renamingThis ? renameField : <span>{node.name}</span>}
          </span>
          {!renamingThis && (
            <>
              <button
                className="row-action" onClick={() => startRename(node)}
                title={`Rename ${node.path}`} aria-label={`Rename ${node.path}`}
              >
                <EditIcon size={13} />
              </button>
              <button
                className="row-action" onClick={() => startCompose('note', node.path)}
                title={`New note in ${node.path}`} aria-label={`New note in ${node.path}`}
              >
                <PlusIcon size={13} />
              </button>
              {deleteActions(node)}
            </>
          )}
        </div>
        {open && (
          <ul className="folder-children">
            {children.length
              ? children.map((c) => (c.kind === 'dir' ? folderRow(c) : noteRow(c)))
              : <li className="folder-empty">No notes here yet</li>}
          </ul>
        )}
      </li>
    )
  }

  function noteRow(n: TreeNode): React.ReactNode {
    const title = titleOf(n.path)
    const active = n.path === current
    // While renaming, the row is a plain div: an input inside a button is
    // invalid, and the button would swallow its events.
    if (renaming?.path === n.path) {
      return (
        <li key={n.path} className="note-row" title={n.path}>
          <div className={`note-item${active ? ' active' : ''}`}>
            <span className="title">{renameField}</span>
          </div>
        </li>
      )
    }
    return (
      <li
        key={n.path}
        className={`note-row${confirming === n.path ? ' confirming' : ''}${dragging === n.path ? ' dragging' : ''}`}
        draggable
        onDragStart={(e) => dragStart(e, n.path)}
        onDragEnd={dragEnd}
        // A note is not a folder: it takes an in-tree drag only to stop the
        // root zone underneath from claiming it (a drop onto a note must not
        // silently mean "move to the vault root"). An OS-file drag bubbles on.
        onDragOver={(e) => { if (dragging !== null) e.stopPropagation() }}
        onDrop={(e) => { if (dragging !== null) { e.stopPropagation(); dragEnd() } }}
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
        </button>
        <span className="row-actions">{deleteActions(n)}</span>
      </li>
    )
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
        // The root zone is the list's own empty area only: a drag over a
        // nested row's area bubbles here, and the event target would then be
        // the row's child, not the nav. Without the check, a drop in a
        // folder's padding would move the entry to the vault root.
        onDragOver={(e) => { if (e.target === e.currentTarget) dragOver(e, ROOT_ZONE) }}
        onDragLeave={(e) => { if (e.target === e.currentTarget) setOver((o) => (o === ROOT_ZONE ? null : o)) }}
        onDrop={(e) => { if (e.target === e.currentTarget) drop(e, ROOT_ZONE) }}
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
        {vault && notes.length > 0 && kept.length === 0 && q !== '' && (
          <div className="rail-empty">
            <p>Nothing matches “{query}”.</p>
          </div>
        )}
        {vault && notes.length > 0 && (
          <ul className="tree">
            {tree.children.filter(visible).map((c) => (c.kind === 'dir' ? folderRow(c) : noteRow(c)))}
          </ul>
        )}
      </nav>

      <div className="rail-foot">
        <span>{files.length} note{files.length === 1 ? '' : 's'}</span>
        <span><kbd>Ctrl</kbd> <kbd>B</kbd> rail</span>
      </div>
    </div>
  )
}
