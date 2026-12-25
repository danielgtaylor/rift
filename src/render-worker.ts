import { exportFile } from './export.ts'
import { registerInstrument } from './processor.ts'
import { addRecordings } from './recordings.ts'

// Playback and export share this bundle, but run in separate contexts with
// independent engines. The page sends both the recordings a song plays.
if ('registerProcessor' in globalThis) {
  registerInstrument()
} else {
  self.onmessage = ({ data }) => {
    addRecordings(data.recordings)
    const file = exportFile(data.song, data.samples, data.rate, data.kind, data.repeats, data.ending)
    self.postMessage(file, { transfer: [file.bytes.buffer] })
  }
}
