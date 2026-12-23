# Inkferris v1 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Tauri desktop Markdown notebook (Inkferris) that opens a local folder, lists its Markdown files, and lets you create, edit, save and live-preview notes.

**Architecture:** Rust backend (Tauri v2 commands) owns all file access and confines every path to the opened vault root; a React 19 + Vite frontend provides the note list, a CodeMirror 6 editor and a sanitized marked preview. Notes are plain `.md` files on disk, read and written byte-faithfully.

**Tech Stack:** Tauri v2, Rust, React 19, Vite, TypeScript, CodeMirror 6, marked, DOMPurify.

**Spec:** `docs/superpowers/specs/2026-12-22-inkferris-design.md`

## Global Constraints

- App identity: `productName` "Inkferris", window title "Inkferris", npm package `inkferris`, Tauri identifier `com.devarista.inkferris`.
- Platform: Windows 11; Tauri v2 needs the WebView2 runtime (present on Windows 11).
- All filesystem access goes through Rust commands; the frontend gets no fs permission.
- Every path is confined to the vault root that `set_vault` stored; anything outside is rejected.
- Notes are plain `.md` files. No database, no proprietary format.
- DOMPurify sanitizes every rendered note before it reaches the webview.
- Non-UTF-8 files are rejected on read, never converted.
- CRLF line endings and a UTF-8 BOM are preserved on save.
- Save refuses to overwrite a file whose mtime changed since it was read.
- A dirty note blocks note switch, vault change and window close with save/discard/cancel.

## Review Focus

- A note path that escapes the vault (`..\`, absolute path, UNC path, junction/symlink) is rejected, not read or written. Tested in Task 3.
- A CRLF + BOM file edited in the app stays CRLF + BOM on disk. Tested in Tasks 4 and 5.
- A Latin-1 note is rejected with an error and left untouched. Tested in Task 4.
- Markdown containing `<script>`, `onerror` attributes or `javascript:` links renders inert. Tested in Task 9.
- Closing the window / switching notes with unsaved edits cannot lose the edits. Checked in Task 11.
- A multi-MB note does not freeze the UI (preview is debounced; editor does not re-set the doc on every keystroke). Checked in Task 12.

---

## File Structure

```
package.json, vite.config.ts, tsconfig.json, index.html
src/
  main.tsx, App.tsx, app.css
  lib/
    api.ts        typed invoke wrappers + error types
    markdown.ts   marked + DOMPurify + image src rewriting
    editor.ts     CodeMirror 6 setup
    confirm.ts    promise-based confirm dialog helpers
    NoteList.tsx, Editor.tsx, Preview.tsx, ConfirmDialog.tsx
src-tauri/
  Cargo.toml, tauri.conf.json, capabilities/default.json
  src/
    main.rs, lib.rs
    errors.rs     CommandError
    vault.rs      vault state + path confinement
    note.rs       byte-faithful read/write + conflict check
    commands.rs   Tauri commands
```

Each Rust module owns one responsibility: `vault` decides *where* a path may point, `note` decides *what bytes* are read/written, `commands` glues them to the frontend.

---

### Task 1: Frontend scaffold

**Files:**
- Create: `package.json`, `vite.config.ts`, `tsconfig.json`, `index.html`, `src/main.tsx`, `src/App.tsx`, `src/app.css`, `.gitignore`
- Modify: `.gitignore`

**Interfaces:**
- Produces: a Vite + React 19 + TS project whose `npm run build` passes; every later frontend task adds files under `src/` and `src/lib/`.

- [ ] **Step 1: Write `package.json`**

```json
{
  "name": "inkferris",
  "private": true,
  "version": "0.1.0",
  "type": "module",
  "scripts": {
    "dev": "vite",
    "build": "vite build",
    "preview": "vite preview",
    "check": "tsc --noEmit",
    "tauri": "tauri"
  }
}
```

- [ ] **Step 2: Install dependencies**

Run: `npm install @tauri-apps/api @tauri-apps/plugin-dialog codemirror @codemirror/lang-markdown marked dompurify`
Run: `npm install -D vite @vitejs/plugin-react react react-dom @types/react @types/react-dom typescript @tauri-apps/cli`
Expected: both finish with no errors; `node_modules/` exists.

- [ ] **Step 3: Write `vite.config.ts`**

```ts
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: { port: 1420, strictPort: true },
})
```

- [ ] **Step 4: Write `tsconfig.json`, `index.html`**

`tsconfig.json`:

```json
{
  "compilerOptions": {
    "target": "ES2022",
    "module": "ESNext",
    "moduleResolution": "bundler",
    "strict": true,
    "isolatedModules": true,
    "verbatimModuleSyntax": true,
    "skipLibCheck": true,
    "noEmit": true,
    "types": ["vite/client"]
  },
  "include": ["src"]
}
```

`index.html`:

```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <title>Inkferris</title>
  </head>
  <body>
    <div id="app"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

- [ ] **Step 5: Write `src/main.tsx`, `src/App.tsx`, `src/app.css`**

`src/main.tsx`:

```tsx
import './app.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'

createRoot(document.getElementById('app')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
```

`src/App.tsx` (placeholder, replaced in Task 11):

```tsx
export default function App() {
  return <main><h1>Inkferris</h1></main>
}
```

`src/app.css`: `html, body, #app { height: 100%; margin: 0; }` plus `font-family: system-ui, sans-serif;`.

- [ ] **Step 6: Update `.gitignore`**

Keep the existing `/target` line and add: `node_modules/`, `dist/`, `src-tauri/target/`, `.superpowers/`.

- [ ] **Step 7: Verify the build**

Run: `npm run build`
Expected: exits 0, `dist/index.html` exists.
Run: `npm run check`
Expected: 0 errors.

- [ ] **Step 8: Commit**

```bash
git add .gitignore package.json package-lock.json vite.config.ts tsconfig.json index.html src/
git commit -m "chore: scaffold Inkferris React frontend"
```

`git add -u` records the removal of the old viewer's `Cargo.toml`, `Cargo.lock`, `sample.md`, `src/main.rs`. `.claude/` stays untracked (local tooling config).

---

### Task 2: Tauri shell

