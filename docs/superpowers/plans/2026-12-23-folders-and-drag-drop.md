# Folders in the vault + drag & drop: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn the notes rail into a manageable folder tree and let files/folders dragged from the OS open immediately.

**Architecture:** The Rust backend already walks the vault recursively; it starts returning directories too and gains four path-confined entry commands (create folder, rename, move, delete-to-trash). The frontend builds a tree from that flat list, renders it with inline rename and row actions, and handles OS drops through Tauri's window drag-drop event.

**Tech Stack:** Tauri v2 (Rust 2024 edition) + React 19 + TypeScript + CodeMirror 6, vitest for frontend tests, `cargo test` for Rust.

**Spec:** `docs/superpowers/specs/2026-12-23-folders-and-drag-drop-design.md`

## Global Constraints

- Every path-taking command goes through `vault::root::resolve`; nothing may escape the vault root.
- Hidden entries (leading `.`) and symlinks stay invisible to the tree.
- Unsaved edits block note/vault switches, rename and delete of the open note (existing `canLeave`).
- Dropped files are never copied.
- Never lose a note: delete goes to the OS trash, never a hard delete.
- Rust tests: `cd src-tauri && cargo test`. Frontend: `npm test`, `npx tsc --noEmit`.

## Review Focus

- Dropping a file whose folder is outside the current vault: the backend is confined to one root, so the app must switch the vault first, and must not silently ignore the drop.
- Deleting or renaming the note currently open (or a folder containing it): the open note's path becomes stale.
- Moving a folder into its own descendant (`a` → `a/b`): must be refused, or the tree becomes unreachable.
- Renaming a note to an existing name: must error clearly, never overwrite.
- Case-insensitive names on Windows (`Note.md` vs `note.md`).

---

### Task 1: List directories too

**Files:**
- Modify: `src-tauri/src/commands/app.rs` (`NoteEntry`, `walk`, its tests)
- Modify: `src/lib/api.ts` (`NoteEntry` type)
- Test: `src/features/vault/tree.test.ts` (new)

**Interfaces:**
- Consumes: nothing.
- Produces: `NoteEntry { path: String, name: String, kind: EntryKind }` and `EntryKind` serialized as `"file" | "dir"`. The TS mirror is `NoteEntry = { path: string; name: string; kind: 'file' | 'dir' }`.

- [ ] **Step 1: Write the failing Rust test**

In `commands/app.rs` tests:

```rust
#[test]
fn walk_lists_directories_and_files() {
    let root = fresh_dir("walk-kinds");
    std::fs::create_dir_all(root.join("sub/deep")).unwrap();
    std::fs::write(root.join("a.md"), b"x").unwrap();
    let mut out = Vec::new();
    walk(&root, &root, &mut out).unwrap();
    let mut rows: Vec<(&str, &str)> = out.iter().map(|e| (e.path.as_str(), e.kind.as_str())).collect();
    rows.sort();
    assert_eq!(rows, vec![("a.md", "file"), ("sub", "dir"), ("sub/deep", "dir")]);
    let _ = std::fs::remove_dir_all(&root);
}
```

- [ ] **Step 2: Run it and watch it fail**

Run: `cd src-tauri && cargo test walk_lists_directories_and_files`
Expected: compile error, no field `kind` / no method `as_str`.

- [ ] **Step 3: Implement**

```rust
#[derive(Serialize, Clone, Copy)]
#[serde(rename_all = "lowercase")]
pub enum EntryKind { File, Dir }

#[derive(Serialize)]
pub struct NoteEntry { pub path: String, pub name: String, pub kind: EntryKind }
```

In `walk`, for a directory push `NoteEntry { path: rel, name, kind: EntryKind::Dir }` before recursing, and files get `EntryKind::File`. Add `impl EntryKind { pub fn as_str(&self) -> &'static str { match self { EntryKind::File => "file", EntryKind::Dir => "dir" } } }`. Update the older walk tests to compare only file entries (`filter(|e| e.kind.as_str() == "file")`).

- [ ] **Step 4: Mirror the type in `src/lib/api.ts`**

```ts
export type NoteEntry = { path: string; name: string; kind: 'file' | 'dir' }
```

- [ ] **Step 5: Write the tree helper test (frontend)**

`src/features/vault/tree.test.ts`:

