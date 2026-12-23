# Inkferris

A local-first Markdown notebook for the desktop. Your notes are ordinary
`.md` files in a folder you own: no database, no account, no sync.

It is an alternative to Obsidian, built with Rust.

## What it does

- **Open a vault**: point it at any folder and it lists every Markdown file
  inside, nested folders included.
- **Read first**: a note opens as a rendered page (headings, lists, tables,
  task lists, code blocks, local images). Click the page to edit it in place.
- **Edit and save**: a real editor (CodeMirror 6) with syntax marks,
  explicit save (`Ctrl+S`), an unsaved-changes dot, and save/discard/cancel
  guards before anything can lose a note.
- **Organize**: create, rename, move (drag a row onto a folder) and delete
  (to the OS trash) notes and folders from the rail.
- **Drag & drop**: drag a file or folder from Explorer or Finder onto the
  window and it opens right away.
- **Byte-faithful**: CRLF line endings and BOMs survive a round trip, and a
  file changed on disk behind you triggers an overwrite/reload prompt
  instead of a silent overwrite.

## Built for modest machines

Inkferris is small on purpose, so it runs well on potato devices: old or
low-spec laptops with little RAM or a slow disk. Tauri uses the operating
system's own webview instead of shipping a whole browser, so the app is a
few megabytes rather than a few hundred, starts quickly, and the idle cost
is a native window plus one folder listing.

## Why Rust

The Rust core does all file access: listing, reading, writing, moving and
trashing. Every path is resolved and confined to the opened vault, so a note
(or a malicious note) can never read or write outside your folder. Reading
and writing preserve the file's exact bytes-level quirks, and writes refuse
to clobber a file that changed since you opened it.

## Keys

| Keys | Action |
| --- | --- |
| `Ctrl+S` | Save the current note |
| `Ctrl+E` | Switch between reading and editing |
| `Ctrl+B` | Show or hide the notes rail |

## Development

Requires Node, Rust, and the Tauri prerequisites for your platform.

```bash
npm install
npm run tauri dev     # run the app
npm test              # frontend tests (vitest)
npm run build         # frontend build
cd src-tauri && cargo test   # Rust tests
```

The frontend is React 19 + TypeScript (Vite); the backend is Tauri v2
(Rust). The UI uses CodeMirror 6 for the editor and marked + DOMPurify for
the preview.

## Layout

```
src/
  App.tsx              the shell: vault, note, draft, save/leave guards
  components/          icons, the confirm dialog
  features/            vault (tree, rail), editor, preview
  lib/                 Tauri API wrappers, path helpers
src-tauri/src/
  commands/app.rs      the IPC commands (list, read, write, create, rename, move, delete)
  note/file.rs         byte-faithful note reading and writing
  vault/root.rs        the vault root and path confinement
```
