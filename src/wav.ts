// Loop export and live mix capture both use stereo 16-bit PCM.
export function wavHeader(bytes: number, rate: number) {
  const wav = new ArrayBuffer(44),
    view = new DataView(wav)
  function str(i: number, s: string) {
    for (const c of s) view.setUint8(i++, c.charCodeAt(0))
  }
  str(0, 'RIFF')
  view.setUint32(4, 36 + bytes, true)
  str(8, 'WAVEfmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true)
  view.setUint16(22, 2, true)
  view.setUint32(24, rate, true)
  view.setUint32(28, rate * 4, true)
  view.setUint16(32, 4, true)
  view.setUint16(34, 16, true)
  str(36, 'data')
  view.setUint32(40, bytes, true)
  return wav
}
