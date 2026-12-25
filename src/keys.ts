import { pianoKeys } from './model.ts'

// Playing keys follow their physical position, like the letters printed on
// the piano. A QWERTY letter names each position on every keyboard layout,
// and Shift or Option cannot change which key a release belongs to.
const named: Record<string, string> = { ';': 'Semicolon', '[': 'BracketLeft', ']': 'BracketRight' }
const position = (key: string) =>
  named[key] ?? (key >= '0' && key <= '9' ? 'Digit' + key : 'Key' + key.toUpperCase())
export const pianoCodes = [...pianoKeys].map(position)
export const padCodes = [...'zxcvb'].map(position)

type Press = Pick<KeyboardEvent, 'code' | 'key'>
// One name per physical key, for pairing a release with its press. Some
// remote keyboards send no code. Fall back to the US keys shown on screen.
const unshifted: Record<string, string> = { '!': '1', '@': '2', '#': '3', $: '4', ':': ';', '{': '[', '}': ']' }
export function keyId({ code, key }: Press) {
  if (code && code !== 'Unidentified') return code
  if (key.length !== 1) return key
  return position(unshifted[key] ?? key.toLowerCase())
}
// The number pad plays Punch FX too, while Num Lock makes it type digits.
export function keyCode(e: Press) {
  const id = keyId(e)
  return /^Numpad[1-4]$/.test(id) && e.key === id.slice(6) ? 'Digit' + e.key : id
}
// macOS doesn't report a key that is released while Command is down. Let go
// of every held computer key when Command lifts, leaving pointers and MIDI alone.
export function releasedKeys(e: Press, held: Set<string>) {
  const id = keyId(e)
  held.delete(id)
  if (e.key !== 'Meta') return [id]
  const lost = [...held]
  held.clear()
  return [id, ...lost]
}
export function punchSlot(code: string) {
  const digit = /^Digit([1-4])$/.exec(code)
  return digit ? Number(digit[1]) - 1 : -1
}
