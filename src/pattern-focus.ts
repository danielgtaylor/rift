import { patternOrder, type Song } from './model.ts'

// The playhead belongs to the transport. A pin only changes the visible grid.
interface PatternState {
  song: Song
  pinnedPattern: number | null
  step: number
  pattern: number
  bar: number
}

export function transportPattern(s: PatternState) {
  return s.step >= 0 && s.song.chain ? s.pattern : s.song.pattern
}

export function gridPattern(s: PatternState) {
  return s.pinnedPattern ?? transportPattern(s)
}

// Trackpad momentum can continue after Follow puts a new note under the
// pointer. Ignore the rest of that scroll until the user starts another.
export class StepScroll {
  private pattern = -1
  private time = -Infinity
  private target?: object

  accepts(target: object, pattern: number, now: number) {
    if (this.target !== target || now - this.time > 300) {
      this.target = target
      this.pattern = pattern
    }
    this.time = now
    return pattern === this.pattern
  }
}

// Return true only for a change that needs to reach the audio engine.
export function selectGridPattern(s: PatternState, pattern: number) {
  if (s.song.chain) {
    s.pinnedPattern = pattern
    return false
  }
  s.song.pattern = s.pattern = pattern
  s.bar = 0
  return true
}

export function setChain(s: PatternState, enabled: boolean, order = s.song.order) {
  const { song } = s
  // An implicit A–D order rotates with song.pattern. Keep its original
  // starting bar when temporarily looping a different pattern.
  if (!enabled && song.chain) order ??= patternOrder(song)
  const pattern = enabled && order ? order[0] : gridPattern(s)
  if (!enabled) s.pinnedPattern = null
  song.order = order
  song.chain = enabled
  song.pattern = s.pattern = pattern
  s.bar = 0
}
