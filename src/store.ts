import { phoneLayout } from './layout.ts'
import { isClip } from './drums.ts'
import { useSyncExternalStore } from 'react'
import { audio, samples } from './audio.ts'
import {
  preset,
  keyboardOctave,
  synthCount,
  upgradeSong,
  makeStep,
  makeTrack,
  sampleNames,
  type Song,
  type Step,
  clamp,
} from './model.ts'

let revision = 0
const subscriptions = new Set<() => void>()
export function notify() {
  revision++
  subscriptions.forEach((sub) => sub())
}
export function useInstrument() {
  useSyncExternalStore(
    (cb) => {
      subscriptions.add(cb)
      return () => subscriptions.delete(cb)
    },
    () => revision,
  )
  return state
}
export const state = {
  page: 'Sound' as 'Sound' | 'Shape' | 'Effects' | 'Sequencer',
  editSteps: false,
  song: preset(),
  playing: false,
  step: -1,
  mask: 0,
  pattern: 0,
  recording: false,
  metro: false,
  octave: 3,
  keys: new Map<string, { note: number; down: number; track: number }>(),
  sampleOctave: 4,
  punch: -1,
  hit: 0,
  sampleSelected: false,
  slot: synthCount,
  part: 0,
  octaves: [3, 2],
  routing: null as { index: number; x: number; y: number; slot?: number } | null,
  osc: 0,
  modTab: 0,
  bend: 0,
  mod: 0,
  message: '',
  loaded: false,
  dialog: '' as '' | 'library' | 'save' | 'help' | 'export',
  cell: null as null | { row: number; col: number; x: number; y: number },
  library: [] as string[],
  midi: '',
  exporting: false,
  focus: false,
}
let toastTimer: number
export function toast(message: string) {
  state.message = message
  notify()
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => {
    state.message = ''
    notify()
  }, 2600)
}
const s = state
audio.song = s.song
audio.onError = toast
audio.onStep = (step, pattern, mask) => {
  if (!s.playing) return
  Object.assign(s, { step, pattern, mask })
  notify()
}

interface Saved {
  song: Song
  clips: Record<number, Float32Array>
}
const database = new Promise<IDBDatabase>((resolve, reject) => {
  const req = indexedDB.open('rift', 1)
  req.onupgradeneeded = () => req.result.createObjectStore('sets')
  req.onsuccess = () => resolve(req.result)
  req.onerror = () => reject(req.error)
})
async function db<T>(run: (store: IDBObjectStore) => IDBRequest<T>) {
  const conn = await database
  return new Promise<T>((resolve, reject) => {
    const tx = conn.transaction('sets', 'readwrite')
    const request = run(tx.objectStore('sets'))
    tx.oncomplete = () => resolve(request.result)
    tx.onabort = () => reject(tx.error)
  })
}
function snapshot(): Saved {
  const clips: Record<number, Float32Array> = {}
  s.song.tracks.forEach((t) => {
    if (isClip(t.sample)) clips[t.sample] = samples[t.sample]
  })
  return { song: structuredClone(s.song), clips }
}
let autosave = 0
function persist() {
  if (!s.loaded) return
  clearTimeout(autosave)
  autosave = window.setTimeout(
    () => void db((x) => x.put(snapshot(), '')).catch(() => toast('Autosave failed. Check disk space.')),
    350,
  )
}
export async function init() {
  try {
    const saved: Saved = await db((x) => x.get(''))
    if (saved) restore(saved)
    await refresh()
  } catch {
    toast('Local storage unavailable')
  }
  fitPhoneKeys()
  s.loaded = true
  notify()
}
async function refresh() {
  s.library = (await db((x) => x.getAllKeys())).map(String).filter(Boolean)
  notify()
}
export async function save(name: string) {
  s.song.name = name.trim()
  try {
    await db((x) => x.put(snapshot(), s.song.name))
    await refresh()
    s.dialog = ''
    toast('Saved “' + s.song.name + '”')
    persist()
  } catch {
    toast('Save failed. Check disk space.')
  }
}
export async function remove(name: string) {
  await db((x) => x.delete(name))
  await refresh()
}
export async function load(name: string | number) {
  const saved: Saved = typeof name === 'number' ? { song: preset(name), clips: {} } : await db((x) => x.get(name))
  if (!saved) return
  mark()
  saved.song.volume = s.song.volume
  restore(saved)
  fitPhoneKeys()
  s.recording = false
  if (s.playing) audio.send('start')
  s.dialog = ''
  s.osc = 0
  s.sampleSelected = false
  s.modTab = 0
  changed()
}
function restore(data: Saved) {
  s.song = upgradeSong(structuredClone(data.song))
  for (const [i, buffer] of Object.entries(data.clips)) {
    if (samples[+i] === buffer) continue
    samples[+i] = buffer
    audio.node?.port.postMessage({ type: 'sample', id: +i, buffer })
  }
  s.pattern = s.song.pattern
  if (!s.playing) s.step = -1
  audio.sync(s.song)
}
const past: Saved[] = [],
  future: Saved[] = []
