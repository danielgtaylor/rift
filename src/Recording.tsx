import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, Circle, Metronome, Play, Square, X } from 'lucide-react'
import { saveFile, nativeShare, confirmsSave, rate } from './audio.ts'
import { touch } from './layout.ts'
import { previewDuration, previewTime, suggestTrim, sampleWav } from './clip.ts'
import { clock } from './capture.ts'
import { seconds, synthCount } from './model.ts'
import {
  state as s,
  notify,
  record,
  keepTake,
  toast,
  toggleCountIn,
  toggleStartLoop,
  startTake,
  linkedOscillators,
} from './store.ts'
import './recording.css'

export function RecordControl() {
  const session = s.capture
  const [now, tick] = useState(Date.now)
  useEffect(() => {
    if (!session) return
    const timer = window.setInterval(() => tick(Date.now()), 250)
    return () => clearInterval(timer)
  }, [session])
  const dest = session && session.source !== 'Live mix' ? ' → ' + session.name : ''
  if (s.countdown)
    return (
      <button
        className="rec stop-take counting"
        title="Cancel count-in (R)"
        aria-label={'Cancel count-in · ' + s.countdown}
        onClick={record}
      >
        <Square />
        <span aria-live="polite">Count in · {s.countdown}</span>
        <i aria-hidden="true">
          {[4, 3, 2, 1].map((n) => (
            <i key={n} className={n >= s.countdown ? 'lit' : ''} />
          ))}
        </i>
      </button>
    )
  if (session && session.status !== 'Recording') {
    const armed = session.status === 'Armed'
    const label = armed ? 'Armed · Play a sound' : session.status
    return (
      <button
        className="rec stop-take preparing"
        disabled={!session.stop}
        title={session.stop ? 'Cancel · ' + label : label}
        aria-label={(session.stop ? 'Cancel · ' : '') + label + dest}
        onClick={record}
      >
        {session.stop && <X />}
        <span>
          {dest && (
            <small>
              Pad {session.slot - synthCount + 1} · {session.name}
            </small>
          )}
          {label}
        </span>
      </button>
    )
  }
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
        {s.countIn && !s.playing && <Metronome aria-label="Count-in on" />}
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
                : 'Record up to 5 minutes of stereo WAV with Punch FX. The metronome and speaker volume stay out of the recording.'}
            </span>
          </button>
        ))}
        <button className="count-option" aria-pressed={s.countIn} onClick={toggleCountIn}>
          <b>
            <Metronome /> Count-in <strong>{s.countIn ? '1 bar' : 'Off'}</strong>
          </b>
          <span>Hear four clicks before recording. Skip the count when the loop is already playing.</span>
        </button>
        <button className="count-option" aria-pressed={s.startLoop} onClick={toggleStartLoop}>
          <b>
            Start loop with Live mix <strong>{s.startLoop ? 'On' : 'Off'}</strong>
          </b>
          <span>
            {s.startLoop
              ? 'Start the loop and capture together from the first bar.'
              : 'Play freely or start the loop during your take.'}
          </span>
        </button>
        <small>Choose a mode, then press the red circle to start.</small>
      </div>
    </div>
  )
}

export function CaptureSetup() {
  const mic = s.dialog === 'mic'
  const title = mic ? 'Record microphone' : 'Resample the mix'
  const [slot, setSlot] = useState(s.slot)
  const close = () => {
    s.dialog = ''
    notify()
  }
  const begin = (arm: boolean) => {
    close()
    startTake(mic ? 'Mic' : 'Resample', arm, slot)
  }
  return (
    <div className="backdrop" onPointerDown={close}>
      <div
        className="dialog modes"
        role="dialog"
        aria-label={title}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <header>
          <h2>{title}</h2>
          <div className="spacer" />
          <button title="Close" onClick={close}>
            <X />
          </button>
        </header>
        <label className="capture-target">
          Record to
          <select value={slot} onChange={(e) => setSlot(Number(e.target.value))}>
            {s.song.tracks.slice(synthCount).map((t, i) => (
              <option key={i} value={i + synthCount}>
                Pad {i + 1} · {t.name}
              </option>
            ))}
          </select>
        </label>
        {mic ? (
          <button onClick={() => begin(false)}>
            <b>Start mic</b>
            <span>Allow microphone access if asked. Recording starts when the timer appears in red.</span>
          </button>
        ) : (
          <>
            <button onClick={() => begin(true)}>
              <b>Arm on sound</b>
              <span>
                Switch instruments, then play. Recording starts with the first sound in the mix, including a
                running loop.
              </span>
            </button>
            <button onClick={() => begin(false)}>
              <b>Record now</b>
              <span>Start immediately and keep any silence at the beginning.</span>
            </button>
          </>
        )}
        <small>Tap Stop or press R to review before replacing this pad. Up to 59 seconds.</small>
      </div>
    </div>
  )
}

