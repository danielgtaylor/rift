import test from 'node:test'
import assert from 'node:assert/strict'
import { SecondTap } from '../src/second-tap.ts'

const at = (more = {}) => ({
  pointerId: 2,
  pointerType: 'touch',
  isPrimary: false,
  clientX: 50,
  clientY: 50,
  timeStamp: 100,
  ...more,
})
const click = (timeStamp, detail = 1) => ({ timeStamp, detail })

test('a clean second-finger tap activates once, even if the browser also clicks', () => {
  const tap = new SecondTap()
  tap.down(at())
  tap.move(at({ clientX: 56 }))
  assert.equal(tap.up(at({ clientX: 56 }), true), true)
  assert.equal(tap.up(at(), true), false)
  assert.equal(tap.click(click(110)), false)
  assert.equal(tap.click(click(120)), true)
})

test('a dragged, cancelled or outside second finger does not activate', () => {
  const tap = new SecondTap()
  tap.down(at())
  tap.move(at({ clientX: 70 }))
  tap.move(at())
  assert.equal(tap.up(at(), true), false)
  tap.down(at())
  assert.equal(tap.up(at({ clientY: 70 }), true), false)
  tap.down(at())
  tap.cancel(2)
  assert.equal(tap.up(at(), true), false)
  tap.down(at())
  assert.equal(tap.up(at(), false), false)
  assert.equal(tap.click(click(110)), true)
})

test('another finger neither finishes nor cancels a tap', () => {
  const tap = new SecondTap()
  tap.down(at())
  tap.move(at({ pointerId: 1, clientX: 200 }))
  tap.cancel(1)
  assert.equal(tap.up(at({ pointerId: 1 }), true), false)
  assert.equal(tap.up(at(), true), true)
})

test('mouse, pen and lone touches wait for their ordinary click', () => {
  for (const more of [
    { isPrimary: true },
    { pointerType: 'mouse', isPrimary: true },
    { pointerType: 'pen', isPrimary: true },
  ]) {
    const tap = new SecondTap()
    tap.down(at(more))
    assert.equal(tap.up(at(more), true), false)
    assert.equal(tap.click(click(110)), true)
  }
})

test('keyboard clicks and a quick new press still work after a second-finger tap', () => {
  const tap = new SecondTap()
  tap.down(at())
  assert.equal(tap.up(at(), true), true)
  assert.equal(tap.click(click(105, 0)), true)
  tap.down(at({ isPrimary: true, pointerId: 3 }))
  assert.equal(tap.up(at({ isPrimary: true, pointerId: 3 }), true), false)
  assert.equal(tap.click(click(150)), true)
})
