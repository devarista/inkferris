import { useEffect, useRef } from 'react'
import type { EditorView } from '@codemirror/view'
import { createEditor, setDoc } from './editor'

type Props = { value: string; onChange: (text: string) => void }

export default function Editor({ value, onChange }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | undefined>(undefined)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  useEffect(() => {
    view.current = createEditor(host.current!, value, (t) => onChangeRef.current(t))
    return () => view.current?.destroy()
    // Mount once: the editor owns its state after creation.
  }, [])

  // Re-set the document only when the parent loads a different note,
  // never on every keystroke (the editor is the source of truth while typing).
  useEffect(() => {
    if (view.current) setDoc(view.current, value)
  }, [value])

  return <div ref={host} className="editor" style={{ height: '100%', overflow: 'auto' }} />
}
