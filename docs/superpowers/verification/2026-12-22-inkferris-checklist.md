# Inkferris v1 end-to-end verification

Date: 2026-12-23 · Branch: `feat/inkferris-v1` · Platform: Windows 11, Git Bash

**Status: PENDING THE HUMAN PASS.** The automated suite is green (Step 1). The
manual items below need a person at the window; each has exact steps and what to
capture. This record is not final until every item is marked.

Legend: PASS = verified with evidence · FAIL = verified broken · BLOCKED-FOR-HUMAN =
cannot be verified without a person clicking/typing in the window.

## Correction to the earlier record

**RETRACTED:** the earlier conclusion that "the vault could not be opened
programmatically". IPC demonstrably worked in the running app: a window destroy
request over IPC succeeded once `core:window:allow-destroy` was granted
(e164f40). So the unsupported part was the conclusion, not the evidence: what
cannot be driven is the *native folder picker* dialog, and no IPC attempt to
open a vault was shown to fail. A vault can be opened over IPC by calling
`set_vault` with a path directly, or by the human clicking Open Vault.

**Updated:** the `window.confirm` ledger item no longer applies. The save
conflict prompt now uses the in-app `ConfirmDialog` (Overwrite / Reload from
disk / Cancel), so it should be checked there instead (item 8).

## Step 1: Automated suite

Command (brief): `cd src-tauri && cargo test && cd .. && npm test && npm run check && npm run build`

- [x] **PASS** `cargo test` (re-run after the final fix wave: 17 passed).
- [x] **PASS** `npm test`: vitest, 27 tests in 3 files (markdown 16, links 8, Preview 3).
- [x] **PASS** `npm run check`: `tsc --noEmit`, exit 0.
- [x] **PASS** `npm run build`: Vite build clean. Warning only: the JS chunk is
  large (>500 kB), a size hint, not an error.

## Setup: scratch vault

Run from the repo root in Git Bash. The vault lives under `.superpowers/`, which
is gitignored, so it is local scratch and never committed.

```bash
VAULT=".superpowers/sdd/2026-12-22-inkferris/e2e-vault"
mkdir -p "$VAULT/sub"
printf 'x\r\ny\r\n' > "$VAULT/a.md"      # CRLF file, for item 9
printf 'caf\xe9' > "$VAULT/latin.md"     # Latin-1 (invalid UTF-8), for item 10
printf '# b\n' > "$VAULT/b.md"
printf '# c\n' > "$VAULT/sub/c.md"
# pic.png next to the note, for item 4 (any small PNG works):
cp path/to/pic.png "$VAULT/pic.png"
```

Then start the app with `npm run tauri dev`.

## Step 2: Manual checklist against the running app

1. Open Vault on the scratch folder.
   Steps: click Open Vault, pick the `e2e-vault` folder.
   Expect: `a.md`, `b.md`, `latin.md`, `pic.png` not listed (not markdown),
   `sub/c.md` listed, sorted by path.
   Capture: the exact list shown.
2. Create note `hello`.
   Steps: type `hello` in the new-note field, press Create.
   Expect: `hello.md` appears in the list and opens empty in the editor.
   Capture: the list entry and the empty editor.
3. Markdown rendering while typing.
   Steps: in `hello.md` type `# Hello`, a GFM table, `- [x] task`, and a fenced
   code block.
   Expect: the preview shows an h1, a real table, a checked checkbox and a
   `<pre><code>` block, updating within about a second of the last keystroke
   (the debounce is 150 ms).
   Capture: a screenshot of the preview.
4. Local images and escaping.
   Steps: in `a.md` write `![p](pic.png)` on one line and `![p](../../outside.png)`
   on another (put an `outside.png` two levels above the vault to be thorough).
   Expect: the first shows the image; the second does not load (it clamps at the
   vault root, so it points inside the vault and finds nothing there).
   Capture: whether each renders as an image, a broken-image icon, or blank.
5. Save with Ctrl+S.
   Steps: edit `a.md`, press Ctrl+S.
   Expect: the `*` marker in the header clears; switching away and back shows
   the same text.
   Capture: the header before and after.
6. Unsaved-edit guard when switching notes.
   Steps: edit `a.md` without saving, click `b.md`.
   Expect: an in-app dialog ("a.md has unsaved changes.", Save / Discard /
   Cancel). Cancel keeps `a.md` open with the edits; Discard opens `b.md`
   without saving; Save writes `a.md` then opens `b.md`.
   Capture: the exact dialog text and what each button did.
7. Unsaved-edit guard on window close.
   Steps: edit a note, click the window close button.
   Expect: the same dialog; Cancel keeps the window open.
   Capture: the window state after Cancel.
8. Save conflict (external modification).
   Steps: with `a.md` open in the app, run
   `printf 'changed\n' >> "$VAULT/a.md"` in another terminal, type in the app,
   press Ctrl+S.
   Expect: the conflict dialog ("a.md changed on disk since you opened it.",
   Overwrite / Reload from disk / Cancel). Overwrite keeps your draft and the
   next save writes it; Reload from disk replaces the editor with the disk
   text; Cancel keeps your draft AND the stale mtime, so the next save prompts
   again.
   Capture: the exact dialog text, and what each of the three choices did
   (check the file on disk after each).
9. CRLF stays CRLF after an app save.
   Steps: `file "$VAULT/a.md"` and `od -c "$VAULT/a.md" | head -3` before, open
   `a.md` in the app, add a line, Ctrl+S, run both again.
   Expect: `file` still says "CRLF line terminators" and `od` still shows
   `\r \n` at every line end.
   Capture: the before/after `file` and `od` output.
10. Latin-1 file is rejected, not corrupted.
    Steps: open `latin.md` in the app, then `od -c "$VAULT/latin.md"`.
    Expect: the error bar reads exactly "This file is not UTF-8 text, so it
    cannot be opened safely." and the bytes are still `c a f 351` (unchanged).
    Capture: the exact error text and the `od` output.
11. Large note stays responsive.
    Steps: create a ~2 MB markdown file
    (`yes 'a line of text' | head -c 2000000 > "$VAULT/big.md"`), open it, and
    type in the middle.
    "Responsive" means: keystrokes appear without a perceptible delay (no
    visible lag), scrolling stays smooth, and the preview catches up within
    about a second after typing stops.
    Capture: your judgment plus CPU seen in Task Manager while typing.
12. (New, from the final fix wave) Preview links.
    Steps: in a note write `[x](https://example.com)`, `[y](b.md)` and
    `[z](javascript:alert(1))`, then click each in the preview.
    Expect: nothing navigates away from the app; `b.md` opens (through the
    unsaved-edit guard); the http link does nothing (the opener plugin is not
    installed); the javascript: link is not rendered as a link at all.
    Capture: what each click did.
