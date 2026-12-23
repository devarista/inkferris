import { describe, it, expect, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

import Editor from './Editor.tsx'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let root: Root | undefined
let host: HTMLElement | undefined

type Props = { value: string; loadKey: number; onChange: (t: string) => void }

function mount(props: Props) {
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root!.render(<Editor {...props} />))
}

function rerender(props: Props) {
  act(() => root!.render(<Editor {...props} />))
}

const text = () => host!.querySelector('.cm-content')?.textContent

afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
  root = undefined
  host = undefined
})

describe('Editor', () => {
  it('shows the initial document', () => {
    mount({ value: 'first', loadKey: 0, onChange: () => {} })
    expect(text()).toBe('first')
  })

  it('does not apply a save echo, even when it differs from the text', () => {
    mount({ value: 'first', loadKey: 0, onChange: () => {} })
    // The save resolved with a snapshot taken before newer typing: the parent
    // now passes an older text with no loadKey change. It must not be shown.
    rerender({ value: 'first-saved', loadKey: 0, onChange: () => {} })
    expect(text()).toBe('first')
  })

  it('applies the document on an explicit load', () => {
    mount({ value: 'first', loadKey: 0, onChange: () => {} })
    rerender({ value: 'from-disk', loadKey: 1, onChange: () => {} })
    expect(text()).toBe('from-disk')
  })
})
