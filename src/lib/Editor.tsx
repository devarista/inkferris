import { useEffect, useRef } from 'react'
import type { EditorView } from '@codemirror/view'
import { createEditor, setDoc } from './editor'

type Props = {
  value: string
  // Changes only when the parent loads a document (new note, reload from
  // disk). `value` also changes on save echoes, which must be ignored.
  loadKey: number
  onChange: (text: string) => void
}

export default function Editor({ value, loadKey, onChange }: Props) {
  const host = useRef<HTMLDivElement>(null)
  const view = useRef<EditorView | undefined>(undefined)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const valueRef = useRef(value)
  valueRef.current = value

  useEffect(() => {
    view.current = createEditor(host.current!, valueRef.current, (t) => onChangeRef.current(t))
    return () => view.current?.destroy()
    // Mount once: the editor owns its state after creation.
  }, [])

  // Re-set the document only on an explicit load, never on every keystroke
  // (the editor is the source of truth while typing) and never on a save
  // echo, which is an older snapshot of text the editor already has.
  useEffect(() => {
    if (view.current) setDoc(view.current, valueRef.current)
  }, [loadKey])

  return <div ref={host} className="editor" style={{ height: '100%', overflow: 'auto' }} />
}
