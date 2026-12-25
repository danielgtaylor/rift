import { watchOffline } from '../vmkit/web/offline.ts'
import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState } from 'react'
import { useDialogFocus } from './dialog-focus.ts'
import synthIcon from '/rift.svg?inline'
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Download,
  Save,
  X,
  Trash2,
  Volume2,
  VolumeX,
  Settings2,
  Play,
  Metronome,
  FolderOpen,
  KeyboardMusic,
  AudioLines,
  SlidersHorizontal,
  Blocks,
  SkipBack,
  Ellipsis,
  Undo2,
  Redo2,
  Pause,
  Plus,
  CloudCheck,
} from 'lucide-react'
import { audio, confirmsSave, nativeShare } from './audio.ts'
import { MidiInput } from './midi-input.ts'
import { WakeLock } from './wake-lock.ts'
import {
  state as s,
  notify,
  gesture,
  wheelEdit,
  changed,
  edit,
  undo,
  canUndo,
  play,
  record,
  stop,
  toast,
  load,
  olderCopy,
  olderName,
  save,
  saveCopy,
  remove,
  panic,
  init,
  useInstrument,
  noteOn,
  keyPressure,
  noteOff,
  firstKey,
  changeOctave,
  punch,
  hit,
  finishWriting,
  writerAction,
  flushAutosave,
  retryAutosave,
  releaseInput,
  setController,
  unsavedEdits,
} from './store.ts'
import { presets, synthCount, clamp, pct, defaultVolume } from './model.ts'
import { keyCode, keyId, padCodes, pianoCodes, punchSlot, releasedKeys } from './keys.ts'
import { Scope } from './Visuals.tsx'
import { Grid, StepEditor } from './Grid.tsx'
import { Source, Modulators, Effects, CopySample, clipDrop } from './Panels.tsx'
import { PunchChooser } from './PunchPads.tsx'
import { Keyboard } from './Keyboard.tsx'
import { TapButton } from './TapButton.tsx'
import { KnobEditor, Routing, Slider, drag } from './controls.tsx'
import { usePhoneLayout, touch } from './layout.ts'
import { PatternMonitor, PhoneStudio, switchPage } from './Phone.tsx'
import { previewBuild, storageName } from './storage.ts'
import './style.css'
import './tablet.css'
import './phone.css'
import './play.css'
import './performance.css'
import './arp.css'
import './ux.css'
import { ChainEditor } from './Chain.tsx'
import { connectPressure } from './pressure.ts'
import { ExportOptions } from './ExportOptions.tsx'
import { PressureSettings } from './PressureSettings.tsx'
import { TiltSettings } from './Tilt.tsx'
import { RecordControl, RecordModes, CaptureSetup, TakeReview } from './Recording.tsx'

import { Tips, TipsButton, closeTips } from './Tips.tsx'
import './tips.css'

