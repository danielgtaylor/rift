import { touch } from './layout.ts'
import { isClip } from './drums.ts'
import type { Synth } from './synth.ts'
import processorUrl from './processor.ts?worker&url'
import renderUrl from './render-worker.ts?worker&url'
import { makeSample } from './sound.ts'
import { type Song } from './model.ts'

export const rate = 48000
// The offline iPad bundle carries both worker scripts inside the document.
function scriptUrl(id: string, file: string) {
  const source = document.getElementById(id)?.textContent
  return source ? URL.createObjectURL(new Blob([source], { type: 'text/javascript' })) : file
}
const worklet = scriptUrl('processor', processorUrl)
const renderer = scriptUrl('render-worker', renderUrl)

interface ShareBridge {
  postMessage(data: { name: string; audio: string }): Promise<void>
}
export const nativeShare = (
  window as Window & {
    webkit?: { messageHandlers?: { shareWav?: ShareBridge } }
  }
).webkit?.messageHandlers?.shareWav

export const samples: Float32Array[] = []
export function sampleData(id: number) {
  return (samples[id] ??= makeSample(id, rate))
}
class Audio {
  visual = {
    glitch: '',
    glitchStep:0,
    heads: [] as { track: number; position: number; note?: number }[],
    parts: [] as ReturnType<Synth['visual']>[],
  }
  context?: AudioContext
  analyser?: AnalyserNode
  node?: AudioWorkletNode
  ready?: Promise<void>
  onCapture?: (samples: Int16Array<ArrayBuffer>, done: boolean) => void
  onStep?: (step: number, pattern: number, mask: number, when: number) => void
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
  async setup() {
    const context = (this.context = new AudioContext({ latencyHint: 'interactive', sampleRate: rate }))
    await context.audioWorklet.addModule(worklet)
    const node = (this.node = new AudioWorkletNode(context, 'instrument', {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
    }))
    node.onprocessorerror = () => this.onError?.('Audio engine stopped. Reload Rift to restart it.')
    node.port.onmessage = ({ data }) => {
      if (data.pcm) this.onCapture?.(data.pcm, data.done)
      else if (data.display) this.visual = data
      else this.onStep?.(data.step, data.pattern, data.mask, data.when)
    }
    this.analyser = context.createAnalyser()
    this.analyser.fftSize = 2048
    node.connect(this.analyser).connect(context.destination)
    node.port.postMessage({ type: 'sync', song: this.song })
    samples.forEach((buffer, id) => {
      if (isClip(id) && buffer) node.port.postMessage({ type: 'sample', id, buffer })
    })
  }
  wake() {
    this.ready ??= this.setup().catch((err) => {
      this.onError?.('Could not start audio. ' + err.message)
      console.error(err)
    })
    if (this.context && this.context.state !== 'running') void this.context.resume()
    return this.ready
  }
  send(type: string, payload: object = {}) {
    if (type === 'start' || type === 'resume' || type === 'note' || type === 'hit') {
      this.syncSession()
      if (this.node && this.context?.state !== 'running') void this.wake()
    }
    const post = () => this.node?.port.postMessage({ type, ...payload })
    if (this.node) post()
    else void this.wake().then(post)
  }
  sync(song: Song) {
    this.song = song
    this.node?.port.postMessage({ type: 'sync', song })
  }
  async decode(blob: Blob) {
    await this.wake()
    const buffer = await this.context!.decodeAudioData(await blob.arrayBuffer())
    if (buffer.duration > 60) throw Error('Please load a clip under 60 seconds.')
    const mono = new Float32Array(buffer.length)
    for (let c = 0; c < buffer.numberOfChannels; c++) {
      const data = buffer.getChannelData(c)
      for (let i = 0; i < data.length; i++) mono[i] += data[i] / buffer.numberOfChannels
    }
    return mono
  }
  export(song: Song) {
    return new Promise<void>((resolve, reject) => {
      const worker = new Worker(renderer, { type: import.meta.env.DEV ? 'module' : 'classic' })
      worker.onerror = (e) => {
        worker.terminate()
        reject(e)
      }
      worker.onmessage = ({ data }) => {
        worker.terminate()
        const wav = new Blob([data], { type: 'audio/wav' })
        const name = song.name + ' - ' + (song.chain ? 'Chain' : 'ABCD'[song.pattern]) + '.wav'
        saveWav(wav, name).then(resolve, reject)
      }
      worker.postMessage({ song, samples, rate })
    })
  }
}
export const audio = new Audio()

export function saveWav(wav: Blob, name: string) {
  return new Promise<void>((resolve, reject) => {
    if (nativeShare) {
      const reader = new FileReader()
      reader.onerror = () => reject(reader.error)
      reader.onload = () => {
        const audio = String(reader.result).split(',')[1]
        nativeShare.postMessage({ name, audio }).then(resolve, reject)
      }
      reader.readAsDataURL(wav)
      return
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(wav)
    a.download = name
    a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10000)
    resolve()
  })
}
