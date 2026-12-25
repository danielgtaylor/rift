import test from 'node:test'
import assert from 'node:assert/strict'
import { editBar, exampleOrder, repeatLimit } from '../src/arrange.ts'
import { loopTime, maxBars, newBeat, preset } from '../src/model.ts'

test('a draft follows the selected bar without changing the saved order', () => {
  const original = Object.freeze([0, 1, 1, 2])
  const moved = editBar(original, 2, 'Later')
  assert.deepEqual(moved, { bars: [0, 1, 2, 1], index: 3 })
  assert.deepEqual(editBar(moved.bars, moved.index, 'Earlier'), { bars: original, index: 2 })
  const copy = editBar(moved.bars, 2, 'Duplicate')
  assert.deepEqual(copy, { bars: [0, 1, 2, 2, 1], index: 3 })
  assert.deepEqual(editBar(copy.bars, copy.index, 'Remove'), moved)
  assert.deepEqual(editBar(original, 3, 'Remove'), { bars: [0, 1, 1], index: 2 })
  assert.deepEqual(editBar([0], 0, 'Remove'), { bars: [], index: -1 })
})

test('editing stops at the ends of the chain and the sixteen-bar limit', () => {
  const full = Array.from({ length: maxBars }, (_, i) => i % 4)
  assert.deepEqual(editBar(full, 0, 'Earlier'), { bars: full, index: 0 })
  assert.deepEqual(editBar(full, 15, 'Later'), { bars: full, index: 15 })
  assert.deepEqual(editBar(full, 5, 'Duplicate'), { bars: full, index: 5 })
  assert.deepEqual(editBar([], -1, 'Duplicate'), { bars: [], index: -1 })
})

test('the example uses existing patterns, including a pinned variation, and waits for two', () => {
  const song = newBeat()
  assert.equal(exampleOrder(song, 0).ready, false)
  const demo = preset(0)
  song.patterns[3] = demo.patterns[3]
  assert.deepEqual(exampleOrder(song, 0), { bars: [3, 3, 0, 3], ready: false, full: false })
  song.patterns[1] = demo.patterns[1]
  song.patterns[2] = demo.patterns[2]
  const before = structuredClone(song)
  assert.deepEqual(exampleOrder(song, 3), { bars: [1, 1, 3, 1], ready: true, full: false })
  assert.deepEqual(exampleOrder(song, 0).bars, [1, 1, 2, 1])
  assert.deepEqual(song, before)
  assert.equal(exampleOrder(demo, 0).full, true)
})

test('export offers only whole passes within eight repetitions and eighty seconds including endings', () => {
  assert.equal(repeatLimit(loopTime(5, 120)), 8)
  assert.equal(repeatLimit(loopTime(5, 120), 'song'), 7)
  assert.equal(repeatLimit(39, 'song'), 2)
  assert.equal(repeatLimit(loopTime(16, 96)), 2)
  assert.equal(repeatLimit(loopTime(16, 95)), 1)
  for (let bpm = 50; bpm <= 220; bpm++) {
    for (let bars = 1; bars <= maxBars; bars++) {
      const seconds = loopTime(bars, bpm)
      const limit = repeatLimit(seconds)
      assert.ok(limit >= 1 && limit <= 8 && limit * seconds <= 80)
      assert.ok(limit === 8 || (limit + 1) * seconds > 80)
      const finish = repeatLimit(seconds, 'song')
      assert.ok(finish >= 1 && finish <= 8 && finish * seconds + 2 <= 80)
      assert.ok(finish === 8 || (finish + 1) * seconds + 2 > 80)
    }
  }
})