function dialog(type: typeof s.dialog) {
  if (type) {
    s.returnDraft = undefined
    s.message = ''
    s.notice = ''
  }
  s.knob = null
  s.dialog = type
  s.cell = null
  s.routing = null
  notify()
}
let prevVolume = defaultVolume
function Topbar({ phone }: { phone: boolean }) {
  const song = s.song
  const cycle = (step: number) => {
    const idx = presets.findIndex((p) => p.name === song.name)
    const start = idx < 0 && step < 0 ? 0 : idx
    void load((start + step + presets.length) % presets.length)
  }
  return (
    <div className="topbar">
      <div className="brand">
        <img src={synthIcon} alt="Rift" draggable={false} />
      </div>
      <div className="sep" />
      <div className="library">
        <button title="Previous demo · Load whole project" onClick={() => cycle(-1)}>
          <ChevronLeft />
        </button>
        <button
          aria-label={'Projects & demos · ' + song.name}
          title="Projects & demos"
          onClick={() => dialog('library')}
        >
          <span>
            <small className={previewBuild ? 'preview-label' : ''}>
              Projects<span>{previewBuild ? ' · Preview' : ' & demos'}</span>
            </small>
            {song.name}
          </span>
          {s.dirty && <i title="Unsaved changes" className="unsaved" />}
          <ChevronDown />
        </button>
        <button title="Next demo · Load whole project" onClick={() => cycle(1)}>
          <ChevronRight />
        </button>
        {phone && <Scope />}
      </div>
      <button
        className="icon file-action"
        title="Save project on this device (⌘S)"
        aria-label="Save project on this device"
        onClick={() => dialog('save')}
      >
        <Save />
        <span>Save</span>
      </button>
      <div className="spacer" />
      <div className="transport">
        <TapButton
          className={'play ' + (s.playing ? 'playing' : '')}
          aria-label={s.countdown ? 'Cancel count-in' : s.playing ? 'Pause' : 'Play'}
          title="Play / pause (Space) · Rewind (Shift + Space)"
          onTap={play}
        >
          {s.playing || s.countdown ? <Pause /> : <Play />}
        </TapButton>
        <RecordControl />
      </div>
      <div
        className="tempo"
        title="Tempo · Drag or scroll · Double-click to enter BPM"
        onWheel={(e) =>
          wheelEdit(song, e, (delta) => {
            const next = clamp(song.bpm + delta, 50, 220)
            if (next !== song.bpm) return () => (song.bpm = next)
          })
        }
        onPointerDown={(e) => {
          const init = song.bpm
          const begin = gesture()
          drag(e, (x, y) => {
            const next = clamp(Math.round(init + (x - y) / 2), 50, 220)
            if (song.bpm === next) return
            begin()
            song.bpm = next
            changed()
          })
        }}
        onDoubleClick={(e) => {
          e.currentTarget.querySelector('input')?.focus()
          e.currentTarget.querySelector('input')?.select()
        }}
      >
        <input
          type="number"
          key={song.bpm}
          aria-label="Tempo"
          min="50"
          max="220"
          defaultValue={song.bpm}
          onBlur={(e) => {
            const n = Number(e.target.value)
            const next = n ? clamp(Math.round(n), 50, 220) : song.bpm
            if (next !== song.bpm) edit(() => (song.bpm = next))
            e.target.value = String(song.bpm)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
          }}
        />{' '}
        BPM
      </div>
      {!phone && <MetronomeButton />}
      <div className="spacer" />
      {!phone && <Scope />}
      {!phone && <Volume />}
      <div className="sep" />
      <button
        className="icon file-action"
        onClick={() => dialog('export')}
        title="Export audio or MIDI"
        aria-label="Export audio or MIDI"
      >
        <Download />
        <span>Export</span>
      </button>
      <button
        className="icon menu"
        aria-label={phone ? 'Project & settings' : 'Settings & shortcuts'}
        onClick={() => dialog('help')}
        title={phone ? 'Project & settings' : 'Settings & shortcuts'}
      >
        {phone ? <Ellipsis /> : <Settings2 />}
      </button>
    </div>
  )
}
function MetronomeButton() {
  return (
    <button
      className={'icon metronome ' + (s.metro ? 'active' : '')}
      title="Metronome"
      aria-pressed={s.metro}
      onClick={() => {
        s.metro = !s.metro
        audio.send('metro', { on: s.metro })
        notify()
      }}
    >
      <Metronome />
    </button>
  )
}
function Volume() {
  const song = s.song
  return (
    <div className="volume">
      <button
        title={song.volume ? 'Mute output' : 'Unmute'}
        onClick={() => {
          if (song.volume) {
            prevVolume = song.volume
            song.volume = 0
          } else song.volume = prevVolume
          changed(false)
        }}
      >
        {song.volume ? <Volume2 /> : <VolumeX />}
      </button>
      <Slider
        label="Master volume"
        caption="Vol"
        content={false}
        title={'Master volume · ' + pct(song.volume)}
        value={song.volume}
        set={(n) => (song.volume = n)}
        reset={defaultVolume}
      />
    </div>
  )
}
function PhoneMenu() {
  return (
    <div className="phone-menu">
      <button className="soft" onClick={() => dialog('save')}>
        <Save />
        Save project
      </button>
      <button className="soft" onClick={() => dialog('export')}>
        <Download />
        Export
      </button>
      <button className="soft" disabled={!canUndo()} onClick={() => undo()}>
        <Undo2 />
        Undo
      </button>
      <button className="soft" disabled={!canUndo(true)} onClick={() => undo(true)}>
        <Redo2 />
        Redo
      </button>
      <div className="phone-mix">
        <button className="icon" title="Rewind" onClick={stop}>
          <SkipBack />
        </button>
        <MetronomeButton />
        <Volume />
        <b>{pct(s.song.volume)}</b>
      </div>
    </div>
  )
}
const shortcuts = touch
  ? [
      ['Sound', 'Tap Lead, Bass or Sampler'],
      ['Piano', 'Play chords with several fingers'],
      ['Tempo', 'Slide the BPM up or down'],
      ['Knob values', 'Tap a number to set it precisely'],
      ['Chain ▾', 'Choose the order and repeat bars'],
      ['One shot', 'Tap or drag to paint hits'],
      ['Jam', 'Play without writing steps'],
      ['Synths & chromatic', 'Tap a step, then play a note or chord'],
      ['Edit steps', 'Tap a step to change its notes or length'],
      ['LFO / Aftertouch', 'Use the target menu to assign knobs'],
      ['Punch FX', 'Drag ↔ ↕ or tap the arrow to change effects'],
      ['Save a copy', 'Share a .rift file with your samples'],
    ]
  : [
      ['Space', 'Play / pause'],
      ['Shift + Space', 'Rewind'],
      ['R', 'Record notes + FX to the grid or the live mix to WAV'],
      ['Jam', 'Play without writing steps'],
      ['One shot', 'Click or drag to paint hits'],
      ['Synths & chromatic', 'Pick a step, play keys, release to advance'],
      ['← / → / Delete', 'Back, skip or clear while writing'],
      ['LFO / Aftertouch', 'Drag to a knob or tap to edit routes'],
      ['Drag note edge', 'Length · up or down for bend'],
      ['A W S E D F …', 'Play piano'],
      ['[  ]', 'Shift keyboard octave'],
      ['Z X C V B', 'Trigger samples'],
      ['1 2 3 4', 'Hold Punch FX · Right-click a pad to change it'],
      ['Right-click a step', 'Edit notes, repeats & chance'],
      ['Scroll on a step', 'Pitch or velocity'],
      ['Chain ▾', 'Choose the order and repeat bars'],
      ['Click a knob value', 'Set an exact value'],
      ['Shift + drag', 'Fine knob adjustment'],
      ['Double-click a knob', 'Reset a knob'],
      ['⌘ Z / ⇧ ⌘ Z', 'Undo / redo'],
      ['Esc', 'Close or silence notes'],
    ]
