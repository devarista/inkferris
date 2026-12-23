# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

People who keep their notes as plain Markdown files in their own folder and want a fast, local desktop app to read and write them. Primary user is the developer-author of this app (a single-person tool first); secondary is anyone who prefers a local-first notebook over a cloud one.

## Product Purpose

Inkferris is a local-first Markdown notebook: open a vault folder, list its notes, create and edit notes, render a live preview, and save back to disk. Success means a note written, closed, reopened comes back exactly as written.

## Positioning

No database, no proprietary format, no server: your own `.md` files in your own folder, rendered faithfully (GFM tables, task lists, local images) in a native-feeling desktop window.

## Operating Context

Windows/macOS/Linux desktop via Tauri v2 + WebView2. Used while writing and reading notes for minutes to hours; the editor and preview share the screen. File access goes through Rust; the webview never touches the filesystem directly.

## Capabilities and Constraints

- Open a vault, list Markdown files, create a note, read/write with byte-faithful line endings and BOM, mtime conflict detection.
- Editor: CodeMirror 6 with Markdown. Preview: marked + DOMPurify (sanitization is mandatory).
- Unsaved notes block switching, changing vault, and window close via a save/discard/cancel prompt.
- v1 non-goals: wikilinks, graph view, tags, search, plugins, themes, sync, autosave, file watching, delete/rename UI, WYSIWYG.
- No persistence between launches in v1.

## Product Principles

- Never lose or corrupt a note.
- The preview must agree with what the source says.
- Local files are the source of truth; the app is a lens on them.
- Quiet, desktop-native feel over web-page feel.

## Accessibility & Inclusion

Keyboard-first: shortcuts (Ctrl+S), visible focus, dialogs that trap and return focus, reduced-motion respected.
