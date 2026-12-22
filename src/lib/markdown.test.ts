import { describe, it, expect, vi } from 'vitest'

vi.mock('@tauri-apps/api/core', () => ({
  convertFileSrc: (p: string) => `asset://localhost/${encodeURIComponent(p)}`,
}))

import { renderMarkdown } from './markdown'

const render = (md: string) => renderMarkdown(md, 'D:/vault/notes', 'D:/vault')

describe('renderMarkdown', () => {
  it('renders GFM tables', () => {
    expect(render('| a | b |\n|---|---|\n| 1 | 2 |')).toContain('<table>')
  })

  it('renders task lists', () => {
    expect(render('- [x] done')).toContain('checkbox')
  })

  it('strips script tags', () => {
    const html = render('<script>alert(1)</script>hi')
    expect(html).not.toContain('<script')
    expect(html).toContain('hi')
  })

  it('strips event handler attributes', () => {
    expect(render('<img src="x" onerror="alert(1)">')).not.toContain('onerror')
  })

  it('strips javascript: links', () => {
    expect(render('[click](javascript:alert(1))')).not.toContain('javascript:')
  })

  it('rewrites relative image paths against the note directory', () => {
    const html = render('![a](img/pic.png)')
    expect(decodeURIComponent(html)).toContain('D:/vault/notes/img/pic.png')
  })

  it('rewrites root-relative image paths against the vault root', () => {
    const html = render('![a](/assets/pic.png)')
    expect(decodeURIComponent(html)).toContain('D:/vault/assets/pic.png')
  })

  it('resolves parent segments against the note directory', () => {
    const html = renderMarkdown('![a](../assets/pic.png)', 'D:/vault/notes/sub', 'D:/vault')
    expect(decodeURIComponent(html)).toContain('D:/vault/notes/assets/pic.png')
  })

  it('clamps parent segments at the vault root', () => {
    const html = render('![a](../../../../etc/passwd.png)')
    expect(decodeURIComponent(html)).toContain('D:/vault/etc/passwd.png')
    expect(decodeURIComponent(html)).not.toContain('D:/etc/passwd.png')
  })
})