**Files:**
- Create: `src-tauri/` (generated by `tauri init`), then edit `src-tauri/tauri.conf.json`, `src-tauri/capabilities/default.json`, `src-tauri/src/lib.rs`

**Interfaces:**
- Consumes: Task 1's Vite dev server on port 1420 and `dist/`.
- Produces: a window titled "Inkferris" running the React app; `tauri::Builder` lives in `src-tauri/src/lib.rs` and later tasks register commands and plugins there.

- [ ] **Step 1: Initialize Tauri**

Run from the repo root: `npx tauri init --ci --app-name inkferris --window-title Inkferris --frontend-dist ../dist --dev-url http://localhost:1420 --before-dev-command "npm run dev" --before-build-command "npm run build"`
Expected: `src-tauri/` created with `Cargo.toml`, `tauri.conf.json`, `capabilities/default.json`, `src/main.rs`, `src/lib.rs`.

- [ ] **Step 2: Add the dialog plugin**

Run: `cd src-tauri && cargo add tauri-plugin-dialog && cd ..`
In `src-tauri/src/lib.rs`, register it in the builder chain: `.plugin(tauri_plugin_dialog::init())`.
In `src-tauri/capabilities/default.json`, add `"dialog:default"` to `permissions`.

- [ ] **Step 3: Set identity and security config in `src-tauri/tauri.conf.json`**

- `productName`: `"Inkferris"`, `identifier`: `"com.devarista.inkferris"`, window `title`: `"Inkferris"`, window `width` 1200, `height` 800.
- Under `app.security`:

```json
"csp": "default-src 'self'; img-src 'self' asset: http://asset.localhost data:; style-src 'self' 'unsafe-inline'; connect-src ipc: http://ipc.localhost",
"assetProtocol": { "enable": true, "scope": [] }
```

- [ ] **Step 4: Verify the dev window**

Run: `npm run tauri dev`
Expected: a window titled "Inkferris" shows "Inkferris". Close it. (First run compiles Rust and can take several minutes.)
Run: `cd src-tauri && cargo check && cd ..`
Expected: compiles clean.

- [ ] **Step 5: Commit**

```bash
git add src-tauri package.json package-lock.json
git commit -m "feat: add Tauri shell for Inkferris"
```

(`src-tauri/Cargo.lock` is generated on the first `cargo` run and is committed with `src-tauri` for reproducible builds.)

---

### Task 3: Vault state and path confinement

**Files:**
- Create: `src-tauri/src/errors.rs`, `src-tauri/src/vault.rs`
- Modify: `src-tauri/src/lib.rs` (declare the modules)

**Interfaces:**
- Consumes: nothing from earlier tasks but the `src-tauri` crate.
- Produces:
  - `errors::CommandError` — an enum implementing `serde::Serialize` (Tauri turns it into a rejected promise) with variants `OutsideVault`, `NoVault`, `Io(String)`, `NotUtf8`, `Conflict`.
  - `vault::VaultState` — `Default`-constructible `tauri::State` type holding `Mutex<Option<PathBuf>>`.
  - `vault::set_root(&VaultState, PathBuf)` and `vault::resolve(&VaultState, &Path) -> Result<PathBuf, CommandError>`.

- [ ] **Step 1: Write the failing tests for `resolve`**

Append to `src-tauri/src/vault.rs`:

```rust
#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn state_with(root: &std::path::Path) -> VaultState {
        let s = VaultState::default();
        set_root(&s, root.to_path_buf());
        s
    }

    #[test]
    fn relative_path_inside_vault_resolves() {
        let root = std::env::temp_dir().join("inkferris-vault-rel");
        std::fs::create_dir_all(root.join("sub")).unwrap();
        let s = state_with(&root);
        let got = resolve(&s, std::path::Path::new("sub/a.md")).unwrap();
        assert_eq!(got, root.join("sub/a.md"));
    }

    #[test]
    fn parent_traversal_is_rejected() {
        let root = std::env::temp_dir().join("inkferris-vault-dotdot");
        std::fs::create_dir_all(&root).unwrap();
        let s = state_with(&root);
        let err = resolve(&s, std::path::Path::new("../escape.md")).unwrap_err();
        assert!(matches!(err, crate::errors::CommandError::OutsideVault));
    }

    #[test]
    fn absolute_path_outside_vault_is_rejected() {
        let root = std::env::temp_dir().join("inkferris-vault-abs");
        std::fs::create_dir_all(&root).unwrap();
        let s = state_with(&root);
        let outside = std::env::temp_dir().join("elsewhere.md");
        let err = resolve(&s, &outside).unwrap_err();
        assert!(matches!(err, crate::errors::CommandError::OutsideVault));
    }

    #[test]
    fn resolve_without_vault_errors() {
        let s = VaultState::default();
        let err = resolve(&s, std::path::Path::new("a.md")).unwrap_err();
        assert!(matches!(err, crate::errors::CommandError::NoVault));
    }
}
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd src-tauri && cargo test vault`
Expected: FAIL to compile: `VaultState`, `set_root`, `resolve` not defined.

- [ ] **Step 3: Implement `errors.rs`**

```rust
use serde::Serialize;

#[derive(Debug, Serialize)]
pub enum CommandError {
    OutsideVault,
    NoVault,
    Io(String),
    NotUtf8,
    Conflict,
}
```

Add `serde = { version = "1", features = ["derive"] }` if `cargo add serde` was not already pulled in by Tauri (it is a transitive dependency; declare it explicitly: `cargo add serde --features derive`).

- [ ] **Step 4: Implement `vault.rs`**

Above the tests module:

```rust
use crate::errors::CommandError;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

#[derive(Default)]
pub struct VaultState(pub Mutex<Option<PathBuf>>);

pub fn set_root(state: &VaultState, root: PathBuf) {
    *state.0.lock().unwrap() = Some(root);
}

pub fn resolve(state: &VaultState, path: &Path) -> Result<PathBuf, CommandError> {
    let root = state.0.lock().unwrap().clone().ok_or(CommandError::NoVault)?;
    let root = root.canonicalize().map_err(|e| CommandError::Io(e.to_string()))?;
    // Join relative paths onto the root; absolute paths stay as given.
    let candidate = if path.is_absolute() { path.to_path_buf() } else { root.join(path) };
    // Canonicalize the nearest existing ancestor, then re-append the rest,
    // so writes to not-yet-existing files are still checked.
    let mut existing = candidate.as_path();
    let mut rest: Vec<&std::ffi::OsStr> = Vec::new();
    while !existing.exists() {
        rest.push(existing.file_name().ok_or(CommandError::OutsideVault)?);
        existing = existing.parent().ok_or(CommandError::OutsideVault)?;
    }
    let mut canon = existing.canonicalize().map_err(|e| CommandError::Io(e.to_string()))?;
    for part in rest.iter().rev() {
        canon.push(part);
    }
    if canon.starts_with(&root) {
        Ok(canon)
    } else {
        Err(CommandError::OutsideVault)
    }
}
```

- [ ] **Step 5: Declare the modules in `lib.rs`**

Add at the top of `src-tauri/src/lib.rs`:

```rust
pub mod errors;
pub mod vault;
```

- [ ] **Step 6: Run the tests to verify they pass**

Run: `cd src-tauri && cargo test vault`
Expected: 4 passed.

- [ ] **Step 7: Commit**

```bash
git add src-tauri/src/errors.rs src-tauri/src/vault.rs src-tauri/src/lib.rs src-tauri/Cargo.toml src-tauri/Cargo.lock
git commit -m "feat: vault state with path confinement"
```

---

### Task 4: Byte-faithful note reading

**Files:**
- Create: `src-tauri/src/note.rs`
- Modify: `src-tauri/src/lib.rs` (`pub mod note;`)

**Interfaces:**
- Consumes: `errors::CommandError`.
- Produces:
  - `note::LineEnding { Lf, Crlf }` (serde-serializable as `"LF"` / `"CRLF"`).
  - `note::NoteFile { text: String, line_ending: LineEnding, has_bom: bool, mtime_ms: u64 }` (serde `Serialize`).
  - `note::read_note(path: &Path) -> Result<NoteFile, CommandError>`.

- [ ] **Step 1: Write the failing tests**

Append to `src-tauri/src/note.rs`:

```rust
#[cfg(test)]
mod tests {
    use super::*;
    use crate::errors::CommandError;

    fn tmp(name: &str, bytes: &[u8]) -> std::path::PathBuf {
        let p = std::env::temp_dir().join(format!("inkferris-{name}.md"));
        std::fs::write(&p, bytes).unwrap();
        p
    }

    #[test]
    fn reads_lf_file() {
        let p = tmp("lf", b"# hi\nbody\n");
        let n = read_note(&p).unwrap();
        assert_eq!(n.text, "# hi\nbody\n");
        assert!(matches!(n.line_ending, LineEnding::Lf));
        assert!(!n.has_bom);
    }

    #[test]
    fn detects_crlf_and_bom() {
        let p = tmp("crlf", b"\xEF\xBB\xBF# hi\r\nbody\r\n");
        let n = read_note(&p).unwrap();
        assert_eq!(n.text, "# hi\nbody\n");
        assert!(matches!(n.line_ending, LineEnding::Crlf));
        assert!(n.has_bom);
    }

    #[test]
    fn rejects_non_utf8() {
        let p = tmp("latin1", &[b'c', b'a', b'f', 0xE9]);
        let err = read_note(&p).unwrap_err();
        assert!(matches!(err, CommandError::NotUtf8));
    }

    #[test]
    fn mtime_is_set() {
        let p = tmp("mtime", b"x");
        assert!(read_note(&p).unwrap().mtime_ms > 0);
    }
}
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd src-tauri && cargo test note`
Expected: FAIL to compile: `read_note`, `LineEnding`, `NoteFile` not defined.

- [ ] **Step 3: Implement `note.rs`**

Above the tests:

```rust
use crate::errors::CommandError;
use serde::Serialize;
use std::path::Path;
use std::time::UNIX_EPOCH;

#[derive(Debug, PartialEq, Serialize)]
pub enum LineEnding {
    Lf,
    Crlf,
}

#[derive(Debug, Serialize)]
pub struct NoteFile {
    pub text: String,
    pub line_ending: LineEnding,
    pub has_bom: bool,
    pub mtime_ms: u64,
}

pub fn mtime_ms(path: &Path) -> Result<u64, CommandError> {
    let t = std::fs::metadata(path)
        .map_err(|e| CommandError::Io(e.to_string()))?
        .modified()
        .map_err(|e| CommandError::Io(e.to_string()))?
        .duration_since(UNIX_EPOCH)
        .map_err(|e| CommandError::Io(e.to_string()))?;
    Ok(t.as_millis() as u64)
}

pub fn read_note(path: &Path) -> Result<NoteFile, CommandError> {
    let bytes = std::fs::read(path).map_err(|e| CommandError::Io(e.to_string()))?;
    let mtime = mtime_ms(path)?;
    let (has_bom, rest) = match bytes.strip_prefix(b"\xEF\xBB\xBF".as_slice()) {
        Some(r) => (true, r),
        None => (false, bytes.as_slice()),
    };
    let raw = std::str::from_utf8(rest).map_err(|_| CommandError::NotUtf8)?;
    let line_ending = if raw.contains("\r\n") { LineEnding::Crlf } else { LineEnding::Lf };
    let text = raw.replace("\r\n", "\n");
    Ok(NoteFile { text, line_ending, has_bom, mtime_ms: mtime })
}
```

- [ ] **Step 4: Declare the module in `lib.rs`**

Add `pub mod note;` next to the other module declarations.

- [ ] **Step 5: Run the tests to verify they pass**

Run: `cd src-tauri && cargo test note`
Expected: 4 passed.

- [ ] **Step 6: Commit**

```bash
git add src-tauri/src/note.rs src-tauri/src/lib.rs
git commit -m "feat: byte-faithful note reading with encoding detection"
```

---

### Task 5: Conflict-checked, byte-faithful writing

**Files:**
- Modify: `src-tauri/src/note.rs`

**Interfaces:**
- Consumes: `note::NoteFile`, `note::LineEnding`, `note::mtime_ms` from Task 4.
- Produces: `note::write_note(path: &Path, text: &str, line_ending: &LineEnding, has_bom: bool, expected_mtime_ms: u64) -> Result<u64, CommandError>` returning the new mtime, or `CommandError::Conflict` when the file changed on disk.

