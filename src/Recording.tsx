import { useEffect, useState } from 'react'
import { Check, ChevronDown, Circle, Square, X } from 'lucide-react'
import { saveFile, nativeShare, rate } from './audio.ts'
import { touch } from './layout.ts'
import { clock } from './capture.ts'
import { seconds, synthCount } from './model.ts'
import { state as s, notify, record, keepTake, toast } from './store.ts'

export function RecordControl() {
  const session = s.capture
  const [now, tick] = useState(Date.now)
  useEffect(() => {
    if (!session) return
    const timer = window.setInterval(() => tick(Date.now()), 250)
    return () => clearInterval(timer)
  }, [session])
  const dest = session && session.source !== 'Live mix' ? ' → ' + session.name : ''
  if (s.recording || session) {
    const label = (session?.source ?? 'Notes + FX') + dest
    return (
      <button
        className="rec rec-active stop-take"
        disabled={!!session && !session.stop}
        title={'Stop recording ' + label + ' (R)'}
        aria-label={'Stop recording ' + label}
        onClick={record}
      >
        <Square />
        <span>
          {dest && session ? (
            <>
              <small>
                {session.source} → Pad {session.slot - synthCount + 1}
              </small>
              {session.name}
            </>
          ) : (
            label
          )}
        </span>
        {session && <b>{session.stop ? clock(Math.max(0, (now - session.started) / 1000)) : '…'}</b>}
      </button>
    )
  }
  return (
    <div className="record-control">
      <button
        className="rec"
        title={
          s.recordMode === 'Notes + FX'
            ? 'Record notes, aftertouch, sample hits and Punch FX (R)'
            : 'Record the live stereo mix to WAV (R)'
        }
        aria-label={'Record ' + s.recordMode}
        onClick={record}
      >
        <Circle />
      </button>
      <button
        className="record-mode"
        title="Choose recording mode"
        onClick={() => {
          s.dialog = 'record'
          notify()
        }}
      >
        {s.recordMode}
        <ChevronDown />
      </button>
    </div>
  )
}

export function RecordModes() {
  const close = () => {
    s.dialog = ''
    notify()
  }
  return (
    <div className="backdrop" onPointerDown={close}>
      <div
        className="dialog modes"
        role="dialog"
        aria-label="Recording mode"
        onPointerDown={(e) => e.stopPropagation()}
      >
        <header>
          <h2>Recording mode</h2>
          <div className="spacer" />
          <button title="Close" onClick={close}>
            <X />
          </button>
        </header>
        {(['Notes + FX', 'Live mix'] as const).map((mode) => (
          <button
            key={mode}
            aria-pressed={mode === s.recordMode}
            onClick={() => {
              s.recordMode = mode
              close()
            }}
          >
            <b>
              {mode}
              {s.recordMode === mode && <Check />}
            </b>
            <span>
              {mode === 'Notes + FX'
                ? 'Record notes, aftertouch, sample hits and Punch FX into the sequencer. Undo removes the take.'
                : 'Capture up to 5 minutes of stereo audio, including Punch FX. Play freely or start the loop. Save as WAV.'}
            </span>
          </button>
        ))}
        <small>Choose a mode, then press the red circle to start.</small>
      </div>
    </div>
  )
}

export function TakeReview() {
  const {
    blob,
    buffer,
    session: { slot, source, name },
  } = s.take!
  const count = s.song.patterns.reduce((n, rows) => n + rows[slot].filter(Boolean).length, 0)
  const longTake = !!buffer && buffer.length / rate > 60 / s.song.bpm && count > 0
  const [url, setUrl] = useState('')
  const [clear, setClear] = useState<boolean | null>(longTake ? null : false)
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  useEffect(() => {
    const src = URL.createObjectURL(blob)
    setUrl(src)
    return () => URL.revokeObjectURL(src)
  }, [blob])
  const mix = source === 'Live mix'
  const file = new File([blob], name.replaceAll('/', '-') + ' - Live mix.wav', { type: blob.type })
  const share = mix && !nativeShare && touch && navigator.canShare?.({ files: [file] })
  const save = async () => {
    setSaving(true)
    try {
      if (share) await navigator.share({ files: [file] })
      else await saveFile(blob, file.name)
      setSaved(true)
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError')) toast('Could not save the take. Try again.')
    } finally {
      setSaving(false)
    }
  }
  return (
    <div className="backdrop">
      <div className="dialog take" role="dialog" aria-label="Review take">
        <header>
          <h2>{source} · Review take</h2>
        </header>
        <p>
          {mix ? 'Stereo WAV · ' + name : 'Replace ' + name + ' on pad ' + (slot - synthCount + 1) + '?'}
          {buffer && ' · ' + seconds(buffer.length / rate)}
        </p>
        {url && <audio controls src={url} preload="metadata" />}
        {!mix && count > 0 && (
          <>
            <p>
              {count} {count === 1 ? 'step uses' : 'steps use'} this pad across patterns A–D.
              {longTake && ' Choose whether to play this take on those steps or clear them.'}
            </p>
            <div className="seg">
              <button
                aria-pressed={clear === false}
                className={clear === false ? 'active' : ''}
                onClick={() => setClear(false)}
              >
                Keep rhythm
              </button>
              <button
                aria-pressed={clear === true}
                className={clear ? 'active' : ''}
                onClick={() => setClear(true)}
              >
                Clear rhythm
              </button>
            </div>
          </>
        )}
        <div className="take-actions">
          <button
            className="soft"
            disabled={saving}
            onClick={() => {
              s.take = null
              notify()
            }}
          >
            {saved ? 'Done' : 'Discard'}
          </button>
          <button
            className="primary"
            disabled={saving || clear === null}
            onClick={mix ? save : () => keepTake(clear === true)}
          >
            {mix
              ? nativeShare || share
                ? 'Share WAV'
                : 'Save WAV'
              : clear
                ? 'Replace & clear'
                : 'Replace pad'}
          </button>
        </div>
      </div>
    </div>
  )
}
