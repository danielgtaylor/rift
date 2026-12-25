// Rates are pulses per quarter note. Both the worklet and MIDI writer use
// the same clock and note picker, including for triplets and random order.
export const arpRates = ['1/4', '1/8', '1/8 T', '1/16', '1/16 T', '1/32']
export const arpOrders = ['Up', 'Down', 'Up/down', 'Played', 'Random']
const pulses = [1, 2, 3, 4, 6, 8]

export function makeArp() {
  return {
    on: false,
    rate: 3,
    order: 0,
    octaves: 1,
    gate: 0.6,
    latch: false,
    retrigger: false,
    rhythm: Array<number>(16).fill(1), // 0 rest, 1 normal, 2 accent
  }
}
export type Arp = ReturnType<typeof makeArp>
export type Key = { note: number; velocity: number; id: string; down: boolean; pressure: number }

export function arpInterval(arp: Arp, pulse: number, swing: number, column: number) {
  const rate = pulses[arp.rate]
  if (rate !== 4 && rate !== 8) return 1 / rate
  const odd = (column + Math.floor((pulse * 4) / rate)) % 2
  return (1 + (odd ? -swing : swing)) / rate
}

// Keep the source index so pressure follows its finger across octaves.
export function arpPool(arp: Arp, notes: number[]) {
  const pool: { note: number; source: number }[] = []
  for (let octave = 0; octave < arp.octaves; octave++) {
    for (let source = 0; source < notes.length; source++) {
      const note = notes[source] + 12 * octave
      if (note <= 127) pool.push({ note, source })
    }
  }
  if (arp.order !== 3) pool.sort((a, b) => a.note - b.note)
  return pool
}

export function arpTone(arp: Arp, pool: ReturnType<typeof arpPool>, index: number) {
  const n = pool.length
  if (!n) return
  if (arp.order === 1) return pool[n - 1 - (index % n)]
  if (arp.order === 2 && n > 1) {
    const i = index % (2 * n - 2)
    return pool[Math.min(i, 2 * n - 2 - i)]
  }
  if (arp.order === 4) {
    let k = Math.imul(index + 137, 0x45d9f3b)
    k = Math.imul(k ^ (k >>> 16), 0x45d9f3b)
    return pool[((k ^ (k >>> 16)) >>> 0) % n]
  }
  return pool[index % n]
}

// The start setting affects the rhythm. Pitch order always restarts with the chord.
export function rhythmStart(arp: Arp, column: number) {
  return arp.retrigger ? 0 : Math.floor((column * pulses[arp.rate]) / 4) % 16
}

export class ArpClock {
  private pool?: ReturnType<typeof arpPool>
  private mode = -1
  invalidate() {
    this.pool = undefined
  }
  step(arp: Arp, column: number) {
    return (this.pulse + rhythmStart(arp, column)) % 16
  }
  pulse = 0
  tone = 0
  // Units are frames in the engine and ticks in MIDI. Accumulate fractions
  // so a long hold never drifts away from the transport.
  next = 0
  strike(arp: Arp, notes: number[], unit: number, column: number, swing: number, end: number) {
    const step = this.step(arp, column)
    const level = arp.rhythm[step]
    const length = unit * arpInterval(arp, this.pulse++, swing, column)
    const at = this.next
    this.next += length
    if (!level) return
    const mode = arp.order * 10 + arp.octaves
    if (!this.pool || this.mode !== mode) {
      this.mode = mode
      this.pool = arpPool(arp, notes)
    }
    const key = arpTone(arp, this.pool, this.tone++)
    if (key)
      return { ...key, at, duration: Math.min(end - at, arp.gate * length), accent: level === 2 ? 1.35 : 1 }
  }
}