```ts
import { describe, it, expect } from 'vitest'
import { buildTree } from './tree'

const e = (path: string, kind: 'file' | 'dir') => ({ path, name: path.split('/').pop()!, kind })

describe('buildTree', () => {
  it('nests files under their folders, folders first, natural order', () => {
    const tree = buildTree([e('b.md', 'file'), e('a', 'dir'), e('a/z.md', 'file'), e('a/10.md', 'file'), e('a/2.md', 'file')])
    expect(tree.children.map((c) => c.name)).toEqual(['a', 'b.md'])
    expect(tree.children[0].children.map((c) => c.name)).toEqual(['2.md', '10.md', 'z.md'])
  })
  it('keeps an empty folder', () => {
    expect(buildTree([e('empty', 'dir')]).children[0].children).toEqual([])
  })
})
```

- [ ] **Step 6: Implement `src/features/vault/tree.ts`**

```ts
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
```

- [ ] **Step 7: Run everything**

Run: `cd src-tauri && cargo test` then `npm test` and `npx tsc --noEmit`
Expected: all pass.

- [ ] **Step 8: Commit**

```bash
git add src-tauri/src/commands/app.rs src/lib/api.ts src/features/vault/tree.ts src/features/vault/tree.test.ts
git commit -m "feat(vault): list directories alongside notes"
```

---

### Task 2: Create folder and create note in a folder

**Files:**
- Modify: `src-tauri/src/commands/app.rs`
- Modify: `src-tauri/src/lib.rs` (register)
- Modify: `src/lib/api.ts`
- Modify: `src/features/vault/NoteList.tsx`, `src/App.tsx`
- Test: `src-tauri/src/commands/app.rs` tests

**Interfaces:**
- Consumes: `vault::root::resolve`, `note_file_name` from Task 1's file.
- Produces: Rust `create_folder(path: String) -> Result<String, CommandError>` returning the relative path; TS `createFolder(path: string): Promise<string>`, `createNote(name: string, parent: string): Promise<string>`.

- [ ] **Step 1: Failing Rust tests**

```rust
#[test]
fn create_folder_makes_nested_dirs_and_refuses_existing() {
    let root = fresh_dir("mkdir");
    let s = vault::VaultState::default();
    vault::set_root(&s, root.clone());
    let got = make_folder(&s, "a/b").unwrap();
    assert_eq!(got, "a/b");
    assert!(root.join("a/b").is_dir());
    assert!(make_folder(&s, "a/b").is_err());
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn create_note_inside_a_folder() {
    let root = fresh_dir("note-in-dir");
    let s = vault::VaultState::default();
    vault::set_root(&s, root.clone());
    std::fs::create_dir_all(root.join("sub")).unwrap();
    assert_eq!(make_note(&s, "hello", "sub").unwrap(), "sub/hello.md");
    let _ = std::fs::remove_dir_all(&root);
}
```

- [ ] **Step 2: Run and watch them fail**

Run: `cd src-tauri && cargo test create_`
Expected: FAIL, `make_folder` not found.

- [ ] **Step 3: Implement the cores in `commands/app.rs`**

```rust
fn make_folder(state: &VaultState, path: &str) -> Result<String, CommandError> {
    let full = vault::resolve(state, Path::new(path))?;
    if full.exists() { return Err(CommandError::Io("already exists".into())) }
    std::fs::create_dir_all(&full).map_err(|e| CommandError::Io(e.to_string()))?;
    Ok(path.trim_matches('/').to_string())
}

fn make_note(state: &VaultState, name: &str, parent: &str) -> Result<String, CommandError> {
    if name.contains('/') || name.contains('\\') { return Err(CommandError::OutsideVault) }
    let rel = if parent.is_empty() { note_file_name(name) } else { format!("{parent}/{}", note_file_name(name)) };
    let full = vault::resolve(state, Path::new(&rel))?;
    if full.exists() { return Err(CommandError::Io("note already exists".into())) }
    std::fs::write(&full, b"").map_err(|e| CommandError::Io(e.to_string()))?;
    Ok(rel)
}
```

Then the `#[tauri::command]` wrappers `create_folder(path, state)` and `create_note(name, parent, state) -> String` (relative path of the new note). Register both in `lib.rs`. The existing `create_note` keeps its signature minus the new `parent` argument; update the frontend call to pass `''`.

