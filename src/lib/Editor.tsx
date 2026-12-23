import { useEffect, useRef } from 'react'
import type { EditorView } from '@codemirror/view'
import { createEditor, setDoc } from './editor'

type Props = { value: string; onChange: (text: string) => void }

export default function Editor({ value, onChange }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | undefined>(undefined)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  // The last text this editor reported upward. A `value` equal to it is the
  // parent echoing our own keystrokes back (e.g. a save that resolves with a
  // snapshot taken before newer typing), not a note load, so it must not be
  // re-applied: that would revert the newer text.
  const lastEmitted = useRef<string | null>(null)

  useEffect(() => {
    view.current = createEditor(host.current!, value, (t) => {
      lastEmitted.current = t
      onChangeRef.current(t)
    })
    return () => view.current?.destroy()
    // Mount once: the editor owns its state after creation.
  }, [])

  // Re-set the document only when the parent loads a different note,
  // never on every keystroke (the editor is the source of truth while typing).
  useEffect(() => {
    if (!view.current || value === lastEmitted.current) return
    lastEmitted.current = null
    setDoc(view.current, value)
  }, [value])

  return <div ref={host} className="editor" style={{ height: '100%', overflow: 'auto' }} />
}
