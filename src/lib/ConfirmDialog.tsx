import { useEffect, useState } from 'react'
import { registerConfirm } from './confirm'

type Choice = 'save' | 'discard' | 'cancel'

export default function ConfirmDialog() {
  const [message, setMessage] = useState('')
  const [resolver, setResolver] = useState<((c: Choice) => void) | null>(null)

  useEffect(() => {
    registerConfirm((msg) =>
      new Promise<Choice>((r) => {
        setMessage(msg)
        setResolver(() => r)
      }),
    )
  }, [])

  if (!message) return null
  const pick = (c: Choice) => { resolver?.(c); setResolver(null); setMessage('') }
  return (
    <div className="overlay">
      <div className="dialog">
        <p>{message}</p>
        <div className="actions">
          <button onClick={() => pick('save')}>Save</button>
          <button onClick={() => pick('discard')}>Discard</button>
          <button onClick={() => pick('cancel')}>Cancel</button>
        </div>
      </div>
    </div>
  )
}
