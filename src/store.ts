import { beginGesture } from '../vmkit/web/controls.ts'
import { Autosaves, draftIndex, type Draft, type Saved } from './autosave.ts'
import type { ExportKind } from './export.ts'
import { punchNames } from './pads.ts'
import { padWave } from './wavetable.ts'
import { NoteTake, PunchTake, punchTicks } from './automation.ts'
import { resetContacts } from './pressure.ts'
import { tilt } from './motion.ts'
import { phoneLayout, touch } from './layout.ts'
import { storageName } from './storage.ts'
import { isClip } from './drums.ts'
import { useSyncExternalStore } from 'react'
import { audio, sampleData, samples, rate } from './audio.ts'
import { Capture, type Source, type Take } from './capture.ts'
import { StepEntry, holdSource, recordPosition } from './step-entry.ts'
import {
  preset,
  newBeat,
  presets,
  keyboardOctave,
  synthCount,
  upgradeSong,
  makeStep,
  stepDuration,
  playsNotes,
  makeTrack,
  copyPadSound,
  sampleRoot,
  setSampleMode,
  seconds,
  sampleNames,
  type Song,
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
interface HeldKey {
  down: number
  pressure?: number
  note: number
  track: number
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
  recordMode: 'Notes + FX' as 'Notes + FX' | 'Live mix',
  capture: null as Capture | null,
  take: null as (Take & { session: Capture }) | null,
  dirty: false,
  drafts: [] as Draft[],
  audition: false,
  metro: false,
  octave: 3,
  keys: new Map<string, HeldKey>(),
  sampleOctave: 4,
  punch: -1,
  punchOwner: undefined as string | number | undefined,
  choosePad: -1,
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
  notice: '',
  loaded: false,
  dialog: '' as '' | 'library' | 'save' | 'rename' | 'copy' | 'help' | 'export' | 'record',
  cell: null as null | { row: number; col: number; pattern: number; x: number; y: number },
  library: [] as string[],
  midi: '',
  exporting: null as ExportKind | null,
  focus: false,
  fullKeys: false,
  offlineReady: false,
}
let toastTimer: number
export function toast(message: string, compact?: string) {
  // Short confirmations share the pattern monitor on touch screens.
  // Keep errors visible even when a dialog is open.
  state.notice = touch && compact && !state.writer ? compact : ''
  state.message = state.notice ? '' : message
  notify()
  clearTimeout(toastTimer)
  toastTimer = window.setTimeout(() => {
    state.message = ''
    state.notice = ''
    notify()
  }, 2600)
}
const s = state
tilt.onBend = (value) => {
  if (s.keys.size) audio.send('tilt', { value })
}
audio.song = s.song
audio.onError = (message) => {
  // A new engine has no paused position, held notes or live effects.
  stop()
  toast(message)
}
let stepStarted = 0
audio.onStep = (step, pattern, mask, when) => {
  if (!s.playing) return
  // Split a held pad at the bar line. A continuation must not restart
  // stutters, tape stops or other effects with a running playhead.
  if (punchTake && (pattern !== punchTake.pattern || (step === 0 && s.step === 15))) {
    punchTake.finish(s.song, step === 0 ? 16 : step)
    punchTake = new PunchTake(pattern, { ...livePunch, at: step })
    changed()
  }
  stepStarted = when
  Object.assign(s, { step, pattern, mask })
  notify()
}

const database = new Promise<IDBDatabase>((resolve, reject) => {
  const req = indexedDB.open(storageName, 1)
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
// Positive keys are project-switch history, negative keys are other windows.
const sessions = new Autosaves(database)
let openDraft: Draft | undefined
const branchKey = storageName + '.branch'
const legacyDraft = 1
const sessionDrafts = new Map<number, Saved>()
let autosave = 0
let pending = false
function saveCurrent() {
  pending = false
  void sessions.write(snapshot()).then((others) => {
    try { sessionStorage.setItem(branchKey, String(sessions.key)) } catch {}
    const drafts = s.drafts.filter(d => d.key > 0)
    if (others.length || drafts.length !== s.drafts.length) {
      s.drafts = [...drafts, ...others]
      notify()
    }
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
    let preferred: number | undefined
    try { preferred = Number(sessionStorage.getItem(branchKey)) } catch {}
    const { saved, others } = await sessions.resume(preferred)
    if (saved) {
      restore(saved)
      audio.sync(s.song)
    }
    const drafts: Draft[] | undefined = await db((x) => x.get(draftIndex))
    if (drafts) s.drafts = drafts
    else {
      const last: Saved | undefined = await db((x) => x.get(legacyDraft))
      if (last) s.drafts = [{ key: legacyDraft, name: last.song.name, time: 0 }]
    }
    s.drafts.push(...others)
    await refresh()
  } catch {
    toast('Local storage unavailable')
  }
  fitKeys()
  s.loaded = true
  notify()
}
async function refresh() {
  s.library = (await db((x) => x.getAllKeys())).filter(
    (key): key is string => typeof key === 'string' && key !== '',
  )
  notify()
}
// A project can be opened more than once, and undo can cross a load. Only
// snapshots from the current editing session should follow a Save As.
let project = Symbol()
let edits = 0
export async function save(name: string) {
  const session = project
  const version = edits
  const saved = snapshot()
  saved.song.name = name.trim()
  saved.dirty = false
  saved.draft = undefined
  const key = saved.song.name
  const overwrite = s.library.includes(key)
  try {
    // A project can appear in another tab while this dialog is open. Only
    // overwrite if the button actually offered to do so.
    await db((x) => (overwrite ? x.put(saved, key) : x.add(saved, key)))
    for (const item of [...past, ...future]) {
      if (item.project === session) {
        item.song.name = key
        item.draft = undefined
      }
      if (item.song.name === key) item.dirty = true
    }
    if (project === session) {
      s.song.name = key
      openDraft = undefined
      s.dirty = version !== edits
      if (s.dialog === 'save') s.dialog = ''
      persist()
    }
    await refresh()
    toast('Saved “' + key + '”', 'Saved')
  } catch (error) {
    if (!overwrite && error instanceof DOMException && error.name === 'ConstraintError') {
      await refresh().catch(() => {})
      return toast('“' + key + '” already exists. Rename or choose Overwrite.')
    }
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
  const history = s.drafts.filter(d => d.key > 0)
  // Reserve an independent positive key so the draft is immediately available
  // in memory. The transaction uses add, so a collision cannot replace data.
  const [hi, lo] = crypto.getRandomValues(new Uint32Array(2))
  const key = 7 + (hi >>> 12) * 2 ** 32 + lo
  const previous = snapshot()
  const draft = { key, name: previous.song.name, time: Date.now() }
  const withSessions = (ds: Draft[]) => [...ds, ...s.drafts.filter(d => d.key < 0)]
  s.drafts = withSessions([draft, ...history.slice(0, 2)])
  sessionDrafts.set(key, previous)
  void sessions.remember(draft, previous, history).then(drafts => {
    sessionDrafts.delete(key)
    if (s.drafts[0]?.key === key) {
      s.drafts = withSessions(drafts)
      notify()
    }
  }).catch(() => toast('Draft kept in memory only. Check storage before quitting.'))
}
export async function load(name: string | number | Draft | null) {
  if (s.capture || s.take) return toast('Finish your take before switching projects')
  let saved: Saved | undefined
  if (name === null) saved = { song: newBeat(s.library), clips: {}, dirty: false }
  else if (typeof name === 'number') saved = { song: preset(name), clips: {}, dirty: false }
  else {
    const key = typeof name === 'string' ? name : name.key
    if (typeof key === 'number') saved = sessionDrafts.get(key)
    saved ??= await (typeof key === 'number' && key < 0
      ? sessions.open(key)
      : db<Saved>((x) => x.get(key))).catch(() => undefined)
  }
  if (!saved) return toast('Could not open this project')
  endPass()
  for (const id of s.keys.keys()) noteOff(id)
  if (audio.ready) audio.send('unlatch')
  if (s.dirty) rememberDraft()
  mark()
  project = Symbol()
  s.writer = null
  s.editSteps = false
  s.notice = ''
  s.fullKeys = false
  s.focus = false
  if (name === null) {
    stop()
    s.part = 0
    s.slot = synthCount
    if (touch) s.page = 'Sequencer'
  }
  const volume = s.song.volume
  restore({ ...saved, draft: name && typeof name === 'object' ? name : undefined })
  s.song.volume = volume
  fitKeys()
  if (s.playing) s.step = -1
  s.dialog = ''
  s.osc = 0
  s.modTab = 0
  changed(false)
  if (s.playing) audio.send('start')
}
function restore(data: Saved, keepPosition = false) {
  s.routing = null
  openDraft = data.draft
  s.dirty = data.dirty ?? true
  if (s.punch >= 0) punch(-1)
  const song = structuredClone(data.song)
  if (!song.pads) {
    // Bring a pre-bank project's device-wide pad choices along on first load.
    try {
      const pads = JSON.parse(localStorage.getItem(storageName + '.pads') || 'null')
      if (
        Array.isArray(pads) &&
        pads.length === 4 &&
        new Set(pads).size === 4 &&
        pads.every((i) => Number.isInteger(i) && punchNames[i])
      )
        song.pads = pads
    } catch {}
  }
  s.song = upgradeSong(song)
  if (!playsNotes(s.song.tracks[selectedTrack()])) s.writer = null
  for (const [i, buffer] of Object.entries(data.clips)) {
    if (samples[+i] === buffer) continue
    samples[+i] = buffer
    audio.node?.port.postMessage({ type: 'sample', id: +i, buffer })
  }
  if (!keepPosition) {
    s.pattern = s.song.pattern
    if (!s.playing) s.step = -1
  }
}
function historyItem() {
  const cursor = s.writer && { pattern: s.writer.pattern, track: selectedTrack(), column: s.writer.column }
  return { ...snapshot(), cursor, project }
}
const past: ReturnType<typeof historyItem>[] = [],
  future: ReturnType<typeof historyItem>[] = []
let wheel: { target: object; time: number; fine: boolean; pixels: number; started: boolean } | null = null
// A mechanical notch is one change. Trackpad events are usually small
// fractions of a notch and include momentum after the fingers lift.
export function wheelEdit(
  target: object,
  event: Pick<WheelEvent, 'deltaMode' | 'deltaY' | 'shiftKey'>,
  change: (direction: number) => (() => void) | undefined,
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
  // Scrolling past a limit must not consume an undo or clear redo.
  const apply = change(direction)
  if (!apply) return
  if (!gesture.started) {
    mark()
    gesture.started = true
    wheel = gesture
  }
  apply()
  changed()
}
export function mark() {
  wheel = null
  past.push(historyItem())
  if (past.length > 48) past.shift()
  future.length = 0
}
// One undo entry per gesture, taken just before its first real change. A click
// or drag that changes nothing leaves the undo and redo history alone.
export function gesture() {
  return beginGesture(mark)
}
export const canUndo = (redo = false) => (redo ? future : past).length > 0
export function undo(redo = false) {
  wheel = null
  if (s.capture && s.capture.source !== 'Live mix') return toast('Finish the sample take before undoing')
  const data = (redo ? future : past).pop()
  if (!data) {
    toast(redo ? 'Nothing to redo' : 'Nothing to undo')
    return
  }
  if (s.recording) record()
  s.message = ''
  s.notice = ''
  ;(redo ? past : future).push(historyItem())
  const keepPosition =
    project === data.project && s.song.chain === data.song.chain && s.song.pattern === data.song.pattern
  project = data.project
  restore(data, keepPosition)
  if (s.writer) {
    const cursor = data.cursor
    s.writer.move(
      cursor?.track === selectedTrack() && cursor.pattern === s.writer.pattern ? cursor.column : undefined,
    )
  }
  changed(false)
}
export function changed(content = true) {
  edits++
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
  if (s.playing) endPass()
  s.playing = !s.playing
  stepStarted = audio.context?.currentTime ?? 0
  if (s.playing && s.writer) {
    s.writer.move()
    s.audition = true
  }
  s.mask = 0
  if (s.step === -1) s.pattern = s.song.pattern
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
function markPass() {
  if (!recordedPass) mark()
  recordedPass = true
}
const writingBlocked = 'Stop recording to write individual steps'
function endPass() {
  const now = performance.now()
  for (const take of new Set([...recordingNotes.values()].map((held) => held.take))) take.finish(s.song, now)
  punchTake?.finish(s.song, punchPosition())
  if (recordingNotes.size || punchTake) changed()
  punchTake = undefined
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
    if (!s.playing) {
      play()
      if (s.punch >= 0 && s.step < 0) {
        audio.send('punch', livePunch)
        audio.send('punchMove', livePunch)
      }
    }
    if (s.punch >= 0) startPunchTake()
  }
  notify()
}
export function startTake(source: Source) {
  if (s.capture || s.take || s.recording) return
  s.writer = null
  const session = new Capture(
    source,
    s.slot,
    source === 'Live mix' ? s.song.name : s.song.tracks[s.slot].name,
  )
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
  if (touch) {
    s.fullKeys = false
    s.page = 'Sound'
  }
  toast('Take added to pad ' + (slot - synthCount + 1) + ' · Undo to restore', 'Take added')
}
export function toggleAudition() {
  if (!s.writer) return
  s.writer.move()
  s.audition = !s.audition
  notify()
}
export function panic() {
  if (s.recording) endPass()
  resetContacts()
  s.writer?.move()
  recordingNotes.clear()
  s.keys.clear()
  s.punch = -1
  s.punchOwner = undefined
  s.choosePad = -1
  s.bend = 0
  s.mod = 0
  if (audio.ready) audio.send('panic')
  notify()
}
const recordingNotes = new Map<string, { take: NoteTake; tone: number }>()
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
  toast('End of pattern · Back to free play', 'Free play')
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
  markPass()
  // All fingers in a chord share one gate, from first press to last release.
  if (id) {
    const key = s.keys.get(id)!
    const chord = [...recordingNotes.values()].find((held) => held.take.step === steps[i])?.take
    const take = chord ?? new NoteTake(makeStep(note, velocity), i, key.down)
    const notes = take.step.notes
    if (!notes.includes(note) && notes.length < 6) notes.push(note)
    const tone = notes.indexOf(note)
    steps[i] = take.step
    recordingNotes.set(id, { take, tone })
    if (key.pressure !== undefined) take.pressure(tone, key.down, key.pressure)
  } else steps[i] = makeStep(note, velocity)
  changed()
}

// Record the gesture independently of the strike and current target routing.
export function keyPressure(id: string, value: number) {
  const key = s.keys.get(id)
  if (!key || !playsNotes(s.song.tracks[key.track])) return
  key.pressure = value
  const held = recordingNotes.get(id)
  if (held) held.take.pressure(held.tone, performance.now(), value)
  audio.send('pressure', { id, value })
}
export function noteOn(note: number, id: string, velocity = 0.84, pressure?: number) {
  if (s.take) return
  if (s.keys.has(id)) noteOff(id, !!s.writer && !s.audition)
  const track = selectedTrack()
  s.keys.set(id, { note, track, down: performance.now() })
  velocity = tilt.strike(velocity)
  if (!playsNotes(s.song.tracks[track])) return hit(track, velocity)
  audio.send('note', { note, id, velocity, part: track, tilt: tilt.bend })
  if (pressure !== undefined) keyPressure(id, pressure)
  capture(track, note, velocity, id)
  notify()
}
export function noteOff(id: string, retarget = false) {
  const key = s.keys.get(id)
  if (!key) return
  const duration = (performance.now() - key.down) / 1000
  const held = recordingNotes.get(id)
  recordingNotes.delete(id)
  if (held) {
    if ([...recordingNotes.values()].some((other) => other.take === held.take))
      held.take.pressure(held.tone, performance.now(), 0)
    else {
      held.take.finish(s.song, performance.now())
      changed()
    }
  }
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
export function assignPad(index: number) {
  const slot = s.choosePad
  if (slot < 0) return
  if (s.punch !== -1) punch(-1)
  s.choosePad = -1
  const pads = s.song.pads
  if (pads[slot] === index) return notify()
  edit(() => {
    const other = pads.indexOf(index)
    if (other !== -1) pads[other] = pads[slot]
    pads[slot] = index
  })
}
let punchTake: PunchTake | undefined
let livePunch = { index: -1, x: 0, y: 0, mix: 1 }
function punchPosition() {
  if (s.step < 0) return 0
  const elapsed = (audio.context?.currentTime ?? 0) - stepStarted
  const fraction = elapsed / stepDuration(s.song.bpm, s.song.swing, s.step)
  return s.step + clamp(Math.floor(fraction * punchTicks), 0, punchTicks - 1) / punchTicks
}
function startPunchTake() {
  markPass()
  punchTake = new PunchTake(s.pattern, { ...livePunch, at: punchPosition(), press: true })
}
export function movePunch(change: { x: number; y: number } | { mix: number }) {
  if (s.punch < 0) return
  Object.assign(livePunch, change)
  audio.send('mix' in change ? 'punchMix' : 'punchMove', { index: livePunch.index, ...change })
  punchTake?.move({ ...livePunch, at: punchPosition() })
}
// The latest press owns the effect, even if a key and a pointer use the same pad.
export function punch(slot: number, owner?: string | number, mix = 1) {
  if (punchTake) {
    punchTake.finish(s.song, punchPosition())
    punchTake = undefined
    changed()
  }
  s.punch = slot
  s.punchOwner = owner
  livePunch = { index: slot < 0 ? -1 : s.song.pads[slot], x: 0, y: 0, mix }
  audio.send('punch', { index: livePunch.index, mix })
  if (s.recording && slot >= 0) startPunchTake()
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
      arp: t.arp,
      rack: t.rack,
      aftertouch: t.aftertouch,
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
  // A one-shot has no aftertouch for an open routing editor to show.
  s.routing = null
  for (const id of s.keys.keys()) noteOff(id)
  edit(() => setSampleMode(s.song, s.slot, chromatic))
}
function putClip(slot: number, buffer: Float32Array) {
  const id = 21 + slot - synthCount
  samples[id] = buffer
  audio.node?.port.postMessage({ type: 'sample', id, buffer })
  return id
}
function installClip(slot: number, buffer: Float32Array) {
  Object.assign(s.song.tracks[slot], { sample: putClip(slot, buffer), trim: 0, end: 1 })
}
export function copySample(slots: number[], settings: boolean) {
  const from = s.slot
  if (!slots.length || slots.includes(from) || slots.some(reserved)) return
  const { sample } = s.song.tracks[from]
  edit(() => {
    for (const slot of slots) {
      // Each recording needs a separate pad ID. The immutable audio can
      // stay shared until a crop, import or new take replaces one buffer.
      const id = isClip(sample) ? putClip(slot, samples[sample]) : sample
      copyPadSound(s.song, from, slot, id, settings)
    }
  })
  s.dialog = ''
  if (slots.length === 1) selectTrack(slots[0])
  const where = slots.length === 1 ? 'pad ' + (slots[0] - synthCount + 1) : slots.length + ' pads'
  toast('Copied to ' + where + ' · Undo to restore', 'Copied to ' + where)
}
export function cropSample() {
  if (reserved(s.slot)) return
  const t = s.song.tracks[s.slot]
  if (t.trim === 0 && t.end === 1) return
  const source = sampleData(t.sample)
  // Never mutate a factory sound, another pad's audio or a buffer in undo history.
  const clip = source.slice(Math.floor(t.trim * source.length), Math.ceil(t.end * source.length))
  edit(() => installClip(s.slot, clip))
  toast('Cropped to ' + seconds(clip.length / rate) + ' · Undo to restore', 'Cropped')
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
function fitKeys() {
  // Start a sampler arrangement on the melody pad, including on relaunch.
  s.sampleSelected =
    s.song.patterns.every((bar) => !bar[0].some(Boolean) && !bar[1].some(Boolean)) &&
    s.song.tracks[6].chromatic &&
    s.song.patterns.some((bar) => bar[6].some(Boolean))
  if (s.sampleSelected) {
    s.slot = 6
    s.sampleOctave = 4
  } else if (s.song.parts[0].oscs[0].wave >= padWave) {
    // Open on the wavetable. One tap on Sampler reveals its source.
    s.part = 0
    s.slot = synthCount + s.song.parts[0].oscs[0].wave - padWave
    s.sampleOctave = 4
  }
  const octaves = phoneLayout() ? 1 : touch ? 2 : 3
  s.octaves = s.song.parts.map((_, part) => keyboardOctave(s.song, part, octaves))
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
    if (audio.ready) audio.send('unlatch')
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
export const firstKey = (octaves = 2) =>
  (keyOctave() + 1) * 12 - (s.sampleSelected ? (octaves === 1 ? 5 : 12) : 0)
export const activePattern = () => (s.step >= 0 && s.song.chain ? s.pattern : s.song.pattern)

export function currentPart() {
  return s.song.parts[s.part]
}
