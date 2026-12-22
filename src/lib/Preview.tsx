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
