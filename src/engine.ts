import {
  type Song,
  type Step,
  type PressureCurve,
  trackCount,
  defaultVolume,
  hasEffects,
  clamp,
  synthCount,
  sampleRoot,
  playsNotes,
  gateSeconds,
  stepDuration,
  audible,
  patternOrder,
  sampleIds,
} from './model.ts'
import { makeSample, tau, waveBank } from './sound.ts'
import { Output, Rack } from './effects.ts'
import { Synth } from './synth.ts'
import { Modulation, Expression, chunkFrames } from './modulation.ts'
import { PunchPlayback } from './automation.ts'
import { padTables } from './wavetable.ts'

import { ArpClock, type Key } from './arp.ts'
import { recordPosition } from './step-entry.ts'

interface Run {
  clock: ArpClock
  age: number
  end: number
  track: number
  column: number
  cell?: Step
  curves?: (Expression | null)[]
  keys: Key[]
}
interface Hit {
  track: number
  data: Float32Array
  position: number
  velocity: number
  expression: Expression
  age: number
  sequenced: boolean
  cut: number
  key?: { note: number; id: string; gate: number; bend: number; bendStart: number; tilt?: number }
}
// Stop a chunk of n frames early for something due within it. It is never
// empty, and an invalid clock never stops one.
const before = (due: number, n: number) => (due < n ? Math.max(1, Math.ceil(due)) : n)

