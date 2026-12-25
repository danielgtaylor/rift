import test from 'node:test'
import assert from 'node:assert/strict'
import { preset, presets, newBeat } from '../src/model.ts'
import { projectFile, readProject } from '../src/project.ts'
import { padWave } from '../src/wavetable.ts'

test('every demo travels with its editable arrangement, effects and automation', async () => {
  for (const i of presets.keys()) {
    const song = preset(i)
    const file = projectFile({ song, clips: {} })
    assert.deepEqual((await readProject(file)).song, JSON.parse(JSON.stringify(song)), song.name)
  }
})

test('shared pad audio travels once at full precision, including the source of a wavetable', async () => {
  const song = newBeat()
  song.name = 'Café / Beat'
  song.parts[0].oscs[0].wave = padWave
  song.tracks[0].arp.retrigger = true
  song.tracks[0].rack.gateSteps = Array(16).fill(0.7)
  Object.assign(song.tracks[2], { sample: 21, trim: 0.2, end: 0.81, reverse: true })
  Object.assign(song.tracks[3], { sample: 22, chromatic: true })
  const tap = Float32Array.from([0, 1, -1, 0.12345678, -0.009])
  const file = projectFile({ song, clips: { 21: tap, 22: tap, 23: new Float32Array(5) } })
  assert.equal(file.name, 'Café _ Beat.rift')
  const copy = await readProject(file)
  assert.deepEqual(copy.song, JSON.parse(JSON.stringify(song)))
  assert.deepEqual(copy.clips, { 21: tap, 22: tap })
  assert.equal(copy.clips[21], copy.clips[22])
  assert.notEqual(copy.clips[21], tap)
  await assert.rejects(readProject(file.slice(0, -1)), /damaged/)
  await assert.rejects(readProject(new Blob([file.slice(0, -4), new Float32Array([NaN])])), /damaged/)
})

test('unknown, incomplete and unsafe project data is rejected before opening', async () => {
  const song = newBeat()
  const file = projectFile({ song, clips: {} })
  await assert.rejects(readProject(new Blob(['RIFF'])), /\.rift/)
  const bytes = new Uint8Array(await file.arrayBuffer())
  bytes[4]++
  await assert.rejects(readProject(new Blob([bytes])), /version/)
  const text = (await file.slice(12).text()).replace('"octaves":1', '"octaves":9')
  await assert.rejects(readProject(new Blob([file.slice(0, 12), text])), /damaged/)
  song.tracks[2].sample = 21
  assert.throws(() => projectFile({ song, clips: {} }), /damaged/)
})

test('custom orders travel with the project and reject invalid bars', async () => {
  const song = { ...newBeat(), chain: true, order: [0, 1, 1, 3] }
  const copy = await readProject(projectFile({ song, clips: {} }))
  assert.deepEqual(copy.song.order, song.order)
  for (const order of [[], [0, 4], [2, 0], Array(17).fill(0)]) {
    assert.throws(() => projectFile({ song: { ...song, order }, clips: {} }), /damaged/)
  }
})
