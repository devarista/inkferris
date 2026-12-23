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

afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
  root = undefined
  host = undefined
})

const base = { current: null, vault: 'D:/vault', onOpen: () => {}, onCreate: () => {}, onOpenVault: () => {} }

describe('NoteList', () => {
  it('renders only file entries, not folders', () => {
    mount(
      <NoteList
        {...base}
        notes={[
          { path: 'sub', name: 'sub', kind: 'dir' },
          { path: 'sub/a.md', name: 'a.md', kind: 'file' },          { path: 'b.md', name: 'b.md', kind: 'file' },
        ]}
      />,
    )
    const titles = [...host!.querySelectorAll('.note-item .title span:first-child')].map((n) => n.textContent)
    expect(titles).toEqual(['a', 'b'])
    expect(host!.querySelector('.rail-foot')!.textContent).toContain('2 notes')
  })
})