function TakePlayer({ wav, duration }: { wav: Blob; duration: number }) {
  const player = useRef<HTMLAudioElement>(null)
  const [playing, setPlaying] = useState(false)
  const [position, setPosition] = useState(0)
  const [failed, setFailed] = useState(false)
  useLayoutEffect(() => {
    const audio = player.current!
    const url = URL.createObjectURL(wav)
    audio.src = url
    const hide = () => {
      if (document.hidden) audio.pause()
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      document.removeEventListener('visibilitychange', hide)
      audio.pause()
      audio.removeAttribute('src')
      audio.load()
      URL.revokeObjectURL(url)
    }
  }, [wav])
  // The native timeupdate interval can outlast a whole drum hit.
  useEffect(() => {
    if (!playing) return
    const audio = player.current!
    const update = () => {
      setPosition(Math.min(duration, audio.currentTime))
      frame = requestAnimationFrame(update)
    }
    let frame = requestAnimationFrame(update)
    return () => cancelAnimationFrame(frame)
  }, [playing, duration])
  function seek(time: number) {
    player.current!.currentTime = time
    setPosition(time)
  }
  function toggle() {
    const audio = player.current!
    if (!audio.paused) {
      audio.pause()
      seek(0)
      return
    }
    if (audio.ended || position >= duration) seek(0)
    setFailed(false)
    audio.play().catch((e) => {
      if (e.name !== 'AbortError') setFailed(true)
    })
  }
  const elapsed = previewTime(position, duration)
  const total = previewTime(duration, duration)
  return (
    <div className="take-player">
      <audio
        hidden
        ref={player}
        preload="metadata"
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
        onEnded={() => {
          setPlaying(false)
          setPosition(duration)
        }}
        onError={() => setFailed(true)}
      />
      <button
        className="soft"
        onClick={toggle}
        title={playing ? 'Stop preview (Space)' : 'Play preview (Space)'}
        aria-label={playing ? 'Stop preview' : 'Play preview'}
        aria-keyshortcuts="Space"
      >
        {playing ? <Square /> : <Play />}
        {playing ? 'Stop' : 'Play'}
      </button>
      <input
        type="range"
        aria-label="Preview position"
        aria-valuetext={elapsed + ' of ' + total}
        min={0}
        max={duration}
        step="any"
        value={position}
        onChange={(e) => seek(e.currentTarget.valueAsNumber)}
      />
      <span>
        <b>{elapsed}</b> / {total}
      </span>
      {failed && <strong role="alert">Could not play the preview. Try again.</strong>}
    </div>
  )
}

