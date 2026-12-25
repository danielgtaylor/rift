// Live capture and mixdown use 16-bit stereo PCM. Stems use 24-bit PCM.
export const wavHeaderSize = 44

export function wavHeader(bytes: number, rate: number, bits: 16 | 24 = 16, channels: 1 | 2 = 2) {
  const frameBytes = (channels * bits) / 8
  const wav = new ArrayBuffer(wavHeaderSize),
    view = new DataView(wav)
  function str(i: number, s: string) {
    for (const c of s) view.setUint8(i++, c.charCodeAt(0))
  }
  str(0, 'RIFF')
  view.setUint32(4, 36 + bytes, true)
  str(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, channels, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * frameBytes, true)
  view.setUint16(32, frameBytes, true)
  view.setUint16(34, bits, true)
  str(36, 'data')
  view.setUint32(40, bytes, true)
  return wav
}
