import { saveFile as deliver, dataURL } from '../vmkit/web/files.ts'
import { touch } from './layout.ts'
import { checkImport, padSamples } from './clip.ts'
import { isClip } from './drums.ts'
import type { Synth } from './synth.ts'
import type { ExportKind } from './export.ts'
import type { Ending } from './arrange.ts'
import renderUrl from './render-worker.ts?worker&url'
import { makeSample, waveBank } from './sound.ts'
import './instruments.ts'
import { recording, type Recordings } from './recordings.ts'
import { padTables } from './wavetable.ts'
import { celloWave, guitarWave, pianoWave, type PunchEvent, type Song } from './model.ts'

export const rate = 48000
// The one-file web and tablet builds carry the audio engine inline.
const inline = document.getElementById('render-worker')?.textContent
const engineUrl = inline ? URL.createObjectURL(new Blob([inline], { type: 'text/javascript' })) : renderUrl

interface ShareBridge {
  postMessage(data: { name: string; data: string }): Promise<boolean>
}
export const nativeShare = (
  window as Window & {
    webkit?: { messageHandlers?: { shareFile?: ShareBridge } }
  }
).webkit?.messageHandlers?.shareFile

const unavailable = 'Could not start audio. Press Play to try again.'
export const samples: Float32Array[] = []
export function sampleData(id: number) {
  return (samples[id] ??= makeSample(id, rate))
}
// The recording behind an oscillator's wave, by the name it is sent under.
function waveRecording(wave: number): Partial<Recordings> {
  if (wave === pianoWave) return { piano: recording('piano') }
  if (wave === celloWave) return { cello: recording('cello') }
  if (wave === guitarWave) return { guitar: recording('guitar') }
  return {}
}
// The sounds and recordings that the export worker needs to play a song.
export function exportSources(song: Song) {
  const sounds: Float32Array[] = []
  for (const { sample } of song.tracks)
    if (sample >= 0) sounds[sample] = isClip(sample) ? samples[sample] : sampleData(sample)
  const recordings: Partial<Recordings> = {}
  for (const { oscs } of song.parts)
    for (const { wave } of oscs) Object.assign(recordings, waveRecording(wave))
  return { samples: sounds, recordings }
}
const silent = () => ({
  sounding: false,
  arpSteps: [] as number[],
  arpOrigins: [] as number[],
  held: [] as (number[] | undefined)[],
  glitches: [] as { cut: string; step: number }[],
  pressure: [] as number[],
  values: [] as Float32Array[],
  heads: [] as { preview: boolean; track: number; position: number; note?: number; pressure: number }[],
  punch: undefined as PunchEvent | undefined,
  parts: [] as ReturnType<Synth['visual']>[],
})
class Audio {
  visual = silent()
  private visualListeners = new Set<() => void>()
  subscribeVisual = (listener: () => void) => {
    this.visualListeners.add(listener)
    return () => {
      this.visualListeners.delete(listener)
    }
  }
  context?: AudioContext
  analyser?: AnalyserNode
  node?: AudioWorkletNode
  ready?: Promise<void>
  onTrigger?: () => void
  onCapture?: (samples: Int16Array<ArrayBuffer>, done: boolean) => void
  onCount?: (id: number, beats: number) => void
  onStep?: (step: number, pattern: number, mask: number, when: number, bar: number) => void
  onError?: (message: string) => void
  song!: Song
  private micActive = false
  setMicrophone(active: boolean) {
    this.micActive = active
    this.syncSession()
  }
  syncSession() {
    // Safari's default Web Audio session can be silenced by the ringer switch
    // even while the worklet and output meter are running. Swift handles its own session.
    if (!touch || nativeShare) return
    try {
      const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession
      const type = this.micActive ? 'play-and-record' : document.hidden ? 'auto' : 'playback'
      if (session && session.type !== type) session.type = type
    } catch {
      // An unavailable or read-only Audio Session API must not prevent Web Audio startup.
    }
  }
  // iOS can report a running context after a call or app switch while its
  // clock stands still. Look for that once, at the first touch after a return.
  private returned = false
  private checking?: AudioContext
  constructor() {
    document.addEventListener?.('visibilitychange', () => {
      if (document.hidden) this.returned = true
      // Graphs only settle while they are drawn, so finish that after a return.
      else this.watch(this.watching)
    })
  }
  private checkClock(restarted = false) {
    const context = this.context
    if (!context) return
    this.checking = context
    this.returned = false
    const before = context.currentTime
    const state: string = context.state
    setTimeout(() => {
      // A failure or rebuild in the meantime has already replaced this context.
      if (this.checking !== context) return
      this.checking = undefined
      if (context.currentTime !== before) return
      // Never disturb the audio session in the background or under a mic take.
      if (document.hidden || this.micActive) this.returned = true
      else if (!restarted && state !== 'running') {
        // It was still resuming. Time it again, or wait for another touch.
        if (context.state === 'running') this.checkClock()
        else this.returned = true
      } else if (!restarted) {
        // Neither promise is sure to settle on a stuck context, so the second
        // check runs on its own timer.
        void context
          .suspend()
          .then(() => context.resume())
          .catch(() => {})
        this.checkClock(true)
      } else {
        this.shutDown('Audio was interrupted. Press Play to continue.')
        this.retryAt = 0
        void this.build()
      }
    }, 300)
  }
  private async setup() {
    this.returned = false
    this.sent.clear()
    this.sentBanks.clear()
    const context = (this.context = new AudioContext({ latencyHint: 'interactive', sampleRate: rate }))
    await context.audioWorklet.addModule(engineUrl)
    if (this.context !== context) return
    const node = (this.node = new AudioWorkletNode(context, 'instrument', {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    }))
    node.onprocessorerror = () => {
      if (this.node !== node) return
      this.shutDown('Audio engine stopped. Press Play to restart it.')
    }
    node.port.onmessage = ({ data }) => {
      // Messages already queued by a replaced engine must not reach a new take.
      if (this.node !== node) return
      if (data.pcm) this.onCapture?.(data.pcm, data.done)
      else if (data.triggered) this.onTrigger?.()
      else if (data.count !== undefined) this.onCount?.(data.id, data.count)
      else if (data.display) {
        this.visual = data
        this.visualListeners.forEach((listener) => listener())
      } else this.onStep?.(data.step, data.pattern, data.mask, data.when, data.bar)
    }
    this.analyser = context.createAnalyser()
    this.analyser.fftSize = 2048
    node.connect(this.analyser).connect(context.destination)
    this.tables = []
    this.sync(this.song)
    // A rebuilt engine starts with the click off, whatever the button shows.
    if (this.metro) node.port.postMessage({ type: 'metro', on: true })
    if (this.watching) node.port.postMessage({ type: 'watch', on: true })
    samples.forEach((buffer, id) => {
      if (isClip(id) && buffer) node.port.postMessage({ type: 'sample', id, buffer })
    })
  }
  private retryAt = 0
  private metro = false
  private watching = false
  // The engine only reports while something sounds, unless the page watches.
  // This must never start audio by itself.
  watch(on: boolean) {
    this.watching = on
    this.node?.port.postMessage({ type: 'watch', on })
  }
  // Release a broken or half-built context, so that a later attempt starts clean.
  private shutDown(message: string) {
    this.node?.port.close()
    void this.context?.close().catch(() => {})
    this.context = this.analyser = this.node = this.ready = this.checking = undefined
    this.tables = []
    this.retryAt = performance.now() + 1000
    this.visual = silent()
    this.visualListeners.forEach((listener) => listener())
    this.onError?.(message)
    // The worklet can no longer send its final block. Keep any PCM already
    // received and release the recorder, even if Stop was already pressed.
    this.onCapture?.(new Int16Array(), true)
  }
  private build() {
    const ready: Promise<void> = this.setup().catch((err) => {
      if (this.ready !== ready) return
      console.error(err)
      this.shutDown(unavailable)
    })
    return (this.ready = ready)
  }
  // After a failure, only an explicit request for audio retries setup.
  wake(playing = true) {
    if (!this.ready) {
      if (this.retryAt && (!playing || performance.now() < this.retryAt)) return
      void this.build()
    }
    const context = this.context
    if (context && context.state !== 'running') {
      void context.resume().catch((err) => {
        if (this.context !== context) return
        console.error(err)
        this.shutDown(unavailable)
      })
    }
    return this.ready
  }
  send(type: string, payload: object = {}) {
    const playing =
      type === 'start' || type === 'resume' || type === 'note' || type === 'hit' || type === 'count'
    if (type === 'metro') this.metro = (payload as { on: boolean }).on
    if (playing) {
      this.syncSession()
      if (this.node && this.context?.state !== 'running') void this.wake()
      if (this.node && this.returned && !this.checking) this.checkClock()
    }
    const post = () => this.node?.port.postMessage({ type, ...payload })
    if (this.node) return post()
    const ready = this.wake(playing)
    if (ready) {
      void ready.then(() => {
        if (this.ready === ready) post()
      })
    } else if (playing) {
      this.onError?.(unavailable)
    }
  }
  private preparing?: ReturnType<typeof setTimeout>
  // Make the sounds, wave banks and pad tables of a new song and unpack its
  // recordings before anybody plays, so that the first touch only has to send
  // them. Each one is a task of its own, which keeps the page responsive. A
  // touch stops this, because loading the engine needs the main thread. sync()
  // makes what is still missing.
  prepare(delay = 0) {
    const song = this.song
    const sounds = song.tracks.filter(({ sample }) => sample >= 0 && !isClip(sample))
    const oscs = song.parts.flatMap((part) => part.oscs)
    const work = [
      ...sounds.map(({ sample }) => () => sampleData(sample)),
      ...oscs.map(({ wave }) => () => waveBank(wave)),
      ...oscs.map(({ wave }) => () => waveRecording(wave)),
      () => padTables(song, rate, sampleData),
    ]
    const next = () => {
      if (this.context) return
      work.shift()?.()
      if (work.length) this.preparing = setTimeout(next)
    }
    clearTimeout(this.preparing)
    this.preparing = setTimeout(next, delay)
  }
  private tables: Float32Array[] = []
  private sent = new Set<number>()
  private sentBanks = new Set<number>()
  sync(song: Song) {
    this.song = song
    if (!this.node) return
    // Analyze recordings off the audio thread. Knob moves only send the
    // song, while a new or trimmed source also sends its changed table.
    const updates: Float32Array[] = []
    const tables = padTables(song, rate, sampleData)
    tables.forEach((bank, pad) => {
      if (bank !== this.tables[pad]) updates[pad] = bank
    })
    this.tables = tables
    // Make factory sounds here too, and send each one along with the first
    // song that needs it. Clips have their own message.
    const sounds: Float32Array[] = []
    for (const { sample } of song.tracks) {
      if (sample < 0 || isClip(sample) || this.sent.has(sample)) continue
      this.sent.add(sample)
      sounds[sample] = sampleData(sample)
    }
    // The same goes for the wave banks and recordings of its oscillators.
    const banks: Float32Array[] = []
    const recordings: Partial<Recordings> = {}
    for (const { oscs } of song.parts) {
      for (const { wave } of oscs) {
        const bank = waveBank(wave)
        if (!bank || this.sentBanks.has(wave)) continue
        this.sentBanks.add(wave)
        banks[wave] = bank
        Object.assign(recordings, waveRecording(wave))
      }
    }
    this.node.port.postMessage({ type: 'sync', song, tables: updates, samples: sounds, banks, recordings })
  }
  async decode(blob: Blob) {
    const ready = this.wake(false)
    // Only imports are files. Our own takes are already limited to a minute.
    if (blob instanceof File) await checkImport(blob)
    await ready
    // A captured sample can still be decoded if the live worklet stopped.
    const decoder = this.context ?? new OfflineAudioContext(1, 1, rate)
    return padSamples(await decoder.decodeAudioData(await blob.arrayBuffer()))
  }
  export(song: Song, kind: ExportKind, repeats = 1, ending: Ending = 'loop') {
    return new Promise<void>((resolve, reject) => {
      const worker = new Worker(engineUrl, { type: import.meta.env.DEV ? 'module' : 'classic' })
      worker.onerror = (e) => {
        worker.terminate()
        reject(e)
      }
      worker.onmessage = ({ data }) => {
        worker.terminate()
        saveFile(new Blob([data.bytes], { type: data.type }), data.name).then(resolve, reject)
      }
      const sources = kind === 'midi' ? {} : exportSources(song)
      worker.postMessage({ song, ...sources, rate, kind, repeats, ending })
    })
  }
}
export const audio = new Audio()

const desktopSave = (window as Window & { riftSave?: (name: string, data: ArrayBuffer) => Promise<boolean> })
  .riftSave
export const confirmsSave = !!(desktopSave || nativeShare)
export function saveFile(file: Blob, name: string) {
  if (desktopSave)
    return deliver(file, name, async (blob, filename) => desktopSave(filename, await blob.arrayBuffer()))
  return deliver(
    file,
    name,
    nativeShare &&
      (async (blob, name) => nativeShare.postMessage({ name, data: (await dataURL(blob)).split(',')[1] })),
  )
}
