export function normalizePath(p: string): string {
  return p.replace(/\\/g, '/')
}

// One item dropped from the OS. The webview hands files over as browser file
// objects with no absolute path (unlike Electron's file.path), so the name is
// all that identifies them; a folder arrives only as a directory entry, with
// no File at all.
export type DroppedItem = { name: string; file: File | null; isDirectory: boolean }

// Interpret a drop's dataTransfer through the entry API, the only way to tell
// a dropped folder from a file. Falls back to plain files where items are not
// exposed (older webviews, test environments).
export function droppedItems(dt: DataTransfer | null): DroppedItem[] {
  if (!dt) return []
  const out: DroppedItem[] = []
  for (const item of [...dt.items]) {
    if (item.kind !== 'file') continue
    const entry = typeof item.webkitGetAsEntry === 'function' ? item.webkitGetAsEntry() : null
    if (entry?.isDirectory) {
      out.push({ name: entry.name, file: null, isDirectory: true })
      continue
    }
    const file = item.getAsFile()
    if (file) out.push({ name: file.name, file, isDirectory: false })
  }
  if (!out.length) {
    for (const file of [...dt.files]) out.push({ name: file.name, file, isDirectory: false })
  }
  return out
}

// What to tell the user when several items were dropped at once: only the
// first is opened (one vault, one note), the rest are not silently lost.
export function manyDroppedMessage(count: number): string {
  return `Opened the first of ${count} dropped items; the rest were ignored.`
}

// A note name that does not collide with an existing entry: the dropped file's
// name, with ` (2)`, ` (3)`... before the extension until it is free. The
// comparison is case-insensitive, like the filesystems the app runs on.
export function freeNoteName(name: string, taken: string[]): string {
  const lower = new Set(taken.map((p) => p.toLowerCase()))
  const free = (n: string) => !lower.has(n.toLowerCase())
  if (free(name)) return name
  const dot = name.lastIndexOf('.')
  const stem = dot > 0 ? name.slice(0, dot) : name
  const ext = dot > 0 ? name.slice(dot) : ''
  for (let i = 2; ; i++) {
    const candidate = `${stem} (${i})${ext}`
    if (free(candidate)) return candidate
  }
}
