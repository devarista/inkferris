import { describe, it, expect } from 'vitest'
import { notePath } from './links'

const path = (href: string) => notePath(href, 'D:/vault/notes', 'D:/vault')

describe('notePath', () => {
  it('resolves a sibling note against the note directory', () => {
    expect(path('other.md')).toBe('notes/other.md')
  })

  it('resolves a root-relative note against the vault root', () => {
    expect(path('/sub/a.md')).toBe('sub/a.md')
  })

  it('resolves parent segments', () => {
    expect(path('../b.md')).toBe('b.md')
  })

  it('clamps parent segments at the vault root', () => {
    expect(path('../../../../escape.md')).toBe('escape.md')
  })

  it('drops the fragment and query', () => {
    expect(path('other.md#section')).toBe('notes/other.md')
    expect(path('other.md?x=1')).toBe('notes/other.md')
  })

  it('decodes a percent-encoded name', () => {
    expect(path('my%20note.md')).toBe('notes/my note.md')
  })

  it('rejects anything with a scheme', () => {
    expect(path('https://example.com/a.md')).toBeNull()
    expect(path('javascript:alert(1)')).toBeNull()
    expect(path('data:text/html,hi')).toBeNull()
    expect(path('asset://localhost/a.md')).toBeNull()
  })

  it('rejects non-markdown targets', () => {
    expect(path('pic.png')).toBeNull()
    expect(path('')).toBeNull()
  })
})
