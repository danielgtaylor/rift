import { Onset } from './clip.ts'
import { Engine } from './engine.ts'
import { clamp } from './model.ts'
import { addRecordings } from './recordings.ts'
import { banks } from './sound.ts'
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
    // Reports since the last sound, and how far LFO needles swing.
    quiet = 0
    swing = 0
    watched = false
    news = false
    // Transfer a block at a time, preserving the final partial block on Stop.
    pcm?: Int16Array
    private bus = new Float32Array(256)
    private onset?: Onset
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
        // Wave banks, recordings and factory sounds arrive with the first song that uses them.
        if (m.banks) Object.assign(banks, m.banks)
        if (m.recordings) addRecordings(m.recordings)
        if (this.engine && m.samples) Object.assign(this.engine.samples, m.samples)
        if (!this.engine && m.song) {
          this.engine = new Engine(m.song, sampleRate, { tables: this.tables, samples: m.samples })
          this.engine.onStep = (step, pattern, mask, frame, bar) =>
            this.port.postMessage({ step, pattern, mask, bar, when: currentTime + frame / sampleRate })
          this.engine.onCount = (id, count) => this.port.postMessage({ id, count })
        }
        const e = this.engine
        if (!e) return
        this.news = true
        switch (m.type) {
          case 'watch':
            this.watched = m.on
            this.quiet = 0
            break
          case 'capture':
            if (m.on) {
              this.pcm = new Int16Array(16384)
              this.written = 0
              this.onset = m.arm ? new Onset(sampleRate) : undefined
              if (m.countId) e.countIn(m.countId, m.startLoop, true)
              else if (m.startLoop) e.start()
            } else {
              this.onset = undefined
              this.flush(true)
            }
            break
          case 'count':
            e.countIn(m.id, true)
            break
          case 'cancelCount':
            e.cancelCount()
            if (m.mix) {
              this.pcm = undefined
              this.written = 0
            }
            if (e.playing) e.pause()
            break
          case 'sync':
            e.sync(m.song, this.tables)
            break
          case 'sample':
            e.samples[m.id] = m.buffer
            break
          case 'tilt':
            if (Number.isFinite(m.value)) e.tilt = m.value
            break
          case 'note':
            // A missing duration holds the key. An invalid one must not.
            if (Number.isNaN(m.duration)) break
            if (Number.isFinite(m.tilt)) e.tilt = m.tilt
            e.note(
              m.note,
              m.velocity,
              m.id,
              m.duration ? m.duration * sampleRate : Infinity,
              m.part,
              m.bend,
              m.bendStart,
              m.curve,
              m.column,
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
          case 'stopPreview':
            e.stopPreview(m.track)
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
              bar: e.bar,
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
            e.silence(false, m.clearTails)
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
            if (Number.isFinite(m.x) && Number.isFinite(m.y)) e.output.punch.move(m.index, m.x, m.y)
            break
          case 'mod':
            if (Number.isFinite(m.value)) e.mod = m.value
            break
          case 'bend':
            if (Number.isFinite(m.value)) e.bend = m.value
            break
        }
      }
    }
    process(_: unknown, outputs: Float32Array[][]) {
      const e = this.engine
      if (!e) return true
      const [left, right] = outputs[0]
      if (this.pcm && this.bus.length < left.length * 2) this.bus = new Float32Array(left.length * 2)
      const captured = e.render(left, right, undefined, this.pcm ? this.bus : undefined)
      if (this.pcm) {
        let i = 0
        while (this.onset && i < captured) {
          const pre = this.onset.listen(this.bus[i], this.bus[i + 1], this.pcm)
          if (pre >= 0) {
            this.written = pre
            this.onset = undefined
            this.port.postMessage({ triggered: true })
          } else i += 2
        }
        for (; i < captured; i++) {
          this.pcm[this.written++] = Math.round(this.bus[i] * 32767)
          if (this.written === this.pcm.length) this.flush(false)
        }
      }
      // Throttle display updates independently of the recording blocks.
      this.frames += outputs[0][0].length
      if (this.frames >= sampleRate / 30) {
        this.frames = 0
        // LFOs and glitch patterns run on in silence. Ease the needles back to the
        // knobs, put out the lights, give the graphs time to settle, then let the
        // page rest until there is news.
        const live =
          e.playing ||
          e.hits.length > 0 ||
          !!e.punches.current ||
          e.arpSteps.some((step) => step >= 0) ||
          e.synths.some((synth) => synth.voices.length) ||
          [left, right].some((side) => side.some((y) => Math.abs(y) > 0.0001))
        this.quiet = live ? 0 : this.quiet + 1
        const sounding = this.quiet < 45
        if (!sounding && !this.swing && !this.news) return true
        this.swing = clamp(this.swing + (live || this.watched ? 0.2 : -0.05))
        this.news = false
        const heads = e.hits.map((h) => ({
          track: h.track,
          preview: !h.sequenced,
          position: h.position / h.data.length,
          note: h.key?.note,
          pressure: h.expression.curve ? h.expression.pressure : 0,
        }))
        this.port.postMessage({
          display: true,
          sounding,
          arpSteps: e.arpSteps,
          arpOrigins: e.arpOrigins,
          held: e.song.tracks.map((t, i) => (t.arp.latch ? e.latched(i) : undefined)),
          punch: e.punches.current,
          glitches: e.racks.map((rack) => ({
            cut: (this.swing && rack?.glitch?.cut) || '',
            step: this.swing ? (rack?.glitch?.step ?? 0) : -1,
          })),
          pressure: e.mods.map((m) => m.pressure),
          values: e.mods.map((m) => m.values.map((v) => v * this.swing)),
          heads,
          parts: e.synths.map((synth) => synth.visual()),
        })
      }
      return true
    }
  }
  registerProcessor('instrument', Instrument)
}