- [ ] **Step 1: Write the failing tests**

Add to the tests module in `note.rs`:

```rust
    #[test]
    fn round_trip_preserves_crlf_and_bom() {
        let p = tmp("roundtrip", b"\xEF\xBB\xBFa\r\nb\r\n");
        let n = read_note(&p).unwrap();
        // User edited: new line added, editor text is LF-only.
        write_note(&p, "a\nb\nc\n", &n.line_ending, n.has_bom, n.mtime_ms).unwrap();
        let on_disk = std::fs::read(&p).unwrap();
        assert_eq!(on_disk, b"\xEF\xBB\xBFa\r\nb\r\nc\r\n");
    }

    #[test]
    fn stale_mtime_is_a_conflict_and_leaves_file() {
        let p = tmp("conflict", b"original\n");
        let n = read_note(&p).unwrap();
        std::thread::sleep(std::time::Duration::from_millis(20));
        std::fs::write(&p, b"changed by another editor\n").unwrap();
        let err = write_note(&p, "mine\n", &n.line_ending, n.has_bom, n.mtime_ms).unwrap_err();
        assert!(matches!(err, CommandError::Conflict));
        assert_eq!(std::fs::read(&p).unwrap(), b"changed by another editor\n");
    }
```

- [ ] **Step 2: Run the tests to verify they fail**

Run: `cd src-tauri && cargo test note::tests::round_trip`
Expected: FAIL to compile: `write_note` not defined.

- [ ] **Step 3: Implement `write_note`**

Add to `note.rs`:

```rust
pub fn write_note(
    path: &Path,
    text: &str,
    line_ending: &LineEnding,
    has_bom: bool,
    expected_mtime_ms: u64,
) -> Result<u64, CommandError> {
    if path.exists() && mtime_ms(path)? != expected_mtime_ms {
        return Err(CommandError::Conflict);
    }
    let body = match line_ending {
        LineEnding::Lf => text.to_string(),
        LineEnding::Crlf => text.replace('\n', "\r\n"),
    };
    let mut out = Vec::new();
    if has_bom {
        out.extend_from_slice(b"\xEF\xBB\xBF");
    }
    out.extend_from_slice(body.as_bytes());
    std::fs::write(path, out).map_err(|e| CommandError::Io(e.to_string()))?;
    mtime_ms(path)
}
```

- [ ] **Step 4: Run the tests to verify they pass**

Run: `cd src-tauri && cargo test note`
Expected: 6 passed.

- [ ] **Step 5: Commit**

```bash
git add src-tauri/src/note.rs
git commit -m "feat: conflict-checked byte-faithful note writing"
```

---

### Task 6: Backend commands

**Files:**
- Create: `src-tauri/src/commands.rs`
- Modify: `src-tauri/src/lib.rs` (`pub mod commands;`, `.manage(vault::VaultState::default())`, `.invoke_handler(...)`)

**Interfaces:**
- Consumes: `vault::{VaultState, set_root, resolve}`, `note::{read_note, write_note, NoteFile, LineEnding}`, `errors::CommandError`.
- Produces (the exact `invoke` names and argument keys the frontend uses in Task 7):
  - `set_vault(path: string) -> void`
  - `list_notes() -> [{ path: string, name: string }]` (`path` is vault-relative, `/`-separated, sorted)
  - `read_note(path: string) -> { text, line_ending: "LF"|"CRLF", has_bom, mtime_ms }`
  - `write_note(path, text, line_ending, has_bom, expected_mtime_ms) -> number` (new mtime)
  - `create_note(name: string) -> string` (vault-relative path; rejects existing files and names with path separators)

- [ ] **Step 1: Implement `commands.rs`**

No unit tests here (thin glue; its logic is already covered in Tasks 3–5). Manual check comes in Task 12.

```rust
use crate::errors::CommandError;
use crate::note::{self, LineEnding, NoteFile};
use crate::vault::{self, VaultState};
use serde::Serialize;
use std::path::{Path, PathBuf};
use tauri::State;

#[derive(Serialize)]
pub struct NoteEntry {
    pub path: String,
    pub name: String,
}

#[tauri::command]
pub fn set_vault(path: PathBuf, state: State<'_, VaultState>) -> Result<(), CommandError> {
    let canon = path.canonicalize().map_err(|e| CommandError::Io(e.to_string()))?;
    vault::set_root(&state, canon);
    Ok(())
}

fn walk(root: &Path, dir: &Path, out: &mut Vec<NoteEntry>) -> Result<(), CommandError> {
    let entries = std::fs::read_dir(dir).map_err(|e| CommandError::Io(e.to_string()))?;
    for entry in entries {
        let entry = entry.map_err(|e| CommandError::Io(e.to_string()))?;
        let p = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if name.starts_with('.') {
            continue;
        }
        if p.is_dir() {
            walk(root, &p, out)?;
        } else if p.extension().is_some_and(|e| e == "md") {
            let rel = p.strip_prefix(root).unwrap().to_string_lossy().replace('\\', "/");
            out.push(NoteEntry { path: rel, name });
        }
    }
    Ok(())
}

#[tauri::command]
pub fn list_notes(state: State<'_, VaultState>) -> Result<Vec<NoteEntry>, CommandError> {
    let root = state.0.lock().unwrap().clone().ok_or(CommandError::NoVault)?;
    let mut out = Vec::new();
    walk(&root, &root, &mut out)?;
    out.sort_by(|a, b| a.path.cmp(&b.path));
    Ok(out)
}

#[tauri::command]
pub fn read_note(path: PathBuf, state: State<'_, VaultState>) -> Result<NoteFile, CommandError> {
    note::read_note(&vault::resolve(&state, &path)?)
}

#[tauri::command]
pub fn write_note(
    path: PathBuf,
    text: String,
    line_ending: LineEnding,
    has_bom: bool,
    expected_mtime_ms: u64,
    state: State<'_, VaultState>,
) -> Result<u64, CommandError> {
    note::write_note(&vault::resolve(&state, &path)?, &text, &line_ending, has_bom, expected_mtime_ms)
}

#[tauri::command]
pub fn create_note(name: String, state: State<'_, VaultState>) -> Result<String, CommandError> {
    let root = state.0.lock().unwrap().clone().ok_or(CommandError::NoVault)?;
    if name.contains('/') || name.contains('\\') {
        return Err(CommandError::OutsideVault);
    }
    let file_name = if name.ends_with(".md") { name } else { format!("{name}.md") };
    let full = vault::resolve(&state, Path::new(&file_name))?;
    if full.exists() {
        return Err(CommandError::Io("note already exists".into()));
    }
    std::fs::write(&full, b"").map_err(|e| CommandError::Io(e.to_string()))?;
    let rel = full.strip_prefix(&root).unwrap().to_string_lossy().replace('\\', "/");
    Ok(rel)
}
```

