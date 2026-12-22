# Inkferris (v1): Design

## Intent and the why

The user wants Inkferris, a local-first Markdown notebook. v1 is the core
loop only: create, edit, save, and preview Markdown files. It should feel
like a desktop app, not a web page. The repo (`d:\dev\MarkdownViewer`) is
being built from scratch; the original Rust viewer's files were removed and
CLAUDE.md no longer pins egui. The UI framework is Tauri, chosen by the
user over a local web app, a native iced GUI, and a TUI.

Success looks like: open the app, pick a folder of notes, write a note,
see the Markdown render as you type, close the app, reopen it, and the note
is on disk exactly as written.

## Goals

- Open a local folder ("vault") and list its Markdown files.
- Create a new Markdown file in the vault.
- Edit a file in a text editor with a live preview pane.
- Save edits back to disk (explicit save; dirty-state indicator).
- Render common Markdown (headings, lists, code blocks, tables,
  blockquotes, links, images with local paths, task lists).

## Non-goals (v1)

- Wikilinks / `[[note]]` resolution, graph view, tags, search.
- Plugins, themes, sync, multi-vault tabs.
- Autosave / file watching for external changes.
- Delete/rename UI (create and edit only).
- Rich formatting toolbar or WYSIWYG editing.

## Anti-goals (a failure even if it works)

- Losing or corrupting a note the user wrote.
- Preview that silently disagrees with what a user expects
  (e.g. GFM tables or task lists not rendering).
- A web page in a window that needs a server process to run.

## Constraints

- Windows 11 dev machine; Rust 1.100.1 and Node 26 available (pnpm absent,
  npm 11 present).
- Tauri v2 requires the Microsoft Edge WebView2 runtime on Windows.
- All file access goes through Rust; the webview never gets raw FS access.
- Notes stay plain `.md` files in the user's own folder. No database, no
  proprietary format.

## Approaches considered

1. **Local web app (axum + browser).** Fastest to build, free editor UX,
   but feels like a web page and needs a server process. Rejected by the
   user.
2. **Tauri desktop app (chosen).** Rust backend plus a web frontend in a
   native window. Gives the desktop-app feel, keeps file IO in Rust, and the
   browser handles editor and preview. Costs more setup (npm deps,
   WebView2).
3. **Native Rust GUI (iced).** One binary, but rich Markdown preview would
   have to be built by hand. Rejected by the user.
4. **TUI (ratatui).** Fast to write in, but preview is essentially plain
   text. Rejected by the user.

## The design

### Stack (my calls, as the user handed me the how once Tauri was picked)

- Tauri v2, Rust backend, TypeScript frontend built with Vite. The app is
  Inkferris: window title and Tauri `productName` "Inkferris", crate and npm
  package `inkferris`, identifier `com.devarista.inkferris`.
- Frontend framework: Svelte 5, for a small reactive UI with little
  boilerplate. (Alternative: plain TypeScript. React only if the user wants
  it.)
- Editor: CodeMirror 6 with `@codemirror/lang-markdown`. Gives a real
  editing experience (selection, undo, syntax highlighting) without
  building an editor.
- Preview: `marked` + `DOMPurify`, GitHub-flavored Markdown enabled. DOMPurify
  is mandatory: note contents are untrusted input rendered into the webview.
  Local images load through Tauri's asset protocol, scoped at runtime to the
  vault when it is opened (`asset_protocol_scope().allow_directory`), so the
  webview can read images only from the vault. Relative image paths resolve
  against the note's directory; a leading `/` resolves against the vault root.
  A Rust command returning data URLs was rejected: it doubles memory for
  large images.
- File dialog: Tauri's dialog plugin. File IO: Tauri's fs plugin, called
  only from Rust-defined commands (capabilities scoped to the chosen vault
  at runtime is not possible with static capabilities, so FS access is
  done in Rust commands and the frontend gets no fs permission).

### Screen layout

```
+--------------------------------------------------+
| [Open Vault]  file name            [Save] (dirty *)|
+--------------+-------------------+---------------+
|  notes/      |                   |               |
|   todo.md    |   editor          |   preview     |
|   ideas.md   |   (source)        |   (rendered)   |
|  + new note  |                   |               |
+--------------+-------------------+---------------+
```

- Left: file list of `.md` files in the vault (flat or recursive TBD).
- Middle: CodeMirror editor.
- Right: live preview, updating on edit.
- Top: current file name, Save button with a dirty indicator.

### Backend commands (Rust, in `src-tauri/`)

- `list_notes(vault: PathBuf) -> Vec<NoteEntry>`: Markdown files under the
  vault.
- `read_note(path: PathBuf) -> Note`: reads the file as bytes, rejects
  non-UTF-8 with an error (never a lossy conversion), and returns the text
  plus the original line-ending style (CRLF/LF), BOM presence, mtime and a
  content hash.
- `write_note(path: PathBuf, text: String, expected_mtime: u64)`: re-applies
  the original line endings and BOM so a round-trip is byte-faithful, and
  refuses to overwrite if the file's mtime changed since it was read. The
  UI turns that conflict into an overwrite/reload prompt.
- `create_note(vault: PathBuf, name: String) -> PathBuf`.
- `open_vault() -> Option<PathBuf>`: folder picker via the dialog plugin.

Every path-taking command canonicalizes the path and rejects anything
outside the current vault root. The vault root is held in Rust state, set
by `open_vault`. This is the one security boundary that matters: the
webview must not be able to read or write arbitrary files.

### Data flow

1. User opens a vault: dialog → Rust stores the root → returns the file
   list.
2. User clicks a note: `read_note` → editor + preview filled.
3. User types: editor state changes → preview re-renders (debounced) →
   dirty flag set.
4. User saves (button or Ctrl+S): `write_note` → dirty flag cleared.

### Unsaved edits

A dirty note blocks leaving. Switching notes, changing the vault, and
closing the window each prompt save / discard / cancel first; window close
is intercepted via Tauri's `CloseRequested`. No autosave and no
save-on-switch, per the non-goals.

### State

- Rust: current vault root (one, in `tauri::State`).
- Frontend: file list, current path, editor content, dirty flag.
- Nothing persists between launches in v1; the user re-opens their vault.
  (A remembered last vault is a small nicety worth adding if cheap.)

## What's left to the builder

- Exact Svelte component split and styling.
- Whether the file list is flat or recursive.
- Debounce timing for the preview.
- Whether to remember the last vault between launches.
- Test strategy: Rust unit tests for the path-confinement logic, the
  byte-faithful read/write round-trip, and the mtime conflict check; a
  manual checklist for the UI loop.

## Where it goes / how it's verified

- Project: `d:\dev\MarkdownViewer` (Tauri app in place: `src-tauri/` plus a
  frontend dir).
- Verify: `npm run tauri dev` launches the window; open the repo folder as
  a vault, edit this very design doc, see it preview, save, reopen, content
  intact. `cargo test` in `src-tauri/` covers path confinement, including
  a `..` escape attempt.
