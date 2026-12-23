import { EditorView, basicSetup } from 'codemirror'
import { markdown } from '@codemirror/lang-markdown'
import { EditorState } from '@codemirror/state'
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language'
import { tags as t } from '@lezer/highlight'

// Syntax marks in the app's paper-and-ink palette. Chrome (background,
// gutters, selection, cursor) is themed in app.css so both themes share it.
const inkStyle = HighlightStyle.define([
  { tag: t.heading, color: 'var(--ink)', fontWeight: '650' },
  { tag: t.strong, color: 'var(--ink)', fontWeight: '650' },
  { tag: t.emphasis, color: 'var(--ink-2)', fontStyle: 'italic' },
  { tag: t.strikethrough, color: 'var(--ink-3)', textDecoration: 'line-through' },
  { tag: t.link, color: 'var(--ferric-ink)' },
  { tag: t.url, color: 'var(--ink-3)', textDecoration: 'underline' },
  { tag: t.monospace, color: 'var(--ink-2)', background: 'var(--code-bg)' },
  { tag: t.quote, color: 'var(--ink-3)', fontStyle: 'italic' },
  { tag: t.comment, color: 'var(--ink-4)' },
  { tag: t.meta, color: 'var(--ferric)' },
  { tag: t.processingInstruction, color: 'var(--ink-4)' },
  { tag: t.contentSeparator, color: 'var(--ink-4)' },
  // Fenced code blocks inside a Markdown note.
  { tag: t.keyword, color: 'var(--ferric-ink)' },
  { tag: t.string, color: 'var(--ink-2)' },
  { tag: t.number, color: 'var(--ferric-ink)' },
  { tag: t.typeName, color: 'var(--ferric-ink)' },
  { tag: t.function(t.variableName), color: 'var(--ink)' },
  { tag: t.operator, color: 'var(--ink-3)' },
  { tag: t.punctuation, color: 'var(--ink-4)' },
])

export function createEditor(
  parent: HTMLElement,
  doc: string,
  onChange: (text: string) => void,
  onSave?: () => void,
): EditorView {
  return new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [
        basicSetup,
        markdown(),
        syntaxHighlighting(inkStyle),
        EditorView.lineWrapping,
        EditorView.theme({
          '&': { height: '100%' },
          '.cm-scroller': { overflow: 'auto' },
        }),
        EditorView.domEventHandlers({
          keydown(e) {
            if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
              e.preventDefault()
              onSave?.()
              return true
            }
            return false
          },
        }),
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