export function mark() {
  past.push(snapshot())
  if (past.length > 48) past.shift()
  future.length = 0
}
export function undo(redo = false) {
  const data = (redo ? future : past).pop()
  if (!data) {
    toast(redo ? 'Nothing to redo' : 'Nothing to undo')
    return
  }
  ;(redo ? past : future).push(snapshot())
  restore(data)
  changed()
}
export function changed() {
  audio.sync(s.song)
  persist()
  notify()
}
export function edit(action: () => void) {
  mark()
  action()
  changed()
}
export function play() {
  s.playing = !s.playing
  s.mask = 0
  if (s.step === -1) s.pattern = s.song.pattern
  if (!s.playing) {
    s.recording = false
    recordingNotes.clear()
  }
  audio.send(!s.playing ? 'pause' : s.step < 0 ? 'start' : 'resume')
  notify()
}
export function stop() {
  s.playing = false
  s.recording = false
  s.step = -1
  s.mask = 0
  s.pattern = s.song.pattern
  panic()
  audio.send('stop')
}
export function record() {
  s.recording = !s.recording
  if (s.recording && !s.playing) play()
  if (s.recording) toast('Recording notes and pads into the grid')
  notify()
}
export function panic() {
  recordingNotes.clear()
  s.keys.clear()
  s.punch = -1
  s.bend = 0
  s.mod = 0
  if (audio.ready) audio.send('panic')
  notify()
}
const recordingNotes = new Map<string, Step>()
function capture(row: number, note: number, velocity: number, id?: string) {
  if (!s.recording) return
  const pattern = s.song.chain ? s.pattern : s.song.pattern
  const steps = s.song.patterns[pattern][row],
    i = Math.max(0, s.step)
  edit(() => {
    const chord = steps[i]
    // Only combine keys recorded into this same cell, never an existing drum hit.
    if (id && chord && [...recordingNotes.values()].includes(chord)) {
      if (!chord.notes.includes(note) && chord.notes.length < 6) chord.notes.push(note)
    } else {
      const step = makeStep(note, velocity)
      if (id && row >= synthCount) step.sampleKeys = true
      steps[i] = step
    }
    if (id) recordingNotes.set(id, steps[i]!)
  })
}
export function noteOn(note: number, id: string, velocity = 0.84) {
  if (s.keys.has(id)) noteOff(id)
  const track = selectedTrack()
  s.keys.set(id, { note, down: performance.now(), track })
  audio.send('note', { note, id, velocity, part: track })
  capture(track, note, velocity, id)
  notify()
}
export function noteOff(id: string) {
  const key = s.keys.get(id)
  if (!key) return
  const duration = (performance.now() - key.down) / 1000
  const step = recordingNotes.get(id)
  if (step && s.recording) {
    step.gate = clamp((duration * s.song.bpm) / 15, 0.0625, 16)
    changed()
  }
  recordingNotes.delete(id)
  s.keys.delete(id)
  audio.send('off', { id, duration })
  notify()
}
let hitTimer = 0
export function hit(track: number, velocity = 0.95) {
  s.hit = track
  audio.send('hit', { track, velocity })
  capture(track, 48, velocity)
  notify()
  clearTimeout(hitTimer)
  hitTimer = window.setTimeout(() => {
    s.hit = 0
    notify()
  }, 140)
}
export function punch(index: number) {
  s.punch = index
  audio.send('punch', { index })
  notify()
}
export function setSample(slot: number, sample: number, name?: string) {
  edit(() => {
    const t = s.song.tracks[slot]
    s.song.tracks[slot] = {
      ...makeTrack(sample),
      mute: t.mute,
      solo: t.solo,
      volume: t.volume,
      pan: t.pan,
      name: name || sampleNames[sample],
    }
  })
  selectTrack(slot)
  hit(slot)
}
export async function importClip(slot: number, file: Blob, name: string) {
  try {
    const buffer = await audio.decode(file)
    if (buffer.length < 100) throw Error('Clip too short')
    mark()
    const id = 20 + slot - synthCount + 1
    samples[id] = buffer
    audio.send('sample', { id, buffer })
    const t = s.song.tracks[slot]
    Object.assign(t, { name: name.slice(0, 20), sample: id, trim: 0, end: 1, tune: 0, reverse: false })
    changed()
    selectTrack(slot)
    hit(slot)
  } catch (e) {
    toast(e instanceof Error ? e.message : 'Could not load sample')
  }
}
function fitPhoneKeys() {
  if (!phoneLayout()) return
  s.octaves = s.song.parts.map((_, part) => keyboardOctave(s.song, part))
  s.octave = s.octaves[s.part]
}
export function changeOctave(delta: number) {
  if (s.sampleSelected) s.sampleOctave = clamp(s.sampleOctave + delta, 1, 6)
  else s.octave = clamp(s.octave + delta, 0, 6)
  notify()
}
// The editor, keyboard, MIDI input and recorder share this selection.
export const selectedTrack = () => (s.sampleSelected ? s.slot : s.part)
export function selectTrack(track: number) {
  // Switching keyboards can remove the touched keys before they receive a pointer-up.
  if (track !== selectedTrack()) {
    for (const id of s.keys.keys()) noteOff(id)
  }
  s.sampleSelected = track >= synthCount
  if (s.sampleSelected) s.slot = track
  else {
    s.octaves[s.part] = s.octave
    s.part = track
    s.octave = s.octaves[track]
  }
  s.routing = null
  notify()
}
export const keyOctave = () => (s.sampleSelected ? s.sampleOctave : s.octave)
// Center C4 on touch keyboards so a sample can go both lower and higher right away.
export const firstKey = (octaves = 2) => (keyOctave() + 1) * 12 - (s.sampleSelected ? (octaves === 1 ? 5 : 12) : 0)
export const activePattern = () => (s.step >= 0 && s.song.chain ? s.pattern : s.song.pattern)

export function currentPart() {
  return s.song.parts[s.part]
}
