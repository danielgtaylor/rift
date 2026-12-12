import { Engine } from './engine.ts'
declare const sampleRate: number
declare class AudioWorkletProcessor {
  port: MessagePort
}
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void

class Instrument extends AudioWorkletProcessor {
  engine?: Engine
  frames = 0
  constructor() {
    super()
    this.port.onmessage = ({ data: m }) => {
      if (!this.engine && m.song) {
        this.engine = new Engine(m.song, sampleRate)
        this.engine.onStep = (step, pattern, mask) => this.port.postMessage({ step, pattern, mask })
      }
      const e = this.engine
      if (!e) return
      switch (m.type) {
        case 'sync':
          e.sync(m.song)
          break
        case 'sample':
          e.samples[m.id] = m.buffer
          break
        case 'note':
          e.note(
            m.note,
            m.velocity,
            m.id,
            m.duration ? m.duration * sampleRate : Infinity,
            m.part,
            m.bend,
            m.bendStart,
          )
          break
        case 'off':
          e.off(m.id, m.duration)
          break
        case 'hit':
          e.hit(m.track, m.velocity)
          break
        case 'start':
          e.start()
          break
        case 'pause':
          e.pause()
          break
        case 'resume':
          e.resume()
          break
        case 'stop':
          e.stop()
          break
        case 'metro':
          e.metro = m.on
          break
        case 'panic':
          e.silence()
          e.rack.punch = -1
          e.bend = 0
          e.mod = 0
          break
        case 'punch':
          e.rack.punch = m.index
          e.rack.punchAge = 0
          break
        case 'mod':
          e.mod = m.value
          break
        case 'bend':
          e.bend = m.value
          break
      }
    }
  }
  process(_: unknown, outputs: Float32Array[][]) {
    const e = this.engine
    if (!e) return true
    e.render(outputs[0][0], outputs[0][1])
    // Only send low-rate display data across the realtime audio boundary.
    this.frames += outputs[0][0].length
    if (this.frames >= sampleRate / 30) {
      this.frames = 0
      const heads = e.hits.map((h) => ({
        track: h.track,
        position: h.position / h.data.length,
        note: h.key?.note,
      }))
      this.port.postMessage({
        display: true,
        heads,
        parts: e.synths.map((synth) => synth.visual()),
      })
    }
    return true
  }
}
registerProcessor('instrument', Instrument)
