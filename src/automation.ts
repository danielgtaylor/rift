import {
  clamp,
  gateSeconds,
  gateSteps,
  type PressureCurve,
  type PunchEvent,
  type Song,
  type Step,
} from './model.ts'
import type { Punch } from './punch.ts'

// Sub-step resolution keeps sweeps smooth while merging simultaneous X/Y and Z inputs.
export const punchTicks = 96

// Buffer raw pressure separately from the song until we know the chord's
// duration. No undo snapshots, audio syncs or disk writes on pointer moves.
export class NoteTake {
  step: Step
  private column: number
  private down: number
  private curves: (PressureCurve | null)[] = []
  constructor(step: Step, column: number, down: number) {
    this.step = step
    this.column = column
    this.down = down
  }
  pressure(tone: number, now: number, value: number) {
    if (tone < 0 || !Number.isFinite(value)) return
    const time = Math.round((now - this.down) / 8) * 0.008
    if (time > 4.8) return // Longest gate is one bar at 50 BPM.
    const curve = (this.curves[tone] ??= [])
    const last = curve.at(-1)
    if ((last?.[1] ?? 0) === value) return
    if (last && last[0] === time) last[1] = value
    else curve.push([time, clamp(value)])
  }
  finish(song: Song, now: number) {
    const step = this.step
    step.gate = gateSteps(song, this.column, (now - this.down) / 1000)
    if (!this.curves.length) return
    const length = gateSeconds(song, this.column, step.gate)
    const curves = step.notes.map((_, i) => {
      const points = this.curves[i]?.filter(([t]) => t < length)
      if (!points?.some(([, v]) => v > 0)) return null
      return points.map(([t, v]): [number, number] => [t / length, v])
    })
    if (curves.some(Boolean)) step.aftertouch = curves
  }
}

export function punchAt(events: PunchEvent[], at: number) {
  let lo = 0,
    hi = events.length
  while (lo < hi) {
    const mid = (lo + hi) >>> 1
    if (events[mid].at <= at) lo = mid + 1
    else hi = mid
  }
  return events[lo - 1] as PunchEvent | undefined
}

// A new gesture replaces just the section it covers. Resume the earlier
// gesture at the boundary if it continues under this one.
export class PunchTake {
  pattern: number
  private points: PunchEvent[]
  constructor(pattern: number, point: PunchEvent) {
    this.pattern = pattern
    this.points = [point]
  }
  move(point: PunchEvent) {
    const last = this.points[this.points.length - 1]
    if (point.at <= last.at) Object.assign(last, point, { at: last.at })
    else this.points.push(point)
  }
  finish(song: Song, at: number) {
    const lanes = (song.punches ??= song.patterns.map(() => []))
    const lane = lanes[this.pattern]
    const start = this.points[0].at
    const end = Math.min(16, Math.max(at, this.points[this.points.length - 1].at + 1 / punchTicks))
    const resume = punchAt(lane, end)
    const next = lane.filter((p) => p.at < start)
    next.push(...this.points)
    if (end < 16 && resume?.at !== end) {
      next.push(
        resume && resume.index >= 0
          ? { ...resume, at: end, press: false }
          : { at: end, index: -1, x: 0, y: 0, mix: 1 },
      )
    }
    for (const point of lane) if (point.at >= end) next.push(point)
    lanes[this.pattern] = next
  }
}

// The transport and live hands share the same processor. A live pad wins
// until release, then the timeline catches up at the current playhead.
export class PunchPlayback {
  current?: PunchEvent
  private pattern = -1
  private position = -1
  private live = false
  private punch: Punch
  constructor(punch: Punch) {
    this.punch = punch
  }
  press(index: number, mix = 1) {
    this.live = index >= 0
    this.current = undefined
    this.punch.press(index, mix)
  }
  pause() {
    if (this.current) this.press(-1)
  }
  play(events: PunchEvent[] | undefined, pattern: number, at: number) {
    if (this.live) return
    const point = events && punchAt(events, at)
    if (!point || point.index < 0) return this.pause()
    const prior = this.current
    const wrapped = pattern !== this.pattern || at < this.position
    this.position = at
    this.pattern = pattern
    if (point === prior && !wrapped) return
    // Sync sends a fresh copy of the song. Don't reset the effect's read head
    // when a control is edited or a note is added mid-gesture.
    if (prior?.index !== point.index || (point.press && (wrapped || prior.at !== point.at)))
      this.punch.press(point.index, point.mix)
    this.punch.move(point.index, point.x, point.y)
    this.punch.setMix(point.index, point.mix)
    this.current = point
  }
}
