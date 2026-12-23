# Inkferris v1 end-to-end verification

Date: 2026-12-23 · Branch: `feat/inkferris-v1` · Platform: Windows 11, Git Bash

Legend: PASS = verified with evidence · FAIL = verified broken · BLOCKED-FOR-HUMAN =
cannot be verified without a person clicking/typing in the window.

## Step 1: Automated suite

Command (brief): `cd src-tauri && cargo test && cd .. && npm test && npm run check && npm run build`

- [x] **PASS** `cargo test`: 14 passed, 0 failed (lib), 0 tests in the bin, 0 doctests.
  - vault 5, note 7, commands 2. The brief expected "vault 4, note 6 = 10"; the
    suite has grown since and is fully green.
  - Includes CRLF/BOM round-trip (`round_trip_preserves_crlf_and_bom`), Latin-1
    rejection (`rejects_non_utf8`) and the stale-mtime conflict test.
- [x] **PASS** `npm test`: vitest 1 file, 9 tests passed.
- [x] **PASS** `npm run check`: `tsc --noEmit`, exit 0.
- [x] **PASS** `npm run build`: Vite build clean. Warning only: the JS chunk is
  951 kB (>500 kB), a size hint, not an error.

## Step 2: Manual checklist against the running app

Setup: `npm run tauri dev` was launched and the window appeared (title
"Inkferris", responding). Steps that need clicks were driven through the WebView2
DevTools protocol (remote debugging port) on the real running app; native OS
dialogs cannot be driven this way.

1. Open Vault on a scratch folder with `a.md`, `b.md`, `sub/c.md`.
   **BLOCKED-FOR-HUMAN**: the Open Vault folder picker is a native dialog that
   does not take focus in this headless session, so the vault could not be opened
   programmatically. The recursion/branch logic behind the list is covered by
   `list_notes`' Rust tests (`walk_*`). Steps 2-10 all depend on this, and each was
   driven as far as it can go without an open vault.
   Human steps: run `npm run tauri dev`, click Open Vault, pick
   `.superpowers/sdd/2026-12-22-inkferris/e2e-vault`, expect `a.md`, `b.md`,
   `crlf.md`, `latin.md`, `sub/c.md` listed.
2. Create note `hello`; it appears in the list and opens empty.
   **BLOCKED-FOR-HUMAN** (needs a vault open). Rust `create_note` is covered by
   the path checks in `vault.rs` tests.
3. Type `# Hello` + table + `- [x] task` + fenced code; preview updates ~1s.
   **PARTIAL, PASS on rendering**: rendered through the real `renderMarkdown`
   module inside the running WebView: h1, `<table>`, task checkbox and fenced
   `<pre><code>` all produced. The debounce is 150 ms (`Preview.tsx`). Typing
   into the editor itself is BLOCKED-FOR-HUMAN.
4. `pic.png` next to the note shows; `![p](../../outside.png)` does not load.
   **BLOCKED-FOR-HUMAN** for the visual result: images load over the asset
   protocol, whose scope is granted by `set_vault`, and no vault could be opened
   (asset request returns HTTP 403 without an open vault). The escaping half is
   proven: `renderMarkdown` clamps `..` at the vault root (unit test
   `clamps parent segments at the vault root`).
5. Save (Ctrl+S) clears the `*` marker; reopen matches.
   **BLOCKED-FOR-HUMAN**. Ctrl+S was dispatched in the real window and is a
   no-op with no note open, as expected.
6. Edit then click another note: save/discard/cancel dialog; Cancel keeps edits.
   **BLOCKED-FOR-HUMAN** (needs notes). The dialog is an in-app React component
   (`ConfirmDialog.tsx`), not a native one.
7. Edit then close the window: same dialog; Cancel keeps the window open.
   **BLOCKED-FOR-HUMAN**. Related, verified by IPC in the running app: close
   request with no unsaved edits leads to the window being destroyed (process
   exits cleanly). The Cancel branch needs a human with a dirty note.
8. Modify `a.md` externally, then save in the app: overwrite prompt.
   **BLOCKED-FOR-HUMAN**. Backend conflict detection is covered by
   `stale_mtime_is_a_conflict_and_leaves_file`, which asserts the file on disk is
   left unchanged.
9. CRLF file stays CRLF after an app save.
   **BLOCKED-FOR-HUMAN** for the UI save. Round-trip is covered by the Rust test
   `round_trip_preserves_crlf_and_bom` (CRLF + BOM preserved). `file` reports
   `crlf.md` as CRLF before any app save.
10. Open a Latin-1 file: error message, file untouched.
    **BLOCKED-FOR-HUMAN** for the UI message (App.tsx maps `NotUtf8` to
    "This file is not UTF-8 text, so it cannot be opened safely."). Backend is
    covered by `rejects_non_utf8`; `latin.md` is ISO-8859-1 on disk.
11. Paste a 2 MB Markdown file: typing stays responsive.
    **BLOCKED-FOR-HUMAN** (needs human typing judgement). The preview debounce
    (150 ms) exists to keep this cheap.

Ledger items:
- CRLF/BOM round-trip: covered by Rust test (PASS at the backend level).
- Latin-1 rejection: covered by Rust test (PASS at the backend level).
- `window.confirm` rendering in WebView2: **BLOCKED-FOR-HUMAN**. The app uses an
  in-app `ConfirmDialog` for unsaved edits, but the conflict overwrite prompt in
  `App.tsx` still calls `window.confirm`, so a human should trigger a conflict
  to see how it renders.
- Window close button: **BLOCKED-FOR-HUMAN** for the click itself. Programmatic
  destroy succeeds after the `core:window:allow-destroy` grant (e164f40).

## Step 3: Result

- Automated suite: 4 of 4 PASS.
- Manual items: 0 FAIL; item 3 renders PASS but its typing half is
  BLOCKED-FOR-HUMAN; items 1, 2, 4-11 BLOCKED-FOR-HUMAN, each with its exact
  human steps above. No FAIL was found, so nothing is sent back to an earlier
  task.