const midiInput = new MidiInput({
  noteOn: (note, id, velocity) => noteOn(note, id, velocity),
  noteOff: (id) => noteOff(id),
  pressure: keyPressure,
  control: setController,
})
const midiKey = storageName + '.midi'
function rememberMidi(on: boolean) {
  try {
    localStorage.setItem(midiKey, String(on))
  } catch {}
}
let midiAccess: MIDIAccess | undefined
let midiPending = false
async function midi(automatic = false) {
  if (midiPending) return
  if (midiAccess) {
    midiAccess.onstatechange = null
    midiAccess = undefined
    midiInput.sync([])
    s.midi = ''
    rememberMidi(false)
    notify()
    return
  }
  midiPending = true
  try {
    const access = (midiAccess = await navigator.requestMIDIAccess())
    const connect = () => {
      if (midiAccess !== access) return
      const count = midiInput.sync(access.inputs.values())
      s.midi = count + (count === 1 ? ' MIDI input' : ' MIDI inputs')
      notify()
    }
    access.onstatechange = connect
    connect()
    rememberMidi(true)
  } catch {
    if (!automatic) toast('MIDI is blocked. Allow MIDI for Rift in your browser settings, then connect again.')
  } finally {
    midiPending = false
  }
}
// Reconnect a returning player only when that cannot show a permission prompt.
async function resumeMidi() {
  try {
    if (localStorage.getItem(midiKey) !== 'true') return
    const { state } = await navigator.permissions.query({ name: 'midi' as string as PermissionName })
    if (state === 'granted' && !midiAccess) await midi(true)
  } catch {
    // The Connect button still works in browsers that can't report this permission.
  }
}
// The factory scores are static. Draw their two melodic lines once, even when
// the sequencer runs behind the project chooser.
const demoRolls = presets.map(({ bars }, i) => {
  const color =
    [
      '#48e4d0',
      '#fcd78c',
      '#ff9678',
      '#ffe472',
      '#71c6ff',
      '#f3c395',
      '#c0ef78',
      '#ffcf79',
      '#bda0ff',
      '#87d8e3',
      '#ff89d1',
      '#dbb4ff',
      '#ff6c95',
      '#f99767',
      '#ff91b6',
    ][i] ?? '#48e4d0'
  return (
    <svg className="demo-roll" viewBox="0 0 128 28" preserveAspectRatio="none" aria-hidden="true">
      <path d="M32 0v28M64 0v28M96 0v28" stroke="#ffffff18" />
      {([0, 1] as const).map((part) => {
        const notes = bars.flatMap((bar, b) =>
          bar[part].flatMap(([at, pitch, gate]) =>
            [pitch].flat().map((note) => ({ x: 32 * b + 2 * at, gate, note })),
          ),
        )
        const low = Math.min(...notes.map((n) => n.note))
        const range = Math.max(12, Math.max(...notes.map((n) => n.note)) - low)
        const d = notes
          .map(({ x, gate, note }) => {
            const y = (part ? 26 : 16) - Math.round(((part ? 6 : 14) * (note - low)) / range)
            return 'M' + x + ' ' + y + 'h' + Math.max(1.3, Math.round(gate * 2) - 0.5)
          })
          .join('')
        return <path key={part} d={d} stroke={color} strokeWidth={part ? 1.6 : 2} opacity={part ? 0.55 : 1} />
      })}
    </svg>
  )
})

