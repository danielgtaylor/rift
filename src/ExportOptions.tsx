import { useState } from 'react'
import { Archive, AudioLines, ChevronDown, Download, FileAudio2, KeyboardMusic } from 'lucide-react'
import { audio, nativeShare } from './audio.ts'
import type { ExportKind } from './export.ts'
import { audible, colors, patterns } from './model.ts'
import { state as s, notify, toast } from './store.ts'

const options = [
  ['mix', FileAudio2, 'Full mix', '16-bit stereo with Punch FX', 'WAV'],
  ['tracks', AudioLines, 'Individual tracks', '7 aligned 24-bit WAVs with track effects', 'ZIP'],
  ['midi', KeyboardMusic, 'MIDI sequence', 'Editable notes, timing and expression', 'MID'],
  ['all', Archive, 'Everything', 'Full mix, individual tracks and MIDI', 'ZIP'],
] as const

export function ExportOptions({ onClose }: { onClose: () => void }) {
  const [expanded, setExpanded] = useState(false)
  const { song, exporting } = s
  const busy = exporting !== null
  async function save(kind: ExportKind) {
    s.exporting = kind
    notify()
    try {
      await audio.export(song, kind)
      if (s.dialog === 'export') onClose()
      if (!nativeShare) toast('Download started', 'Downloading')
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError')) toast('Could not export. Try again.')
    } finally {
      s.exporting = null
      notify()
    }
  }
  return (
    <div className="export-options" aria-busy={busy}>
      <p>
        {song.name} · {song.chain ? '4 chained patterns' : 'Pattern ' + patterns[song.pattern]} · {song.bpm}{' '}
        BPM
      </p>
      {options.map(([kind, Icon, name, description, format]) => (
        <div key={kind}>
          <div className="export-row">
            <button className="soft" disabled={busy} onClick={() => save(kind)}>
              <Icon />
              <span>
                <b>{name}</b>
                <small>{exporting === kind ? 'Preparing export…' : description}</small>
              </span>
              <strong>{format}</strong>
            </button>
            {kind === 'tracks' && (
              <button
                className="soft"
                title="Choose one track"
                aria-expanded={expanded}
                disabled={busy}
                onClick={() => setExpanded(!expanded)}
              >
                <ChevronDown />
              </button>
            )}
          </div>
          {kind === 'tracks' && expanded && (
            <div className="export-tracks">
              {song.tracks.map((track, i) => (
                <button key={i} disabled={busy || !audible(song, i)} onClick={() => save(i)}>
                  <AudioLines style={{ color: colors[i] }} />
                  <span>{track.name}</span>
                  {!audible(song, i) ? 'Muted' : exporting === i ? 'Rendering…' : 'WAV'}
                  <Download />
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
      <small>
        Audio is 48 kHz. Exports follow mute and solo. To capture live playing, record a Live mix.
      </small>
    </div>
  )
}