`PathBuf` arguments accept plain strings from `invoke`; `LineEnding` deserializes from `"LF"`/`"CRLF"`, so add `Deserialize` to its derive in `note.rs`.

- [ ] **Step 2: Register everything in `lib.rs`**

In the builder chain:

```rust
.manage(vault::VaultState::default())
.invoke_handler(tauri::generate_handler![
    commands::set_vault,
    commands::list_notes,
    commands::read_note,
    commands::write_note,
    commands::create_note
])
```

Add `pub mod commands;`.

- [ ] **Step 3: Verify it compiles**

Run: `cd src-tauri && cargo check`
Expected: no errors, no warnings.

- [ ] **Step 4: Commit**

```bash
git add src-tauri/src/commands.rs src-tauri/src/lib.rs src-tauri/src/note.rs
git commit -m "feat: Tauri commands for vault, list, read, write, create"
```

---

### Task 7: Frontend API layer

**Files:**
- Create: `src/lib/api.ts`

**Interfaces:**
- Consumes: Task 6's command names and argument keys.
- Produces (the types every later frontend task imports from `$lib/api`):

```ts
export type NoteEntry = { path: string; name: string }
export type LineEnding = 'LF' | 'CRLF'
export type NoteFile = { text: string; line_ending: LineEnding; has_bom: boolean; mtime_ms: number }
export class VaultError extends Error { kind: 'OutsideVault' | 'NoVault' | 'Io' | 'NotUtf8' | 'Conflict' | 'Unknown' }

export async function openVault(): Promise<string | null>       // folder picker, then set_vault; returns the root or null if cancelled
export async function listNotes(): Promise<NoteEntry[]>
export async function readNote(path: string): Promise<NoteFile>
export async function writeNote(path: string, text: string, n: NoteFile): Promise<NoteFile>  // returns updated NoteFile (new mtime)
export async function createNote(name: string): Promise<string>
```

- [ ] **Step 1: Implement `src/lib/api.ts`**

```ts
import { invoke } from '@tauri-apps/api/core'
import { open } from '@tauri-apps/plugin-dialog'

export type NoteEntry = { path: string; name: string }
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

export async function openVault(): Promise<string | null> {
  const picked = await open({ directory: true, multiple: false, title: 'Open vault folder' })
  if (!picked) return null
  await call<void>('set_vault', { path: picked })
  return picked
}

export const listNotes = () => call<NoteEntry[]>('list_notes')

export const readNote = (path: string) => call<NoteFile>('read_note', { path })

export async function writeNote(path: string, text: string, n: NoteFile): Promise<NoteFile> {
  const mtime_ms = await call<number>('write_note', {
    path, text, lineEnding: n.line_ending, hasBom: n.has_bom, expectedMtimeMs: n.mtime_ms,
  })
  return { ...n, text, mtime_ms }
}

export const createNote = (name: string) => call<string>('create_note', { name })
```

Note: Tauri converts camelCase JS argument keys to the snake_case Rust parameter names (`lineEnding` → `line_ending`), so the keys above match Task 6's signatures.

- [ ] **Step 2: Verify types**

Run: `npm run check`
Expected: 0 errors.

- [ ] **Step 3: Commit**

```bash
git add src/lib/api.ts
git commit -m "feat: typed frontend API layer over Tauri commands"
```

---

### Task 8: Markdown rendering

**Files:**
- Create: `src/lib/markdown.ts`

**Interfaces:**
- Consumes: Tauri's `convertFileSrc` from `@tauri-apps/api/core`.
- Produces: `renderMarkdown(source: string, noteDir: string, vaultRoot: string) -> string` (sanitized HTML).

- [ ] **Step 1: Implement `src/lib/markdown.ts`**

```ts
import { marked } from 'marked'
import DOMPurify from 'dompurify'
import { convertFileSrc } from '@tauri-apps/api/core'

marked.use({ gfm: true })

// Resolve a relative image path against the note's directory (or the
// vault root when it starts with "/") and turn it into an asset URL.
function resolveImage(src: string, noteDir: string, vaultRoot: string): string {
  if (/^(https?:|data:|asset:)/.test(src)) return src
  const base = src.startsWith('/') ? vaultRoot : noteDir
  const parts = (base.replace(/\\/g, '/') + '/' + src.replace(/^\//, '')).split('/')
  const out: string[] = []
  for (const p of parts) {
    if (p === '..') out.pop()
    else if (p !== '.' && p !== '') out.push(p)
  }
  const abs = out.join('/')
  return convertFileSrc(abs)
}

export function renderMarkdown(source: string, noteDir: string, vaultRoot: string): string {
  const html = marked.parse(source, { async: false }) as string
  const doc = new DOMParser().parseFromString(html, 'text/html')
  for (const img of doc.querySelectorAll('img')) {
    const src = img.getAttribute('src')
    if (src) img.setAttribute('src', resolveImage(src, noteDir, vaultRoot))
  }
  const clean = DOMPurify.sanitize(doc.body.innerHTML, { USE_PROFILES: { html: true } })
  return clean
}
```

DOMPurify runs *after* the `src` rewrite so only sanitized markup reaches the DOM; it keeps `asset:` sources because the CSP (Task 2) allows them.

- [ ] **Step 2: Verify types**

Run: `npm run check`
Expected: 0 errors.

- [ ] **Step 3: Commit**

```bash
git add src/lib/markdown.ts
git commit -m "feat: sanitized GFM rendering with vault-scoped image paths"
```

---

### Task 9: Markdown rendering tests (security)