- [ ] **Step 4: Run the Rust tests**

Run: `cd src-tauri && cargo test`
Expected: PASS.

- [ ] **Step 5: Frontend wiring**

`api.ts`: `createFolder = (path: string) => call<string>('create_folder', { path })`, `createNote = (name: string, parent: string) => call<string>('create_note', { name, parent })`. `NoteList.tsx`: the rail action row gets a "New folder" button (`FolderPlus` icon) that opens the same inline input style as "New note", and each folder row's hover action "New note here" creates a note in that folder. `App.tsx#create(name, parent = '')` passes the parent through and reloads the tree.

- [ ] **Step 6: Verify and commit**

Run: `npx tsc --noEmit && npm test`
```bash
git add -A && git commit -m "feat(vault): create folders and notes inside them"
```

---

### Task 3: Rename a note or folder

**Files:**
- Modify: `src-tauri/src/commands/app.rs`, `src-tauri/src/lib.rs`, `src/lib/api.ts`
- Modify: `src/features/vault/NoteList.tsx`
- Test: `src-tauri/src/commands/app.rs` tests

**Interfaces:**
- Produces: Rust `rename_entry(path: String, new_name: String) -> Result<String, CommandError>`, core `fn rename_entry_in(state: &VaultState, path: &str, new_name: &str) -> Result<String, CommandError>`; TS `renameEntry(path, newName): Promise<string>`.

- [ ] **Step 1: Failing Rust test**

```rust
#[test]
fn rename_keeps_the_md_extension_and_refuses_to_overwrite() {
    let root = fresh_dir("rename");
    let s = vault::VaultState::default();
    vault::set_root(&s, root.clone());
    std::fs::write(root.join("a", "x.md").as_path(), b"").unwrap_or_else(|_| { std::fs::create_dir_all(root.join("a")).unwrap(); std::fs::write(root.join("a/x.md"), b"").unwrap() });
    assert_eq!(rename_entry_in(&s, "a/x.md", "y").unwrap(), "a/y.md");
    std::fs::write(root.join("a/z.md"), b"").unwrap();
    assert!(rename_entry_in(&s, "a/y.md", "z.md").is_err());
    let _ = std::fs::remove_dir_all(&root);
}
```

- [ ] **Step 2: Run it, see it fail**

Run: `cd src-tauri && cargo test rename_`
Expected: FAIL, `rename_entry_in` not found.

- [ ] **Step 3: Implement**

```rust
fn rename_entry_in(state: &VaultState, path: &str, new_name: &str) -> Result<String, CommandError> {
    if new_name.is_empty() || new_name.contains('/') || new_name.contains('\\') || new_name == "." || new_name == ".." {
        return Err(CommandError::OutsideVault)
    }
    let full = vault::resolve(state, Path::new(path))?;
    let name = if full.is_file() { note_file_name(new_name) } else { new_name.to_string() };
    let parent = path.rsplit_once('/').map(|(p, _)| p).unwrap_or("");
    let rel = if parent.is_empty() { name.clone() } else { format!("{parent}/{name}") };
    let target = vault::resolve(state, Path::new(&rel))?;
    if target.exists() { return Err(CommandError::Io("a note or folder with that name already exists".into())) }
    std::fs::rename(&full, &target).map_err(|e| CommandError::Io(e.to_string()))?;
    Ok(rel)
}
```

