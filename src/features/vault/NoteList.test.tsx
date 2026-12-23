import { describe, it, expect, afterEach } from 'vitest'
import { act, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import NoteList from './NoteList.tsx'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let root: Root | undefined
let host: HTMLElement | undefined

function mount(ui: ReactElement) {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root!.render(ui))
}

// React tracks input value on the DOM node, so a plain `input.value = ...`
// is ignored: go through the prototype setter, then fire the input event.
function type(input: HTMLInputElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  act(() => {
    setter.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

function submit(form: HTMLFormElement) {
  act(() => {
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }))
  })
}

afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
  root = undefined
  host = undefined
})

const base = {
  current: null, vault: 'D:/vault',
  onOpen: () => {}, onCreate: () => {}, onCreateFolder: () => {}, onRename: () => {},
  onMove: () => {}, onDelete: () => {}, onOpenVault: () => {},
}

// Drag events are dispatched as plain bubbling events: React maps them by
// type, and the handlers must cope with a missing dataTransfer (jsdom has no
// DragEvent), which is exactly what an untrusted environment gives them.
function drag(target: Element, type: 'dragstart' | 'dragover' | 'drop' | 'dragend') {
  act(() => target.dispatchEvent(new Event(type, { bubbles: true, cancelable: true })))
}

function rerender(ui: ReactElement) {
  act(() => root!.render(ui))
}

