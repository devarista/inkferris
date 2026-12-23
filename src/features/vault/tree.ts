import type { NoteEntry } from '../../lib/api'

export type TreeNode = NoteEntry & { children: TreeNode[] }

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' })

export function buildTree(entries: NoteEntry[]): TreeNode {
  const root: TreeNode = { path: '', name: '', kind: 'dir', children: [] }
  const dirs = new Map<string, TreeNode>([['', root]])
  const dirFor = (path: string): TreeNode => {
    const hit = dirs.get(path)
    if (hit) return hit
    const parent = dirFor(path.split('/').slice(0, -1).join('/'))
    const node: TreeNode = { path, name: path.split('/').pop()!, kind: 'dir', children: [] }
    parent.children.push(node)
    dirs.set(path, node)
    return node
  }
  for (const en of entries) {
    if (en.kind === 'dir') dirFor(en.path)
    else dirFor(en.path.split('/').slice(0, -1).join('/')).children.push({ ...en, children: [] })
  }
  const sort = (n: TreeNode) => {
    n.children.sort((a, b) => (a.kind === b.kind ? collator.compare(a.name, b.name) : a.kind === 'dir' ? -1 : 1))
    n.children.forEach(sort)
  }
  sort(root)
  return root
}

// Where `open` (a vault-relative note path) lives after the entry at `from`
// was renamed to `to`: the entry itself moves, and so does everything under a
// renamed folder. A shared prefix that is not a folder boundary ('a' vs 'ab')
// does not count as inside.
export function renamedPath(open: string, from: string, to: string): string {
  if (open === from) return to
  if (open.startsWith(`${from}/`)) return to + open.slice(from.length)
  return open
}

// Where `open` lives after the entry at `from` was moved to `to`: the same
// mapping as a rename (the entry itself, or everything under a moved folder),
// with the same folder-boundary rule.
export const movedPath = renamedPath
