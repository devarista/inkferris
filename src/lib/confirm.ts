type Choice = 'save' | 'discard' | 'cancel'
let ask: ((msg: string) => Promise<Choice>) | null = null

export function registerConfirm(fn: (msg: string) => Promise<Choice>) { ask = fn }
export const confirmUnsaved: (msg: string) => Promise<Choice> =
  (msg) => ask ? ask(msg) : Promise.resolve('cancel')