**Files:**
- Create: `src/lib/markdown.test.ts`
- Modify: `package.json` (test script + vitest)

**Interfaces:**
- Consumes: `renderMarkdown` from Task 8.
- Produces: `npm test` running vitest.

- [ ] **Step 1: Add the test runner**

Run: `npm install -D vitest jsdom`.
Add to `package.json` scripts: `"test": "vitest run"`.
Add `vitest.config.ts`:

```ts
import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: { environment: 'jsdom' },
})
```

(Tauri's `convertFileSrc` is unavailable in tests; mock it, as the test does below.)

- [ ] **Step 2: Write the failing tests**

`src/lib/markdown.test.ts`:

```ts
import { describe, it, expect, vi } from 'vitest'

vi.mock('@tauri-apps/api/core', () => ({
  convertFileSrc: (p: string) => `asset://localhost/${encodeURIComponent(p)}`,
}))

import { renderMarkdown } from './markdown'

const render = (md: string) => renderMarkdown(md, 'D:/vault/notes', 'D:/vault')

describe('renderMarkdown', () => {
  it('renders GFM tables', () => {
    expect(render('| a | b |\n|---|---|\n| 1 | 2 |')).toContain('<table>')
  })

  it('renders task lists', () => {
    expect(render('- [x] done')).toContain('checkbox')
  })

  it('strips script tags', () => {
    const html = render('<script>alert(1)</script>hi')
    expect(html).not.toContain('<script')
    expect(html).toContain('hi')
  })

  it('strips event handler attributes', () => {
    expect(render('<img src="x" onerror="alert(1)">')).not.toContain('onerror')
  })

  it('strips javascript: links', () => {
    expect(render('[click](javascript:alert(1))')).not.toContain('javascript:')
  })

  it('rewrites relative image paths against the note directory', () => {
    const html = render('![a](img/pic.png)', 'D:/vault/notes', 'D:/vault')
    expect(decodeURIComponent(html)).toContain('D:/vault/notes/img/pic.png')
  })

  it('rewrites root-relative image paths against the vault root', () => {
    const html = render('![a](/assets/pic.png)', 'D:/vault/notes', 'D:/vault')
    expect(decodeURIComponent(html)).toContain('D:/vault/assets/pic.png')
  })

  it('resolves parent segments against the note directory', () => {
    const html = render('![a](../assets/pic.png)', 'D:/vault/notes/sub', 'D:/vault')
    expect(decodeURIComponent(html)).toContain('D:/vault/notes/assets/pic.png')
  })

  it('clamps parent segments at the vault root', () => {
    const html = render('![a](../../../../etc/passwd.png)', 'D:/vault/notes', 'D:/vault')
    expect(decodeURIComponent(html)).toContain('D:/vault/etc/passwd.png')
    expect(decodeURIComponent(html)).not.toContain('D:/etc/passwd.png')
  })
})
```

- [ ] **Step 3: Run the tests to verify they fail**

Run: `npm test`
Expected: FAIL on `clamps parent segments at the vault root` (the Task 8 `resolveImage` pops past the vault root for `..` instead of clamping) and on `strips javascript: links` if DOMPurify's default URI regex is used as-is. The GFM, script and event-handler tests pass.

- [ ] **Step 4: Fix the failures**

In `markdown.ts`, clamp `..` at the vault root in `resolveImage` (only pop when the result would stay under the base):

```ts
for (const p of parts) {
  if (p === '..') { if (out.length > 0) out.pop() }
  else if (p !== '.' && p !== '') out.push(p)
}
```

and pass an explicit URI allowlist to the sanitizer:

```ts
const clean = DOMPurify.sanitize(doc.body.innerHTML, {
  USE_PROFILES: { html: true },
  ALLOWED_URI_REGEXP: /^(?:(?:https?|mailto|asset|data):|[^a-z]|[a-z+.-]+(?:[^a-z+.\-:]|$))/i,
})
```

(The `asset` scheme must be listed or every local image is stripped; `javascript:` is not in the list, so those links are stripped.)

- [ ] **Step 5: Run the tests to verify they pass**

Run: `npm test`
Expected: 9 passed.

- [ ] **Step 6: Commit**

```bash
git add package.json package-lock.json vitest.config.ts src/lib/markdown.test.ts src/lib/markdown.ts
git commit -m "test: markdown rendering and XSS sanitization"
```

---

### Task 10: Editor component

**Files:**
- Create: `src/lib/editor.ts`, `src/lib/Editor.tsx`

**Interfaces:**
- Consumes: `codemirror` packages from Task 1.
- Produces: `<Editor value onChange />` where `value: string` is the document and `onChange(text: string)` fires on every edit.

- [ ] **Step 1: Implement `src/lib/editor.ts`**

```ts
import { EditorView, basicSetup } from 'codemirror'
import { markdown } from '@codemirror/lang-markdown'
import { EditorState } from '@codemirror/state'

export function createEditor(parent: HTMLElement, doc: string, onChange: (text: string) => void): EditorView {
  return new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [
        basicSetup,
        markdown(),
        EditorView.updateListener.of((u) => {
          if (u.docChanged) onChange(u.state.doc.toString())
        }),
      ],
    }),
  })
}

export function setDoc(view: EditorView, doc: string): void {
  if (view.state.doc.toString() === doc) return
  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: doc } })
}
```

- [ ] **Step 2: Implement `src/lib/Editor.tsx`**

```tsx
import { useEffect, useRef } from 'react'
import type { EditorView } from '@codemirror/view'
import { createEditor, setDoc } from './editor'

type Props = { value: string; onChange: (text: string) => void }

