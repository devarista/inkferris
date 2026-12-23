import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import type { NoteEntry, NoteFile } from './lib/api'

// The api module is the whole backend surface App talks to: mocked wholesale,
// so these tests are about App's own decisions (guards, re-opens, clearing).
const api = vi.hoisted(() => ({
  openVault: vi.fn(),
  setVault: vi.fn(),
  listNotes: vi.fn(),
  readNote: vi.fn(),
  writeNote: vi.fn(),
  createNote: vi.fn(),
  createFolder: vi.fn(),
  renameEntry: vi.fn(),
  moveEntry: vi.fn(),
  deleteEntry: vi.fn(),
}))

vi.mock('./lib/api', () => {
  class VaultError extends Error {
    kind: string
    constructor(raw: unknown) {
      super(typeof raw === 'string' ? raw : String(raw))
      this.kind = 'Io'
    }
  }
  return { ...api, VaultError }
})

// No native window in jsdom: the close and native drag-drop listeners (the
// latter no longer used) resolve to no-op unlisteners.
vi.mock('@tauri-apps/api/window', () => ({
  getCurrentWindow: () => ({
    onCloseRequested: () => Promise.resolve(() => {}),
    onDragDropEvent: () => Promise.resolve(() => {}),
  }),
}))

// The heavy editor/preview are lazy-loaded: swap them for cheap stand-ins.
// The editor stand-in exposes one button that types into the draft, which is
// what makes the open note dirty.
vi.mock('./features/editor/Editor', () => ({
  default: ({ onChange }: { onChange: (t: string) => void }) => (
    <div className="editor">
      <button className="type" onClick={() => onChange('changed')}>type</button>
    </div>
  ),
}))
vi.mock('./features/preview/Preview', () => ({
  default: ({ source }: { source: string }) => <div className="preview">{source}</div>,
}))

import App from './App.tsx'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let root: Root | undefined
let host: HTMLElement | undefined

const file = (path: string): NoteEntry => ({ path, name: path.split('/').pop()!, kind: 'file' })
const dir = (path: string): NoteEntry => ({ path, name: path.split('/').pop()!, kind: 'dir' })
const noteFile = (text: string): NoteFile => ({ text, line_ending: 'LF', has_bom: false, mtime_ms: 1 })

async function mount() {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  await act(async () => root!.render(<App />))
}

// The click starts a promise chain; act(async) lets its microtasks run to the
// next settled state before assertions.
async function click(el: Element | null | undefined) {
  expect(el).toBeTruthy()
  await act(async () => {
    ;(el as HTMLElement).click()
    for (let i = 0; i < 20; i++) await Promise.resolve()
  })
}

