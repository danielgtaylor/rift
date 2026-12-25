import { useState } from 'react'
import { Archive, AudioLines, ChevronDown, Download, FileAudio2, KeyboardMusic } from 'lucide-react'
import { audio, confirmsSave } from './audio.ts'
import { exportSeconds, repeatLimit, tailSeconds, type Ending } from './arrange.ts'
import type { ExportKind } from './export.ts'
import { audible, colors, patterns, patternOrder, orderLabel, loopTime, durationLabel } from './model.ts'
import { state as s, finishWriting, notify, toast } from './store.ts'

const options = [
  [
    'mix',
    FileAudio2,
    'Full mix',
    'One stereo file with all audible tracks, their effects and recorded Punch FX',
    'WAV',
  ],
  ['tracks', AudioLines, 'Individual tracks', '7 aligned 24-bit WAVs with track effects', 'ZIP'],
  ['midi', KeyboardMusic, 'MIDI sequence', 'Editable notes, timing and expression', 'MID'],
  ['all', Archive, 'Everything', 'Full mix, individual tracks and MIDI', 'ZIP'],
] as const

export function ExportOptions({ onClose }: { onClose: () => void }) {
  const [expanded, setExpanded] = useState(false)
  const { song, exporting } = s
  const order = patternOrder(song)
  const duration = loopTime(order.length, song.bpm)
  const [ending, setEnding] = useState<Ending>('loop')
  const limit = repeatLimit(duration, ending)
  const [passes, setPasses] = useState(1)
  const repeats = Math.min(passes, limit)
  const canFinish = repeats <= repeatLimit(duration, 'song')
  const bars = order.length * repeats
  const busy = exporting !== null
  async function save(kind: ExportKind) {
    s.exporting = kind
    notify()
    try {
      await audio.export(song, kind, repeats, ending)
      if (s.dialog === 'export') onClose()
      toast(confirmsSave ? 'Export saved' : 'Download requested · Check Downloads')
    } catch (error) {
      if (!(error instanceof DOMException && error.name === 'AbortError'))
        toast('Could not export. Try again.')
    } finally {
      s.exporting = null
      notify()
    }
  }
  return (
    <div className="export-options" aria-busy={busy}>
      <p>
        {song.name} · {song.bpm} BPM
        <br />
        {song.chain ? 'Chain' : 'Pattern'} {orderLabel(order)} · {durationLabel(duration)} per pass
        {!song.chain && (
          <button
            className="arrange-link"
            disabled={busy}
            onClick={() => {
              if (s.writer) finishWriting()
              s.dialog = 'chain'
              notify()
            }}
          >
            Arrange patterns
          </button>
        )}
        {song.chain && s.pinnedPattern !== null && !order.includes(s.pinnedPattern) && (
          <small>Pattern {patterns[s.pinnedPattern]} is outside this chain and won’t be exported.</small>
        )}
      </p>
      <div className="export-length">
        <label>
          Repeat{' '}
          <select
            aria-label="Export repeats"
            autoFocus
            disabled={busy || limit === 1}
            value={repeats}
            onChange={(e) => setPasses(Number(e.target.value))}
          >
            {Array.from({ length: limit }, (_, i) => (
              <option key={i} value={i + 1}>
                {i + 1}×
              </option>
            ))}
          </select>
        </label>
        <b role="status">
          {bars} {bars === 1 ? 'bar' : 'bars'} · {durationLabel(duration * repeats + tailSeconds(ending))}
        </b>
      </div>
      <small className="export-limit">
        {limit === 1 ? (
          <>Only one pass fits in {exportSeconds} s. Shorten the chain to repeat it.</>
        ) : (
          <>
            Repeats apply to this export only. Up to {limit}× · {exportSeconds} s limit.
          </>
        )}
      </small>
      <div className="export-ending" role="group" aria-label="Audio ending">
        <button
          className="soft"
          aria-pressed={ending === 'loop'}
          disabled={busy}
          onClick={() => setEnding('loop')}
        >
          Loop
        </button>
        <button
          className="soft"
          aria-pressed={ending === 'song'}
          disabled={busy || !canFinish}
          onClick={() => setEnding('song')}
        >
          Song
        </button>
        <small>
          {!canFinish
            ? 'Reduce Repeat to fit the 2 s song ending.'
            : ending === 'song'
              ? 'Clean start. WAVs ring out for 2 s and fade to silence. MIDI ends at the last bar.'
              : 'Effects wrap to the start. Choose Song for a clean start and a 2 s ending.'}
        </small>
      </div>
      {options.map(([kind, Icon, name, description, format]) => (
        <div key={kind}>
          <div className="export-row">
            <button
              className="soft"
              autoFocus={limit === 1 && kind === 'mix'}
              disabled={busy}
              onClick={() => save(kind)}
            >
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
        Full mix uses 16-bit audio. All audio is 48 kHz. Exports follow mute and solo. To capture live
        playing, record a Live mix. For an editable .rift file, use Projects &amp; demos → Save a copy.
      </small>
    </div>
  )
}
