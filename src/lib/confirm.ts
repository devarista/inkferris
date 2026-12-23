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

export type AddChoice = 'add' | 'cancel'

const ADD: ChoiceSpec[] = [
  { value: 'add', label: 'Add as a new note' },
  { value: 'cancel', label: 'Cancel' },
]

export const confirmAdd: (msg: string) => Promise<AddChoice> =
  (msg) => (ask ? ask(msg, ADD) : Promise.resolve('cancel')) as Promise<AddChoice>
