export type Choice = 'save' | 'discard' | 'cancel'
export type ConflictChoice = 'overwrite' | 'reload' | 'cancel'

export type ChoiceSpec = { value: string; label: string }
type Ask = (msg: string, choices: ChoiceSpec[]) => Promise<string>
let ask: Ask | null = null

export function registerConfirm(fn: Ask) { ask = fn }

const UNSAVED: ChoiceSpec[] = [
  { value: 'save', label: 'Save' },
  { value: 'discard', label: 'Discard' },
  { value: 'cancel', label: 'Cancel' },
]

export const confirmUnsaved: (msg: string) => Promise<Choice> =
  (msg) => (ask ? ask(msg, UNSAVED) : Promise.resolve('cancel')) as Promise<Choice>

const CONFLICT: ChoiceSpec[] = [
  { value: 'overwrite', label: 'Overwrite' },
  { value: 'reload', label: 'Reload from disk' },
  { value: 'cancel', label: 'Cancel' },
]

export const confirmConflict: (msg: string) => Promise<ConflictChoice> =
  (msg) => (ask ? ask(msg, CONFLICT) : Promise.resolve('cancel')) as Promise<ConflictChoice>

export type TrashChoice = 'trash' | 'cancel'

const TRASH: ChoiceSpec[] = [
  { value: 'trash', label: 'Move to trash' },
  { value: 'cancel', label: 'Cancel' },
]

export const confirmTrash: (msg: string) => Promise<TrashChoice> =
  (msg) => (ask ? ask(msg, TRASH) : Promise.resolve('cancel')) as Promise<TrashChoice>
