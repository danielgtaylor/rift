import test from 'node:test'
import assert from 'node:assert/strict'
import { keyCode, keyId, padCodes, pianoCodes, punchSlot, releasedKeys } from '../src/keys.ts'
import { pianoKeys } from '../src/model.ts'

test('the piano row and pads follow key positions on any layout', () => {
  assert.equal(pianoCodes.length, pianoKeys.length)
  assert.deepEqual(pianoCodes.slice(0, 3), ['KeyA', 'KeyW', 'KeyS'])
  assert.equal(pianoCodes.at(-1), 'Semicolon')
  assert.deepEqual(padCodes, ['KeyZ', 'KeyX', 'KeyC', 'KeyV', 'KeyB'])
  // AZERTY types q on the key in the A position.
  assert.equal(pianoCodes.indexOf(keyCode({ code: 'KeyA', key: 'q' })), 0)
})

test('a Punch FX release matches its press when Shift changes the character', () => {
  const down = { code: 'Digit1', key: '1' }
  const up = { code: 'Digit1', key: '!' }
  assert.equal(punchSlot(keyCode(down)), 0)
  assert.equal(keyId(up), keyId(down))
  // AZERTY needs Shift for digits. The unshifted key still holds pad 1.
  assert.equal(punchSlot(keyCode({ code: 'Digit1', key: '&' })), 0)
  assert.equal(punchSlot(keyCode({ code: 'Digit5', key: '5' })), -1)
})

test('the number pad plays pads only while it types digits', () => {
  assert.equal(punchSlot(keyCode({ code: 'Numpad2', key: '2' })), 1)
  assert.equal(punchSlot(keyCode({ code: 'Numpad2', key: 'ArrowDown' })), -1)
  assert.equal(keyId({ code: 'Numpad2', key: 'ArrowDown' }), keyId({ code: 'Numpad2', key: '2' }))
})

test('lifting Command releases computer keys whose own release was never reported', () => {
  const held = new Set(['KeyA', 'KeyD', 'Digit1'])
  assert.deepEqual(releasedKeys({ code: 'KeyD', key: 'd' }, held), ['KeyD'])
  assert.deepEqual(releasedKeys({ code: 'ShiftLeft', key: 'Shift' }, held), ['ShiftLeft'])
  assert.deepEqual(releasedKeys({ code: 'MetaLeft', key: 'Meta' }, held), ['MetaLeft', 'KeyA', 'Digit1'])
  assert.equal(held.size, 0)
})

test('keyboards that send no code fall back to the typed character', () => {
  assert.equal(keyCode({ code: '', key: 'A' }), 'KeyA')
  assert.equal(keyCode({ code: '', key: ';' }), 'Semicolon')
  assert.equal(punchSlot(keyCode({ code: '', key: '3' })), 2)
  assert.equal(keyCode({ code: '', key: 'Escape' }), 'Escape')
  assert.equal(keyId({ code: 'Unidentified', key: 'a' }), 'KeyA')
  assert.equal(keyId({ code: '', key: ':' }), keyId({ code: '', key: ';' }))
  assert.equal(keyId({ code: '', key: '!' }), keyId({ code: '', key: '1' }))
})
