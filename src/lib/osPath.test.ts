import { describe, it, expect } from 'vitest'
import { droppedItems, freeNoteName, manyDroppedMessage, normalizePath } from './osPath'

describe('normalizePath', () => {
  it('turns Windows separators into forward slashes', () => {
    expect(normalizePath('C:\\Users\\me\\vault\\a.md')).toBe('C:/Users/me/vault/a.md')
  })
  it('leaves an already-normalized path alone', () => {
    expect(normalizePath('/home/me/a.md')).toBe('/home/me/a.md')
  })
  it('handles mixed separators', () => {
    expect(normalizePath('C:\\a/b\\c.md')).toBe('C:/a/b/c.md')
  })
})

// jsdom has no DataTransfer: build the two fields droppedItems reads.
function fakeTransfer(items: { entry?: { isDirectory: boolean; name: string } | null; file?: File }[], files: File[] = []) {
  return {
    items: items.map(({ entry = null, file }) => ({
      kind: 'file',
      webkitGetAsEntry: () => entry,
      getAsFile: () => file ?? null,
    })),
    files,
  } as unknown as DataTransfer
}

describe('droppedItems', () => {
  it('tells a dropped folder from a file through the entry API', () => {
    const f = new File(['x'], 'a.md', { type: 'text/markdown' })
    const got = droppedItems(fakeTransfer([
      { entry: { isDirectory: true, name: 'sub' } },
      { entry: { isDirectory: false, name: 'a.md' }, file: f },
    ]))
    expect(got).toEqual([
      { name: 'sub', file: null, isDirectory: true },
      { name: 'a.md', file: f, isDirectory: false },
    ])
  })
  it('falls back to plain files when no items are exposed', () => {
    const f = new File(['x'], 'a.md')
    expect(droppedItems(fakeTransfer([], [f]))).toEqual([{ name: 'a.md', file: f, isDirectory: false }])
  })
  it('is empty for a missing transfer', () => {
    expect(droppedItems(null)).toEqual([])
  })
})

describe('freeNoteName', () => {
  it('keeps a name that is not taken', () => {
    expect(freeNoteName('a.md', ['b.md', 'sub'])).toBe('a.md')
  })
  it('numbers a collision before the extension, case-insensitively', () => {
    expect(freeNoteName('a.md', ['A.md'])).toBe('a (2).md')
    expect(freeNoteName('a.md', ['a.md', 'a (2).md'])).toBe('a (3).md')
  })
  it('appends a number to a name with no extension', () => {
    expect(freeNoteName('notes', ['notes'])).toBe('notes (2)')
  })
})

describe('manyDroppedMessage', () => {
  it('names how many items were dropped and that only the first opened', () => {
    expect(manyDroppedMessage(3)).toBe('Opened the first of 3 dropped items; the rest were ignored.')
  })
})
