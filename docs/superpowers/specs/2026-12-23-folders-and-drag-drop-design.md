# Folders in the vault + drag & drop from the OS

## Intent and the why

The vault already contains nested folders, but the app can't see or manage
them: the rail is a flat list grouped by first folder, there is no way to
create a folder, put a note in one, rename, move or delete anything, and the
only way in is the Open Vault dialog. The user wants to work with the folder
structure inside a vault, and to drag files or folders from Explorer/Finder
onto the window and have them open immediately (no copying).

## Goals

- The rail shows the vault as a tree: folders (collapsible, nested) and the
  notes inside them.
- Create a folder; create a note inside a chosen folder.
- Rename a note or folder in place.
- Move a note or folder into another folder by dragging within the tree.
- Delete a note or folder, with confirmation.
- OS drag & drop: a dropped folder becomes the open vault; a dropped `.md`
  file opens immediately (if no vault is open, its parent folder becomes the
  vault). Never copy the dropped file.

## Non-goals

- Several vaults open at once.
- Copying or importing dropped files into the vault.
- Showing non-Markdown files in the tree.
- File watching (the tree refreshes after the app's own operations).

## Anti-goals (failure even if it works)

- Losing or corrupting a note (delete must be recoverable or confirmed).
- Any path escaping the vault root.
- Dropping a file silently doing nothing.

## Constraints

- All file access stays in Rust commands, path-confined by
  `vault::root::resolve`.
- Unsaved edits still block: switching notes, changing the vault, renaming or
  deleting the open note all go through the existing save/discard/cancel guard.
- Hidden entries (leading `.`) and symlinks stay invisible to the tree.

## Approaches considered

1. **Frontend-only tree over the existing list.** Build folders from note
   paths. Cheap, but empty folders can't exist and no file operations are
   possible. Rejected: it can't do the request.
2. **Extend the listing + add Rust commands (chosen).** `list_notes` returns
   directories too; new commands create/rename/move/delete entries. The whole
   vault stays the one security boundary. More Rust work, but it is the only
   approach that makes folders real.
3. **Shell out to the OS file manager.** Open Explorer at the folder and let
   the user manage files there. Rejected: leaves the app for the core loop.

## The design

### Rust (`src-tauri/src/commands/app.rs`, `note/file.rs`, `vault/root.rs`)

- `NoteEntry` gains `kind: "file" | "dir"`. `walk` pushes directories too
  (still skipping hidden names and symlinks), sorted by path.
- New commands, each resolving through `vault::root::resolve`:
  - `create_folder(path: String) -> String` (relative path, creates nested
    dirs, errors if it exists).
  - `rename_entry(path: String, new_name: String) -> String` (file or dir;
    a single new name, no separators; keeps the `.md` extension for files if
    the user omitted it; errors if the target exists).
  - `move_entry(path: String, new_parent: String) -> String` (dir target
    must be inside the vault and not a descendant of the moved dir).
  - `delete_entry(path: String)` (moves to the OS trash so a mistake is
    recoverable; refuses the vault root).
- Deleting to trash needs a small crate dependency (`trash`), the one new
  dependency; permanent delete was rejected as unrecoverable.

### Frontend

- `src/features/vault/tree.ts`: builds the nested tree from entries
  (folders first, then files, natural sort), plus helpers (path join, parent,
  descendant check).
- `NoteList.tsx`: renders the tree. Rows: chevron + folder icon for dirs,
  note icon for files, indented by depth; the active note keeps the ferric
  edge; hover reveals row actions (new note here, rename, delete); inline
  rename input; "New folder" in the rail actions.
- Drag within the tree: HTML5 DnD from a row onto a folder row (or the root
  zone); drop calls `move_entry`, then reloads the tree.
- OS drop: `getCurrentWindow().onDragDropEvent` in `App.tsx`; an overlay in
  the paper-and-ink language shows on `enter`/`over` and clears on
  `leave`/`drop`. On `drop` (after the unsaved guard): a directory becomes
  the vault (one dropped dir; several → the first, with a note that the rest
  were ignored); a file opens immediately, setting the vault to its parent
  folder when none is open; a file outside the current vault's root is
  handled by opening its folder as the vault first (the confinement rule
  makes the current vault the only world).
- Errors from every operation land in the existing error bar.

### States

Empty vault, empty folder, filtered tree (matches force their folders open),
rename conflict, delete confirm, drop overlay active, operation failure.

## What's left to the builder

- Exact row action affordances and the drag ghost.
- Whether the tree remembers collapsed folders across note switches (it
  should, within a session).
- Keyboard navigation in the tree (arrow keys) if cheap.
