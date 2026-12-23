import { useEffect, useState } from 'react'
import { renderMarkdown } from './markdown'
import { notePath } from './links'

type Props = {
  source: string; noteDir: string; vaultRoot: string
  // Opens a vault-relative note; internal links are inert without it.
  onOpenNote?: (path: string) => void
}

export default function Preview({ source, noteDir, vaultRoot, onOpenNote }: Props) {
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
    if (!a) return
    e.preventDefault()
    if (!onOpenNote || /^https?:/i.test(a.getAttribute('href') ?? '')) return
    // Internal links are a v1 non-goal beyond opening a linked note.
    const path = notePath(a.getAttribute('href') ?? '', noteDir, vaultRoot)
    if (path) onOpenNote(path)
  }

  return <article className="preview" onClick={onClick} dangerouslySetInnerHTML={{ __html: html }} />
}