(A folder's `full.is_dir()` is true, so `note_file_name` is skipped for it.) The `#[tauri::command]` wrapper goes in `lib.rs`.

A rename cannot escape the vault (the target is resolved) and cannot land inside the source (the new name has no separators, so the target is always a sibling; the `target.exists()` check refuses an occupied name, including renaming `a` to `a`).

- [ ] **Step 4: Run the tests**

Run: `cd src-tauri && cargo test`
Expected: PASS.

- [ ] **Step 5: Frontend**

`api.ts`: `renameEntry`. `NoteList.tsx`: double-click (or F2, or the row's "Rename" action) turns the row into an inline input pre-filled with the name minus extension for files; Enter commits via `onRename(path, newName)`, Escape cancels. `App.tsx#rename`: if the renamed path is (or contains) the open note, run `canLeave()` first, then reload the tree and re-open the note at its new path.

- [ ] **Step 6: Verify and commit**

Run: `npx tsc --noEmit && npm test`
```bash
git add -A && git commit -m "feat(vault): rename notes and folders in place"
```

---

### Task 4: Move by dragging within the tree, and delete to trash

**Files:**
- Modify: `src-tauri/Cargo.toml` (add `trash = "5"`)
- Modify: `src-tauri/src/commands/app.rs`, `src-tauri/src/lib.rs`, `src/lib/api.ts`
- Modify: `src/features/vault/NoteList.tsx`
- Test: `src-tauri/src/commands/app.rs` tests

**Interfaces:**
- Produces: Rust `move_entry(path: String, new_parent: String) -> Result<String, CommandError>`, `delete_entry(path: String) -> Result<(), CommandError>`; cores `move_entry_in`, `delete_entry_in`; TS `moveEntry`, `deleteEntry`.

- [ ] **Step 1: Failing Rust tests**

```rust
#[test]
fn move_refuses_into_own_descendant() {
    let root = fresh_dir("move");
    let s = vault::VaultState::default();
    vault::set_root(&s, root.clone());
    std::fs::create_dir_all(root.join("a/b")).unwrap();
    assert!(move_entry_in(&s, "a", "a/b").is_err());
    assert_eq!(move_entry_in(&s, "a/b", "").unwrap(), "b");
    assert!(root.join("b").is_dir());
    let _ = std::fs::remove_dir_all(&root);
}

#[test]
fn delete_refuses_the_vault_root() {
    let root = fresh_dir("delete-root");
    let s = vault::VaultState::default();
    vault::set_root(&s, root.clone());
    assert!(delete_entry_in(&s, "").is_err());
    let _ = std::fs::remove_dir_all(&root);
}
```

- [ ] **Step 2: Run, see them fail**

Run: `cd src-tauri && cargo test move_ delete_`
Expected: FAIL, functions not found.

- [ ] **Step 3: Implement**

```rust
fn move_entry_in(state: &VaultState, path: &str, new_parent: &str) -> Result<String, CommandError> {
    let from = vault::resolve(state, Path::new(path))?;
    let parent = vault::resolve(state, Path::new(new_parent))?;
    if !parent.is_dir() { return Err(CommandError::Io("not a folder".into())) }
    let name = from.file_name().ok_or(CommandError::OutsideVault)?.to_owned();
    let target = parent.join(&name);
    if from.is_dir() && target.starts_with(&from) { return Err(CommandError::OutsideVault) }
    if target.exists() { return Err(CommandError::Io("already exists there".into())) }
    std::fs::rename(&from, &target).map_err(|e| CommandError::Io(e.to_string()))?;
    Ok(target.strip_prefix(vault_root(state)?).unwrap().to_string_lossy().replace('\\', "/"))
}

fn delete_entry_in(state: &VaultState, path: &str) -> Result<(), CommandError> {
    if path.trim_matches('/').is_empty() { return Err(CommandError::OutsideVault) }
    let full = vault::resolve(state, Path::new(path))?;
    trash::delete(&full).map_err(|e| CommandError::Io(e.to_string()))
}
```

`vault_root(state)` is a small helper reading the locked root (add `pub fn root(state: &VaultState) -> Result<PathBuf, CommandError>` to `vault/root.rs`). Tauri wrappers `move_entry` and `delete_entry` go in `lib.rs`.

- [ ] **Step 4: Run the tests**

Run: `cd src-tauri && cargo test`
Expected: PASS.

- [ ] **Step 5: Frontend**

Rows become `draggable`. Folder rows (and the root-level zone at the top of the tree) accept drops (`dragover` → `preventDefault` + a ferric outline; `drop` → `onMove(path, targetFolder)`). `App.tsx#move` guards `canLeave()` when the open note is inside the moved path, calls `moveEntry`, reloads, re-opens the note at its new path. Each row's hover actions gain "Delete" (`Trash` icon); `App.tsx#remove` confirms via `confirmUnsaved`-style dialog ("Move to trash?") or the existing dialog for the open note, then `deleteEntry`, reload, clear the note if it was inside the deleted path.

- [ ] **Step 6: Verify and commit**

Run: `npx tsc --noEmit && npm test`
```bash
git add -A && git commit -m "feat(vault): move entries by dragging and delete to trash"
```

---

### Task 5: OS drag & drop opens the dropped item

**Files:**
- Modify: `src/App.tsx`
- Modify: `src/app.css`
- Modify: `src/lib/api.ts` (no new command: reuse `set_vault`/`list_notes`/`read_note`)
- Test: manual (`npm run tauri dev`)

**Interfaces:**
- Consumes: `getCurrentWindow().onDragDropEvent` from `@tauri-apps/api/window`; `vault` state and `openFolder`-style logic in `App.tsx`.
- Produces: `openPathFromOs(absPath: string)` in `App.tsx`.

- [ ] **Step 1: Handle the event**

In the existing keydown/close effect (it already owns the window listener):

```ts
getCurrentWindow().onDragDropEvent((event) => {
  const p = event.payload
  if (p.type === 'enter' || p.type === 'over') setDropActive(true)
  if (p.type === 'leave') setDropActive(false)
  if (p.type === 'drop') {
    setDropActive(false)
    // The OS path is absolute; open it (never copy it).
    void latest.current.drop(p.paths)
  }
})
```

`drop(paths: string[])` in `latest`:

```ts
async function drop(paths: string[]) {
  if (!paths.length || !(await canLeave())) return
  const first = paths[0].replace(/\\/g, '/')
  // A .md path is a note; anything else is treated as a folder, and
  // set_vault rejects it plainly if it is not a directory.
  const isNote = /\.md$/i.test(first)
  try {
    if (!isNote) {
      await setVault(first)
      setVault(first); setCurrent(null); setNote(null); setDraft(''); setError('')
      setNotes(await listNotes())
      return
    }
    const parent = first.split('/').slice(0, -1).join('/')
    if (!vault || parent.toLowerCase() !== vault.replace(/\\/g, '/').toLowerCase()) {
      // A note outside the open vault: its folder becomes the vault.
      await setVault(parent)
      setVault(parent)
      setNotes(await listNotes())
    }
    await openNote(first.slice(parent.length + 1)) // vault-relative path
  } catch (e) { setError(message(e)) }
}
```

`api.ts` gains `setVault = (path: string) => call<void>('set_vault', { path })`, and `openVault()` uses it after the dialog. `drop` goes into the `latest` ref alongside `save`/`canLeave`.

- [ ] **Step 2: The overlay**

`dropActive` renders `<div className="drop-overlay"><div className="drop-card">Drop a folder to open it as the vault, or a note to open it</div></div>` above the shell. CSS (paper and ink): a fixed inset overlay of `--ferric-tint` with a 2px dashed `--ferric` inset border, backdrop blur off, a centered card in `--paper-2` with the serif headline; hidden under `pointer-events: none`.

- [ ] **Step 3: Run the app and check it by hand**

Run: `npm run tauri dev`, then drag from Explorer: a folder → becomes the vault; a `.md` file outside the vault → its folder becomes the vault and the file opens; a `.md` inside → opens; with unsaved edits → the save/discard/cancel prompt appears first; dragging 2 → a non-md file → error bar names the problem.

- [ ] **Step 4: Commit**

```bash
git add -A && git commit -m "feat: open files and folders dragged from the OS"
```

---

### Task 6: Final polish and full verification

**Files:**
- Modify: `src/app.css` (tree rows, fold chevrons, drop target, row actions)
- Modify: `DESIGN.md` (folder tree + drop overlay components)

- [ ] **Step 1: Style pass**

Folder rows: chevron (rotates 90° when open), folder icon `--ink-4`, name `--ink-2`. Row actions appear on hover/focus-within only (never hover-only for keyboard). Active note keeps the ferric edge. Drop target: 1px ferric outline plus `--ferric-tint` fill.

- [ ] **Step 2: Empty/edge states**

Empty vault, empty folder (`<li class="folder-empty">No notes here yet</li>`), filter with no matches, and a folder open with nothing selected.

- [ ] **Step 3: Run the whole suite**

Run: `npx tsc --noEmit && npm test && cd src-tauri && cargo test && cargo clippy -- -D warnings`
Expected: all pass.

- [ ] **Step 4: Update DESIGN.md and commit**

```bash
git add -A && git commit -m "docs(design): folder tree and OS drop overlay"
```
