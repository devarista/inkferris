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
  onOpen: () => {}, onCreate: () => {}, onCreateFolder: () => {}, onRename: () => {}, onOpenVault: () => {},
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
})
