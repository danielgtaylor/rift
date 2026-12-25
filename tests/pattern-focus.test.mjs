import test from 'node:test'
import assert from 'node:assert/strict'
import { newBeat, patternOrder } from '../src/model.ts'
import { gridPattern, selectGridPattern, setChain, StepScroll, transportPattern } from '../src/pattern-focus.ts'
import { recordPosition } from '../src/step-entry.ts'

test('Follow ignores ongoing wheel momentum over a different bar until a fresh gesture', () => {
  const scroll = new StepScroll()
  const target = {}
  assert.equal(scroll.accepts(target, 0, 40), true)
  assert.equal(scroll.accepts(target, 0, 120), true)
  assert.equal(scroll.accepts(target, 1, 210), false)
  assert.equal(scroll.accepts(target, 1, 420), false)
  assert.equal(scroll.accepts(target, 1, 730), true)
  assert.equal(scroll.accepts({}, 2, 760), true)
})

function setup(order) {
  const state = { song: newBeat(), step: -1, pattern: 0, bar: 0, pinnedPattern: null }
  setChain(state, true, order)
  return state
}

test('pinning B while stopped leaves the saved chain and starting bar alone', () => {
  const state = setup([0, 0, 1])
  const saved = structuredClone(state.song)
  assert.equal(selectGridPattern(state, 1), false)
  assert.equal(gridPattern(state), 1)
  assert.equal(transportPattern(state), 0)
  assert.deepEqual(state.song, saved)
  assert.deepEqual(patternOrder(state.song), [0, 0, 1])
})

test('editing an excluded pattern keeps recording on the transport through a repeated bar', () => {
  const state = setup([0, 0, 1])
  Object.assign(state, { step: 15, bar: 1 })
  selectGridPattern(state, 3)
  assert.equal(gridPattern(state), 3)
  assert.equal(transportPattern(state), 0)
  assert.deepEqual(recordPosition(state.song, state.pattern, state.step, 0.11, state.bar), {
    pattern: 1,
    column: 0,
  })
  Object.assign(state, { step: 0, pattern: 1, bar: 2 })
  assert.equal(gridPattern(state), 3)
  assert.equal(transportPattern(state), 1)
  state.pinnedPattern = null
  assert.equal(gridPattern(state), 1)
  assert.deepEqual(patternOrder(state.song), [0, 0, 1])
})

test('Loop plays the pinned pattern alone, then Chain restores the same order from the beginning', () => {
  for (const order of [undefined, [1, 0, 0]]) {
    const state = setup(order)
    const before = patternOrder(state.song)
    Object.assign(state, { step: 6, bar: 1, pattern: before[1] })
    selectGridPattern(state, 2)
    setChain(state, false)
    assert.deepEqual(patternOrder(state.song), [2])
    assert.equal(state.pinnedPattern, null)
    assert.equal(selectGridPattern(state, 3), true)
    assert.deepEqual(patternOrder(state.song), [3])
    setChain(state, true)
    assert.equal(state.bar, 0)
    assert.equal(state.step, 6)
    assert.equal(gridPattern(state), before[0])
    assert.deepEqual(patternOrder(state.song), before)
  }
})

test('an implicit chain starting at D stays D A B C while editing A and looping B', () => {
  const state = setup()
  Object.assign(state.song, { chain: false, pattern: 3 })
  setChain(state, true)
  selectGridPattern(state, 0)
  assert.deepEqual(patternOrder(state.song), [3, 0, 1, 2])
  assert.equal(state.song.order, undefined)
  selectGridPattern(state, 1)
  setChain(state, false)
  assert.deepEqual(patternOrder(state.song), [1])
  setChain(state, true)
  assert.deepEqual(patternOrder(state.song), [3, 0, 1, 2])
})
