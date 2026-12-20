import { Engine } from './engine.ts'
declare const sampleRate: number
declare const currentTime: number
declare class AudioWorkletProcessor {
  port: MessagePort
}
declare function registerProcessor(name: string, processor: typeof AudioWorkletProcessor): void

// The WAV export worker shares the engine bundle but has no worklet globals.
export function registerInstrument() {
  class Instrument extends AudioWorkletProcessor {
    engine?: Engine
    tables: Float32Array[] = []
    frames = 0
    // Transfer a block at a time, preserving the final partial block on Stop.
    pcm?: Int16Array
    written = 0
    flush(done: boolean) {
      if (!this.pcm) return
      const pcm = this.pcm.subarray(0, this.written)
      this.port.postMessage({ pcm, done }, [pcm.buffer])
      this.pcm = done ? undefined : new Int16Array(16384)
      this.written = 0
    }
    constructor() {
      super()
      this.port.onmessage = ({ data: m }) => {
        if (m.tables) Object.assign(this.tables, m.tables)
        if (!this.engine && m.song) {
          this.engine = new Engine(m.song, sampleRate, { tables: this.tables })
          this.engine.onStep = (step, pattern, mask) =>
            this.port.postMessage({ step, pattern, mask, when: currentTime })
        }
        const e = this.engine
        if (!e) return
        switch (m.type) {
          case 'capture':
            if (m.on) this.pcm = new Int16Array(16384)
            else this.flush(true)
            break
          case 'sync':
            e.sync(m.song, this.tables)
            break
          case 'sample':
            e.samples[m.id] = m.buffer
            break
          case 'tilt':
            e.tilt = m.value
            break
          case 'note':
            if (m.tilt !== undefined) e.tilt = m.tilt
            e.note(
              m.note,
              m.velocity,
              m.id,
              m.duration ? m.duration * sampleRate : Infinity,
              m.part,
              m.bend,
              m.bendStart,
              m.curve,
            )
            break
          case 'pressure':
            e.pressure(m.id, m.value)
            break
          case 'off':
            e.off(m.id, m.duration)
            break
          case 'hit':
            e.hit(m.track, m.velocity)
            break
          case 'monitor':
            e.monitor(m.track, m.pattern, m.column)
            break
          case 'start':
            e.start()
            break
          case 'pause':
            e.pause()
            break
          case 'resume':
            e.resume()
            this.port.postMessage({
              step: e.step,
              pattern: e.pattern,
              mask: e.mask,
              when: currentTime - (e.duration - e.remaining) / sampleRate,
            })
            break
          case 'stop':
            e.stop()
            break
          case 'metro':
            e.metro = m.on
            break
          case 'unlatch':
            e.unlatch()
            break
          case 'panic':
            e.silence()
            e.tilt = e.bend = 0
            e.mod = 0
            break
          case 'punch':
            e.punches.press(m.index, m.mix)
            break
          case 'punchMix':
            e.output.punch.setMix(m.index, m.mix)
            break
          case 'punchMove':
            e.output.punch.move(m.index, m.x, m.y)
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
      // Tap the actual post-effects output, including live voices and Punch FX.
      if (this.pcm) {
        const [left, right] = outputs[0]
        for (let i = 0; i < left.length; i++) {
          this.pcm[this.written++] = Math.round(left[i] * 32767)
          this.pcm[this.written++] = Math.round(right[i] * 32767)
          if (this.written === this.pcm.length) this.flush(false)
        }
      }
      // Throttle display updates independently of the recording blocks.
      this.frames += outputs[0][0].length
      if (this.frames >= sampleRate / 30) {
        this.frames = 0
        const heads = e.hits.map((h) => ({
          track: h.track,
          position: h.position / h.data.length,
          note: h.key?.note,
          pressure: h.expression.curve ? h.expression.pressure : 0,
        }))
        this.port.postMessage({
          display: true,
          arpSteps: e.arpSteps,
          held: e.song.tracks.map((t, i) => t.arp.latch ? e.latched(i) : undefined),
          punch: e.punches.current,
          glitches: e.racks.map((rack) => ({
            cut: rack?.glitch?.cut ?? '',
            step: rack?.glitch?.step ?? 0,
          })),
          pressure: e.mods.map((m) => m.pressure),
          values: e.mods.map((m) => m.values),
          heads,
          parts: e.synths.map((synth) => synth.visual()),
        })
      }
      return true
    }
  }
  registerProcessor('instrument', Instrument)
}
