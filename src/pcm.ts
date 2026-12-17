export function decode(pcm: string) {
  // AudioWorkletGlobalScope in Electron has no window.atob. Node 24 has atob.
  const bytes: Uint8Array =
    'fromBase64' in Uint8Array && typeof Uint8Array.fromBase64 === 'function'
      ? Uint8Array.fromBase64(pcm)
      : Uint8Array.from(atob(pcm), (c) => c.charCodeAt(0))
  return new Int16Array(bytes.buffer)
}
