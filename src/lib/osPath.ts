// Paths dropped from the OS are absolute and use the platform's own separator
// (backslashes on Windows). The app speaks forward-slash, vault-relative
// paths, so a dropped path is normalized once here and then split into the
// folder (which becomes the vault) and the note inside it.

export function normalizePath(p: string): string {
  return p.replace(/\\/g, '/')
}

// A .md path is a note; anything else dropped is treated as a folder (the
// backend rejects it plainly if it is not a directory).
export function isNotePath(p: string): boolean {
  return /\.md$/i.test(normalizePath(p))
}

// The folder holding `p`, normalized and without a trailing separator (except
// at a filesystem root, which keeps it: 'C:/', '/').
export function parentPath(p: string): string {
  const n = normalizePath(p)
  const i = n.lastIndexOf('/')
  if (i < 0) return n
  const parent = n.slice(0, i)
  if (parent === '') return '/'
  return /^[A-Za-z]:$/.test(parent) ? `${parent}/` : parent
}

// The last segment of `p`: once its folder is the vault, this is the note's
// vault-relative path.
export function baseName(p: string): string {
  const n = normalizePath(p)
  return n.slice(n.lastIndexOf('/') + 1)
}

// The path of `p` relative to `root` ('' when they are the same folder), or
// null when `p` is not `root` or under it. Case-insensitive (Windows and macOS
// filesystems are), trailing separators ignored, and a shared prefix that is
// not a folder boundary ('a' vs 'ab') does not count as inside. The returned
// path keeps the original case of `p`.
export function relativeTo(p: string, root: string): string | null {
  const norm = (s: string) => normalizePath(s).replace(/\/+$/, '')
  const r = norm(root)
  const n = norm(p)
  if (n.toLowerCase() === r.toLowerCase()) return ''
  if (!n.toLowerCase().startsWith(r.toLowerCase() + '/')) return null
  return n.slice(r.length + 1)
}
