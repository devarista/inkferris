import { useEffect, useState } from 'react'
import { registerConfirm, type ChoiceSpec } from './confirm'

export default function ConfirmDialog() {
  const [message, setMessage] = useState('')
  const [choices, setChoices] = useState<ChoiceSpec[]>([])
  const [resolver, setResolver] = useState<((c: string) => void) | null>(null)

  useEffect(() => {
    registerConfirm((msg, specs) =>
      new Promise<string>((r) => {
        setMessage(msg)
        setChoices(specs)
        setResolver(() => r)
      }),
    )
  }, [])

  if (!message) return null
  const pick = (c: string) => { resolver?.(c); setResolver(null); setMessage('') }
  return (
    <div className="overlay">
      <div className="dialog">
        <p>{message}</p>
        <div className="actions">
          {choices.map((c) => (
            <button key={c.value} onClick={() => pick(c.value)}>{c.label}</button>
          ))}
        </div>
      </div>
    </div>
  )
}
