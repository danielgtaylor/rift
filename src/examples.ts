import bank from './assets/cello.json' with { type: 'json' }
import { decode } from './pcm.ts'
import { Filter } from './filter.ts'

export const examples = {
  Cutoff: {
    description: 'A higher cutoff lets more treble through a low-pass filter, making the sound brighter.',
    labels: ['Dark', 'Bright'],
    settings: ['350 Hz', '5 kHz'],
  },
  Resonance: {
    description: 'Resonance brings out the frequencies right at the cutoff, giving the sound a sharper ring.',
    labels: ['Smooth', 'Ringing'],
    settings: ['0%', '95%'],
  },
  Attack: {
    description: 'Attack sets how long a note takes to reach full volume after you press a key.',
    labels: ['Quick', 'Slow swell'],
    settings: ['5 ms', '600 ms'],
  },
  'FX mix': {
    description: 'Mix sets how much of an effect you hear, like the echoes from a delay.',
    labels: ['Dry', 'Echo'],
    settings: ['0% mix', '75% mix'],
  },
} as const
export type SoundTopic = keyof typeof examples
export type Topic = SoundTopic | 'Chain'
export type Side = 0 | 1

export const exampleRate = 16000

// Use a single recorded CC0 bow stroke from Rift's existing cello bank.
// Work on fresh PCM, independent of the synth, live input and project samples.
export function exampleAudio(topic: SoundTopic, side: Side, volume: number) {
  const zone = bank.zones.find((z) => z.root === 60)!
  const delay = topic === 'FX mix'
  const sample = decode((delay ? zone.bite : zone.bow).pcm)
  const rate = exampleRate
  const frames = Math.round(rate * (delay ? 0.32 : 0.95))
  const offset = delay ? 0 : Math.round(rate * 0.15)
  const data = new Float32Array(frames + (delay && side ? rate * 0.72 : 0))
  const attack = rate * (topic === 'Attack' && side ? 0.6 : 0.005)
  const sound = Float64Array.from({ length: frames }, (_, i) => sample[i + offset] / 32768)
  const cutoff = topic === 'Cutoff' ? (side ? 5000 : 350) : 1040
  const g = Math.tan((Math.PI * cutoff) / rate)
  const k = 2 - 1.74 * (topic === 'Resonance' && side ? 0.95 : 0)
  const coefficient = 1 / (1 + g * (g + k))
  if (topic === 'Cutoff' || topic === 'Resonance')
    new Filter().process(sound, frames, 1, g, k, coefficient, 0)
  let peak = 0
  let energy = 0
  for (let i = 0; i < frames; i++) {
    const x = sound[i]
    // Level-match the unchanged body, then apply the envelope. A longer
    // attack should never make the sustained sound louder.
    energy += x * x
    peak = Math.max(peak, Math.abs(x))
    data[i] = x * Math.min(1, i / attack, (frames - 1 - i) / (0.05 * rate))
    if (delay && side) {
      data[i + rate * 0.36] = data[i] * 0.75
      data[i + rate * 0.72] = data[i] * 0.375
    }
  }
  const gain = Math.min(0.08 / Math.sqrt(energy / frames), 0.24 / peak) * Math.min(1, Math.max(0, volume))
  for (let i = 0; i < data.length; i++) data[i] *= gain
  return data
}

// Only an explicit play request creates a media element. Use a fresh one
// per request so an old play promise can never stop the new comparison.
export class ExamplePlayer {
  private current?: HTMLAudioElement
  private create: () => HTMLAudioElement
  constructor(create = () => new Audio()) {
    this.create = create
  }

  stop() {
    const audio = this.current
    if (!audio) return
    this.current = undefined
    audio.onpause = audio.onended = audio.onerror = null
    audio.pause()
    URL.revokeObjectURL(audio.src)
    audio.removeAttribute('src')
    audio.load()
  }

  play(wav: Blob, finished: (failed: boolean) => void) {
    this.stop()
    const audio = this.create()
    this.current = audio
    const end = (failed: boolean) => {
      if (this.current !== audio) return
      this.stop()
      finished(failed)
    }
    audio.onended = audio.onpause = () => end(false)
    audio.onerror = () => end(true)
    try {
      audio.src = URL.createObjectURL(wav)
      void audio.play().catch(() => end(true))
    } catch {
      end(true)
    }
  }
}
