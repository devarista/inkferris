import { useState } from 'react'
import type { NoteEntry } from './api'

type Props = {
  notes: NoteEntry[]; current: string | null
  onOpen: (path: string) => void; onCreate: (name: string) => void
}

export default function NoteList({ notes, current, onOpen, onCreate }: Props) {
  const [newName, setNewName] = useState('')
  function submit(e: React.FormEvent) {
    e.preventDefault()
    const name = newName.trim()
    if (name) { onCreate(name); setNewName('') }
  }
  return (
    <aside>
      <ul>
        {notes.map((n) => (
          <li key={n.path}>
            <button className={n.path === current ? 'active' : ''} onClick={() => onOpen(n.path)}>
              {n.path}
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={submit}>
        <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="new note.md" />
        <button type="submit">Create</button>
      </form>
    </aside>
  )
}
