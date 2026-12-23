import { describe, it, expect } from 'vitest'
import { buildTree } from './tree'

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
