import { invoke } from '@tauri-apps/api/core'
import { open } from '@tauri-apps/plugin-dialog'

export type NoteEntry = { path: string; name: string; kind: 'file' | 'dir' }
export type LineEnding = 'LF' | 'CRLF'
export type NoteFile = { text: string; line_ending: LineEnding; has_bom: boolean; mtime_ms: number }

export class VaultError extends Error {
  kind: 'OutsideVault' | 'NoVault' | 'Io' | 'NotUtf8' | 'Conflict' | 'Unknown'
  constructor(raw: unknown) {
    // Rust serializes CommandError as either a bare string ("OutsideVault")
    // or an object like { Io: "message" }.
    let kind: VaultError['kind'] = 'Unknown'
    let detail = String(raw)
    if (typeof raw === 'string' && ['OutsideVault', 'NoVault', 'NotUtf8', 'Conflict'].includes(raw)) {
      kind = raw as VaultError['kind']
    } else if (raw && typeof raw === 'object') {
      const [k, v] = Object.entries(raw)[0] ?? []
      if (k === 'Io' || k === 'OutsideVault' || k === 'NoVault' || k === 'NotUtf8' || k === 'Conflict') kind = k
      if (v) detail = String(v)
    }
    super(detail)
    this.kind = kind
  }
}

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  try {
    return await invoke<T>(cmd, args)
  } catch (e) {
    throw new VaultError(e)
  }
}

// Sets the vault root and returns its canonical path (the directory as the
// backend resolved it), which is what the app shows and compares.
export const setVault = (path: string) => call<string>('set_vault', { path })

export async function openVault(): Promise<string | null> {
  const picked = await open({ directory: true, multiple: false, title: 'Open vault folder' })
  if (!picked) return null
  return setVault(picked)
}

export const listNotes = () => call<NoteEntry[]>('list_notes')

export const readNote = (path: string) => call<NoteFile>('read_note', { path })

export async function writeNote(path: string, text: string, n: NoteFile): Promise<NoteFile> {
  const mtime_ms = await call<number>('write_note', {
    path, text, lineEnding: n.line_ending, hasBom: n.has_bom, expectedMtimeMs: n.mtime_ms,
  })
  return { ...n, text, mtime_ms }
}

export const createNote = (name: string, parent: string) => call<string>('create_note', { name, parent })

export const createFolder = (path: string) => call<string>('create_folder', { path })

export const renameEntry = (path: string, newName: string) => call<string>('rename_entry', { path, newName })

export const moveEntry = (path: string, newParent: string) => call<string>('move_entry', { path, newParent })

export const deleteEntry = (path: string) => call<void>('delete_entry', { path })
