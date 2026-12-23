import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { convertFileSrc } from '@tauri-apps/api/core'

marked.use({ gfm: true })

// The allowlist in renderMarkdown lets asset: and data: through for every URI
// attribute, but only images may keep them: a link (or a form) must never point
// the webview at the asset protocol or at a data: document. DOMPurify's html
// profile only allows HTML, so href/src plus the form targets are the whole set.
const URI_ATTRS = ['href', 'src', 'action', 'formaction', 'poster', 'background']
DOMPurify.addHook('afterSanitizeAttributes', (node) => {
  if (node.nodeName === 'IMG') return
  for (const attr of URI_ATTRS) {
    const value = node.getAttribute(attr)
    if (value && /^\s*(?:asset|data):/i.test(value)) node.removeAttribute(attr)
  }
})

// marked percent-encodes destinations, so a markdown path like `my pic.png`
// arrives as `my%20pic.png`. Decode each segment back to a real file name;
// convertFileSrc encodes once at the end, so leaving it encoded would double it
// (`%2520`). A malformed escape is kept as-is rather than losing the segment.
function decodeSegment(seg: string): string {
  try {
    return decodeURIComponent(seg)
  } catch {
    return seg
  }
}

// Resolve a relative image path against the note's directory (or the
// vault root when it starts with "/") and turn it into an asset URL.
function resolveImage(src: string, noteDir: string, vaultRoot: string): string {
  if (/^(https?:|data:|asset:)/.test(src)) return src
  const base = (src.startsWith('/') ? vaultRoot : noteDir).replace(/\\/g, '/')
  // Only the markdown-sourced segments are decoded: the base is a real
  // filesystem path, where a directory named `a%20b` really is `a%20b`.
  const parts = base.split('/').concat(src.replace(/^\//, '').split('/').map(decodeSegment))
  // `..` may never climb above the vault root, so a note cannot point the
  // asset protocol at files outside the vault.
  const floor = vaultRoot.replace(/\\/g, '/').split('/').filter((s) => s !== '' && s !== '.').length
  const out: string[] = []
  for (const p of parts) {
    if (p === '..') {
      if (out.length > floor) out.pop()
    } else if (p !== '.' && p !== '') out.push(p)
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
  // Explicit URI allowlist: asset: must survive (local images), javascript:
  // and friends must not (DOMPurify's default regex would strip asset:). The
  // afterSanitizeAttributes hook above narrows asset:/data: to img src.
  const clean = DOMPurify.sanitize(doc.body.innerHTML, {
    USE_PROFILES: { html: true },
    ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|asset|data):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i,
  })
  return clean
}
