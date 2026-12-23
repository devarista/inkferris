import { useEffect, useRef, useState } from 'react'
import { registerConfirm, type ChoiceSpec } from '../lib/confirm'

export default function ConfirmDialog() {
  const [message, setMessage] = useState('')
  const [choices, setChoices] = useState<ChoiceSpec[]>([])
  const [resolver, setResolver] = useState<((c: string) => void) | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const last = useRef<HTMLElement | null>(null)

  useEffect(() => {
    registerConfirm((msg, specs) =>
      new Promise<string>((r) => {
        last.current = document.activeElement as HTMLElement
        setMessage(msg)
        setChoices(specs)
        setResolver(() => r)
      }),
    )
  }, [])

  // Modal focus contract: focus moves in on open, Tab stays inside, Escape
  // cancels, and focus returns to the opener on close.
  useEffect(() => {
    if (!message) return
    const buttons = box.current?.querySelectorAll<HTMLElement>('button')
    buttons?.[buttons.length - 1]?.focus()
    return () => last.current?.focus?.()
  }, [message])

  if (!message) return null

  const pick = (c: string) => { resolver?.(c); setResolver(null); setMessage('') }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'Escape') {
      e.preventDefault()
      pick(choices.find((c) => c.value === 'cancel')?.value ?? choices[choices.length - 1]?.value ?? '')
      return
    }
    if (e.key !== 'Tab') return
    const nodes = [...(box.current?.querySelectorAll<HTMLElement>('button') ?? [])]
    if (!nodes.length) return
    const first = nodes[0], lastNode = nodes[nodes.length - 1]
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); lastNode.focus() }
    else if (!e.shiftKey && document.activeElement === lastNode) { e.preventDefault(); first.focus() }
  }

  return (
    <div className="overlay" onKeyDown={onKeyDown}>
      <div className="dialog" role="alertdialog" aria-modal="true" aria-label={message} ref={box}>
        <p className="title" style={{ marginBottom: 18 }}>{message}</p>
        <div className="actions">
          {choices.map((c) => (
            <button
              key={c.value}
              className={`btn${c.value === 'save' ? ' primary' : ''}`}
              onClick={() => pick(c.value)}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
