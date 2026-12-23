# Inkferris: visual design

Paper and ink. The note is the interface: a reading desk with a rail of notes, a
rendered page, and the Markdown source one click away in the same place.

## Layout

A two-region shell: a collapsible notes rail (272px, `Ctrl+B`) and the reading
surface. The top bar carries the note breadcrumb, a Read/Edit segmented state,
the save state, and Save. At ≤860px the rail floats over the page with a scrim.
Reading measure is capped at 720px with a 16.5px serif body.

## Tokens (`src/app.css`)

Light and dark are the same system with inverted values; `data-theme` is set
from `prefers-color-scheme` (`data-theme-pinned` lets a host override).

| Token | Light | Dark | Job |
| --- | --- | --- | --- |
| `--paper` | `#f7f3eb` | `#171512` | Reading ground |
| `--panel` | `#f0ebe1` | `#121110` | Rail ground |
| `--ink` | `#241e17` | `#e9e2d5` | Body text |
| `--ink-3` | `#6f665a` | `#9d9484` | Secondary text |
| `--rule` | ink 12% | ink 12% | Hairlines |
| `--ferric` | `#ac4d24` | `#e07a48` | Selection, active note, dirty dot, focus |
| `--danger` | `#a3271e` | `#ef7a6d` | Errors only |

One accent, ferric (oxide-rust): it marks state, never decoration. No third hue.

## Type

- UI: the platform's humanist sans (`Segoe UI Variable Text` on Windows).
- Prose: a text serif (`Iowan Old Style` → `Palatino` → `Georgia` fallbacks).
- Source and paths: a mono (`Cascadia Code` → `Consolas`).

## Components

- Rail: brand, vault name, filter field, New note, grouped note list. The active
  note gets a ferric 2px edge and a tint, not a filled block.
- Note page: rendered Markdown on the paper ground; clicking prose enters edit.
- Editor: CodeMirror 6 themed to the same palette (hairline gutters, ferric
  caret and selection), with Markdown syntax marks in ink and ferric.
- Dialog: `alertdialog`, focus moves in, Tab is trapped, Escape cancels, focus
  returns to the opener.
- Icons: authored inline SVG, one stroke system (24px box, 1.6 stroke).

## Motion

Quiet and purposeful: a 220ms page entrance on note open, 120–200ms hover and
state transitions, dialog fade-and-rise. All of it collapses under
`prefers-reduced-motion: reduce`.

## Rules

- Never remove a focus ring; replace it (2px ferric, 2px offset).
- Color is state: if a color is not carrying state, it is decoration, and this
  interface has none.
- Contrast: body text ≥4.5:1 in both themes; secondary text never below 3:1.
