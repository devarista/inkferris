import { useMemo, useRef, useState } from 'react'
import type { NoteEntry } from '../../lib/api'
import { FolderIcon, PlusIcon, SearchIcon } from '../../components/icons'

type Props = {
  notes: NoteEntry[]; current: string | null
  dirtyPath?: string | null
  vault: string | null
  onOpen: (path: string) => void
  onCreate: (name: string) => void
  onOpenVault: () => void
}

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

export default function NoteList({ notes, current, dirtyPath, vault, onOpen, onCreate, onOpenVault }: Props) {
  const [query, setQuery] = useState('')
  const [creating, setCreating] = useState(false)
  const [newName, setNewName] = useState('')
  const input = useRef<HTMLInputElement>(null)

  // Directories come back in the listing for the folder tree; the list shows notes only.
  const files = useMemo(() => notes.filter((n) => n.kind === 'file'), [notes])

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

  function startCreate() {
    setCreating(true)
    setNewName('')
    requestAnimationFrame(() => input.current?.focus())
  }

  function submit(e: React.FormEvent) {
    e.preventDefault()
    const name = newName.trim()
    setCreating(false)
    if (name) onCreate(name)
  }

  const vaultName = vault ? vault.replace(/\\/g, '/').split('/').filter(Boolean).pop() : null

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
        {creating ? (
          <form onSubmit={submit} style={{ flex: 1, display: 'flex', gap: 6 }}>
            <input
              ref={input} className="new-input" value={newName}
              onChange={(e) => setNewName(e.target.value)}
              onBlur={(e) => { if (!e.currentTarget.form?.contains(e.relatedTarget as Node)) setCreating(false) }}
              onKeyDown={(e) => { if (e.key === 'Escape') setCreating(false) }}
              placeholder="note name"
              style={{
                flex: 1, minWidth: 0, height: 30, padding: '0 10px', font: 'inherit', fontSize: 12.5,
                color: 'var(--ink)', background: 'var(--paper)', border: '1px solid var(--ferric)',
                borderRadius: 'var(--r-md)', outline: 'none',
              }}
            />
            <button className="btn primary" type="submit">Add</button>
          </form>
        ) : (
          <button className="btn new-note" onClick={startCreate} disabled={!vault}>
            <PlusIcon /> New note
          </button>
        )}
      </div>

      <nav className="note-list" aria-label="Notes">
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
        {vault && notes.length > 0 && groups.length === 0 && (
          <div className="rail-empty">
            <p>Nothing matches “{query}”.</p>
          </div>
        )}
        {groups.map(([group, list]) => (
          <div key={group || '·root'}>
            {group && <div className="note-group">{group}/</div>}
            {list.map((n) => {
              const { title, dir } = split(n.path)
              const active = n.path === current
              return (
                <button
                  key={n.path}
                  className={`note-item${active ? ' active' : ''}`}
                  onClick={() => onOpen(n.path)}
                  aria-current={active ? 'true' : undefined}
                  title={n.path}
                >
                  <span className="title">
                    <span>{title}</span>
                    {dirtyPath === n.path && <span className="dirty" aria-label="unsaved changes" />}
                  </span>
                  {dir && <span className="dir">{dir}</span>}
                </button>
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
