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

// Whether two paths name the same location, ignoring case (Windows and macOS
// filesystems are case-insensitive) and a trailing separator.
export function samePath(a: string, b: string): boolean {
  const trim = (p: string) => {
    const n = normalizePath(p)
    return (n.length > 1 ? n.replace(/\/+$/, '') : n).toLowerCase()
  }
  return trim(a) === trim(b)
}
