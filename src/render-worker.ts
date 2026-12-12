import { renderLoop } from './export.ts'
self.onmessage = ({ data }) => {
  const wav = renderLoop(data.song, data.samples, data.rate)
  self.postMessage(wav, { transfer: [wav] })
}
