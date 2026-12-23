import { describe, it, expect } from 'vitest'
import { buildTree, isInside, movedPath, renamedPath } from './tree'

const e = (path: string, kind: 'file' | 'dir') => ({ path, name: path.split('/').pop()!, kind })

describe('buildTree', () => {
  it('nests files under their folders, folders first, natural order', () => {
    const tree = buildTree([e('b.md', 'file'), e('a', 'dir'), e('a/z.md', 'file'), e('a/10.md', 'file'), e('a/2.md', 'file')])
    expect(tree.children.map((c) => c.name)).toEqual(['a', 'b.md'])
    expect(tree.children[0].children.map((c) => c.name)).toEqual(['2.md', '10.md', 'z.md'])
  })
  it('keeps an empty folder', () => {
    expect(buildTree([e('empty', 'dir')]).children[0].children).toEqual([])
  })
})

describe('isInside', () => {
  it('is true for the entry itself and everything under it', () => {
    expect(isInside('a', 'a')).toBe(true)
    expect(isInside('a/x.md', 'a')).toBe(true)
    expect(isInside('a/b/c.md', 'a')).toBe(true)
  })
  it('is false for siblings and a shared prefix that is not a folder boundary', () => {
    expect(isInside('b/x.md', 'a')).toBe(false)
    expect(isInside('ab/x.md', 'a')).toBe(false)
    expect(isInside('a.md', 'a')).toBe(false)
  })
})

describe('renamedPath', () => {
  it('maps the renamed entry itself to its new path', () => {
    expect(renamedPath('a/x.md', 'a/x.md', 'a/y.md')).toBe('a/y.md')
  })
  it('maps a note inside a renamed folder under the new folder path', () => {
    expect(renamedPath('a/sub/x.md', 'a', 'b')).toBe('b/sub/x.md')
  })
  it('leaves an unrelated note alone', () => {
    expect(renamedPath('other/x.md', 'a', 'b')).toBe('other/x.md')
  })
  it('does not treat a path sharing a prefix as inside the renamed folder', () => {
    expect(renamedPath('ab/x.md', 'a', 'c')).toBe('ab/x.md')
  })
})

describe('movedPath', () => {
  it('maps the moved entry itself to its new path', () => {
    expect(movedPath('a.md', 'a.md', 'sub/a.md')).toBe('sub/a.md')
  })
  it('maps a note inside a moved folder under the new folder path', () => {
    expect(movedPath('a/x.md', 'a', 'b/a')).toBe('b/a/x.md')
  })
  it('leaves an unrelated note alone', () => {
    expect(movedPath('other/x.md', 'a', 'b/a')).toBe('other/x.md')
  })
  it('does not treat a path sharing a prefix as inside the moved folder', () => {
    expect(movedPath('ab/x.md', 'a', 'b/a')).toBe('ab/x.md')
  })
})
