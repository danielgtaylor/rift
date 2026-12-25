import { exportFile } from './export.ts'
import { registerInstrument } from './processor.ts'

// One bundle keeps a single copy of the sample banks in the offline app.
// Playback and export still run in separate contexts with independent engines.
if ('registerProcessor' in globalThis) {
  registerInstrument()
} else {
  self.onmessage = ({ data }) => {
    const file = exportFile(data.song, data.samples, data.rate, data.kind, data.repeats, data.ending)
    self.postMessage(file, { transfer: [file.bytes.buffer] })
  }
}
