// Turn a link href into a vault-relative note path, or null when it is not one.
// The path resolves like an image: against the note's directory, or the vault
// root for /-prefixed links, and `..` never climbs above the vault.
export function notePath(href: string, noteDir: string, vaultRoot: string): string | null {
  const raw = href.replace(/[?#].*$/, '')
  if (!raw || /^[a-z][a-z0-9+.-]*:/i.test(raw)) return null // has a scheme
  let target: string
  try {
    target = decodeURIComponent(raw)
  } catch {
    target = raw
  }
  if (!/\.md$/i.test(target)) return null
  const base = (target.startsWith('/') ? vaultRoot : noteDir).replace(/\\/g, '/')
  const floor = vaultRoot.replace(/\\/g, '/').split('/').filter((s) => s !== '' && s !== '.').length
  const out: string[] = []
  for (const p of base.split('/').concat(target.replace(/^\//, '').split('/'))) {
    if (p === '..') {
      if (out.length > floor) out.pop()
    } else if (p !== '.' && p !== '') out.push(p)
  }
  return out.slice(floor).join('/')
}