describe('NoteList', () => {
  it('renders files as notes and folders as folder rows', () => {
    mount(
      <NoteList
        {...base}
        notes={[
          { path: 'sub', name: 'sub', kind: 'dir' },
          { path: 'sub/a.md', name: 'a.md', kind: 'file' },
          { path: 'b.md', name: 'b.md', kind: 'file' },
        ]}
      />,
    )
    const titles = [...host!.querySelectorAll('.note-item .title span:first-child')].map((n) => n.textContent)
    expect(titles).toEqual(['a', 'b'])
    const folders = [...host!.querySelectorAll('.folder-item .name')].map((n) => n.textContent)
    expect(folders).toEqual(['sub'])
    expect(host!.querySelector('.rail-foot')!.textContent).toContain('2 notes')
  })

  it('creates a folder from the rail action row', () => {
    const calls: string[] = []
    mount(<NoteList {...base} notes={[]} onCreateFolder={(p) => calls.push(p)} />)
    act(() => host!.querySelector<HTMLButtonElement>('button[aria-label="New folder"]')!.click())
    const input = host!.querySelector<HTMLInputElement>('input[placeholder="folder name"]')
    expect(input).toBeTruthy()
    type(input!, 'sub/deep')
    submit(input!.form!)
    expect(calls).toEqual(['sub/deep'])
    expect(host!.querySelector('input[placeholder="folder name"]')).toBeNull()
  })

  it('creates a note inside a folder from its row action', () => {
    const calls: [string, string][] = []
    mount(
      <NoteList
        {...base}
        notes={[{ path: 'sub/deep', name: 'deep', kind: 'dir' }]}
        onCreate={(name, parent) => calls.push([name, parent])}
      />,
    )
    act(() => host!.querySelector<HTMLButtonElement>('button[aria-label="New note in sub/deep"]')!.click())
    const input = host!.querySelector<HTMLInputElement>('input[placeholder="note name"]')
    expect(input).toBeTruthy()
    type(input!, 'hello')
    submit(input!.form!)
    expect(calls).toEqual([['hello', 'sub/deep']])
  })

  it('does not claim nothing matches when only folders exist', () => {
    mount(<NoteList {...base} notes={[{ path: 'sub', name: 'sub', kind: 'dir' }]} />)
    expect(host!.querySelector('.rail-empty')).toBeNull()
  })

  it('nests notes under their folder and shows an empty folder as such', () => {
    mount(
      <NoteList
        {...base}
        notes={[
          { path: 'sub', name: 'sub', kind: 'dir' },
          { path: 'sub/a.md', name: 'a.md', kind: 'file' },
          { path: 'empty', name: 'empty', kind: 'dir' },
        ]}
      />,
    )
    const folders = [...host!.querySelectorAll('.folder-item')]
    expect(folders.map((f) => f.getAttribute('title'))).toEqual(['empty', 'sub'])
    // The note is a child of `sub`, not a sibling of the folders.
    const sub = host!.querySelector('.folder-item[title="sub"]')!.closest('li')!
    expect(sub.querySelector('.note-item .title')!.textContent).toBe('a')
    expect(host!.querySelector('.folder-item[title="empty"]')!.closest('li')!.querySelector('.folder-empty')!.textContent)
      .toBe('No notes here yet')
  })

  it('folds a folder with its chevron and opens it again', () => {
    mount(
      <NoteList
        {...base}
        notes={[
          { path: 'sub', name: 'sub', kind: 'dir' },
          { path: 'sub/a.md', name: 'a.md', kind: 'file' },
        ]}
      />,
    )
    const chevron = host!.querySelector<HTMLButtonElement>('.folder-item[title="sub"] .chevron')!
    expect(chevron.getAttribute('aria-expanded')).toBe('true')
    act(() => chevron.click())
    expect(chevron.getAttribute('aria-expanded')).toBe('false')
    expect(host!.querySelector('.note-item')).toBeNull()
    act(() => chevron.click())
    expect(host!.querySelector('.note-item .title')!.textContent).toBe('a')
  })

  it('forces folders open while filtering, and filters notes by path', () => {
    mount(
      <NoteList
        {...base}
        notes={[
          { path: 'sub', name: 'sub', kind: 'dir' },
          { path: 'sub/a.md', name: 'a.md', kind: 'file' },
          { path: 'sub/b.md', name: 'b.md', kind: 'file' },
          { path: 'other', name: 'other', kind: 'dir' },
          { path: 'other/c.md', name: 'c.md', kind: 'file' },
        ]}
      />,
    )
    // Fold `sub` first: the filter must still reach inside it.
    act(() => host!.querySelector<HTMLButtonElement>('.folder-item[title="sub"] .chevron')!.click())
    const filter = host!.querySelector<HTMLInputElement>('input[aria-label="Filter notes"]')!
    type(filter, 'a.md')
    expect([...host!.querySelectorAll('.note-item .title')].map((n) => n.textContent)).toEqual(['a'])
    expect(host!.querySelector('.folder-item[title="other"]')).toBeNull()
    type(filter, 'zzz')
    expect(host!.querySelector('.rail-empty')!.textContent).toContain('Nothing matches')
    expect(host!.querySelector('.folder-item')).toBeNull()
  })

  it('renames a note from its row: double-click pre-fills the name without .md, Enter commits', () => {
    const calls: [string, string][] = []
    mount(
      <NoteList
        {...base}
        notes={[{ path: 'sub/a.md', name: 'a.md', kind: 'file' }]}
        onRename={(p, n) => calls.push([p, n])}
      />,
    )
    const row = host!.querySelector<HTMLButtonElement>('.note-item')!
    act(() => row.dispatchEvent(new MouseEvent('dblclick', { bubbles: true })))
    const input = host!.querySelector<HTMLInputElement>('.note-item input')!
    expect(input.value).toBe('a')
    type(input, 'b')
    act(() => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
    expect(calls).toEqual([['sub/a.md', 'b']])
    expect(host!.querySelector('.note-item input')).toBeNull()
  })

  it('renames a folder from its row action, pre-filled with the last segment', () => {
    const calls: [string, string][] = []
    mount(
      <NoteList
        {...base}
        notes={[{ path: 'sub/deep', name: 'deep', kind: 'dir' }]}
        onRename={(p, n) => calls.push([p, n])}
      />,
    )
    act(() => host!.querySelector<HTMLButtonElement>('button[aria-label="Rename sub/deep"]')!.click())
    const input = host!.querySelector<HTMLInputElement>('.folder-item input')!
    expect(input.value).toBe('deep')
    type(input, 'shallow')
    act(() => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })))
    expect(calls).toEqual([['sub/deep', 'shallow']])
  })

  it('opens the rename input with F2 and cancels with Escape', () => {
    const calls: [string, string][] = []
    mount(
      <NoteList
        {...base}
        notes={[{ path: 'a.md', name: 'a.md', kind: 'file' }]}
        onRename={(p, n) => calls.push([p, n])}
      />,
    )
    const row = host!.querySelector<HTMLButtonElement>('.note-item')!
    act(() => row.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true })))
    const input = host!.querySelector<HTMLInputElement>('.note-item input')!
    type(input, 'b')
    act(() => input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })))
    expect(calls).toEqual([])
    expect(host!.querySelector('.note-item input')).toBeNull()
  })

  it('moves a dragged note onto a folder row', () => {
    const calls: [string, string][] = []
    mount(
      <NoteList
        {...base}
        notes={[
          { path: 'sub', name: 'sub', kind: 'dir' },
          { path: 'a.md', name: 'a.md', kind: 'file' },
        ]}
        onMove={(p, to) => calls.push([p, to])}
      />,
    )
    const row = host!.querySelector<HTMLElement>('.note-row')!
    expect(row.draggable).toBe(true)
    drag(row, 'dragstart')
    drag(host!.querySelector<HTMLElement>('.folder-item')!, 'drop')
    expect(calls).toEqual([['a.md', 'sub']])
  })

  it('moves a dragged folder onto the root zone', () => {
    const calls: [string, string][] = []
    mount(
      <NoteList
        {...base}
        notes={[{ path: 'sub/deep', name: 'deep', kind: 'dir' }]}
        onMove={(p, to) => calls.push([p, to])}
      />,
    )
    // The nested row: `sub` is already at the root, so a drop there is a no-op.
    drag(host!.querySelector<HTMLElement>('.folder-item[title="sub/deep"]')!, 'dragstart')
    drag(host!.querySelector<HTMLElement>('.note-list')!, 'drop')
    expect(calls).toEqual([['sub/deep', '']])
  })

  it('renders deeply nested folders and notes at every level', () => {
    mount(
      <NoteList
        {...base}
        notes={[
          { path: 'a', name: 'a', kind: 'dir' },
          { path: 'a/b', name: 'b', kind: 'dir' },
          { path: 'a/b/c', name: 'c', kind: 'dir' },
          { path: 'a/b/c/deep.md', name: 'deep.md', kind: 'file' },
        ]}
      />,
    )
    // Each folder nests inside the previous one's children list.
    const c = host!.querySelector('.folder-item[title="a/b/c"]')!
    expect(c.closest('ul.folder-children')!.closest('li')!.querySelector('.folder-item')!.getAttribute('title')).toBe('a/b')
    expect(c.closest('li')!.querySelector('.note-item .title')!.textContent).toBe('deep')
    // The deepest folder holds the note, not the root list.
    expect(host!.querySelector('.tree > li > .folder-item')!.getAttribute('title')).toBe('a')
  })

  it('does not accept a drop of a folder into its own descendant', () => {
    const calls: [string, string][] = []
    mount(
      <NoteList
        {...base}
        notes={[
          { path: 'a', name: 'a', kind: 'dir' },
          { path: 'a/b', name: 'b', kind: 'dir' },
        ]}
        onMove={(p, to) => calls.push([p, to])}
      />,
    )
    drag(host!.querySelector<HTMLElement>('.folder-item[title="a"]')!, 'dragstart')
    drag(host!.querySelector<HTMLElement>('.folder-item[title="a/b"]')!, 'drop')
    expect(calls).toEqual([])
  })

  it('does not treat a drop on a folder’s children area as a root drop', () => {
    const calls: [string, string][] = []
    mount(
      <NoteList
        {...base}
        notes={[
          { path: 'sub', name: 'sub', kind: 'dir' },
          { path: 'sub/inner', name: 'inner', kind: 'dir' },
          { path: 'x', name: 'x', kind: 'dir' },
        ]}
        onMove={(p, to) => calls.push([p, to])}
      />,
    )
    drag(host!.querySelector<HTMLElement>('.folder-item[title="x"]')!, 'dragstart')
    // The event target is the nested children list, not the nav itself.
    drag(host!.querySelector('.folder-item[title="sub"]')!.closest('li')!.querySelector('ul.folder-children')!, 'drop')
    expect(calls).toEqual([])
  })

  it('disables the chevron while a filter forces folders open', () => {
    mount(
      <NoteList
        {...base}
        notes={[
          { path: 'sub', name: 'sub', kind: 'dir' },
          { path: 'sub/a.md', name: 'a.md', kind: 'file' },
        ]}
      />,
    )
    const chevron = () => host!.querySelector<HTMLButtonElement>('.folder-item[title="sub"] .chevron')!
    expect(chevron().disabled).toBe(false)
    type(host!.querySelector<HTMLInputElement>('input[aria-label="Filter notes"]')!, 'a.md')
    expect(chevron().disabled).toBe(true)
    expect(chevron().title).toBe('Clear the filter to fold folders')
  })

  it('resets the folded folders when the vault changes', () => {
    const notes = [
      { path: 'sub', name: 'sub', kind: 'dir' as const },
      { path: 'sub/a.md', name: 'a.md', kind: 'file' as const },
    ]
    mount(<NoteList {...base} notes={notes} />)
    act(() => host!.querySelector<HTMLButtonElement>('.folder-item[title="sub"] .chevron')!.click())
    expect(host!.querySelector('.note-item')).toBeNull()
    // The same folder path in another vault is a different folder: open again.
    rerender(<NoteList {...base} vault="D:/other" notes={notes} />)
    expect(host!.querySelector('.note-item .title')!.textContent).toBe('a')
  })

  it('keeps a folder folded after it is renamed', async () => {
    const notes = [
      { path: 'sub', name: 'sub', kind: 'dir' as const },
      { path: 'sub/a.md', name: 'a.md', kind: 'file' as const },
    ]
    mount(<NoteList {...base} notes={notes} />)
    act(() => host!.querySelector<HTMLButtonElement>('.folder-item[title="sub"] .chevron')!.click())
    act(() => host!.querySelector<HTMLButtonElement>('button[aria-label="Rename sub"]')!.click())
    const input = host!.querySelector<HTMLInputElement>('.folder-item input')!
    type(input, 'renamed')
    // The fold state follows once the parent's rename settled (a promise),
    // so flush the microtask before the parent re-renders with the new tree.
    await act(async () => {
      input.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    })
    // The parent applies the rename: the tree lists the new path, folded.
    rerender(
      <NoteList
        {...base}
        notes={[
          { path: 'renamed', name: 'renamed', kind: 'dir' },
          { path: 'renamed/a.md', name: 'a.md', kind: 'file' },
        ]}
        onRename={() => {}}
      />,
    )
    expect(host!.querySelector('.folder-item[title="renamed"]')).toBeTruthy()
    expect(host!.querySelector('.note-item')).toBeNull()
  })

  it('focuses the confirm button when the in-row delete confirmation starts', () => {
    mount(<NoteList {...base} notes={[{ path: 'a.md', name: 'a.md', kind: 'file' }]} />)
    act(() => host!.querySelector<HTMLButtonElement>('button[aria-label="Delete a.md"]')!.click())
    expect(document.activeElement).toBe(host!.querySelector('button.confirm-yes'))
  })

  it('does not accept a drop on the entry being dragged', () => {
    const calls: [string, string][] = []
    mount(
      <NoteList
        {...base}
        notes={[{ path: 'sub', name: 'sub', kind: 'dir' }]}
        onMove={(p, to) => calls.push([p, to])}
      />,
    )
    const folder = host!.querySelector<HTMLElement>('.folder-item')!
    drag(folder, 'dragstart')
    drag(folder, 'drop')
    expect(calls).toEqual([])
  })

  it('does not move when the drop lands on a note row', () => {
    const calls: [string, string][] = []
    mount(
      <NoteList
        {...base}
        notes={[
          { path: 'a.md', name: 'a.md', kind: 'file' },
          { path: 'b.md', name: 'b.md', kind: 'file' },
        ]}
        onMove={(p, to) => calls.push([p, to])}
      />,
    )
    drag(host!.querySelectorAll<HTMLElement>('.note-row')[0], 'dragstart')
    drag(host!.querySelectorAll<HTMLElement>('.note-row')[1], 'drop')
    expect(calls).toEqual([])
  })

  it('deletes a note from its row action, asking in the row first', () => {
    const calls: string[] = []
    mount(
      <NoteList
        {...base}
        notes={[{ path: 'a.md', name: 'a.md', kind: 'file' }]}
        onDelete={(p) => calls.push(p)}
      />,
    )
    act(() => host!.querySelector<HTMLButtonElement>('button[aria-label="Delete a.md"]')!.click())
    expect(calls).toEqual([])
    const yes = host!.querySelector<HTMLButtonElement>('.note-row button.confirm-yes')!
    act(() => yes.click())
    expect(calls).toEqual(['a.md'])
  })

  it('keeps a note row’s delete confirmation visible after the trash click', () => {
    mount(
      <NoteList
        {...base}
        notes={[{ path: 'a.md', name: 'a.md', kind: 'file' }]}
      />,
    )
    act(() => host!.querySelector<HTMLButtonElement>('button[aria-label="Delete a.md"]')!.click())
    // The CSS shows row actions on `.confirming`, so the row must carry it:
    // otherwise the buttons fade out as soon as the pointer leaves the row
    // (and the clicked button unmounts, taking focus with it).
    const row = host!.querySelector('.note-row')!
    expect(row.classList.contains('confirming')).toBe(true)
    expect(row.querySelector('button.confirm-yes')).toBeTruthy()
    act(() => row.querySelector<HTMLButtonElement>('button.confirm-no')!.click())
    expect(host!.querySelector('.note-row')!.classList.contains('confirming')).toBe(false)
  })

  it('deletes a folder from its row action', () => {
    const calls: string[] = []
    mount(
      <NoteList
        {...base}
        notes={[{ path: 'sub', name: 'sub', kind: 'dir' }]}
        onDelete={(p) => calls.push(p)}
      />,
    )
    act(() => host!.querySelector<HTMLButtonElement>('button[aria-label="Delete sub"]')!.click())
    act(() => host!.querySelector<HTMLButtonElement>('.folder-item button.confirm-yes')!.click())
    expect(calls).toEqual(['sub'])
  })
})
