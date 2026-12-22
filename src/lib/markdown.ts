import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { convertFileSrc } from '@tauri-apps/api/core'

marked.use({ gfm: true })

// Resolve a relative image path against the note's directory (or the
// vault root when it starts with "/") and turn it into an asset URL.
function resolveImage(src: string, noteDir: string, vaultRoot: string): string {
  if (/^(https?:|data:|asset:)/.test(src)) return src
  const base = src.startsWith('/') ? vaultRoot : noteDir
  const parts = (base.replace(/\\/g, '/') + '/' + src.replace(/^\//, '')).split('/')
  const out: string[] = []
  for (const p of parts) {
    if (p === '..') out.pop()
    else if (p !== '.' && p !== '') out.push(p)
  }
  const abs = out.join('/')
  return convertFileSrc(abs)
}

export function renderMarkdown(source: string, noteDir: string, vaultRoot: string): string {
  const html = marked.parse(source, { async: false }) as string
  const doc = new DOMParser().parseFromString(html, 'text/html')
  for (const img of doc.querySelectorAll('img')) {
    const src = img.getAttribute('src')
    if (src) img.setAttribute('src', resolveImage(src, noteDir, vaultRoot))
  }
  const clean = DOMPurify.sanitize(doc.body.innerHTML, { USE_PROFILES: { html: true } })
  return clean
}