async function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  await act(async () => {
    setter.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

function dialogButton(label: string): HTMLButtonElement | undefined {
  return [...document.querySelectorAll<HTMLButtonElement>('.dialog .actions button')]
    .find((b) => b.textContent === label)
}

// jsdom has no DataTransfer and no real drop: fire a bubbling drop event on
// the document carrying the fields the handler reads (types, items, files).
async function dropFiles(files: File[]) {
  const dt = {
    types: ['Files'],
    files,
    items: files.map((f) => ({ kind: 'file', webkitGetAsEntry: () => null, getAsFile: () => f })),
    dropEffect: 'none',
  }
  const e = new Event('drop', { bubbles: true, cancelable: true })
  Object.defineProperty(e, 'dataTransfer', { value: dt })
  await act(async () => {
    document.dispatchEvent(e)
    for (let i = 0; i < 20; i++) await Promise.resolve()
  })
}

const crumbs = () => host!.querySelector('.crumbs')!.textContent

beforeEach(() => {
  vi.clearAllMocks()
  // jsdom has no matchMedia; App reads it once for the theme.
  window.matchMedia = ((q: string) => ({
    matches: false, media: q,
    addEventListener: () => {}, removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia
  api.openVault.mockResolvedValue('D:/vault')
  api.setVault.mockResolvedValue('D:/vault')
  api.listNotes.mockResolvedValue([file('a.md'), dir('sub')])
  api.readNote.mockImplementation((p: string) => Promise.resolve(noteFile(`orig of ${p}`)))
  api.writeNote.mockImplementation((p: string, text: string, n: NoteFile) => Promise.resolve({ ...n, text }))
  api.renameEntry.mockResolvedValue('b.md')
  api.moveEntry.mockResolvedValue('sub/a.md')
  api.deleteEntry.mockResolvedValue(undefined)
})

afterEach(async () => {
  await act(async () => root?.unmount())
  host?.remove()
  root = undefined
  host = undefined
})

// Open the vault and the note a.md, then make it dirty through the editor.
async function openDirtyNote() {
  await mount()
  await click(host!.querySelector('.welcome .btn.primary'))
  await click(host!.querySelector('.note-item'))
  // Read mode first: switch to Edit so the editor stand-in renders.
  await click([...host!.querySelectorAll('.segmented button')].find((b) => b.textContent?.includes('Edit')))
  await click(host!.querySelector('.editor .type'))
  expect(host!.querySelector('.save-state')!.textContent).toContain('Unsaved')
}

describe('App', () => {
  it('guards a dirty note before renaming, then re-opens it at the new path', async () => {
    await openDirtyNote()
    // A note renames from its row with F2.
    await act(async () => {
      host!.querySelector('.note-item')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }))
    })
    const input = host!.querySelector<HTMLInputElement>('.note-item input')!
    await type(input, 'b')
    await act(async () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))

    // The unsaved-edit dialog comes first: nothing renamed yet.
    expect(document.querySelector('.dialog')!.textContent).toContain('unsaved changes')
    expect(api.renameEntry).not.toHaveBeenCalled()

    await click(dialogButton('Discard'))
    expect(api.renameEntry).toHaveBeenCalledWith('a.md', 'b')
    expect(api.readNote).toHaveBeenCalledWith('b.md')
    expect(crumbs()).toContain('b')
  })

  it('saves the draft before moving the note it belongs to', async () => {
    await openDirtyNote()
    // Drag the note row onto the folder row (HTML5 drag, as in the rail).
    await act(async () => {
      host!.querySelector('.note-row')!.dispatchEvent(new Event('dragstart', { bubbles: true }))
    })
    await act(async () => {
      host!.querySelector('.folder-item[title="sub"]')!.dispatchEvent(new Event('drop', { bubbles: true, cancelable: true }))
    })
    expect(document.querySelector('.dialog')!.textContent).toContain('unsaved changes')
    api.listNotes.mockResolvedValue([dir('sub'), file('sub/a.md')])
    await click(dialogButton('Save'))

    expect(api.writeNote).toHaveBeenCalledWith('a.md', 'changed', expect.objectContaining({ text: 'orig of a.md' }))
    expect(api.moveEntry).toHaveBeenCalledWith('a.md', 'sub')
    expect(crumbs()).toContain('sub')
  })

  it('clears the editor after a delete of the open note', async () => {
    await openDirtyNote()
    await click(host!.querySelector('button[aria-label="Delete a.md"]'))
    // The row asked first; the unsaved-edit guard is the only dialog left.
    await click(host!.querySelector('.note-row button.confirm-yes'))
    expect(document.querySelector('.dialog')!.textContent).toContain('unsaved changes')
    api.listNotes.mockResolvedValue([dir('sub')])
    await click(dialogButton('Discard'))

    expect(api.deleteEntry).toHaveBeenCalledWith('a.md')
    expect(crumbs()).toContain('Pick a note')
    // The rail no longer shows the deleted note.
    expect(host!.querySelector('.note-item')).toBeNull()
  })

  it('clears the editor when the renamed note cannot be re-opened, so Ctrl+S cannot recreate the old file', async () => {
    await mount()
    await click(host!.querySelector('.welcome .btn.primary'))
    await click(host!.querySelector('.note-item'))
    api.readNote.mockRejectedValueOnce(new Error('cannot read the renamed file'))
    api.listNotes.mockResolvedValue([file('b.md'), dir('sub')])

    await act(async () => {
      host!.querySelector('.note-item')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true }))
    })
    const input = host!.querySelector<HTMLInputElement>('.note-item input')!
    await type(input, 'b')
    await act(async () => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))

    expect(api.renameEntry).toHaveBeenCalledWith('a.md', 'b')
    expect(crumbs()).toContain('Pick a note')
    expect(host!.querySelector('.error-bar')!.textContent).toContain('cannot read the renamed file')

    // A later save must not write the old path back into existence.
    api.writeNote.mockClear()
    await act(async () => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true }))
      for (let i = 0; i < 10; i++) await Promise.resolve()
    })
    expect(api.writeNote).not.toHaveBeenCalled()
  })

  it('reports the dropped items it ignored when several are dropped at once', async () => {
    await mount()
    await click(host!.querySelector('.welcome .btn.primary'))
    await dropFiles([new File([], 'one'), new File([], 'two'), new File([], 'three')])
    // Only the first item is even offered; the rest are reported, not lost.
    expect(document.querySelector('.dialog')!.textContent).toContain('"one"')
    await click(dialogButton('Cancel'))
    expect(api.createNote).not.toHaveBeenCalled()
    // Nothing was opened (the import was cancelled), so nothing claims it was.
    expect(host!.querySelector('.error-bar')).toBeNull()
  })

  it('adds a dropped note file as a new note only after an explicit confirm', async () => {
    await mount()
    await click(host!.querySelector('.welcome .btn.primary'))
    api.createNote.mockResolvedValue('new.md')
    api.listNotes.mockResolvedValue([file('a.md'), file('new.md'), dir('sub')])
    // What reading the just-created (empty) note back gives: a real mtime.
    const readNoteResult = { text: '', line_ending: 'LF' as const, has_bom: false, mtime_ms: 1_735_000_000_123 }
    api.readNote.mockResolvedValue(readNoteResult)
    await dropFiles([new File(['hello'], 'new.md', { type: 'text/markdown' })])
    expect(document.querySelector('.dialog')!.textContent).toContain('Add it as a new note')
    expect(api.createNote).not.toHaveBeenCalled()

    await click(dialogButton('Add as a new note'))
    // The dropped name is taken in the vault: the new note gets the next free one.
    expect(api.createNote).toHaveBeenCalledWith('new (2).md', '')
    // The just-created file is read back first, and the write carries what the
    // read found: write_note refuses a mismatched mtime as a conflict, and a
    // fresh file's mtime is never the 0 a fabricated NoteFile would carry.
    // (readNote runs again afterwards for openNote, so only the calls before
    // the write are compared.)
    const writeOrder = api.writeNote.mock.invocationCallOrder.at(-1)!
    expect(api.readNote.mock.invocationCallOrder.some((o, i) =>
      o < writeOrder && api.readNote.mock.calls[i][0] === 'new.md')).toBe(true)
    expect(api.writeNote).toHaveBeenCalledWith('new.md', 'hello',
      expect.objectContaining({ mtime_ms: readNoteResult.mtime_ms }))
  })
})
