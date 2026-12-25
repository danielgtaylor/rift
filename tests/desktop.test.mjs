import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildID, macIdentity } from '../desktop/identity.cjs'
import { saveFile } from '../desktop/save.cjs'
import { Recovery } from '../desktop/recovery.cjs'
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

test('an interrupted save preserves the original project and removes the partial file', async (t) => {
  const folder = await mkdtemp(join(tmpdir(), 'rift-test-'))
  t.after(() => rm(folder, { recursive: true }))
  const path = join(folder, 'project.rift')
  await saveFile(path, Buffer.from('original'))
  async function* interrupted() {
    yield Buffer.from('partial')
    throw Error('disk full')
  }
  await assert.rejects(saveFile(path, interrupted()), /disk full/)
  assert.deepEqual(await readdir(folder), ['project.rift'])
  assert.equal(await readFile(path, 'utf8'), 'original')
  await saveFile(path, Buffer.from('complete'))
  assert.equal(await readFile(path, 'utf8'), 'complete')
})

test('a crash loop stops at the third crash within a minute until someone retries', () => {
  const recovery = new Recovery()
  assert.deepEqual([0, 1000, 2000].map((t) => recovery.shouldReload(t)), [true, true, false])
  recovery.reset()
  assert.equal(recovery.shouldReload(3000), true)
  // Occasional crashes always recover on their own.
  const rare = new Recovery()
  assert.ok([0, 40000, 80000, 120000].every((t) => rare.shouldReload(t)))
})

test('different builds of the same version have distinct identities and reveal their actual bundle', () => {
  const exe = '/Rift.app/Contents/MacOS/Rift'
  const identify = (folder, bytes) => macIdentity(folder + exe, '/Users/test', '1.9.1', buildID(bytes))
  const installed = identify('/Applications', 'new')
  assert.equal(installed.bundle, '/Applications/Rift.app')
  assert.match(installed.title, /^Rift 1\.9\.1 · [a-f0-9]{10}$/)
  assert.notEqual(installed.title, identify('/Applications', 'old').title)
  assert.equal(installed.title, identify('/Users/test/Applications', 'new').title)
  assert.equal(installed.title, identify('/Applications/Music', 'new').title)
  assert.match(identify('/Applications-old', 'new').title, /Outside Applications/)
  const renamed = macIdentity(
    '/Applications/Rift backup.app/Contents/MacOS/Rift',
    '/Users/test',
    '1.9.1',
    'old',
  )
  assert.match(renamed.title, /Rift backup\.app/)
  const copy = identify('/Users/test/Downloads', 'new')
  assert.match(copy.title, /Outside Applications/)
  assert.equal(copy.bundle, '/Users/test/Downloads/Rift.app')
})
