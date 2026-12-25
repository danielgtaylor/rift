import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
// The code of the worklet and the export worker.
import '../src/processor.ts'
import '../src/export.ts'
import { Bow } from '../src/cello.ts'
import { Pick } from '../src/guitar.ts'
import { Hammer } from '../src/piano.ts'
import { recording } from '../src/recordings.ts'

const digests = {
  piano: '0a3471ea824d5041f08ffd5f3d06a74f98ba72c829aea074274b321a48fc8640',
  cello: 'd875f039a9f12f4c4ba5d0c6188f6738eed749cb7295a0420463b1d88b5e0af1',
  guitar: 'bc45e83ab6fdc0a3b57d9c07d6e45a2955b558bcb27343b1533dd6ce40393366',
}

function digest(value) {
  const hash = createHash('sha256')
  const add = (value) => {
    if (value instanceof Int16Array) hash.update(value)
    else if (typeof value === 'object') Object.values(value).forEach(add)
  }
  add(value)
  return hash.digest('hex')
}

test('only the page brings in the recordings, and packing keeps every sample', async () => {
  for (const name in digests) assert.notEqual(digest(recording(name)), digests[name])
  // Until they arrive, a note is silent.
  for (const Voice of [Hammer, Bow, Pick])
    for (const phase of [-1, 0, 0.7, 1.4, 99]) assert.equal(new Voice(50, 0, 1).read(0, phase, 1, 1, 1), 0)
  await import('../src/instruments.ts')
  for (const name in digests) assert.equal(digest(recording(name)), digests[name], name)
})