function Dialog({ phone }: { phone: boolean }) {
  const panel = useDialogFocus()
  const picker = useRef<HTMLInputElement>(null)
  const sample = s.dialog === 'rename' ? s.song.tracks[s.slot] : null
  const [name, setName] = useState(sample?.name ?? s.song.name)
  const [removing, setRemoving] = useState('')
  const [older, setOlder] = useState('')
  const close = () => dialog('')
  const library = s.dialog === 'library',
    factory = presets.some((p) => p.name === name.trim())
  const title = sample
    ? 'Rename sample'
    : library
      ? 'Projects & demos'
      : s.dialog === 'save'
        ? 'Save project'
        : s.dialog === 'help'
          ? phone
            ? 'Project & settings'
            : 'Settings & shortcuts'
          : s.dialog === 'copy'
            ? 'Copy sample'
            : 'Export'
  const saveName = factory ? name.trim() + ' (edit)' : name.trim()
  return (
    <div className="backdrop" onPointerDown={close}>
      <div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={
          library ? 'dialog library-dialog' : s.dialog === 'help' ? 'dialog settings-dialog' : 'dialog'
        }
        onPointerDown={(e) => e.stopPropagation()}
      >
        <header>
          <h2>{title}</h2>
          <div className="spacer" />
          {s.dialog === 'help' && (
            <TipsButton topic={s.page === 'Sequencer' ? 'Chain' : s.page === 'Effects' ? 'FX mix' : 'Cutoff'} />
          )}
          {library && s.offlineReady && (
            <CloudCheck className="offline-ready" aria-label="Ready for offline play" />
          )}
          <button title="Close" aria-label={'Close ' + title} onClick={close}>
            <X />
          </button>
        </header>
        {library ? (
          <>
            <div className="project-actions">
              <button className="soft" onClick={() => load(null)}>
                <Plus />
                New beat
              </button>
              <button
                className="soft"
                title="Save in My projects on this device"
                onClick={() => dialog('save')}
              >
                <Save />
                Save project
              </button>
              <button className="soft" title="Open a .rift project" onClick={() => picker.current?.click()}>
                <FolderOpen />
                Open file
              </button>
              <button className="soft" title="Save a .rift file with all samples" aria-label="Save a copy as an editable .rift file with all samples" onClick={saveCopy}>
                <Download />
                Save a copy
              </button>
              <input
                hidden
                type="file"
                ref={picker}
                accept={touch ? undefined : '.rift'}
                onChange={(e) => {
                  const file = e.currentTarget.files?.[0]
                  e.currentTarget.value = ''
                  if (file) void load(file)
                }}
              />
            </div>
            <small className="file-hint">
              Save project keeps it on this device. Save a copy creates an editable .rift file with your samples.
              {!confirmsSave && (s.dirty || s.drafts.length > 0 || s.library.length > 0) && (
                <> Browsers can clear saved work, so keep a copy of anything important.</>
              )}
            </small>
            {s.storageWarning && <small className="preview-info">{s.storageWarning}</small>}
            {previewBuild && (
              <small className="preview-info">
                Rift Preview · Test projects stay separate on this device.
              </small>
            )}
            {s.drafts.length > 0 && (
              <button className="soft draft" onClick={() => load(s.drafts[0])}>
                <Undo2 />
                Return to draft · {s.drafts[0].name}
              </button>
            )}
            {(s.drafts.length > 1 || s.olderAutosave) && (
              <details
                className="older-drafts"
                onToggle={(e) => {
                  if (e.currentTarget.open && s.olderAutosave && !older)
                    void olderName().then((n) => setOlder(n ?? '')).catch(() => {})
                }}
              >
                <summary>Earlier drafts{s.olderAutosave && ' & older Rift autosave'}</summary>
                {s.olderAutosave && (
                  <button onClick={() => load(olderCopy)} title="Open a copy of the autosave from an older version of Rift">
                    <span>Older Rift autosave{older && ' · ' + older}</span>
                    <small>Open a copy</small>
                  </button>
                )}
                {s.drafts.slice(1).map((d) => (
                  <button key={d.key} onClick={() => load(d)}>
                    <span>{d.name}</span>
                    {d.time > 0 && (
                      <small>
                        {new Date(d.time).toLocaleString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </small>
                    )}
                  </button>
                ))}
              </details>
            )}
            {s.library.length > 0 && (
              <>
                <h3>My projects</h3>
                {s.library.map((n) => (
                  <div className="saved" key={n}>
                    <button onClick={() => load(n)}>
                      <FolderOpen />
                      {n}
                    </button>
                    <button
                      title="Delete project"
                      onClick={() => {
                        if (removing === n) void remove(n)
                        else setRemoving(n)
                      }}
                    >
                      {removing === n ? 'Delete?' : <Trash2 />}
                    </button>
                  </div>
                ))}
              </>
            )}
            <h3>Demos · Loads the whole project</h3>
            <div className="presets">
              {presets.map((p, i) => (
                <button
                  key={p.name}
                  onClick={() => load(i)}
                  className={s.song.name === p.name ? 'current' : ''}
                >
                  {demoRolls[i]}
                  <b>{p.name}</b>
                  <span>{p.type}</span>
                  <small>{p.bpm} BPM</small>
                </button>
              ))}
            </div>
          </>
        ) : s.dialog === 'copy' ? (
          <CopySample />
        ) : s.dialog === 'save' || sample ? (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (!name.trim()) return
              if (sample) {
                if (sample.name !== name.trim()) edit(() => (sample.name = name.trim()))
                close()
              } else void save(saveName)
            }}
          >
            {sample ? (
              <p>Pad {s.slot - synthCount + 1} · This name follows the sample throughout the project.</p>
            ) : (
              <p>
                Save to My projects on this device, including both synths, samples, effects and all four patterns.
              </p>
            )}
            <input
              autoFocus
              onFocus={(e) => e.target.select()}
              type="text"
              aria-label={sample ? 'Sample name' : 'Project name'}
              maxLength={sample ? 20 : 40}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <button className="primary" disabled={!name.trim()}>
              {sample ? 'Rename' : (s.library.includes(saveName) ? 'Overwrite ' : 'Save ') + saveName}
            </button>
          </form>
        ) : s.dialog === 'help' ? (
          <>
            <div className="settings-controls">
              {phone && <PhoneMenu />}
              <PressureSettings />
              {touch && <TiltSettings />}
              <div className="midi">
                <KeyboardMusic />
                {typeof navigator.requestMIDIAccess === 'function' ? (
                  <>
                    {s.midi || 'MIDI input'}{' '}
                    <button className="soft" onClick={() => midi()}>
                      {s.midi ? 'Disconnect' : 'Connect'}
                    </button>
                  </>
                ) : (
                  <small>
                    MIDI keyboards don’t work here. Use Rift for Mac, or open it in Chrome, Edge or Firefox on a
                    computer.
                  </small>
                )}
              </div>
            </div>
            <div className="shortcuts">
              {shortcuts.map(([key, hint]) => (
                <div className="shortcut" key={key}>
                  <span>{hint}</span>
                  <kbd>{key}</kbd>
                </div>
              ))}
            </div>
          </>
        ) : (
          <ExportOptions onClose={close} />
        )}
      </div>
    </div>
  )
}
const pages = ['Sound', 'Effects', 'Sequencer'] as const
function TouchNav() {
  const selected = s.page === 'Shape' ? 'Sound' : s.page
  return (
    <nav className="touch-nav" aria-label="Instrument views">
      {pages.map((name, i) => {
        const Icon = [AudioLines, SlidersHorizontal, Blocks][i]
        return (
          <button key={name} aria-pressed={selected === name} onClick={() => switchPage(name)}>
            <Icon />
            {name}
          </button>
        )
      })}
      <div className="spacer" />
      <button aria-label="Undo" title="Undo" disabled={!canUndo()} onClick={() => undo()}>
        <Undo2 />
      </button>
      <button aria-label="Redo" title="Redo" disabled={!canUndo(true)} onClick={() => undo(true)}>
        <Redo2 />
      </button>
      <PatternMonitor />
      <button title="Rewind" aria-label="Rewind" onClick={stop}>
        <SkipBack />
      </button>
    </nav>
  )
}

