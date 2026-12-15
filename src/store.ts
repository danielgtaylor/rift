import { tilt } from './motion.ts'
import { phoneLayout, touch } from './layout.ts'
import { isClip } from './drums.ts'
import { useSyncExternalStore } from 'react'
import { audio, sampleData, samples, rate } from './audio.ts'
import { Capture, type Source, type Take } from './capture.ts'
import { StepEntry, holdSource, recordPosition } from './step-entry.ts'
import {
  preset,
  presets,
  keyboardOctave,
  synthCount,
  upgradeSong,
  makeStep,
  gateSteps,
  playsNotes,
  makeTrack,
  sampleRoot,
  setSampleMode,
  seconds,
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
  writer: null as StepEntry | null,
  song: preset(),
  playing: false,
  step: -1,
  mask: 0,
  pattern: 0,
  recording: false,
  recordMode: 'Notes' as 'Notes' | 'Live mix',
  capture: null as Capture | null,
  take: null as (Take & { session: Capture }) | null,
  dirty: false,
  drafts: [] as Draft[],
  audition: false,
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
  dialog: '' as '' | 'library' | 'save' | 'help' | 'export' | 'record',
  cell: null as null | { row: number; col: number; pattern: number; x: number; y: number },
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
tilt.onBend = (value) => {
  if (s.keys.size) audio.send('tilt', { value })
}
audio.song = s.song
audio.onError = toast
let stepStarted = 0
audio.onStep = (step, pattern, mask, when) => {
  if (!s.playing) return
  stepStarted = when
  Object.assign(s, { step, pattern, mask })
  notify()
}

interface Saved {
  dirty?: boolean
  draft?: Draft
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
  return { song: structuredClone(s.song), clips, dirty: s.dirty, draft: openDraft }
}
// Named projects always have string keys. The current autosave uses ''.
type Draft = { key: number; name: string; time: number }
let openDraft: Draft | undefined
const draftKeys = [1, 3, 4] // key 1 was the single draft in 1.5
const draftIndex = 5
const editsKey = 2
type Edits = Pick<Saved, 'song' | 'dirty' | 'draft'> & { audioId: string }
let previousClips: Saved['clips'] = {}
let audioId = ''
const sessionDrafts = new Map<number, Saved>()
let autosave = 0
let pending = false
function saveCurrent() {
  pending = false
  const saved = snapshot()
  const ids = Object.keys(saved.clips).map(Number)
  // Cropping and import always replace buffers. Unchanged clips can stay
  // on disk across many edits to the sequence, even during a recording.
  if (
    ids.length !== Object.keys(previousClips).length ||
    ids.some((id) => saved.clips[id] !== previousClips[id])
  ) {
    audioId = ids.length ? crypto.getRandomValues(new Uint32Array(4)).join('-') : ''
    previousClips = saved.clips
  }
  const edits: Edits = { song: saved.song, dirty: saved.dirty, draft: saved.draft, audioId }
  void db((store) => {
    if (!edits.audioId) {
      store.delete(editsKey)
      return store.put(saved, '')
    }
    // Check the revision in the same transaction in case another tab
    // replaced the autosave or the previous write failed.
    const current = store.get(editsKey)
    current.onsuccess = () => {
      if (current.result?.audioId !== edits.audioId) store.put({ ...saved, audioId: edits.audioId }, '')
      store.put(edits, editsKey)
    }
    return current
  }).catch(() => toast('Autosave failed. Check disk space.'))
}
export function flushAutosave() {
  if (!autosave) return
  clearTimeout(autosave)
  autosave = 0
  if (pending) saveCurrent()
}
function persist() {
  if (!s.loaded) return
  // Write the first edit immediately. Coalesce a stream of knob movements
  // and finish it on release, so a quick reload doesn't drop the last note.
  if (!autosave) saveCurrent()
  else pending = true
  clearTimeout(autosave)
  autosave = window.setTimeout(flushAutosave, 350)
}
export async function init() {
  try {
    const saved: Saved & { audioId?: string } = await db((x) => x.get(''))
    if (saved?.audioId) {
      const edits: Edits | undefined = await db((x) => x.get(editsKey))
      if (edits?.audioId === saved.audioId) {
        saved.song = edits.song
        saved.dirty = edits.dirty
        saved.draft = edits.draft
        previousClips = saved.clips
        audioId = edits.audioId
      }
    }
    if (saved) {
      restore(saved)
      audio.sync(s.song)
    }
    const drafts: Draft[] | undefined = await db((x) => x.get(draftIndex))
    if (drafts) s.drafts = drafts
    else {
      const last: Saved | undefined = await db((x) => x.get(draftKeys[0]))
      if (last) s.drafts = [{ key: draftKeys[0], name: last.song.name, time: 0 }]
    }
    await refresh()
  } catch {
    toast('Local storage unavailable')
  }
  fitPhoneKeys()
  s.loaded = true
  notify()
}
async function refresh() {
  s.library = (await db((x) => x.getAllKeys())).filter(
    (key): key is string => typeof key === 'string' && key !== '',
  )
  notify()
}
export async function save(name: string) {
  const saved = snapshot()
  saved.song.name = name.trim()
  saved.dirty = false
  saved.draft = undefined
  try {
    await db((x) => x.put(saved, saved.song.name))
    s.song.name = saved.song.name
    openDraft = undefined
    s.dirty = false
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
function rememberDraft() {
  // Browsing back and forth should never fill the history with duplicates.
  if (openDraft && s.drafts.some((d) => d.key === openDraft?.key && d.time === openDraft.time)) return
  // Rotate keys, not audio buffers. The small index lets us show the
  // previous projects without loading all of their clips at launch.
  const key = draftKeys.find((n) => !s.drafts.some((d) => d.key === n)) ?? s.drafts.at(-1)!.key
  const previous = snapshot()
  const drafts = [{ key, name: previous.song.name, time: Date.now() }, ...s.drafts.filter((d) => d.key !== key)]
  s.drafts = drafts
  sessionDrafts.set(key, previous)
  void db((store) => {
    store.put(previous, key)
    return store.put(drafts, draftIndex)
  }).catch(() => toast('Draft kept in memory only. Check storage before quitting.'))
}
export async function load(name: string | number | Draft) {
  if (s.capture || s.take) return toast('Finish your take before switching projects')
  let saved: Saved | undefined
  if (typeof name === 'number') saved = { song: preset(name), clips: {}, dirty: false }
  else {
    const key = typeof name === 'string' ? name : name.key
    if (typeof key === 'number') saved = sessionDrafts.get(key)
    saved ??= await db<Saved>((x) => x.get(key)).catch(() => undefined)
  }
  if (!saved) return toast('Could not open this project')
  endPass()
  if (s.dirty) rememberDraft()
  mark()
  s.writer = null
  const volume = s.song.volume
  restore({ ...saved, draft: typeof name === 'object' ? name : undefined })
  s.song.volume = volume
  fitPhoneKeys()
  if (s.playing) s.step = -1
  s.dialog = ''
  s.osc = 0
  s.sampleSelected = false
  s.modTab = 0
  changed(false)
  if (s.playing) audio.send('start')
}
function restore(data: Saved) {
  openDraft = data.draft
  s.dirty = data.dirty ?? true
  s.song = upgradeSong(structuredClone(data.song))
  if (!playsNotes(s.song.tracks[selectedTrack()])) s.writer = null
  for (const [i, buffer] of Object.entries(data.clips)) {
    if (samples[+i] === buffer) continue
    samples[+i] = buffer
    audio.node?.port.postMessage({ type: 'sample', id: +i, buffer })
  }
  s.pattern = s.song.pattern
  if (!s.playing) s.step = -1
}
function historyItem() {
  const cursor = s.writer && { pattern: s.writer.pattern, track: selectedTrack(), column: s.writer.column }
  return { ...snapshot(), cursor }
}
const past: ReturnType<typeof historyItem>[] = [],
  future: ReturnType<typeof historyItem>[] = []
let wheel: { target: object; time: number; fine: boolean; pixels: number; started: boolean } | null = null
// A mechanical notch is one change. Trackpad events are usually small
// fractions of a notch and include momentum after the fingers lift.
export function wheelEdit(
  target: object,
  event: Pick<WheelEvent, 'deltaMode' | 'deltaY' | 'shiftKey'>,
  apply: (direction: number) => void,
  threshold = 40,
) {
  const time = performance.now()
  if (!wheel || wheel.target !== target || wheel.fine !== event.shiftKey || time - wheel.time > 300)
    wheel = { target, time, fine: event.shiftKey, pixels: 0, started: false }
  const gesture = wheel
  gesture.time = time
  gesture.pixels += event.deltaMode
    ? -threshold * Math.sign(event.deltaY)
    : clamp(-event.deltaY, -threshold, threshold)
  if (Math.abs(gesture.pixels) < threshold) return
  const direction = Math.sign(gesture.pixels)
  gesture.pixels -= direction * threshold
  if (!gesture.started) {
    mark()
    gesture.started = true
    wheel = gesture
  }
  apply(direction)
  changed()
}
export function mark() {
  wheel = null
  past.push(historyItem())
  if (past.length > 48) past.shift()
  future.length = 0
}
export function undo(redo = false) {
  wheel = null
  if (s.capture && s.capture.source !== 'Live mix') return toast('Finish the sample take before undoing')
  const data = (redo ? future : past).pop()
  if (!data) {
    toast(redo ? 'Nothing to redo' : 'Nothing to undo')
    return
  }
  if (s.recording) record()
  ;(redo ? past : future).push(historyItem())
  restore(data)
  if (s.writer) {
    const cursor = data.cursor
    s.writer.move(
      cursor?.track === selectedTrack() && cursor.pattern === s.writer.pattern ? cursor.column : undefined,
    )
  }
  changed(false)
}
export function changed(content = true) {
  if (content) {
    s.dirty = true
    openDraft = undefined
  }
  audio.sync(s.song)
  persist()
  notify()
}
export function edit(action: () => void, content = true) {
  mark()
  action()
  changed(content)
}
// Auditioning one track or looping a bar of a factory demo shouldn't
// replace the unsaved song we just left. Named projects still track edits.
export const isDemo = () => presets.some((p) => p.name === s.song.name)
export function play() {
  s.playing = !s.playing
  stepStarted = audio.context?.currentTime ?? 0
  if (s.playing && s.writer) {
    s.writer.move()
    s.audition = true
  }
  s.mask = 0
  if (s.step === -1) s.pattern = s.song.pattern
  if (!s.playing) {
    endPass()
  }
  audio.send(!s.playing ? 'pause' : s.step < 0 ? 'start' : 'resume')
  notify()
}
export function stop() {
  s.playing = false
  endPass()
  s.step = -1
  s.mask = 0
  s.pattern = s.song.pattern
  panic()
  audio.send('stop')
}
let recordedPass = false
const writingBlocked = 'Stop recording notes to write individual steps'
function endPass() {
  // Close notes still held at the punch-out point.
  for (const take of recordingNotes.values()) finishNote(take)
  if (recordingNotes.size) changed()
  s.recording = false
  recordedPass = false
  recordingNotes.clear()
  if (s.message === writingBlocked) s.message = ''
}
export function record() {
  if (s.capture) {
    s.capture.stop?.()
    notify()
    return
  }
  if (s.take) return
  if (s.recordMode === 'Live mix') return startTake('Live mix')
  s.writer = null
  if (s.recording) endPass()
  else {
    // The keyboard only auditions inside these editors. R must leave that
    // state before showing an armed note recorder.
    s.cell = null
    s.routing = null
    s.recording = true
    if (!s.playing) play()
  }
  notify()
}
export function startTake(source: Source) {
  if (s.capture || s.take || s.recording) return
  s.writer = null
  const session = new Capture(source, s.slot, source === 'Live mix' ? s.song.name : s.song.tracks[s.slot].name)
  s.capture = session
  notify()
  void session
    .start((result) => {
      s.capture = null
      if (result instanceof Error) return toast(result.message)
      if (s.playing) play()
      panic()
      s.dialog = ''
      s.cell = null
      s.routing = null
      s.focus = false
      s.take = { ...result, session }
      notify()
    })
    .then(notify)
}
export function keepTake(clear: boolean) {
  if (!s.take?.buffer) return
  const {
    buffer,
    session: { slot, source },
  } = s.take
  s.take = null
  edit(() => {
    replaceClip(slot, buffer, source + ' take')
    if (clear) for (const rows of s.song.patterns) rows[slot].fill(null)
  })
  selectTrack(slot)
  if (touch) s.page = 'Sound'
  toast('Take added to pad ' + (slot - synthCount + 1) + ' · Undo to restore')
}
export function toggleAudition() {
  if (!s.writer) return
  s.writer.move()
  s.audition = !s.audition
  notify()
}
export function panic() {
  s.writer?.move()
  recordingNotes.clear()
  s.keys.clear()
  s.punch = -1
  s.bend = 0
  s.mod = 0
  if (audio.ready) audio.send('panic')
  notify()
}
type RecordedNote = { step: Step; column: number; down: number }
const recordingNotes = new Map<string, RecordedNote>()
function finishNote({ step, column, down }: RecordedNote) {
  step.gate = gateSteps(s.song, column, (performance.now() - down) / 1000)
}
export function beginWriting(track: number, pattern: number, column: number) {
  if (s.recording) return toast(writingBlocked)
  selectTrack(track)
  s.audition = false
  recordingNotes.clear()
  s.writer = new StepEntry(pattern)
  s.writer.move(column)
  revealStep()
  notify()
}
export function finishWriting() {
  s.writer = null
  notify()
}
// Reveal a selected pitch, but never shift the keyboard under the player's
// fingers when automatically advancing through the pattern.
function revealStep() {
  if (!s.writer) return
  const track = selectedTrack()
  const step = s.song.patterns[s.writer.pattern][track][s.writer.column]
  if (!step || !playsNotes(s.song.tracks[track], step)) return
  const octaves = phoneLayout() ? 1 : touch ? 2 : 3
  const low = firstKey(octaves)
  const high = low + 12 * octaves
  const pitch = step.notes[0]
  if (pitch < low) changeOctave(Math.floor((pitch - low) / 12))
  if (pitch > high) changeOctave(Math.ceil((pitch - high) / 12))
}
export function writerAction(action: 'back' | 'skip' | 'hold' | 'delete') {
  const cursor = s.writer
  if (!cursor) return
  const track = selectedTrack()
  const row = s.song.patterns[cursor.pattern][track]
  const col = cursor.column
  if (action === 'delete') {
    if (row[col])
      edit(() => {
        cursor.move(col)
        row[col] = null
      })
    return
  }
  if (action === 'hold') {
    const from = holdSource(s.song.tracks[track], row, col)
    if (from < 0) return
    const step = row[from]!
    if (step.gate < col + 1 - from) edit(() => (step.gate = col + 1 - from))
  }
  if (action === 'back') cursor.move(col - 1)
  else if (cursor.advance()) return endPattern()
  notify()
}
function endPattern() {
  s.writer = null
  toast('End of pattern · Back to free play')
}
function capture(row: number, note: number, velocity: number, id?: string) {
  if (s.routing || s.take || s.dialog || s.cell) return
  if (s.writer && !s.audition && id) {
    const { pattern, column } = s.writer
    const steps = s.song.patterns[pattern][row]
    // A chord should take a single undo, no matter how many fingers are down.
    if (!s.writer.inChord) mark()
    steps[column] = s.writer.press(id, steps[column], note, velocity)
    changed()
    return
  }
  if (!s.recording) return
  const elapsed = (audio.context?.currentTime ?? 0) - stepStarted
  const { pattern, column: i } = recordPosition(s.song, s.pattern, s.step, elapsed)
  const steps = s.song.patterns[pattern][row]
  // A live hit is already sounding. Don't play it again at the next boundary.
  if (i !== s.step) audio.send('monitor', { track: row, pattern, column: i })
  // A pass is one gesture, even if it spans several bars.
  if (!recordedPass) {
    mark()
    recordedPass = true
  }
  // All fingers in a chord share one gate, from first press to last release.
  const chord = id && [...recordingNotes.values()].find((held) => held.step === steps[i])
  if (id && chord) {
    const notes = chord.step.notes
    if (!notes.includes(note) && notes.length < 6) notes.push(note)
    recordingNotes.set(id, chord)
  } else {
    const step = makeStep(note, velocity)
    steps[i] = step
    if (id) recordingNotes.set(id, { step, column: i, down: s.keys.get(id)!.down })
  }
  changed()
}
export function noteOn(note: number, id: string, velocity = 0.84) {
  if (s.take) return
  if (s.keys.has(id)) noteOff(id, !!s.writer && !s.audition)
  const track = selectedTrack()
  velocity = tilt.strike(velocity)
  s.keys.set(id, { note, down: performance.now(), track })
  if (!playsNotes(s.song.tracks[track])) return hit(track, velocity)
  audio.send('note', { note, id, velocity, part: track, tilt: tilt.bend })
  capture(track, note, velocity, id)
  notify()
}
export function noteOff(id: string, retarget = false) {
  const key = s.keys.get(id)
  if (!key) return
  const duration = (performance.now() - key.down) / 1000
  const take = recordingNotes.get(id)
  if (take && s.recording) {
    finishNote(take)
    changed()
  }
  recordingNotes.delete(id)
  s.keys.delete(id)
  if (!retarget && s.writer?.release(id)) endPattern()
  audio.send('off', { id, duration })
  notify()
}
let hitTimer = 0
export function hit(track: number, velocity = 0.95) {
  s.hit = track
  audio.send('hit', { track, velocity })
  capture(track, sampleRoot, velocity)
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
function reserved(slot: number) {
  if (s.take || (s.capture && s.capture.source !== 'Live mix' && s.capture.slot === slot)) {
    toast('Finish recording before replacing this pad')
    return true
  }
  return false
}
export function setSample(slot: number, sample: number, name?: string) {
  if (reserved(slot)) return
  edit(() => {
    const t = s.song.tracks[slot]
    s.song.tracks[slot] = {
      ...makeTrack(sample),
      chromatic: t.chromatic,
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
export function changeSampleMode(chromatic: boolean) {
  if (s.song.tracks[s.slot].chromatic === chromatic) return
  s.writer = null
  for (const id of s.keys.keys()) noteOff(id)
  edit(() => setSampleMode(s.song, s.slot, chromatic))
}
function installClip(slot: number, buffer: Float32Array) {
  const id = 21 + slot - synthCount
  samples[id] = buffer
  audio.node?.port.postMessage({ type: 'sample', id, buffer })
  Object.assign(s.song.tracks[slot], { sample: id, trim: 0, end: 1 })
}
export function cropSample() {
  if (reserved(s.slot)) return
  const t = s.song.tracks[s.slot]
  if (t.trim === 0 && t.end === 1) return
  const source = sampleData(t.sample)
  // Never mutate a factory sound, another pad's audio or a buffer in undo history.
  const clip = source.slice(Math.floor(t.trim * source.length), Math.ceil(t.end * source.length))
  edit(() => installClip(s.slot, clip))
  toast('Cropped to ' + seconds(clip.length / rate) + ' · Undo to restore')
}
function replaceClip(slot: number, buffer: Float32Array, name: string) {
  installClip(slot, buffer)
  Object.assign(s.song.tracks[slot], { name: name.slice(0, 20), tune: 0, reverse: false })
}
export async function importClip(slot: number, file: Blob, name: string) {
  if (reserved(slot)) return
  const song = s.song
  try {
    const buffer = await audio.decode(file)
    if (buffer.length < 100) throw Error('Clip too short')
    if (song !== s.song || reserved(slot)) return
    edit(() => replaceClip(slot, buffer, name))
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
    s.writer = null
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