export default function Editor({ value, onChange }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView>()
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  useEffect(() => {
    view.current = createEditor(host.current!, value, (t) => onChangeRef.current(t))
    return () => view.current?.destroy()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- mount once
  }, [])

  // Re-set the document only when the parent loads a different note,
  // never on every keystroke (the editor is the source of truth while typing).
  useEffect(() => {
    if (view.current) setDoc(view.current, value)
  }, [value])

  return <div ref={host} className="editor" style={{ height: '100%', overflow: 'auto' }} />
}
```

- [ ] **Step 3: Verify types and build**

Run: `npm run check && npm run build`
Expected: 0 errors, build exits 0.

- [ ] **Step 4: Commit**

```bash
git add src/lib/editor.ts src/lib/Editor.tsx
git commit -m "feat: CodeMirror 6 markdown editor component"
```

---

### Task 11: App shell: vault, note list, preview, save, unsaved-edit guards (React)

**Files:**
- Create: `src/lib/NoteList.tsx`, `src/lib/Preview.tsx`, `src/lib/ConfirmDialog.tsx`, `src/lib/confirm.ts`
- Modify: `src/App.tsx`, `src/app.css`

**Interfaces:**
- Consumes: `$lib/api` (Task 7), `renderMarkdown` (Task 8), `<Editor>` (Task 10).
- Produces: the complete v1 app; Task 12 only verifies it.

- [ ] **Step 1: Implement `src/lib/confirm.ts`**

```ts
type Choice = 'save' | 'discard' | 'cancel'
let ask: ((msg: string) => Promise<Choice>) | null = null

export function registerConfirm(fn: (msg: string) => Promise<Choice>) { ask = fn }
export const confirmUnsaved: (msg: string) => Promise<Choice> =
  (msg) => ask ? ask(msg) : Promise.resolve('cancel')
```

- [ ] **Step 2: Implement `src/lib/ConfirmDialog.tsx`**

```tsx
import { useEffect, useState } from 'react'
import { registerConfirm } from './confirm'

type Choice = 'save' | 'discard' | 'cancel'

export default function ConfirmDialog() {
  const [message, setMessage] = useState('')
  const [resolver, setResolver] = useState<((c: Choice) => void) | null>(null)

  useEffect(() => {
    registerConfirm((msg) =>
      new Promise<Choice>((r) => {
        setMessage(msg)
        setResolver(() => r)
      }),
    )
  }, [])

  if (!message) return null
  const pick = (c: Choice) => { resolver?.(c); setResolver(null); setMessage('') }
  return (
    <div className="overlay">
      <div className="dialog">
        <p>{message}</p>
        <div className="actions">
          <button onClick={() => pick('save')}>Save</button>
          <button onClick={() => pick('discard')}>Discard</button>
          <button onClick={() => pick('cancel')}>Cancel</button>
        </div>
      </div>
    </div>
  )
}
```

Style (in `src/app.css`): `.overlay { position: fixed; inset: 0; background: rgba(0,0,0,.4); display: grid; place-items: center; }` and a small card for `.dialog` (`background: white; padding: 1rem 1.25rem; border-radius: 8px; min-width: 280px;`).

- [ ] **Step 3: Implement `src/lib/NoteList.tsx`**

```tsx
import { useState } from 'react'
import type { NoteEntry } from './api'

type Props = {
  notes: NoteEntry[]; current: string | null
  onOpen: (path: string) => void; onCreate: (name: string) => void
}

export default function NoteList({ notes, current, onOpen, onCreate }: Props) {
  const [newName, setNewName] = useState('')
  function submit(e: React.FormEvent) {
    e.preventDefault()
    const name = newName.trim()
    if (name) { onCreate(name); setNewName('') }
  }
  return (
    <aside>
      <ul>
        {notes.map((n) => (
          <li key={n.path}>
            <button className={n.path === current ? 'active' : ''} onClick={() => onOpen(n.path)}>
              {n.path}
            </button>
          </li>
        ))}
      </ul>
      <form onSubmit={submit}>
        <input value={newName} onChange={(e) => setNewName(e.target.value)} placeholder="new note.md" />
        <button type="submit">Create</button>
      </form>
    </aside>
  )
}
```

- [ ] **Step 4: Implement `src/lib/Preview.tsx`**

```tsx
import { useEffect, useState } from 'react'
import { renderMarkdown } from './markdown'

type Props = { source: string; noteDir: string; vaultRoot: string }

export default function Preview({ source, noteDir, vaultRoot }: Props) {
  const [html, setHtml] = useState('')
  // Debounce so a large note does not re-render on every keystroke.
  useEffect(() => {
    const t = setTimeout(() => setHtml(renderMarkdown(source, noteDir, vaultRoot)), 150)
    return () => clearTimeout(t)
  }, [source, noteDir, vaultRoot])
  return <article className="preview" dangerouslySetInnerHTML={{ __html: html }} />
}
```

`dangerouslySetInnerHTML` is safe here only because `renderMarkdown` sanitizes with DOMPurify (Task 8). If that ever changes, this is the injection point.

- [ ] **Step 5: Implement `src/App.tsx`**

```tsx
import { useCallback, useEffect, useState } from 'react'
import { openVault, listNotes, readNote, writeNote, createNote, VaultError,
         type NoteEntry, type NoteFile } from './lib/api'
import Editor from './lib/Editor'
import Preview from './lib/Preview'
import NoteList from './lib/NoteList'
import ConfirmDialog from './lib/ConfirmDialog'
import { confirmUnsaved } from './lib/confirm'
import { getCurrentWindow } from '@tauri-apps/api/window'

