// Import this on the page only. It brings in the recordings of all three
// instruments, and unpacks each one when it is first needed.
import upright from './assets/upright.json' with { type: 'json' }
import cello from './assets/cello.json' with { type: 'json' }
import bridge from './assets/bridge.json' with { type: 'json' }
import { unpacker } from './pcm.ts'
import { provideFiles } from './recordings.ts'

const hertz = (note: number) => 440 * 2 ** ((note - 69) / 12)

provideFiles({
  piano() {
    const data = unpacker(upright)
    return upright.takes.map((take) => ({
      root: take.root,
      period: 16000 / hertz(take.root),
      data: data(take),
    }))
  },
  cello() {
    const data = unpacker(cello)
    const stroke = (root: number, take: typeof cello.takes.arco) => ({
      period: 16000 / hertz(root + take.cents / 100),
      data: data(take),
      loop: take.loop,
    })
    const zones = cello.takes.zones.map(({ root, bow, bite }) => ({
      root,
      bow: stroke(root, bow),
      bite: stroke(root, bite),
    }))
    return { zones, arco: stroke(60, cello.takes.arco), short: zones.find((z) => z.root === 60)!.bite }
  },
  guitar() {
    const data = unpacker(bridge)
    return bridge.takes.map(({ root, takes }) => ({
      root,
      period: 24000 / hertz(root),
      takes: takes.map((take) => ({ loop: take.loop, data: data(take) })),
    }))
  },
})
