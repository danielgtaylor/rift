import { test } from 'node:test'
import assert from 'node:assert/strict'
import { WakeLock } from '../src/wake-lock.ts'

const settle = () => new Promise((resolve) => setImmediate(resolve))
function setup(request) {
  const state = { visible: true, requests: 0, active: 0 }
  let current
  const lock = new WakeLock(async () => {
    state.requests++
    await request?.()
    state.active++
    const target = new EventTarget()
    const sentinel = {
      addEventListener: target.addEventListener.bind(target),
      async release() {
        state.active--
        target.dispatchEvent(new Event('release'))
      },
    }
    current = sentinel
    return sentinel
  }, () => state.visible)
  return { state, lock, hide: () => ((state.visible = false), current.release()) }
}

test('the screen stays on during playback and again after the page returns', async () => {
  const { state, lock, hide } = setup()
  lock.set(true)
  lock.set(true)
  await settle()
  assert.deepEqual([state.requests, state.active], [1, 1])
  await hide()
  await lock.update()
  assert.deepEqual([state.requests, state.active], [1, 0])
  state.visible = true
  await lock.update()
  assert.equal(state.active, 1)
  lock.set(false)
  await settle()
  assert.equal(state.active, 0)
  await lock.update()
  assert.equal(state.requests, 2)
})

test('stopping during a request leaves no lock, and a refusal is harmless', async () => {
  const pending = setup()
  pending.lock.set(true)
  pending.lock.set(false)
  await settle()
  assert.deepEqual([pending.state.requests, pending.state.active], [1, 0])
  const refused = setup(() => Promise.reject(Error('low power')))
  refused.lock.set(true)
  await settle()
  assert.equal(refused.state.active, 0)
  refused.lock.set(false)
  await settle()
})
