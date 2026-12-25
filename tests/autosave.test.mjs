import { test } from 'node:test'
import assert from 'node:assert/strict'
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import { Autosaves } from '../src/autosave.ts'

function database() {
  const request = new IDBFactory().open('test', 1)
  return new Promise((resolve, reject) => {
    request.onupgradeneeded = () => request.result.createObjectStore('sets')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}
const save = (name, clips = {}) => ({ song: { name }, dirty: true, clips })
const audio = value => ({ 7: new Float32Array([value]) })

test('two editors of one song fork once and retain independent takes across reload', async () => {
  const db = database()
  await new Autosaves(db).write(save('start', audio(1)))
  const a = new Autosaves(db), b = new Autosaves(db)
  const first = await a.resume()
  const second = await b.resume()
  await Promise.all([a.write(save('A', first.saved.clips)), b.write(save('B', second.saved.clips))])
  await a.write(save('A2', audio(2)))
  await b.write(save('B2', second.saved.clips))
  const reload = new Autosaves(db)
  const { saved, others } = await reload.resume()
  assert.deepEqual(saved, save('B2', audio(1)))
  assert.equal(others.length, 1)
  const inTabA = await new Autosaves(db).resume(a.key)
  assert.equal(inTabA.saved.song.name, 'A2')
  assert.deepEqual(inTabA.others.map(d => d.name), ['B2'])
  assert.deepEqual((await new Autosaves(db).resume(-999)).saved, saved)
  assert.deepEqual(await reload.open(others[0].key), save('A2', audio(2)))
})

test('fresh windows with no audio and rapid writes retain one branch each', async () => {
  const db = database()
  const a = new Autosaves(db), b = new Autosaves(db)
  await Promise.all([a.write(save('A')), b.write(save('B')), a.write(save('A2')), a.write(save('A3'))])
  const { saved, others } = await new Autosaves(db).resume()
  assert.equal(saved.song.name, 'A3')
  assert.deepEqual(others.map(d => d.name), ['B'])
})

test('old split autosave migrates with its latest edits, named projects survive pruning', async () => {
  const db = database()
  const store = (await db).transaction('sets', 'readwrite').objectStore('sets')
  store.put({ ...save('old', audio(1)), audioId: 'a' }, '')
  store.put({ song: { name: 'edited' }, audioId: 'a' }, 2)
  store.put(save('keep'), 'keep')
  const win = new Autosaves(db)
  const { saved } = await win.resume()
  assert.equal(saved.song.name, 'edited')
  assert.deepEqual(saved.clips, audio(1))
  await win.write(saved)
  for (let i = 0; i < 9; i++) await new Autosaves(db).write(save(String(i)))
  const reader = new Autosaves(db)
  assert.equal((await reader.resume()).others.length, 7)
  assert.equal(await reader.open(-1), undefined)
  const keys = (await db).transaction('sets').objectStore('sets').getAllKeys()
  await new Promise(resolve => { keys.onsuccess = resolve })
  assert.equal(keys.result.length, 20) // 8 pairs, index, named project, retained older pair
  assert.ok(keys.result.includes('keep'))
  assert.deepEqual((await reader.olderCopy([])).clips, audio(1))
})

test('an older build can write a second draft without displacing the current project', async () => {
  const db = database()
  const current = new Autosaves(db)
  await current.write(save('Current', audio(3)))
  const store = (await db).transaction('sets', 'readwrite').objectStore('sets')
  store.put({ ...save('Earlier', audio(1)), audioId: 'b' }, '')
  store.put({ song: { name: 'Latest edit' }, audioId: 'b' }, 2)
  const reader = new Autosaves(db)
  const result = await reader.resume()
  assert.equal(result.older, true)
  assert.equal(await reader.olderName(), 'Latest edit')
  assert.deepEqual(result.saved, save('Current', audio(3)))
  const recovered = await reader.olderCopy(['Latest edit (recovered)'])
  assert.deepEqual(recovered, save('Latest edit (recovered 2)', audio(1)))
  recovered.clips[7][0] = 0
  assert.deepEqual(await reader.olderCopy([]), save('Latest edit (recovered)', audio(1)))
  assert.deepEqual((await reader.resume()).saved, result.saved)
  const update = (await db).transaction('sets', 'readwrite').objectStore('sets')
  update.put({ song: { name: 'Stale edit' }, audioId: 'a' }, 2)
  assert.equal(await reader.olderName(), 'Earlier')
  assert.equal((await reader.olderCopy([])).song.name, 'Earlier (recovered)')
})

test('an incomplete branch never hides the next good save or deletes the original records', async () => {
  const db = database()
  await new Autosaves(db).write(save('intact', audio(3)))
  await new Autosaves(db).write(save('unfinished', audio(2)))
  const store = (await db).transaction('sets', 'readwrite').objectStore('sets')
  store.delete(['clips', -2])
  store.put(save('old'), '')
  store.put(save('named'), 'named')
  const fallback = await new Autosaves(db).resume()
  assert.deepEqual(fallback.saved, save('intact', audio(3)))
  assert.equal(fallback.skipped, 1)
  assert.equal(fallback.older, true)
  assert.deepEqual(fallback.others, [])
  ;(await db).transaction('sets', 'readwrite').objectStore('sets').delete(-1)
  const older = await new Autosaves(db).resume()
  assert.equal(older.saved.song.name, 'old')
  assert.equal(older.skipped, 2)
  const keys = (await db).transaction('sets').objectStore('sets').getAllKeys()
  await new Promise(resolve => { keys.onsuccess = resolve })
  assert.deepEqual(keys.result, [-2, 6, '', 'named', ['clips', -1]])
})

test('a failed read skips the broken branch even after saving new edits', async (t) => {
  const db = database()
  await new Autosaves(db).write(save('working', audio(1)))
  await new Autosaves(db).write(save('unreadable', audio(2)))
  const get = IDBObjectStore.prototype.get
  const fault = t.mock.method(IDBObjectStore.prototype, 'get', function (key) {
    const request = get.call(this, key)
    if (key === -2) this.transaction.abort()
    return request
  })
  const editor = new Autosaves(db)
  const fallback = await editor.resume()
  fault.mock.restore()
  assert.equal(fallback.skipped, 1)
  assert.deepEqual(fallback.saved, save('working', audio(1)))
  assert.deepEqual(await editor.write(save('edited', audio(3))), [])
  assert.deepEqual(await editor.open(-2), save('unreadable', audio(2)))
  assert.deepEqual((await new Autosaves(db).resume()).others.map(d => d.name), ['unreadable'])
})

test('simultaneous switches merge earlier drafts and prune only the oldest', async () => {
  const db = database()
  const a = new Autosaves(db), b = new Autosaves(db)
  const draft = key => ({ key, time: key, name: String(key) })
  const switches = [7, 8, 9, 10].map(key =>
    (key % 2 ? a : b).remember(draft(key), save(String(key)), []))
  assert.deepEqual((await Promise.all(switches)).at(-1), [10, 9, 8].map(draft))
  await assert.rejects(a.remember(draft(8), save('collision'), []))
  const keys = (await db).transaction('sets').objectStore('sets').getAllKeys()
  await new Promise(resolve => { keys.onsuccess = resolve })
  assert.deepEqual(keys.result, [5, 8, 9, 10])
})
