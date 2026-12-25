interface Target {
  noteOn(note: number, id: string, velocity: number): void
  noteOff(id: string): void
  pressure(id: string, value: number): void
  control(type: 'mod' | 'bend', value: number): void
}
interface Channel {
  input: string
  prefix: string
  pedal: boolean
  down: Set<number>
  sustained: Set<number>
}

// Every input and channel has its own keys and pedal. Unplugging one keyboard
// must not release notes played on another, on screen or on the computer keys.
export class MidiInput {
  private target: Target
  private channels = new Map<string, Channel>()
  private ports = new Map<string, MIDIInput>()
  // Bend and mod are shared, so only the channel that last moved one may reset it.
  private owner: { mod?: Channel; bend?: Channel } = {}

  constructor(target: Target) {
    this.target = target
  }

  // Attach new inputs, clean up missing ones and return the number connected.
  sync(inputs: Iterable<MIDIInput>) {
    const present = new Map<string, MIDIInput>()
    for (const port of inputs) if (port.state !== 'disconnected') present.set(port.id, port)
    for (const [id, port] of this.ports) {
      if (present.get(id) === port) continue
      port.onmidimessage = null
      this.ports.delete(id)
      this.disconnect(id)
    }
    for (const [id, port] of present) {
      if (this.ports.has(id)) continue
      this.ports.set(id, port)
      port.onmidimessage = (e) => {
        if (e.data) this.receive(id, e.data)
      }
    }
    return present.size
  }

  receive(input: string, data: ArrayLike<number>) {
    const kind = data[0] & 240
    if (kind < 128 || kind === 240) return
    const n = data[1] ?? 0,
      v = data[2] ?? 0
    const prefix = 'midi:' + input + '-' + (data[0] & 15) + '-'
    let channel = this.channels.get(prefix)
    if (!channel) {
      channel = { input, prefix, pedal: false, down: new Set(), sustained: new Set() }
      this.channels.set(prefix, channel)
    }
    if (kind === 144 && v) {
      channel.down.add(n)
      channel.sustained.delete(n)
      this.target.noteOn(n, prefix + n, v / 127)
    } else if (kind === 128 || kind === 144) {
      if (!channel.down.delete(n)) return
      if (channel.pedal) channel.sustained.add(n)
      else this.target.noteOff(prefix + n)
    } else if (kind === 160) this.target.pressure(prefix + n, v / 127)
    else if (kind === 208) {
      for (const note of [...channel.down, ...channel.sustained]) this.target.pressure(prefix + note, n / 127)
    } else if (kind === 224) this.control(channel, 'bend', ((v << 7) + n - 8192) / 8192)
    else if (kind === 176) {
      if (n === 1) this.control(channel, 'mod', v / 127)
      else if (n === 64) this.pedal(channel, v >= 64)
      else if (n === 121) {
        this.pedal(channel, false)
        this.resetControls(channel)
      }
      // All Sound Off, All Notes Off and the mode changes that imply it. Release
      // pedaled notes too: a controller sends these to recover from stuck notes.
      else if (n === 120 || n >= 123) this.release(channel)
    }
  }

  private control(channel: Channel, type: 'mod' | 'bend', value: number) {
    this.owner[type] = channel
    this.target.control(type, value)
  }
  private resetControls(channel: Channel) {
    for (const type of ['mod', 'bend'] as const) {
      if (this.owner[type] !== channel) continue
      this.owner[type] = undefined
      this.target.control(type, 0)
    }
  }
  private pedal(channel: Channel, down: boolean) {
    channel.pedal = down
    if (down) return
    const notes = [...channel.sustained]
    channel.sustained.clear()
    for (const note of notes) this.target.noteOff(channel.prefix + note)
  }
  private release(channel: Channel) {
    const notes = [...channel.down, ...channel.sustained]
    channel.down.clear()
    channel.sustained.clear()
    for (const note of notes) this.target.noteOff(channel.prefix + note)
  }
  private disconnect(input: string) {
    for (const [key, channel] of this.channels) {
      if (channel.input !== input) continue
      this.release(channel)
      this.resetControls(channel)
      this.channels.delete(key)
    }
  }
}
