import { audio, rate } from './audio.ts'
import { wavHeader } from './wav.ts'

export type Source = 'Live mix' | 'Mic' | 'Resample'
export type Take = { blob: Blob; buffer?: Float32Array; clipName?: string; armed?: boolean; saved?: boolean }
export type Review = Take & { session: { source: Source | 'Import'; slot: number; name: string } }
export function clock(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
}

// The destination is fixed at the start, independently of the current keyboard.
export class Capture {
  source: Source
  slot: number
  name: string
  started = 0
  status: 'Preparing' | 'Waiting for mic' | 'Armed' | 'Recording' | 'Finishing' = 'Preparing'
  startLoop = false
  stop?: () => void
  private timeout = 0

  constructor(source: Source, slot: number, name: string) {
    this.source = source
    this.slot = slot
    this.name = name
  }
  private cancelled = false
  cancelCount() {
    this.cancelled = true
    this.stop = undefined
    audio.onCapture = undefined
    audio.onTrigger = undefined
  }
  begin() {
    this.status = 'Recording'
    this.started = Date.now()
    this.timeout = window.setTimeout(() => this.stop?.(), this.source === 'Live mix' ? 300000 : 59000)
  }
  async start(
    complete: (take: Take | Error | null) => void,
    countId = 0,
    arm = false,
    update: () => void = () => {},
  ) {
    const mic = this.source === 'Mic'
    const mix = this.source === 'Live mix'
    let stream: MediaStream | undefined
    let finished = false
    const finish = async (blob?: Blob) => {
      if (finished) return
      finished = true
      clearTimeout(this.timeout)
      this.stop = undefined
      stream?.getTracks().forEach((track) => track.stop())
      if (mic) audio.setMicrophone(false)
      audio.onCapture = undefined
      audio.onTrigger = undefined
      if (this.cancelled) return complete(null)
      try {
        if (!blob || blob.size < 100) throw Error()
        const buffer = mix ? undefined : await audio.decode(blob)
        if (buffer && buffer.length < 100) throw Error()
        complete({ blob, buffer, armed: arm })
      } catch {
        complete(
          new Error(
            mic ? 'Could not record. Check microphone access.' : 'No audio captured. Try a longer take.',
          ),
        )
      }
    }
    try {
      if (mic) {
        audio.setMicrophone(true)
        this.status = 'Waiting for mic'
        this.stop = () => {
          this.cancelled = true
          void finish()
        }
        update()
      }
      audio.syncSession()
      await audio.wake()
      if (this.cancelled) return
      if (!audio.node) throw Error()
      if (mic) {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: false, autoGainControl: false, noiseSuppression: false },
        })
        if (this.cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        const recorder = new MediaRecorder(stream)
        const chunks: Blob[] = []
        recorder.ondataavailable = (e) => chunks.push(e.data)
        recorder.onerror = () => void finish()
        recorder.onstop = () => void finish(new Blob(chunks, { type: recorder.mimeType }))
        recorder.start()
        this.stop = () => {
          this.stop = undefined
          this.status = 'Finishing'
          if (recorder.state === 'recording') recorder.stop()
        }
      } else {
        const chunks: BlobPart[] = []
        let bytes = 0
        audio.onCapture = (pcm, done) => {
          chunks.push(pcm)
          bytes += pcm.byteLength
          if (done) void finish(new Blob([wavHeader(bytes, rate), ...chunks], { type: 'audio/wav' }))
        }
        if (arm) {
          this.status = 'Armed'
          audio.onTrigger = () => {
            if (this.status !== 'Armed') return
            this.begin()
            update()
          }
        }
        audio.send('capture', { on: true, countId, arm, startLoop: this.startLoop })
        this.stop = () => {
          this.cancelled = this.status === 'Armed'
          this.status = 'Finishing'
          this.stop = undefined
          audio.send('capture', { on: false })
        }
      }
      if (!countId && !arm) this.begin()
      update()
    } catch {
      void finish()
    }
  }
}
