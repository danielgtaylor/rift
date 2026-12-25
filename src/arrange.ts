import { emptyBar, maxBars, type Song } from './model.ts'

export type BarAction = 'Earlier' | 'Later' | 'Duplicate' | 'Remove'

// The original array may be the project's saved order. Only edit a copy.
export function editBar(bars: number[], index: number, action: BarAction) {
  if (index < 0 || index >= bars.length) return { bars, index }
  const next = bars.slice()
  if (action === 'Remove') {
    next.splice(index, 1)
    index = Math.min(index, next.length - 1)
  } else if (action === 'Duplicate') {
    if (next.length < maxBars) {
      next.splice(index + 1, 0, next[index])
      index++
    }
  } else {
    const to = index + (action === 'Earlier' ? -1 : 1)
    if (to >= 0 && to < next.length) {
      const bar = next[index]
      next[index] = next[to]
      next[to] = bar
      index = to
    }
  }
  return { bars: next, index }
}

export function exampleOrder(song: Song, focus: number) {
  const filled = song.patterns.map((_, i) => i).filter((i) => !emptyBar(song, i))
  const loop = filled[0] ?? focus
  const variation =
    filled.includes(focus) && focus !== loop ? focus : filled[1] ?? (loop + 1) % song.patterns.length
  return {
    bars: [loop, loop, variation, loop],
    ready: filled.length >= 2,
    full: filled.length === song.patterns.length,
  }
}

export const exportSeconds = 80
export type Ending = 'loop' | 'song'
export const tailSeconds = (ending: Ending) => (ending === 'song' ? 2 : 0)
export const repeatLimit = (seconds: number, ending: Ending = 'loop') =>
  Math.max(1, Math.min(8, Math.floor((exportSeconds - tailSeconds(ending)) / seconds)))
