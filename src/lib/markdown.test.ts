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

  it('strips a data: link but keeps a data: image', () => {
    expect(render('[x](data:text/html,<b>hi</b>)')).not.toContain('data:')
    expect(render('![x](data:image/png;base64,AAAA)')).toContain('data:image/png')
  })

  it('strips an asset: link but keeps an asset: image', () => {
    expect(render('[x](asset://localhost/D:/vault/a)')).not.toContain('asset:')
    // Image srcs are rewritten to asset URLs, so the rendered image is the proof.
    expect(render('![a](pic.png)')).toContain('asset://localhost/')
  })

  it('decodes a percent-encoded image path exactly once', () => {
    const html = render('![a](my%20pic.png)')
    expect(decodeURIComponent(html)).toContain('D:/vault/notes/my pic.png')
    expect(html).not.toContain('%2520')
  })

  it('handles a literal space in an angle-bracket destination', () => {
    const html = render('![a](<img/pic 1.png>)')
    expect(decodeURIComponent(html)).toContain('D:/vault/notes/img/pic 1.png')
    expect(html).not.toContain('%2520')
  })

  it('handles a non-ASCII image name', () => {
    const html = render('![a](café.png)')
    expect(decodeURIComponent(html)).toContain('D:/vault/notes/café.png')
  })

  it('keeps a malformed escape as-is instead of dropping the segment', () => {
    const html = render('![a](bad%zz.png)')
    expect(decodeURIComponent(html)).toContain('D:/vault/notes/bad%zz.png')
  })

  it('does not decode the vault path itself', () => {
    const html = renderMarkdown('![a](pic.png)', 'D:/vault/a%20b', 'D:/vault/a%20b')
    expect(decodeURIComponent(html)).toContain('D:/vault/a%20b/pic.png')
  })
})
