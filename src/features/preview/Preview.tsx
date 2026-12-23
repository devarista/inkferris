import { useEffect, useState } from 'react'
import { renderMarkdown } from './markdown'
import { notePath } from '../../lib/links'

type Props = {
  source: string; noteDir: string; vaultRoot: string
  // Opens a vault-relative note; internal links are inert without it.
  onOpenNote?: (path: string) => void
  // Switches to the source editor; the page itself becomes the edit target.
  onEdit?: () => void
}

export default function Preview({ source, noteDir, vaultRoot, onOpenNote, onEdit }: Props) {
  const [html, setHtml] = useState('')
  // Debounce so a large note does not re-render on every keystroke.
  useEffect(() => {
    const t = setTimeout(() => setHtml(renderMarkdown(source, noteDir, vaultRoot)), 150)
    return () => clearTimeout(t)
  }, [source, noteDir, vaultRoot])

  // Every link is intercepted: a plain navigation would replace the app in the
  // webview and bypass the unsaved-edit guards. External http(s) pages belong
  // in the OS browser, but the opener plugin is not a dependency yet, so for
  // now they are neutralized like everything else. javascript: and data:
  // hrefs are already stripped by the sanitizer and are never followed.
  function onClick(e: React.MouseEvent<HTMLElement>) {
    const a = (e.target as Element).closest?.('a')
    if (a) {
      e.preventDefault()
      if (!onOpenNote || /^https?:/i.test(a.getAttribute('href') ?? '')) return
      // Internal links are a v1 non-goal beyond opening a linked note.
      const path = notePath(a.getAttribute('href') ?? '', noteDir, vaultRoot)
      if (path) onOpenNote(path)
      return
    }
    // A click on the prose (not on a control) is a request to edit it.
    if (!onEdit) return
    const el = e.target as Element
    if (el.closest('input, button, select, textarea, a, img, pre, code, table')) return
    const sel = window.getSelection()
    if (sel && !sel.isCollapsed) return // selecting text is not asking to edit
    onEdit()
  }

  return <article className="preview" onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />
}
