import { test } from 'node:test'
import assert from 'node:assert/strict'
import { IDBFactory } from 'fake-indexeddb'
import { Autosaves } from '../src/autosave.ts'
import { Connection, within } from '../src/database.ts'

function source() {
  const factory = new IDBFactory()
  const opened = []
  const open = () =>
    new Promise((resolve, reject) => {
      const request = factory.open('test', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('sets')
      request.onsuccess = () => {
        opened.push(request.result)
        resolve(request.result)
      }
      request.onerror = () => reject(request.error)
    })
  return { open, opened }
}
const save = (name) => ({ song: { name }, dirty: true, clips: {} })
const add = (key, attempt = () => {}) => (store) =>
  new Promise((resolve, reject) => {
    attempt(store)
    store.add('value', key)
    store.transaction.oncomplete = resolve
    store.transaction.onabort = () => reject(store.transaction.error ?? Error('aborted'))
  })

test('autosave reconnects after the browser drops its database', async () => {
  const { open, opened } = source()
  const sessions = new Autosaves(new Connection(open))
  await sessions.write(save('101'))
  opened[0].close()
  // Several edits can reach the closed connection. The newest must still win.
  await Promise.all([sessions.write(save('102')), sessions.write(save('103'))])
  assert.equal(opened.length, 2)
  const { saved, others } = await new Autosaves(new Connection(open)).resume()
  assert.equal(saved.song.name, '103')
  assert.deepEqual(others, [])
})

test('a transaction that started is never replayed', async () => {
  const { open } = source()
  const connection = new Connection(open)
  let attempts = 0
  const interrupted = add('once', (store) => {
    attempts++
    queueMicrotask(() => store.transaction.abort())
  })
  await assert.rejects(connection.use('readwrite', interrupted))
  assert.equal(attempts, 1)
  await connection.use('readwrite', add('once'))
  await assert.rejects(connection.use('readwrite', add('once')))
})

test('a failed reopen is reported and the next operation tries again', async () => {
  const { open, opened } = source()
  let broken = false
  const connection = new Connection(() => (broken ? Promise.reject(Error('lost')) : open()))
  await connection.use('readwrite', add('a'))
  opened[0].close()
  broken = true
  await assert.rejects(connection.use('readwrite', add('b')), /lost/)
  assert.equal(connection.connected, false)
  broken = false
  await connection.use('readwrite', add('b'))
  assert.equal(connection.connected, true)
})

test('edits made while storage hangs never replace the session found later', async () => {
  const { open } = source()
  await new Autosaves(new Connection(open)).write(save('before'))
  let answer
  const hung = new Promise((resolve) => (answer = resolve))
  const sessions = new Autosaves(new Connection(() => hung.then(open)))
  const resume = sessions.resume()
  assert.equal(await within(resume, 5), undefined)
  sessions.abandon()
  const write = sessions.write(save('new edit'))
  answer()
  const { entry } = await resume
  await write
  assert.equal(entry.name, 'before')
  assert.notEqual(sessions.key, entry.key)
  assert.deepEqual(await sessions.open(entry.key), save('before'))
  const reload = await new Autosaves(new Connection(open)).resume()
  assert.equal(reload.saved.song.name, 'new edit')
  assert.deepEqual(reload.others.map((d) => d.name), ['before'])
})

test('work that finishes in time passes its value or error through', async () => {
  assert.deepEqual(await within(Promise.resolve(undefined), 1000), { value: undefined })
  await assert.rejects(within(Promise.reject(Error('denied')), 1000), /denied/)
})
