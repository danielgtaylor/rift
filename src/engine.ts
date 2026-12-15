import {
  type Song,
  clamp,
  synthCount,
  sampleRoot,
  playsNotes,
  gateSeconds,
  stepDuration,
  audible,
  patternIndex,
  sampleIds,
} from './model.ts'
import { makeSample, tau } from './sound.ts'
import { Rack } from './effects.ts'

import { Synth } from './synth.ts'
import { effectSlots } from './modulation.ts'
interface Hit {
  track: number
  data: Float32Array
  position: number
  velocity: number
  age: number
  sequenced: boolean
  cut: number
  key?: { note: number; id: string; gate: number; bend: number; bendStart: number; tilt?: number }
}
export class Engine {
  rate: number
  song: Song
  rack: Rack
  samples: Float32Array[]
  synths: Synth[]
  fx: Song['fx']
  hits: Hit[] = []
  playing = false
  metro = false
  step = -1
  pattern = 0
  remaining = 0
  private monitored = 0
  duration = 0
  tick = 0
  beat = 0
  bend = 0
  tilt = 0
  private tiltNow = 0
  mod = 0
  click = 0
  clickHz = 0
  gain = 0
  onStep?: (step: number, pattern: number, mask: number) => void
  constructor(song: Song, rate: number) {
    this.song = song
    this.fx = song.fx.map((f) => ({ ...f }))
    this.rate = rate
    this.synths = Array.from({ length: synthCount }, () => new Synth(rate))
    this.rack = new Rack(rate)
    this.samples = []
    for (const id of sampleIds) this.samples[id] = makeSample(id, rate)
  }
  sync(song: Song) {
    this.song = song
    // Muting or soloing also cuts notes already sustained over a step boundary.
    for (let t = 0; t < synthCount; t++) {
      if (!audible(song, t)) this.synths[t].off('seq')
    }
    for (let t = 0; t < song.tracks.length; t++) {
      if (!audible(song, t)) this.mask &= ~(1 << t)
    }
    // Cropping or replacing a clip invalidates positions in the old buffer.
    for (let i = this.hits.length - 1; i >= 0; i--) {
      const h = this.hits[i]
      if (h.data !== this.samples[song.tracks[h.track].sample]) {
        this.hits.splice(i, 1)
        continue
      }
      if (h.sequenced && !audible(song, h.track)) h.cut = Math.min(h.age, h.cut)
    }
  }
  start() {
    this.silence()
    this.playing = true
    this.step = -1
    this.remaining = 0
    this.beat = 0
    this.pattern = this.song.pattern
  }
  resume() {
    // Resume the musical clock at the same fraction of the paused step.
    this.playing = true
    this.beat = ((this.pattern - this.song.pattern + 4) % 4) * 4
    for (let n = 0; n <= this.step; n++)
      this.beat += (stepDuration(this.song.bpm, this.song.swing, n) * this.song.bpm) / 60
    this.beat -= (this.remaining * this.song.bpm) / (60 * this.rate)
  }
  pause() {
    this.playing = false
    this.monitored = 0
    // As with synth voices, leave manually played pads and keys alone.
    for (const h of this.hits) if (h.sequenced) h.cut = Math.min(h.age, h.cut)
    this.click = 0
    this.off('seq')
  }
  stop() {
    this.playing = false
    this.step = -1
    this.click = 0
    this.silence()
  }
  silence() {
    this.monitored = 0
    this.tiltNow = 0
    this.hits.length = 0
    this.rack.reset()
    for (const synth of this.synths) synth.off()
  }
  note(note: number, velocity: number, id: string, gate = Infinity, part = 0, bend = 0, bendStart = 0.5) {
    if (
      gate === Infinity &&
      !this.synths.some((s) => s.voices.some((v) => v.gate === Infinity)) &&
      !this.hits.some((h) => h.key?.gate === Infinity)
    )
      this.tiltNow = this.tilt
    if (part < synthCount) this.synths[part].note(note, velocity, id, gate, bend, bendStart, this.rate)
    else this.hit(part, velocity, { note, id, gate, bend, bendStart })
  }
  off(id: string, heldSeconds = 0) {
    // Bound the replay of a queued tap, even if the audio context was suspended for a long time.
    const tapFrames = Math.round(this.rate * clamp(heldSeconds, 0.05, 0.25))
    for (const synth of this.synths) synth.off(id, tapFrames)
    for (const h of this.hits) {
      if (h.key?.id === id && h.key.gate === Infinity) h.key.gate = h.age || tapFrames
    }
  }
  hit(track: number, velocity: number, key?: Hit['key'], sequenced = key?.id === 'seq') {
    const t = this.song.tracks[track],
      data = this.samples[t.sample]
    if (!data) return
    if (this.hits.length >= 32) this.hits.shift()
    this.hits.push({
      track,
      data,
      velocity,
      key,
      sequenced,
      cut: Infinity,
      position: t.reverse ? t.end * data.length - 1 : t.trim * data.length,
      age: 0,
    })
  }
  monitor(track: number, pattern: number, column: number) {
    // Ignore late messages when the render thread already crossed the boundary.
    if (!this.playing || column !== (this.step + 1) % 16) return
    const next = this.song.chain
      ? patternIndex(this.pattern + (column === 0 && this.step === 15 ? 1 : 0))
      : this.song.pattern
    if (pattern === next) this.monitored |= 1 << track
  }
  advance() {
    const s = this.song
    if (this.step === 15 && s.chain) this.pattern = patternIndex(this.pattern + 1)
    if (!s.chain) this.pattern = s.pattern
    this.step = (this.step + 1) % 16
    this.duration = stepDuration(s.bpm, s.swing, this.step) * this.rate
    this.remaining += this.duration
    this.tick = 0
    let mask = 0
    const rows = s.patterns[this.pattern]
    for (let t = 0; t < rows.length; t++) {
      const cell = rows[t][this.step]
      if (cell && audible(s, t) && (cell.chance === 1 || Math.random() < cell.chance)) mask |= 1 << t
    }
    this.mask = mask & ~this.monitored
    this.monitored = 0
    if (this.metro && this.step % 4 === 0) {
      this.click = 0.32
      this.clickHz = this.step === 0 ? 1660 : 1140
    }
    this.onStep?.(this.step, this.pattern, mask)
  }
  mask = 0
  trigger() {
    const rows = this.song.patterns[this.pattern]
    for (let t = 0; t < rows.length; t++) {
      if (!(this.mask & (1 << t))) continue
      const cell = rows[t][this.step]
      if (!cell || this.tick % (12 / cell.repeats) !== 0) continue
      if (playsNotes(this.song.tracks[t], cell))
        for (const pitch of cell.notes)
          this.note(
            pitch,
            cell.velocity,
            'seq',
            (gateSeconds(this.song, this.step, cell.gate) * this.rate) / cell.repeats,
            t,
            cell.bend,
            cell.bendStart,
          )
      else this.hit(t, cell.velocity, undefined, true)
    }
    this.tick++
  }
  control() {
    const s = this.song
    this.tiltNow += (this.tilt - this.tiltNow) * 0.045
    for (let t = 0; t < synthCount; t++)
      this.synths[t].control(s.parts[t], s.tracks[t], this.beat, this.rate, this.bend, this.mod, this.tiltNow)
    // FX are on the master bus, with modulation summed from both instruments.
    const a = this.synths[0].modulation.values,
      b = this.synths[1].modulation.values
    for (let i = 0; i < this.fx.length; i++) {
      const base = s.fx[i],
        fx = this.fx[i],
        k = effectSlots[i],
        sync = i === 2 || i === 4
      fx.on = base.on
      fx.mix = clamp(base.mix + (a[k] + b[k]) * 0.5)
      fx.a = sync ? base.a : clamp(base.a + (a[k + 1] + b[k + 1]) * 0.5)
      const last = k + (sync ? 1 : 2)
      fx.b = clamp(base.b + (a[last] + b[last]) * 0.5)
    }
  }
  render(left: Float32Array, right: Float32Array) {
    const s = this.song,
      rate = this.rate,
      beatInc = s.bpm / (60 * rate)
    for (let i = 0; i < left.length; i++) {
      if (this.playing) {
        if (this.remaining <= 0) this.advance()
        if (this.tick < 12 && this.remaining <= this.duration * (1 - this.tick / 12)) this.trigger()
        this.remaining--
      }
      if ((i & 15) === 0) this.control()
      let l = 0,
        r = 0
      for (let t = 0; t < synthCount; t++) {
        const synth = this.synths[t]
        synth.render(s.parts[t], rate)
        l += synth.outL
        r += synth.outR
      }
      for (let j = this.hits.length - 1; j >= 0; j--) {
        const h = this.hits[j],
          t = s.tracks[h.track],
          data = h.data,
          at = h.position
        const start = t.trim * data.length,
          end = t.end * data.length,
          key = h.key
        // A short fade on key-up avoids cutting the waveform at a nonzero sample.
        const gate = key ? Math.min(key.gate, h.cut) : h.cut
        const release = gate > h.age ? 1 : 1 + (gate - h.age) / (rate * 0.008)
        if (at < start || at >= end || release <= 0) {
          this.hits.splice(j, 1)
          continue
        }
        const a = Math.floor(at),
          raw = data[a] + ((data[a + 1] ?? 0) - data[a]) * (at - a)
        const y = raw * t.volume * h.velocity * Math.min(release, h.age / 18, (end - at) / 75, (at - start) / 75)
        l += y * (1 - Math.max(0, t.pan))
        r += y * (1 + Math.min(0, t.pan))
        let pitch = t.tune
        if (key) {
          if (key.gate === Infinity) key.tilt = this.tiltNow
          pitch += key.note - sampleRoot + this.bend * 2 + (key.tilt ?? 0)
          if (key.bend) {
            const x = clamp((h.age / Math.max(1, key.gate) - key.bendStart) / (1 - key.bendStart))
            pitch += key.bend * x * x * (3 - 2 * x)
          }
        }
        h.age++
        h.position += (t.reverse ? -1 : 1) * 2 ** (pitch / 12)
      }
      this.rack.process(l, r, s, this.beat, this.fx)
      let click = 0
      if (this.click > 0.0001) {
        click = this.click * Math.sin((tau * this.clickHz * this.beat) / (beatInc * rate))
        this.click *= 0.993
      }
      this.gain += (s.volume * 1.42 - this.gain) * 0.002
      left[i] = Math.tanh(this.gain * (this.rack.left + click))
      right[i] = Math.tanh(this.gain * (this.rack.right + click))
      this.beat += beatInc
    }
  }
}