const wakeLock = new WakeLock(
  () => navigator.wakeLock.request('screen'),
  () => !document.hidden && 'wakeLock' in navigator,
)
function App() {
  useInstrument()
  const layout = usePhoneLayout()
  const running = s.playing || s.recording || !!s.capture?.started
  useEffect(() => wakeLock.set(running), [running])
  // Leave the browser time to draw the page with the new song first.
  useEffect(() => audio.prepare(200), [s.song])
  const grid = touch && s.page === 'Sequencer'
  const showShape = !touch || s.page === 'Sound' || s.page === 'Shape'
  return (
    <main
      className={layout ? 'touch phone ' + layout : touch ? 'touch' : undefined}
      onContextMenu={(e) => e.preventDefault()}
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault()
        if (s.tip) return
        const file = e.dataTransfer.files[0]
        if (file) clipDrop(file, s.slot)
      }}
    >
      <Topbar phone={!!layout} />
      {layout ? (
        <PhoneStudio wide={layout === 'wide'} />
      ) : (
        <>
          {touch && <TouchNav />}
          <div className="workspace">
            {!grid && (
              <div className={'sound' + (s.sampleSelected && showShape ? ' sample-editor' : '')}>
                <Source />
                {showShape && !s.sampleSelected && <Modulators />}
                {(!touch || s.page === 'Effects') && <Effects />}
              </div>
            )}
            {(!touch || grid) && <Grid />}
            <Keyboard />
          </div>
        </>
      )}
      {s.cell && (
        <>
          <div className="shield" onClick={() => dialog('')} />
          <StepEditor />
        </>
      )}
      {s.routing && <Routing />}
      {s.choosePad >= 0 && <PunchChooser />}
      {s.dialog === 'knob' ? (
        <KnobEditor />
      ) : s.dialog === 'resample' || s.dialog === 'mic' ? (
        <CaptureSetup />
      ) : s.dialog === 'chain' ? (
        <ChainEditor />
      ) : s.dialog === 'record' ? (
        <RecordModes />
      ) : (
        s.dialog && <Dialog key={s.dialog} phone={!!layout} />
      )}
      {s.take && <TakeReview />}
      {s.tip && <Tips />}
      <div role="status" className="announcement">
        {s.message || s.notice}
      </div>
      {s.message && (
        <div className={s.returnDraft ? 'toast draft-toast' : s.writer ? 'toast write-toast' : 'toast'}>
          <span>{s.message}</span>
          {s.returnDraft && !s.dialog && !s.take && !s.tip && (
            <button onClick={() => s.returnDraft && load(s.returnDraft)}>Return to draft</button>
          )}
        </div>
      )}
    </main>
  )
}
if (touch) {
  document.documentElement.classList.add('tablet')
  // WebKit's text loupe can still appear on a second tap with user-select:none.
  // Cancel its native gesture only where pointer events handle the whole action.
  // Edit mode, reset handles and ordinary controls still need the browser's clicks.
  document.getElementById('root')!.addEventListener(
    'touchstart',
    (e) => {
      const target = e.target
      if (!e.cancelable || !(target instanceof Element)) return
      if (
        target.closest('.key, .sample-pads button, .punch-play, .pressure-test, .graph canvas') ||
        (!s.editSteps && target.closest('.step') && !target.closest('.note-edge'))
      )
        e.preventDefault()
    },
    { passive: false },
  )
  // A key or pad starts on pointerdown, but WebKit may require touchend to unlock it.
  const resume = () => {
    if (!s.tip && audio.context && audio.context.state !== 'running') void audio.wake()
  }
  window.addEventListener('touchend', resume, { passive: true })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (!s.countdown) s.capture?.stop?.()
      if (s.playing) play()
      panic()
      if (audio.ready) audio.syncSession()
    }
  })
} else {
  window.addEventListener('pointerdown', () => void audio.wake(), { once: true })
}
// WebKit may freeze background pages before the autosave timer can run.
document.addEventListener('visibilitychange', () => {
  if (document.hidden) return flushAutosave()
  retryAutosave()
  void wakeLock.update()
})
window.addEventListener('pagehide', flushAutosave)
// A very fast reload can beat the IndexedDB write. Imports already have
// a file on disk and an armed recorder has no audio yet.
window.addEventListener('beforeunload', (event) => {
  flushAutosave()
  const recording = s.capture?.started || (s.take && !s.take.saved && s.take.session.source !== 'Import')
  if (!recording && !unsavedEdits()) return
  event.preventDefault()
  event.returnValue = true
})
// Changing octave removes the key under a held finger, and with it the key's
// own release handler. End that finger's note wherever it lifts.
const releasePointer = (e: PointerEvent) => noteOff('pointer' + e.pointerId)
window.addEventListener('pointerup', releasePointer, true)
window.addEventListener('pointercancel', releasePointer, true)
window.addEventListener('pointerup', flushAutosave)
window.addEventListener('keyup', flushAutosave)
const heldKeys = new Set<string>()
window.addEventListener('keydown', (e) => {
  if (s.take || e.defaultPrevented) return
  const key = e.key.toLowerCase()
  if (s.tip) {
    if (key === 'escape') {
      e.preventDefault()
      closeTips()
    }
    return
  }
  const code = keyCode(e)
  const slot = punchSlot(code)
  if (key === 'escape') {
    if (s.choosePad >= 0) {
      s.choosePad = -1
      notify()
      return
    }
    if (s.writer && !s.dialog && !s.cell && !s.routing) finishWriting()
    s.focus = false
    dialog('')
    panic()
    return
  }
  if (s.choosePad >= 0 || s.dialog || (e.target instanceof HTMLInputElement && e.target.type !== 'range'))
    return
  if (e.ctrlKey || e.metaKey) {
    if (key === 's') {
      e.preventDefault()
      dialog('save')
    }
    if (key === 'z') {
      e.preventDefault()
      s.cell = null
      undo(e.shiftKey)
    }
    return
  }
  // A focused native menu also uses repeated printable keys for type-ahead.
  const octave = code === 'BracketLeft' ? -1 : code === 'BracketRight' ? 1 : 0
  const pad = padCodes.indexOf(code)
  const pitch = pianoCodes.indexOf(code)
  const plays = slot >= 0 || pad >= 0 || pitch >= 0
  if (key === ' ' || (e.target instanceof HTMLSelectElement && (plays || octave || code === 'KeyR')))
    e.preventDefault()
  if (e.repeat) return
  if (
    s.writer &&
    !s.audition &&
    !s.cell &&
    !(e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement)
  ) {
    if (key === 'arrowleft' || key === 'arrowright' || key === 'delete' || key === 'backspace') {
      e.preventDefault()
      writerAction(key === 'arrowleft' ? 'back' : key === 'arrowright' ? 'skip' : 'delete')
      return
    }
  }
  if (slot >= 0 || pitch >= 0) heldKeys.add(keyId(e))
  if (key === ' ') e.shiftKey ? stop() : play()
  else if (code === 'KeyR') record()
  else if (octave) changeOctave(octave)
  else if (pad >= 0) hit(pad + synthCount)
  else if (slot >= 0) punch(slot, keyId(e))
  else if (pitch >= 0) noteOn(firstKey() + pitch, keyId(e))
})
window.addEventListener('keyup', (e) => {
  for (const id of releasedKeys(e, heldKeys)) {
    noteOff(id)
    if (id === s.punchOwner) punch(-1)
  }
})
connectPressure()
window.addEventListener('blur', () => {
  heldKeys.clear()
  releaseInput()
})
void init().then(() => createRoot(document.getElementById('root')!).render(<App />))
void resumeMidi()

if (import.meta.env.MODE === 'tablet' && !nativeShare) {
  if (!window.isSecureContext) {
    toast('Open Rift over HTTPS to enable audio')
  } else if ('serviceWorker' in navigator) {
    let warned = false
    watchOffline('./offline.js', (status) => {
      s.offlineReady = status === 'ready'
      if (status === 'unavailable' && !warned) {
        warned = true
        toast('Not ready for offline play yet · Reload Rift while online', undefined, 8000)
      } else notify()
    })
  }
}