export class Engine {
  rate: number
  song: Song
  output: Output
  punches: PunchPlayback
  samples: Float32Array[]
  synths: Synth[]
  readonly mods: Modulation[]
  readonly racks: (Rack | undefined)[] = []
  private active: number[] = []
  // The chunk being rendered: every track, then all of them together.
  private busL = Array.from({ length: trackCount }, () => new Float64Array(chunkFrames))
  private busR = Array.from({ length: trackCount }, () => new Float64Array(chunkFrames))
  private mixL = new Float64Array(chunkFrames)
  private mixR = new Float64Array(chunkFrames)
  hits: Hit[] = []
  private runs: Run[] = []
  private liveKeys = new Map<string, Key & { track: number }>()
  readonly arpSteps = Array<number>(trackCount).fill(-1)
  readonly arpOrigins = Array<number>(trackCount).fill(0)
  latched(track: number) {
    return this.runs.find((r) => r.track === track && !r.cell)?.keys.map((k) => k.note)
  }
  playing = false
  metro = false
  step = -1
  pattern = 0
  bar = 0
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
  private leadIn?: { id: number; beats: number; frames: number; transport: boolean; fromStart: boolean }
  onCount?: (id: number, beats: number) => void
  gain = 0
  onStep?: (step: number, pattern: number, mask: number, frame: number, bar: number) => void
  constructor(song: Song, rate: number, sources: { samples?: Float32Array[]; tables?: Float32Array[] } = {}) {
    this.song = song
    this.rate = rate
    this.synths = Array.from({ length: synthCount }, () => new Synth(rate))
    this.output = new Output(rate)
    this.punches = new PunchPlayback(this.output.punch)
    this.mods = song.tracks.map((_, i) => this.synths[i]?.modulation ?? new Modulation())
    this.samples = sources.samples?.slice() ?? []
    this.prepare(song, sources.tables)
  }
  private prepare(song: Song, tables?: Float32Array[]) {
    // Fill in just the factory sounds this song uses, before analyzing any
    // linked pads. Notes only ever read a sound that is already here.
    for (const { sample } of song.tracks)
      if (sampleIds.includes(sample)) this.samples[sample] ??= makeSample(sample, this.rate)
    // The page sends the banks of a live song along. An export builds its own.
    for (const { oscs } of song.parts) for (const { wave } of oscs) waveBank(wave)
    tables ??= padTables(song, this.rate, (id) => this.samples[id])
    for (const synth of this.synths) synth.tables = tables
    this.active.length = 0
    for (let t = 0; t < song.tracks.length; t++) {
      const settings = song.tracks[t].rack
      if (!hasEffects(settings)) {
        this.racks[t] = undefined
        continue
      }
      this.active.push(t)
      const chain = (this.racks[t] ??= new Rack(this.rate))
      chain.prepare(settings)
      if (this.song !== song && audible(this.song, t) && !audible(song, t)) chain.reset()
    }
  }
  sync(song: Song, tables?: Float32Array[]) {
    this.prepare(song, tables)
    const prior = this.song
    this.song = song
    if (
      prior.chain !== song.chain ||
      prior.pattern !== song.pattern ||
      prior.order?.join() !== song.order?.join()
    ) {
      this.bar = 0
      this.pattern = song.pattern
      this.monitored = 0
    }
    for (const run of [...this.runs]) {
      const t = song.tracks[run.track]
      if (!t.arp.on || !playsNotes(t) || (run.cell && !audible(song, run.track))) this.drop(run)
      else if (!run.cell && !t.arp.latch) {
        if (run.keys.some((k) => !k.down)) {
          run.keys = run.keys.filter((k) => k.down)
          run.clock.invalidate()
        }
        if (!run.keys.length) this.drop(run)
      }
    }
    // Re-route held input on an Arp toggle, without adding anything to the recording.
    for (let t = 0; t < song.tracks.length; t++) {
      if (song.tracks[t].arp.on === prior.tracks[t].arp.on || !playsNotes(song.tracks[t])) continue
      for (const key of this.liveKeys.values()) {
        if (key.track !== t) continue
        this.synths[t]?.off(key.id)
        for (const h of this.hits) if (h.key?.id === key.id) h.cut = h.age
        this.note(key.note, key.velocity, key.id, Infinity, t)
        this.pressure(key.id, key.pressure)
      }
    }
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
  // The audio clock owns the four clicks and the transition to step one.
  // While counting, keys still sound, but the sequencer is stationary.
  countIn(id: number, transport: boolean, fromStart = false) {
    // The first click may be the very first sound after audio starts.
    if (this.beat === 0 && this.gain === 0) this.primeGain()
    this.leadIn = { id, beats: 4, frames: 0, transport, fromStart }
  }
  cancelCount() {
    this.leadIn = undefined
    this.click = 0
  }
  primeGain() {
    this.gain = this.song.volume * 1.42
  }
  start(bar = 0) {
    this.cancelCount()
    this.silence(true)
    this.playing = true
    this.step = -1
    this.remaining = 0
    this.beat = bar * 4
    this.bar = bar
    this.pattern = patternOrder(this.song)[bar]
  }
  resume() {
    // Resume the musical clock at the same fraction of the paused step.
    this.playing = true
    this.beat = this.bar * 4
    for (let n = 0; n <= this.step; n++)
      this.beat += (stepDuration(this.song.bpm, this.song.swing, n) * this.song.bpm) / 60
    this.beat -= (this.remaining * this.song.bpm) / (60 * this.rate)
  }
  pause(letOneShotsRing = false) {
    this.cancelCount()
    this.playing = false
    this.punches.pause()
    for (const run of [...this.runs]) {
      if (run.cell) this.arpSteps[run.track] = -1
      else if (!run.keys.some((k) => k.down)) this.drop(run)
    }
    this.monitored = 0
    // As with synth voices, leave manually played pads and keys alone.
    for (const h of this.hits)
      if (h.sequenced && (h.key || !letOneShotsRing)) h.cut = Math.min(h.age, h.cut)
    this.click = 0
    this.off('seq')
  }
  stop() {
    this.cancelCount()
    this.playing = false
    this.step = -1
    this.click = 0
    this.silence()
  }
  silence(keepLive = false, clearTails = false) {
    if (!keepLive) this.liveKeys.clear()
    for (const run of [...this.runs]) {
      if (!keepLive || run.cell) this.drop(run)
      else {
        this.releasePulse(run.track)
        run.clock = new ArpClock()
        run.column = 0
        run.age = 0
      }
    }
    this.monitored = 0
    // Play starts the grid underneath an existing performance. Leave the
    // fingers, sample heads and live effect (including its history) alone.
    if (keepLive) {
      this.off('seq')
      this.hits = this.hits.filter((h) => !h.sequenced)
      this.punches.pause()
      return
    }
    this.tiltNow = 0
    this.hits.length = 0
    this.punches.press(-1)
    this.output.reset()
    for (const t of this.active) this.racks[t]!.reset()
    for (const synth of this.synths) {
      synth.off()
      if (clearTails) synth.clearTail()
    }
  }
  // A NaN in any feedback path would otherwise stay there until relaunch.
  // Clear every sounding history in place, but leave the transport running.
  private recover() {
    this.hits.length = this.runs.length = 0
    this.liveKeys.clear()
    this.arpSteps.fill(-1)
    this.monitored = 0
    this.click = 0
    this.punches.press(-1)
    this.output.reset()
    for (const t of this.active) {
      this.racks[t]!.reset()
      this.racks[t]!.chorusPhase = 0
    }
    for (const synth of this.synths) {
      synth.off()
      synth.clearTail()
    }
    for (const m of this.mods) m.reset()
    if (!Number.isFinite(this.tilt)) this.tilt = 0
    if (!Number.isFinite(this.bend)) this.bend = 0
    if (!Number.isFinite(this.mod)) this.mod = 0
    this.tiltNow = this.tilt
    if (!Number.isFinite(this.gain)) this.gain = 0
    if (!Number.isFinite(this.beat)) this.beat = 0
    if (!Number.isFinite(this.remaining)) this.remaining = 0
    if (this.leadIn && !Number.isFinite(this.leadIn.frames)) this.leadIn.frames = 0
  }
  note(
    note: number,
    velocity: number,
    id: string,
    gate = Infinity,
    part = 0,
    bend = 0,
    bendStart = 0.5,
    curve?: PressureCurve | null,
    liveColumn?: number,
  ) {
    // An infinite gate is a held key. Everything else has to be a real number.
    if (!Number.isFinite(note + velocity + bend + bendStart) || Number.isNaN(gate)) return
    const track = this.song.tracks[part]
    if (gate === Infinity) this.liveKeys.set(id, { note, velocity, id, track: part, down: true, pressure: 0 })
    if (gate === Infinity && track.arp.on && playsNotes(track)) {
      let run = this.runs.find((r) => !r.cell && r.track === part)
      if (run && !run.keys.some((k) => k.down)) {
        this.drop(run)
        run = undefined
      }
      if (!run) {
        const column =
          this.playing && this.step >= 0
            ? (liveColumn ??
              recordPosition(
                this.song,
                this.pattern,
                this.step,
                (this.duration - this.remaining) / this.rate,
                this.bar,
              ).column)
            : 0
        run = {
          clock: new ArpClock(),
          age: 0,
          end: Infinity,
          track: part,
          column,
          keys: [],
        }
        this.runs.push(run)
        this.tiltNow = this.tilt
      }
      // Re-striking a released pitch in a latched chord updates that key.
      // Keeping every past attack would grow the chord on each repetition.
      const prior = run.keys.findIndex((key) => !key.down && key.note === note)
      const key = this.liveKeys.get(id)!
      if (prior < 0) run.keys.push(key)
      else run.keys[prior] = key
      run.clock.invalidate()
      return
    }
    this.strike(note, velocity, id, gate, part, bend, bendStart, curve)
  }
  private strike(
    note: number,
    velocity: number,
    id: string,
    gate: number,
    part: number,
    bend: number,
    bendStart: number,
    curve?: PressureCurve | null,
  ) {
    if (
      gate === Infinity &&
      !this.synths.some((s) => s.voices.some((v) => v.gate === Infinity)) &&
      !this.hits.some((h) => h.key?.gate === Infinity)
    )
      this.tiltNow = this.tilt
    if (part < synthCount)
      return this.synths[part].note(
        note,
        velocity,
        id,
        gate,
        bend,
        bendStart,
        this.rate,
        curve,
        this.song.parts[part],
      )
    return this.hit(part, velocity, { note, id, gate, bend, bendStart }, id === 'seq', curve)
  }
  private drop(run: Run) {
    this.runs.splice(this.runs.indexOf(run), 1)
    if (!run.cell) this.releasePulse(run.track)
    if (!this.runs.some((r) => r.track === run.track)) this.arpSteps[run.track] = -1
  }
  private releasePulse(track: number) {
    // Release even a slow, latched pulse when its chord is replaced.
    for (const v of this.synths[track]?.voices ?? [])
      if (v.age && v.id?.startsWith('arp:')) v.gate = Math.min(v.gate, v.age)
    for (const h of this.hits)
      if (h.track === track && h.age && h.key?.id.startsWith('arp:')) h.cut = Math.min(h.cut, h.age)
  }
  unlatch() {
    for (const run of [...this.runs]) if (!run.cell) this.drop(run)
  }
  private pulse(run: Run) {
    const { clock, track, cell, keys, column, end } = run
    const { arp } = this.song.tracks[track]
    const beat = (this.rate * 60) / this.song.bpm
    this.arpOrigins[track] = column
    this.arpSteps[track] = clock.step(arp, column)
    const hit = clock.strike(arp, cell?.notes ?? keys.map((k) => k.note), beat, column, this.song.swing, end)
    if (!cell && clock.pulse === 1 && this.playing && this.step >= 0) {
      // Play the first hit immediately. Place subsequent pulses relative to
      // the same snapped step as Notes + FX, including a pickup before A1.
      const early = column === (this.step + 1) % 16
      const offset = this.remaining - (early ? 0 : this.duration)
      clock.next += clamp(offset, -clock.next * 0.8, this.duration)
      if (hit) hit.duration = clock.next * arp.gate
    }
    if (!hit) return
    const key = keys[hit.source]
    const expression = this.strike(
      hit.note,
      Math.min(1, (cell?.velocity ?? key.velocity) * hit.accent),
      cell ? 'seq' : 'arp:' + key.id,
      hit.duration,
      track,
      cell?.bend ?? 0,
      cell?.bendStart ?? 0.5,
      cell?.aftertouch?.[hit.source],
    )
    if (!expression) return
    if (cell) {
      expression.offset = hit.at
      expression.span = end
    } else expression.target = key.pressure
  }
  pressure(id: string, value: number) {
    if (!id || !Number.isFinite(value)) return
    const live = this.liveKeys.get(id)
    if (live) live.pressure = clamp(value)
    for (const synth of this.synths)
      for (const voice of synth.voices)
        if ((voice.id === id && voice.gate === Infinity) || voice.id === 'arp:' + id)
          voice.expression.target = clamp(value)
    for (const h of this.hits)
      if (!h.sequenced && h.key && ((h.key.id === id && h.key.gate === Infinity) || h.key.id === 'arp:' + id))
        h.expression.target = clamp(value)
  }
  off(id: string, heldSeconds = 0) {
    this.liveKeys.delete(id)
    for (let i = this.runs.length - 1; i >= 0; i--) {
      const run = this.runs[i]
      const key = run.keys.find((k) => k.id === id && k.down)
      if (!key) continue
      // A press and release may both arrive before the first audio block.
      if (!run.clock.pulse && run.keys.length === 1 && !this.song.tracks[run.track].arp.latch) this.pulse(run)
      key.down = false
      key.pressure = 0
      if (!this.song.tracks[run.track].arp.latch) run.keys.splice(run.keys.indexOf(key), 1)
      run.clock.invalidate()
      if (!run.keys.length) this.drop(run)
    }
    // Bound the replay of a queued tap, even if the audio context was suspended for a long time.
    const tapFrames = Math.round(this.rate * clamp(heldSeconds || 0, 0.05, 0.25))
    for (const synth of this.synths) synth.off(id, tapFrames)
    for (const h of this.hits) {
      if (h.key?.id === id && h.key.gate === Infinity) h.key.gate = h.age || tapFrames
    }
  }
  // Make room for a new hit: the quietest one already fading, else the oldest
  // that ends by itself, else the oldest held key.
  private dropHit() {
    let pick = -1,
      quietest = Infinity
    for (let i = 0; i < this.hits.length; i++) {
      const h = this.hits[i]
      const gate = Math.min(h.key?.gate ?? Infinity, h.cut)
      if (h.age < gate) continue
      const level = h.velocity * Math.max(0, 1 + (gate - h.age) / (this.rate * 0.008))
      if (level < quietest) {
        quietest = level
        pick = i
      }
    }
    for (let i = 0; pick < 0 && i < this.hits.length; i++) if (this.hits[i].key?.gate !== Infinity) pick = i
    this.hits.splice(Math.max(0, pick), 1)
  }
  hit(
    track: number,
    velocity: number,
    key?: Hit['key'],
    sequenced = key?.id === 'seq',
    curve?: PressureCurve | null,
  ) {
    const t = this.song.tracks[track],
      data = this.samples[t.sample]
    if (!data || !Number.isFinite(velocity)) return
    if (this.hits.length >= 32) this.dropHit()
    const expression = new Expression(curve)
    this.hits.push({
      track,
      data,
      velocity,
      expression,
      key,
      sequenced,
      cut: Infinity,
      position: t.reverse ? t.end * data.length - 1 : t.trim * data.length,
      age: 0,
    })
    return expression
  }
  stopPreview(track: number) {
    for (const h of this.hits) if (h.track === track && !h.sequenced) h.cut = Math.min(h.cut, h.age)
  }
  monitor(track: number, pattern: number, column: number) {
    // Ignore late messages when the render thread already crossed the boundary.
    if (!this.playing || column !== (this.step + 1) % 16) return
    const order = patternOrder(this.song)
    const next = order[(this.bar + (column === 0 && this.step === 15 ? 1 : 0)) % order.length]
    if (pattern === next) this.monitored |= 1 << track
  }
  advance(frame = 0) {
    const s = this.song
    if (this.step === 15) {
      const order = patternOrder(s)
      this.bar = (this.bar + 1) % order.length
      this.pattern = order[this.bar]
    }
    this.step = (this.step + 1) % 16
    // Changing tempo or swing mid-step leaves the effect clock off the grid.
    // Put it back on this step, allowing for the fraction of a frame since the
    // boundary. Stay in the nearest bar: slow LFOs and glitch phrases count
    // bars across loops of any length, so the beat must not wrap with them.
    const grid = (this.step >> 1) * 0.5 + (this.step & 1 ? 0.25 * (1 + s.swing) : 0)
    const at = grid - (this.remaining * s.bpm) / (60 * this.rate)
    this.beat = at + 4 * Math.round((this.beat - at) / 4)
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
    this.onStep?.(this.step, this.pattern, mask, frame, this.bar)
  }
  mask = 0
  trigger() {
    const rows = this.song.patterns[this.pattern]
    for (let t = 0; t < rows.length; t++) {
      if (!(this.mask & (1 << t))) continue
      const cell = rows[t][this.step]
      if (!cell || this.tick % (12 / cell.repeats) !== 0) continue
      const track = this.song.tracks[t]
      if (track.arp.on && playsNotes(track, cell)) {
        const end = (gateSeconds(this.song, this.step, cell.gate) * this.rate) / cell.repeats
        const curves = cell.aftertouch?.map((curve) => curve && new Expression(curve))
        this.runs.push({
          clock: new ArpClock(),
          end,
          age: 0,
          column: this.step,
          track: t,
          cell,
          curves,
          keys: [],
        })
      } else if (playsNotes(track, cell))
        for (let i = 0; i < cell.notes.length; i++)
          this.note(
            cell.notes[i],
            cell.velocity,
            'seq',
            (gateSeconds(this.song, this.step, cell.gate) * this.rate) / cell.repeats,
            t,
            cell.bend,
            cell.bendStart,
            cell.aftertouch?.[i],
          )
      else this.hit(t, cell.velocity, undefined, true)
    }
    this.tick++
  }
  control() {
    const s = this.song
    // Read gestures at the end of this frame rather than its start. Either would
    // do, but saved ones then keep the control updates they have always moved on.
    if (this.playing && (s.punches || this.punches.current))
      this.punches.play(
        s.punches?.[this.pattern],
        this.pattern,
        this.step + 1 - (this.remaining - 1) / this.duration,
      )
    this.tiltNow += (this.tilt - this.tiltNow) * 0.045
    // Shared destinations follow the whole chord even between arp strikes.
    // Each voice still gets its own pitch, pan and volume expression.
    for (const run of this.runs) {
      const m = this.mods[run.track]
      for (const key of run.keys) m.chordTarget = Math.max(m.chordTarget, key.pressure)
      if (this.playing && run.curves)
        for (const curve of run.curves)
          if (curve) m.chordTarget = Math.max(m.chordTarget, curve.read(run.age, run.end))
    }
    for (let t = 0; t < synthCount; t++)
      this.synths[t].control(s.parts[t], s.tracks[t], this.beat, this.rate, this.bend, this.mod, this.tiltNow)
    for (let t = synthCount; t < this.mods.length; t++) {
      this.mods[t].values.fill(0)
      this.mods[t].pressure = 0
    }
    for (const h of this.hits) {
      if (!h.key || (h.sequenced && !h.expression.curve)) continue
      h.expression.update(s.tracks[h.track].aftertouch, this.rate, h.age, Math.min(h.key.gate, h.cut))
      const m = this.mods[h.track]
      m.pressure = Math.max(m.pressure, h.expression.pressure)
    }
    for (let t = synthCount; t < this.mods.length; t++) {
      const m = this.mods[t]
      m.applyPressure(s.tracks[t].aftertouch, m.pressure, this.rate)
    }
    for (const t of this.active) this.racks[t]!.control(s.tracks[t].rack, this.mods[t].values)
  }
  // Start and stop whatever is due on this frame.
  private cue(frame: number) {
    const s = this.song,
      count = this.leadIn
    if (count && count.frames <= 0) {
      this.onCount?.(count.id, count.beats)
      if (!count.beats) {
        this.cancelCount()
        if (count.transport) this.start(!count.fromStart && s.chain && this.step >= 0 ? this.bar : 0)
      } else {
        this.click = 0.32
        this.clickHz = count.beats === 4 ? 1660 : 1140
        count.beats--
        count.frames += (60 * this.rate) / s.bpm
      }
    }
    if (this.playing) {
      if (this.remaining <= 0) this.advance(frame)
      if (this.tick < 12 && this.remaining <= this.duration * (1 - this.tick / 12)) this.trigger()
    }
    for (let j = this.runs.length - 1; j >= 0; j--) {
      const run = this.runs[j]
      if (run.cell && !this.playing) continue
      if (run.age >= run.end) this.drop(run)
      else if (run.age >= run.clock.next) this.pulse(run)
    }
  }
  // Up to n frames, as far as nothing is due. Every clock that cue() acts on
  // belongs here as well, or its notes would wait for the end of a chunk.
  private quiet(n: number) {
    if (this.leadIn) n = before(this.leadIn.frames, n)
    if (this.playing) {
      n = before(this.remaining, n)
      if (this.tick < 12) n = before(this.remaining - this.duration * (1 - this.tick / 12), n)
    }
    for (const run of this.runs)
      if (this.playing || !run.cell) n = before(Math.min(run.end, run.clock.next) - run.age, n)
    return n
  }
  // Move those clocks past the n frames just rendered.
  private pass(n: number) {
    if (this.leadIn) this.leadIn.frames -= n
    if (this.playing) this.remaining -= n
    for (const run of this.runs) if (this.playing || !run.cell) run.age += n
  }
  // Add n frames of a sample to its track. Returns false once it has ended.
  private playHit(h: Hit, n: number) {
    const { rate } = this,
      t = this.song.tracks[h.track],
      { data, key, expression } = h,
      L = this.busL[h.track],
      R = this.busR[h.track]
    const start = t.trim * data.length,
      end = t.end * data.length
    // A short fade on key-up avoids cutting the waveform at a nonzero sample.
    const gate = key ? Math.min(key.gate, h.cut) : h.cut
    const pan = clamp(t.pan + expression.pan, -1, 1),
      volume = t.volume * h.velocity * expression.gain,
      gainL = volume * (1 - Math.max(0, pan)),
      gainR = volume * (1 + Math.min(0, pan))
    let pitch = t.tune + expression.pitch
    if (key) {
      if (key.gate === Infinity || key.id.startsWith('arp:')) key.tilt = this.tiltNow
      pitch += key.note - sampleRoot + this.bend * 2 + (key.tilt ?? 0)
    }
    const direction = t.reverse ? -1 : 1
    let step = direction * 2 ** (pitch / 12)
    let { age, position: at } = h
    for (let i = 0; i < n; i++) {
      const release = gate > age ? 1 : 1 + (gate - age) / (rate * 0.008)
      if (at < start || at >= end || release <= 0) return false
      const a = Math.floor(at),
        next = a + 1 < data.length ? data[a + 1] : 0
      const y =
        (data[a] + (next - data[a]) * (at - a)) *
        Math.min(release, age / 18, (end - at) / 75, (at - start) / 75)
      L[i] += y * gainL
      R[i] += y * gainR
      if (key?.bend) {
        const x = clamp((expression.fraction(age, key.gate) - key.bendStart) / (1 - key.bendStart))
        step = direction * 2 ** ((pitch + key.bend * x * x * (3 - 2 * x)) / 12)
      }
      age++
      at += step
    }
    h.age = age
    h.position = at
    return true
  }
  // Render every track for n frames, add them up and write any stems from `frame` on.
  private mix(n: number, stems: Float32Array[] | undefined, frame: number) {
    const s = this.song,
      { mixL, mixR } = this
    for (let t = 0; t < trackCount; t++) {
      if (t < synthCount) this.synths[t].render(this.busL[t], this.busR[t], n, s.parts[t], this.rate)
      else for (let i = 0; i < n; i++) this.busL[t][i] = this.busR[t][i] = 0
    }
    for (let j = this.hits.length - 1; j >= 0; j--)
      if (!this.playHit(this.hits[j], n)) this.hits.splice(j, 1)
    for (let i = 0; i < n; i++) mixL[i] = mixR[i] = 0
    for (let t = 0; t < trackCount; t++) {
      const L = this.busL[t],
        R = this.busR[t]
      // Sum all voices of a track before its inserts. Empty buses still
      // drain delay and reverb tails between hits.
      this.racks[t]?.process(L, R, n, s.tracks[t].rack, s.bpm, this.beat, s.bpm / (60 * this.rate))
      for (let i = 0; i < n; i++) {
        mixL[i] += L[i]
        mixR[i] += R[i]
      }
      if (!stems) continue
      for (let i = 0; i < n; i++) {
        stems[t][2 * (frame + i)] = L[i]
        stems[t][2 * (frame + i) + 1] = R[i]
      }
    }
  }
  // Whether nothing sounds, echoes or is about to start by itself. The arp of a
  // paused step waits for the transport.
  get resting() {
    return (
      !this.playing &&
      !this.leadIn &&
      !this.hits.length &&
      this.click <= 0.0001 &&
      this.output.silent &&
      Number.isFinite(this.beat + this.gain) &&
      this.runs.every((run) => run.cell) &&
      this.synths.every((synth) => synth.idle) &&
      this.active.every((t) => this.racks[t]!.asleep(this.song.bpm))
    )
  }
  // Write silence. Only the clock and the controls keep moving, so that the
  // next note and the display find them where they would have been.
  private rest(left: Float32Array, right: Float32Array, stems?: Float32Array[], capture?: Float32Array) {
    const s = this.song,
      n = left.length,
      beatStep = s.bpm / (60 * this.rate)
    left.fill(0)
    right.fill(0)
    if (stems) for (const stem of stems) stem.fill(0, 0, 2 * n)
    capture?.fill(0, 0, 2 * n)
    this.gain = s.volume * 1.42
    for (let i = 0; i < n; i += chunkFrames) {
      const length = Math.min(chunkFrames, n - i)
      this.control()
      for (const t of this.active) this.racks[t]!.skip(length, s.tracks[t].rack, s.bpm, this.beat, beatStep)
      // Add up as render() does. The rounding decides on which frame a beat falls.
      for (let j = 0; j < length; j++) this.beat += beatStep
    }
    return capture ? 2 * n : 0
  }
  // Sound is worked out in chunks. One ends wherever something is due or the
  // controls move, so each note still starts and stops on its exact frame.
  // Only the export worker requests interleaved, post-insert stereo tracks.
  render(left: Float32Array, right: Float32Array, stems?: Float32Array[], capture?: Float32Array) {
    const s = this.song,
      { mixL, mixR } = this,
      beatStep = s.bpm / (60 * this.rate)
    // Anything that ends a rest arrives between two calls.
    if (this.resting) return this.rest(left, right, stems, capture)
    let captured = 0
    for (let frame = 0; frame < left.length; ) {
      this.cue(frame)
      const since = frame % chunkFrames // frames since the last control update
      if (!since) this.control()
      const n = this.quiet(Math.min(chunkFrames - since, left.length - frame))
      this.mix(n, stems, frame)
      this.output.process(mixL, mixR, n, s.bpm)
      // Capture the post-Punch bus at the normal export level. The click
      // and speaker volume belong only to the monitor path.
      if (capture && !this.leadIn)
        for (let i = 0; i < n; i++) {
          capture[captured++] = Math.tanh(defaultVolume * 1.42 * mixL[i])
          capture[captured++] = Math.tanh(defaultVolume * 1.42 * mixR[i])
        }
      for (let i = 0; i < n; i++) {
        let click = 0
        if (this.click > 0.0001) {
          click = this.click * Math.sin((tau * this.clickHz * this.beat * 60) / s.bpm)
          this.click *= 0.993
        }
        this.gain += (s.volume * 1.42 - this.gain) * 0.002
        left[frame + i] = Math.tanh(this.gain * (mixL[i] + click))
        right[frame + i] = Math.tanh(this.gain * (mixR[i] + click))
        this.beat += beatStep
      }
      this.pass(n)
      frame += n
    }
    // Invalid numbers persist in the DC filter, so one check per block finds
    // them. Send silence for the whole block, keeping a recording's length.
    const last = left.length - 1
    if (
      last >= 0 &&
      !Number.isFinite(
        this.output.left + this.output.right + this.gain + this.beat + left[last] + right[last],
      )
    ) {
      this.recover()
      left.fill(0)
      right.fill(0)
      if (stems) for (const stem of stems) stem.fill(0)
      capture?.fill(0, 0, captured)
    }
    return captured
  }
}
