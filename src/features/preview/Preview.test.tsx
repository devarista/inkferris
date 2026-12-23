import { describe, it, expect, vi, afterEach } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

vi.mock('@tauri-apps/api/core', () => ({
  convertFileSrc: (p: string) => `asset://localhost/${encodeURIComponent(p)}`,
}))

import Preview from './Preview'

// No testing library is installed, so mount with react-dom and query the DOM.
// React only enables act() when this flag is set; there is no test setup file.
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
let root: Root | undefined
let host: HTMLElement | undefined

// Fake timers are installed before mounting so the debounce timer created by
// the mount effect is a fake one.
function mount(props: Parameters<typeof Preview>[0]) {
  vi.useFakeTimers()
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
  act(() => root!.render(<Preview {...props} />))
}

afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
  root = undefined
  host = undefined
  vi.useRealTimers()
})

const SOURCE = [
  '[ext](https://example.com)',
  '[note](other.md)',
  '[up](../sub/b.md#frag)',
  '[img](pic.png)',
  '',
  '![local](pic.png)',
].join('\n\n')

// The preview renders after a 150 ms debounce; run the timers and let the
// render commit before clicking.
async function settled() {
  await act(async () => { vi.advanceTimersByTime(200) })
  vi.useRealTimers()
}

function link(text: string): HTMLAnchorElement {
  const a = [...host!.querySelectorAll('a')].find((x) => x.textContent === text)
  if (!a) throw new Error(`no link ${text}`)
  return a
}

describe('Preview links', () => {
  it('opens internal notes and never navigates', async () => {
    const onOpenNote = vi.fn()
    mount({ source: SOURCE, noteDir: 'D:/vault/notes', vaultRoot: 'D:/vault', onOpenNote })
    await settled()
    const ev = new MouseEvent('click', { bubbles: true, cancelable: true })
    link('note').dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true)
    expect(onOpenNote).toHaveBeenCalledWith('notes/other.md')
    link('up').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    expect(onOpenNote).toHaveBeenLastCalledWith('sub/b.md')
  })

  it('neutralizes external and non-note links', async () => {
    const onOpenNote = vi.fn()
    mount({ source: SOURCE, noteDir: 'D:/vault/notes', vaultRoot: 'D:/vault', onOpenNote })
    await settled()
    for (const text of ['ext', 'img']) {
      const ev = new MouseEvent('click', { bubbles: true, cancelable: true })
      link(text).dispatchEvent(ev)
      expect(ev.defaultPrevented).toBe(true)
    }
    expect(onOpenNote).not.toHaveBeenCalled()
  })

  it('asks to edit when the prose is clicked, but not when text is selected', async () => {
    const onEdit = vi.fn()
    mount({ source: 'plain words', noteDir: 'D:/vault', vaultRoot: 'D:/vault', onEdit })
    await settled()
    const p = host!.querySelector('p')!
    p.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    expect(onEdit).toHaveBeenCalledTimes(1)
    // A selection in progress is not a request to edit.
    const range = document.createRange()
    range.selectNodeContents(p)
    const sel = window.getSelection()!
    sel.removeAllRanges()
    sel.addRange(range)
    p.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    expect(onEdit).toHaveBeenCalledTimes(1)
    sel.removeAllRanges()
  })

  it('does not ask to edit when a link is clicked', async () => {
    const onEdit = vi.fn()
    mount({ source: SOURCE, noteDir: 'D:/vault/notes', vaultRoot: 'D:/vault', onEdit })
    await settled()
    link('ext').dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
    expect(onEdit).not.toHaveBeenCalled()
  })

  it('still intercepts links when no note opener is given', async () => {
    mount({ source: SOURCE, noteDir: 'D:/vault/notes', vaultRoot: 'D:/vault' })
    await settled()
    const ev = new MouseEvent('click', { bubbles: true, cancelable: true })
    link('ext').dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true)
  })
})