export function TakeReview() {
  const {
    blob,
    buffer,
    clipName,
    session: { slot, source, name },
  } = s.take!
  const count = s.song.patterns.reduce((n, rows) => n + rows[slot].filter(Boolean).length, 0)
  const links = linkedOscillators(slot)
  const suggestion = useMemo(() => buffer && suggestTrim(buffer, rate), [buffer])
  const [trim, setTrim] = useState(!!suggestion && source === 'Resample' && !!s.take!.armed)
  const bounds = trim ? suggestion : undefined
  const preview = useMemo(
    () => (buffer ? sampleWav(buffer, rate, bounds?.trim, bounds?.end) : blob),
    [blob, buffer, bounds],
  )
  const chooseRhythm =
    !!buffer && (source === 'Import' || buffer.length / rate > 60 / s.song.bpm) && count > 0
  const mix = source === 'Live mix'
  const duration = previewDuration(preview, rate, mix ? 2 : 1)
  const dialog = useRef<HTMLDivElement>(null)
  const [clear, setClear] = useState<boolean | null>(chooseRhythm ? null : false)
  const [saving, setSaving] = useState(false)
  const saved = s.take!.saved
  const [download, setDownload] = useState(false)
  const [discarding, setDiscarding] = useState(false)
  useLayoutEffect(() => {
    const previous = document.activeElement
    const panel = dialog.current!
    const previewButton = () => panel.querySelector<HTMLButtonElement>('.take-player button')
    previewButton()?.focus()
    // Clicking blank space or disabling Save can leave focus on the page.
    // Keep keyboard actions inside review, including after a trim change.
    function keydown(e: KeyboardEvent) {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return
      const focused = document.activeElement
      const inside = panel.contains(focused)
      if (e.key === ' ' && !(inside && focused instanceof HTMLButtonElement)) {
        e.preventDefault()
        if (!e.repeat) previewButton()?.click()
      }
      if (e.key !== 'Tab') return
      const controls = panel.querySelectorAll<HTMLElement>('button:enabled, input:enabled')
      const first = controls[0]
      const last = controls[controls.length - 1]
      if (!inside || focused === (e.shiftKey ? first : last)) {
        e.preventDefault()
        const next = e.shiftKey ? last : first
        next.focus()
      }
    }
    document.addEventListener('keydown', keydown)
    return () => {
      document.removeEventListener('keydown', keydown)
      if (previous instanceof HTMLElement) previous.focus({ preventScroll: true })
    }
  }, [])
  const closeLabel = saved ? 'Done' : download ? 'Close take' : source === 'Import' ? 'Cancel' : 'Discard'
  const file = new File([blob], name.replaceAll('/', '-') + ' - Live mix.wav', { type: blob.type })
  const share = mix && !nativeShare && touch && navigator.canShare?.({ files: [file] })
  const save = async () => {
    setSaving(true)
    setDiscarding(false)
    try {
      if (share) await navigator.share({ files: [file] })
      else await saveFile(blob, file.name)
      // Browser downloads cannot confirm that a destination was chosen.
      if (share || confirmsSave) {
        if (s.take?.blob === blob) s.take.saved = true
      } else setDownload(true)
    } catch (e) {
      if (!(e instanceof DOMException && e.name === 'AbortError'))
        toast('Could not save the take. Try again.')
    } finally {
      setSaving(false)
    }
  }
  return (
    <div className="backdrop">
      <div className="dialog take" ref={dialog} role="dialog" aria-modal="true" aria-label="Review take">
        <header>
          <h2>
            {source} · {source === 'Import' ? 'Review sample' : 'Review take'}
          </h2>
        </header>
        <p>
          {mix ? 'Stereo WAV · ' + name : 'Replace ' + name + ' on pad ' + (slot - synthCount + 1) + '?'}
          {clipName && (
            <>
              <br />
              {clipName}
            </>
          )}
          {buffer && ' · ' + seconds(duration)}
        </p>
        <TakePlayer key={trim ? 'trimmed' : 'full'} wav={preview} duration={duration} />
        {suggestion && (
          <button className="auto-trim soft" aria-pressed={trim} onClick={() => setTrim(!trim)}>
            {trim && <Check />} Trim silence · {trim ? 'On' : 'Off'}
          </button>
        )}
        {!mix && links.length > 0 && <p>Also changes the wavetable for {links.join(', ')}.</p>}
        {saved && <p role="status">WAV saved or shared</p>}
        {download && <p role="status">Check that your WAV was saved before closing.</p>}
        {!mix && count > 0 && (
          <>
            <p>
              {count} {count === 1 ? 'step uses' : 'steps use'} this pad across patterns A–D.
              {chooseRhythm && ' Choose whether to play the new sound on those steps or clear them.'}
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
            onBlur={() => setDiscarding(false)}
            onClick={() => {
              if (source !== 'Import' && !saved && !discarding) return setDiscarding(true)
              s.take = null
              notify()
            }}
          >
            {closeLabel}
            {discarding && '?'}
          </button>
          <button
            className="primary"
            disabled={saving || clear === null}
            onClick={mix ? save : () => keepTake(clear === true, bounds)}
          >
            {saving
              ? 'Saving…'
              : mix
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
