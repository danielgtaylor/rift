import { test } from 'node:test'
import assert from 'node:assert/strict'
import { MidiInput } from '../src/midi-input.ts'

function setup() {
  const held = new Set()
  const pressures = []
  const controls = { mod: 0, bend: 0 }
  const midi = new MidiInput({
    noteOn: (note, id) => held.add(id),
    noteOff: (id) => held.delete(id),
    pressure: (id, value) => pressures.push([id, value]),
    control: (type, value) => (controls[type] = value),
  })
  const port = (id) => ({ id, state: 'connected', onmidimessage: null })
  const play = (input, ...data) => input.onmidimessage({ data: new Uint8Array(data) })
  return { held, pressures, controls, midi, port, play }
}

test('the sustain pedal holds released notes on its own channel only', () => {
  const { held, midi, port, play } = setup()
  const a = port('a')
  midi.sync([a])
  play(a, 0xb0, 64, 127)
  play(a, 0x90, 60, 100)
  play(a, 0x80, 60, 0)
  play(a, 0x91, 60, 100)
  play(a, 0x91, 60, 0)
  assert.deepEqual([...held], ['midi:a-0-60'])
  // A key pressed again and still down survives the pedal.
  play(a, 0x90, 62, 100)
  play(a, 0x90, 62, 0)
  play(a, 0x90, 62, 100)
  play(a, 0xb0, 64, 0)
  assert.deepEqual([...held], ['midi:a-0-62'])
  play(a, 0x80, 62, 0)
  assert.equal(held.size, 0)
})

test('all notes off and all sound off release held and pedaled notes', () => {
  for (const controller of [120, 123]) {
    const { held, midi, port, play } = setup()
    const a = port('a')
    midi.sync([a])
    play(a, 0x92, 65, 100)
    play(a, 0x90, 60, 100)
    play(a, 0xb0, 64, 127)
    play(a, 0x90, 64, 100)
    play(a, 0x90, 64, 0)
    play(a, 0xb0, controller, 0)
    assert.deepEqual([...held], ['midi:a-2-65'])
  }
})

test('unplugging one input releases its notes, pedal and controllers', () => {
  const { held, controls, midi, port, play } = setup()
  const a = port('a'),
    b = port('b')
  assert.equal(midi.sync([a, b]), 2)
  play(a, 0xb0, 64, 127)
  play(a, 0x90, 60, 100)
  play(a, 0x90, 64, 100)
  play(a, 0x80, 64, 0)
  play(a, 0xe0, 0, 127)
  play(a, 0xb0, 1, 127)
  play(b, 0x90, 60, 100)
  play(b, 0xb0, 1, 127)
  a.state = 'disconnected'
  assert.equal(midi.sync([a, b]), 1)
  assert.deepEqual([...held], ['midi:b-0-60'])
  assert.deepEqual(controls, { mod: 1, bend: 0 })
  assert.equal(a.onmidimessage, null)
  // The old pedal must not return with the keyboard.
  a.state = 'connected'
  midi.sync([a, b])
  play(a, 0x90, 60, 100)
  play(a, 0x80, 60, 0)
  assert.deepEqual([...held], ['midi:b-0-60'])
  assert.equal(midi.sync([]), 0)
  assert.equal(held.size, 0)
})

test('bend, mod and pressure keep their ranges, and clock messages are ignored', () => {
  const { held, pressures, controls, midi, port, play } = setup()
  const a = port('a')
  midi.sync([a])
  play(a, 0xf8)
  play(a, 0x90, 60, 100)
  play(a, 0xa0, 60, 127)
  play(a, 0xd0, 0)
  assert.deepEqual(pressures, [['midi:a-0-60', 1], ['midi:a-0-60', 0]])
  play(a, 0xe0, 0, 64)
  assert.equal(controls.bend, 0)
  play(a, 0xe0, 0, 0)
  assert.equal(controls.bend, -1)
  play(a, 0xb0, 1, 127)
  play(a, 0xb0, 121, 0)
  assert.deepEqual(controls, { mod: 0, bend: 0 })
  assert.equal(held.size, 1)
})