export default function App() {
  const [vault, setVault] = useState<string | null>(null)
  const [notes, setNotes] = useState<NoteEntry[]>([])
  const [current, setCurrent] = useState<string | null>(null)   // vault-relative path
  const [note, setNote] = useState<NoteFile | null>(null)       // last read/saved version
  const [draft, setDraft] = useState('')                        // editor text
  const [error, setError] = useState('')
  const dirty = note !== null && draft !== note.text

  const noteDir = current && vault
    ? vault.replace(/\\/g, '/') + '/' + current.split('/').slice(0, -1).join('/')
    : vault ?? ''

  function message(e: unknown): string {
    if (e instanceof VaultError) {
      if (e.kind === 'NotUtf8') return 'This file is not UTF-8 text, so it cannot be opened safely.'
      return e.message
    }
    return String(e)
  }

  const save = useCallback(async (): Promise<boolean> => {
    if (!current || !note || !dirty) return true
    try {
      setNote(await writeNote(current, draft, note))
      setError('')
      return true
    } catch (e) {
      if (e instanceof VaultError && e.kind === 'Conflict') {
        if (confirm(`"${current}" changed on disk since you opened it.\nOverwrite with your version?`)) {
          setNote({ ...note, mtime_ms: (await readNote(current)).mtime_ms })
          return false // the user presses save again; state now has the fresh mtime
        }
        const fresh = await readNote(current)
        setNote(fresh)
        setDraft(fresh.text)
        return true
      }
      setError(message(e))
      return false
    }
  }, [current, note, draft, dirty])

  const canLeave = useCallback(async (): Promise<boolean> => {
    if (!dirty) return true
    const choice = await confirmUnsaved(`"${current}" has unsaved changes.`)
    if (choice === 'cancel') return false
    if (choice === 'discard') return true
    return save()
  }, [dirty, current, save])

  async function openFolder() {
    if (!(await canLeave())) return
    const root = await openVault()
    if (!root) return
    setVault(root)
    setNotes(await listNotes())
    setCurrent(null); setNote(null); setDraft('')
  }

  async function choose(path: string) {
    if (path === current || !(await canLeave())) return
    try {
      const n = await readNote(path)
      setNote(n)
      setDraft(n.text)
      setCurrent(path)
      setError('')
    } catch (e) { setError(message(e)) }
  }

  async function create(name: string) {
    if (!(await canLeave())) return
    try {
      const path = await createNote(name)
      setNotes(await listNotes())
      await choose(path)
    } catch (e) { setError(message(e)) }
  }

  useEffect(() => {
    let unlisten: (() => void) | undefined
    let disposed = false
    getCurrentWindow().onCloseRequested(async (event) => {
      if (!(await canLeave())) event.preventDefault()
    }).then((u) => {
      if (disposed) u()
      else unlisten = u
    })
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save() }
    }
    window.addEventListener('keydown', key)
    return () => { disposed = true; unlisten?.(); window.removeEventListener('keydown', key) }
  }, [canLeave, save])

  return (
    <>
      <ConfirmDialog />
      <div className="app">
        <header>
          <button onClick={openFolder}>Open Vault</button>
          <span className="name">{current ?? (vault ? 'pick a note' : 'no vault open')}{dirty ? ' *' : ''}</span>
          <button onClick={() => save()} disabled={!dirty}>Save</button>
        </header>
        {error && <p className="error">{error}</p>}
        <div className="body">
          {vault && <NoteList notes={notes} current={current} onOpen={choose} onCreate={create} />}
          <div className="editor-pane">
            {note && <Editor value={note.text} onChange={setDraft} />}
          </div>
          <div className="preview-pane">
            {vault && <Preview source={draft} noteDir={noteDir} vaultRoot={vault} />}
          </div>
        </div>
      </div>
    </>
  )
}
```

Note the conflict path: after the user confirms overwrite, state is updated with the fresh mtime and `save` returns `false` without writing; pressing Save again writes. This keeps the write explicit and never silently overwrites.

Because the editor component sets its document when `value` changes, and `value` is `note.text` (the last saved version), typing updates `draft` without touching `note.text`, so the editor is never re-set mid-typing.

`onCloseRequested` comes from `@tauri-apps/api/window` and is covered by the `core:window:default` permission in the default capability.

- [ ] **Step 6: Layout CSS in `src/app.css`**

```css
.app { display: flex; flex-direction: column; height: 100%; }
header { display: flex; gap: .75rem; align-items: center; padding: .5rem .75rem; border-bottom: 1px solid #8884; }
header .name { flex: 1; font-weight: 600; }
.body { flex: 1; display: grid; grid-template-columns: 220px 1fr 1fr; min-height: 0; }
.editor-pane, .preview-pane { min-width: 0; overflow: hidden; }
.preview-pane { border-left: 1px solid #8884; }
.error { color: #c0392b; padding: 0 .75rem; }
```

- [ ] **Step 7: Verify types and build**

Run: `npm run check && npm run build && npm test`
Expected: check 0 errors; build exits 0; 9 markdown tests pass.

- [ ] **Step 8: Commit**

```bash
git add src/App.tsx src/app.css src/lib/NoteList.tsx src/lib/Preview.tsx src/lib/ConfirmDialog.tsx src/lib/confirm.ts
git commit -m "feat: full app shell with vault, editor, preview and unsaved-edit guards"
```

---

### Task 12: End-to-end verification

**Files:**
- Create: `docs/superpowers/verification/2026-12-22-inkferris-checklist.md` (the filled-in record)

**Interfaces:**
- Consumes: everything above.

- [ ] **Step 1: Run the full automated suite**

Run: `cd src-tauri && cargo test && cd .. && npm test && npm run check && npm run build`
Expected: all Rust tests pass (vault 4, note 6 = 10 total; plus the doctest/bin count cargo reports), all vitest tests pass (9), check and build clean.

- [ ] **Step 2: Manual checklist against the running app**

Run: `npm run tauri dev` and work through:

1. Open Vault on a scratch folder containing `a.md`, `b.md` and `sub/c.md`. All three are listed.
2. Create note `hello`. It appears in the list and opens empty.
3. Type `# Hello` + a table + `- [x] task` + a fenced code block. Preview updates within ~1s and renders each.
4. Put `pic.png` next to the note, insert `![p](pic.png)`. The image shows. Insert `![p](../../outside.png)` where that would leave the vault. It does not load.
5. Save (Ctrl+S). The `*` dirty marker clears. Reopen the note. Content matches.
6. Edit, then click another note. The save/discard/cancel dialog appears. Cancel keeps you on the note with edits intact.
7. Edit, then close the window. Same dialog. Cancel keeps the window open.
8. With the app open, modify `a.md` in another editor, then edit and save it in the app. The overwrite prompt appears.
9. Save a note with CRLF line endings (create one with `printf 'x\r\ny\r\n' > a.md` in Git Bash first). `file a.md` still reports CRLF after an app save.
10. Open a Latin-1 file (`printf 'caf\xe9' > latin.md`). The error message appears and the file is untouched.
11. Paste a 2 MB Markdown file into a note. Typing stays responsive.

- [ ] **Step 3: Record the results**

Write each numbered item with PASS/FAIL into the checklist file. Any FAIL sends you back to the owning task; fix it there and re-run.

- [ ] **Step 4: Commit**

```bash
git add docs/superpowers/verification/2026-12-22-inkferris-checklist.md
git commit -m "test: end-to-end verification checklist for Inkferris v1"
```
