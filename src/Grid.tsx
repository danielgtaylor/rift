import { TipsButton } from './Tips.tsx'
import { useEffect, useMemo, useState, useRef, type PointerEvent as PE } from 'react'
import {
  AudioLines,
  Activity,
  Blocks,
  Copy,
  Dice5,
  Drum,
  Disc3,
  Redo2,
  Undo2,
  Trash2,
  X,
  Plus,
  Minus,
  CircleDot,
  Triangle,
  Hand,
  Ellipsis,
  SlidersHorizontal,
  Piano,
  Check,
  ArrowRight,
  ArrowLeft,
  MoveHorizontal,
} from 'lucide-react'
import {
  state as s,
  notify,
  mark,
  gesture,
  wheelEdit,
  changed,
  edit,
  hit,
  selectTrack,
  selectedTrack,
  activePattern,
  focusPattern,
  isDemo,
  beginWriting,
  finishWriting,
  writerAction,
  undo,
  canUndo,
  toast,
} from './store.ts'
import { audio } from './audio.ts'
import { touch } from './layout.ts'
import { vary } from './groove.ts'
import { holdSource } from './step-entry.ts'
import { punchNames } from './punch.ts'
import {
  hasEffects,
  colors,
  synthCount,
  sampleRoot,
  playsNotes,
  gateSeconds,
  signed,
  patterns,
  makeStep,
  noteName,
  emptyPattern,
  emptyBar,
  type Song,
  type Pattern,
  type PunchEvent,
  pct,
  clamp,
  audible,
  type Step,
} from './model.ts'
import { tint, drag, Slider, MenuSelect } from './controls.tsx'
import { ChainControls } from './Chain.tsx'
import { gridPattern, StepScroll } from './pattern-focus.ts'
import { clipDrop } from './Panels.tsx'

function preview(row: number, step: Step, column = s.cell?.col ?? 0) {
  if (!playsNotes(s.song.tracks[row], step)) audio.send('hit', { track: row, velocity: step.velocity })
  else
    step.notes.forEach((note, i) =>
      audio.send('note', {
        note,
        id: 'preview',
        velocity: step.velocity,
        duration: gateSeconds(s.song, column, step.gate) / step.repeats,
        part: row,
        bend: step.bend,
        bendStart: step.bendStart,
        curve: step.aftertouch?.[i],
      }),
    )
}
export function StepEditor() {
  const { row, col, x, y, pattern } = s.cell!,
    steps = s.song.patterns[pattern][row]
  const [draft] = useState(() => makeStep(lastNote[row] ?? sampleRoot))
  const step = steps[col] ?? draft
  const [pitch, setPitch] = useState(0)
  // Sliders already manage their own undo gesture. Either path commits only on a change.
  const commit = () => (steps[col] ??= draft)
  const update = (change: () => void) =>
    edit(() => {
      commit()
      change()
    })
  const melodic = playsNotes(s.song.tracks[row], step)
  const index = Math.min(pitch, step.notes.length - 1)
  const curve = step.aftertouch?.[index]
  const change = (delta: number) =>
    update(() => {
      step.notes[index] = clamp(step.notes[index] + delta, 12, 108)
      preview(row, step)
    })
  return (
    <div
      className="popover step-edit"
      style={{
        ...tint(colors[row]),
        left: clamp(x - 127, 12, window.innerWidth - 282),
        top: clamp(y - 150, 12, window.innerHeight - (melodic ? (curve ? 545 : 500) : 272)),
      }}
    >
      <div>
        <h3>
          {s.song.tracks[row].name} · Step {col + 1}
        </h3>
        <div className="spacer" />
        {!steps[col] ? (
          <button
            className="soft add-step"
            onClick={() => {
              s.cell = null
              edit(() => (steps[col] = step))
            }}
          >
            Add step
          </button>
        ) : (
          <button
            title="Clear step"
            onClick={() => {
              s.cell = null
              edit(() => (steps[col] = null))
            }}
          >
            <Trash2 />
          </button>
        )}
        <button
          title="Close"
          onClick={() => {
            s.cell = null
            notify()
          }}
        >
          <X />
        </button>
      </div>
      {melodic && (
        <>
          <div className="notes">
            {step.notes.map((n, i) => (
              <button className={index === i ? 'active' : ''} key={i} onClick={() => setPitch(i)}>
                {noteName(n)}
              </button>
            ))}
            {step.notes.length < 6 && (
              <button
                title="Add chord tone"
                onClick={() =>
                  update(() => {
                    setPitch(step.notes.length)
                    step.notes.push(clamp(step.notes.at(-1)! + 4, 12, 108))
                    preview(row, step)
                  })
                }
              >
                <Plus />
              </button>
            )}
          </div>
          <div className="pitch-edit">
            <button onClick={() => change(-12)}>−12</button>
            <button onClick={() => change(-1)}>
              <Minus />
            </button>
            <b>{noteName(step.notes[index])}</b>
            <button onClick={() => change(1)}>
              <Plus />
            </button>
            <button onClick={() => change(12)}>+12</button>
            {step.notes.length > 1 && (
              <button
                title="Remove note"
                onClick={() =>
                  update(() => {
                    step.notes.splice(index, 1)
                    step.aftertouch?.splice(index, 1)
                  })
                }
              >
                <X />
              </button>
            )}
          </div>
          {curve && (
            <div className="pressure-curve">
              Aftertouch
              <svg viewBox="0 0 100 24" preserveAspectRatio="none" aria-hidden="true">
                <path
                  d={
                    'M0 23 ' + curve.map(([t, z]) => 'H' + t * 100 + 'V' + (23 - z * 22)).join(' ') + ' H100'
                  }
                />
              </svg>
              <button
                className="soft"
                title="Clear aftertouch for this note"
                onClick={() =>
                  update(() => {
                    step.aftertouch![index] = null
                    if (!step.aftertouch!.some(Boolean)) delete step.aftertouch
                  })
                }
              >
                Clear
              </button>
            </div>
          )}
        </>
      )}
      <Slider
        label="Velocity"
        min={0.05}
        value={step.velocity}
        set={(n) => (commit().velocity = n)}
        reset={0.85}
      />
      {melodic && (
        <>
          <Slider
            label="Length"
            format={(n) => n + '×'}
            scale={1}
            unit="×"
            value={step.gate}
            min={0.0625}
            max={16}
            step={0.0625}
            set={(n) => (commit().gate = n)}
            reset={1}
          />
          <div className="durations">
            {[0.25, 0.5, 1, 2, 4, 8, 16].map((n, i) => (
              <button
                key={n}
                className={step.gate === n ? 'active' : ''}
                title={n + ' steps'}
                onClick={() => update(() => (step.gate = n))}
              >
                {['¼', '½', '1', '2', '4', '8', '16'][i]}
              </button>
            ))}
          </div>
          <Slider
            label="Bend"
            format={(n) => signed(n) + ' st'}
            scale={1}
            unit="st"
            value={step.bend}
            min={-24}
            max={24}
            step={1}
            reset={0}
            set={(n) => (commit().bend = n)}
          />
          {step.bend !== 0 && (
            <Slider
              label="Start bend"
              value={step.bendStart}
              max={0.95}
              step={0.05}
              reset={0.5}
              set={(n) => (commit().bendStart = n)}
            />
          )}
        </>
      )}
      <Slider label="Chance" value={step.chance} set={(n) => (commit().chance = n)} reset={1} />
      <label>
        Repeat
        <MenuSelect
          label="Repeats"
          list={['1 hit', '2 hits', '3 hits', '4 hits']}
          index={step.repeats - 1}
          select={(i) => update(() => (step.repeats = i + 1))}
        />
        <button className="soft" onClick={() => preview(row, step)}>
          Audition
        </button>
      </label>
    </div>
  )
}
const icons = [AudioLines, Activity, Disc3, Drum, Triangle, Hand, CircleDot]
const lastNote = [60, 36]
function tailLength(track: number, row: (Step | null)[], i: number) {
  let tail = 0
  for (let j = 0; j < i; j++) {
    const cell = row[j]
    if (cell && playsNotes(s.song.tracks[track], cell))
      tail = Math.max(tail, cell.gate / cell.repeats + (cell.repeats - 1) / cell.repeats - (i - j))
  }
  return clamp(tail)
}
function NoteEdge({ cell, row, hold }: { cell: Step; row: number; hold: (active: boolean) => void }) {
  const [hint, setHint] = useState('')
  return (
    <span
      className="note-edge"
      title="Drag horizontally for length · Vertically for bend · Double-click to reset"
      onPointerDown={(e) => {
        if (e.button !== 0 || e.ctrlKey || e.shiftKey) return
        e.stopPropagation()
        hold(true)
        const { gate, bend } = cell
        const strip = e.currentTarget.closest('.grid-row')!
        const pitch =
          (strip.querySelector('.step:last-child')!.getBoundingClientRect().right -
            strip.querySelector('.step')!.getBoundingClientRect().left) /
          16
        const begin = gesture()
        drag(
          e,
          (dx, dy, ev) => {
            const length =
              Math.abs(dx) <= 3
                ? gate
                : clamp(
                    Math.round((gate + dx / pitch) * (ev.shiftKey ? 16 : 4)) / (ev.shiftKey ? 16 : 4),
                    0.0625,
                    16,
                  )
            const slide = Math.abs(dy) <= 3 ? bend : clamp(bend - Math.round(dy / 6), -24, 24)
            setHint(Number(length.toFixed(2)) + ' steps · ' + signed(slide) + ' st')
            if (length === cell.gate && slide === cell.bend) return
            begin()
            cell.gate = length
            cell.bend = slide
            changed()
          },
          () => {
            hold(false)
            setHint('')
            if (!s.playing) preview(row, cell)
          },
        )
      }}
      onDoubleClick={() => {
        if (cell.gate === 1 && cell.bend === 0) return
        edit(() => {
          cell.gate = 1
          cell.bend = 0
        })
      }}
    >
      {hint && <b>{hint}</b>}
    </span>
  )
}
function WriteHeader({ phone }: { phone: boolean }) {
  const { pattern, column } = s.writer!
  const track = selectedTrack()
  const row = s.song.patterns[pattern][track]
  const cell = row[column]
  const canHold = holdSource(s.song.tracks[track], row, column) >= 0
  return (
    <header className="write-header" style={tint(colors[track])}>
      <button className="write-toggle done" onClick={() => finishWriting()} title="Finish writing (Esc)">
        <Check /> Done
      </button>
      <div className="write-position" aria-live="polite">
        {!phone && <span>{s.song.tracks[track].name}</span>}
        <b>
          {patterns[pattern]} · {String(column + 1).padStart(2, '0')}
        </b>
      </div>
      {s.audition ? (
        <>
          <div className="spacer" />
          <span className="jam-hint">Jam · Keys won’t write</span>
        </>
      ) : (
        <>
          {!phone && (
            <>
              <span className="write-pitch">
                {cell && playsNotes(s.song.tracks[track], cell)
                  ? cell.notes.map(noteName).join(' ')
                  : cell
                    ? 'One shot'
                    : 'Empty'}
              </span>
              <div className="spacer" />
              <span className="write-hint">
                {s.song.tracks[track].arp.on ? 'Play a chord, then tap Hold' : 'Play a key or chord to write'}
              </span>
              <div className="spacer" />
              <button className="write-action" onClick={() => writerAction('back')} title="Previous step (←)">
                <ArrowLeft /> Back
              </button>
            </>
          )}
          <button
            className="write-action"
            onClick={() => writerAction('skip')}
            title="Leave this step unchanged (→)"
          >
            Skip <ArrowRight />
          </button>
          <button
            className="write-action"
            disabled={!canHold}
            onClick={() => writerAction('hold')}
            title="Extend the previous note into this empty step"
          >
            <MoveHorizontal /> Hold
          </button>
          <button
            className="write-action write-delete"
            aria-label="Delete step"
            disabled={!cell}
            onClick={() => writerAction('delete')}
            title="Clear selected step (Delete)"
          >
            <Trash2 /> {!phone && 'Delete'}
          </button>
        </>
      )}
      {!touch && <HistoryButtons />}
    </header>
  )
}

function HistoryButtons() {
  return (
    <>
      <button
        className="icon"
        title="Undo (⌘Z)"
        aria-label="Undo"
        disabled={!canUndo()}
        onClick={() => undo()}
      >
        <Undo2 />
      </button>
      <button
        className="icon"
        title="Redo (⇧⌘Z)"
        aria-label="Redo"
        disabled={!canUndo(true)}
        onClick={() => undo(true)}
      >
        <Redo2 />
      </button>
    </>
  )
}

function GrooveMenu({ pattern, close }: { pattern: number; close: () => void }) {
  const track = selectedTrack()
  const song = s.song
  const name = song.tracks[track].name
  const cells = song.patterns[pattern][track]
  const melodic = playsNotes(song.tracks[track])
  const notes = cells.flatMap((cell) => (cell ? [cell.notes[0]] : []))
  const center = notes.length ? (Math.min(...notes) + Math.max(...notes)) / 2 : sampleRoot
  const roll = (row?: number) => edit(() => vary(song, pattern, s.part, s.octave, row))
  const clear = (row?: number) =>
    edit(() => {
      if (row === undefined) {
        song.patterns[pattern] = emptyPattern()
        if (song.punches) song.punches[pattern] = []
      } else song.patterns[pattern][row].fill(null)
    })
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    window.addEventListener('keydown', escape)
    return () => window.removeEventListener('keydown', escape)
  }, [close])
  return (
    <>
      <div className="shield" onClick={close} />
      <div className="popover groove" role="dialog" aria-label="Pattern tools" style={tint(colors[track])}>
        <div>
          <h3>Pattern {patterns[pattern]}</h3>
          <div className="spacer" />
          <button onClick={() => undo()}>
            <Undo2 /> Undo
          </button>
          <button title="Close" onClick={close}>
            <X />
          </button>
        </div>
        <MenuSelect
          label="Choose track"
          list={song.tracks.map((t) => t.name)}
          index={track}
          select={selectTrack}
        />
        <div className="variation-strip" aria-hidden="true">
          {cells.map((cell, i) => (
            <i key={i} className={pattern === activePattern() && i === s.step ? 'now' : ''}>
              {cell && (
                <b
                  style={{
                    height: melodic ? '34%' : pct(cell.velocity),
                    bottom: melodic ? pct(clamp(0.33 + (cell.notes[0] - center) / 32, 0, 0.66)) : 0,
                  }}
                />
              )}
            </i>
          ))}
        </div>
        <button onClick={() => roll(track)}>
          <Dice5 />
          Vary {name}
        </button>
        <button onClick={() => clear(track)}>
          <Trash2 />
          Clear {name}
        </button>
        <h3>All tracks</h3>
        <button onClick={() => roll()}>
          <Dice5 />
          New groove
        </button>
        {!!song.punches?.[pattern]?.length && (
          <button onClick={() => edit(() => (song.punches![pattern] = []))}>
            <Trash2 />
            Clear Punch FX · {patterns[pattern]}
          </button>
        )}
        <button onClick={() => clear()}>
          <Trash2 />
          Clear pattern {patterns[pattern]}
        </button>
      </div>
    </>
  )
}
export function Grid({ phone = false }: { phone?: boolean }) {
  const [stroke, setStroke] = useState<number | null>(null)
  const [scroll] = useState(() => new StepScroll())
  const song = s.song,
    pattern = s.writer && !s.audition ? s.writer.pattern : (stroke ?? gridPattern(s)),
    rows = song.patterns[pattern]
  const playhead = pattern === activePattern() ? s.step : -1
  const [mix, setMix] = useState(-1)
  const [clipboard, setCopy] = useState<{
    source: number
    rows: Pattern
    punches: PunchEvent[]
    song: Song
  } | null>(null)
  const punches = song.punches?.[pattern]
  const fxSteps = useMemo(() => {
    const names: string[] = []
    punches?.forEach((point, n) => {
      if (point.index < 0) return
      const end = punches[n + 1]?.at ?? 16
      for (let i = Math.floor(point.at); i < end; i++) names[i] ??= punchNames[point.index]
    })
    return names
  }, [punches])
  const copy = clipboard?.song === song ? clipboard : null
  const [groove, setGroove] = useState<number | null>(null)
  const [tools, showTools] = useState(false)
  const activeRow = selectedTrack()
  const target = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    // Keep the keyboard focus ring with the cursor after a chord advances it.
    if (document.activeElement?.classList.contains('step')) target.current?.focus({ preventScroll: true })
  }, [activeRow, s.writer?.column])
  const setStep = (t: number, i: number, on: boolean) => {
    if (playsNotes(song.tracks[t]) || on === !!rows[t][i]) return
    const cell = on ? makeStep() : null
    rows[t][i] = cell
    if (cell && !s.playing) preview(t, cell)
    changed()
  }
  const inspect = (t: number, i: number, x: number, y: number) => {
    if (s.writer) finishWriting()
    selectTrack(t)
    s.cell = { row: t, col: i, pattern, x, y }
    notify()
  }
  const activate = (button: HTMLButtonElement, t: number, i: number) => {
    const cell = rows[t][i]
    if (playsNotes(song.tracks[t])) {
      setCopy(null)
      showTools(false)
      button.focus({ preventScroll: true })
      beginWriting(t, pattern, i)
      if (cell && !s.playing) preview(t, cell, i)
      return
    }
    if (s.writer) finishWriting()
    // Follow the row where the stroke began, even when a finger crosses lanes.
    if (touch && !phone && t !== activeRow && !s.keys.size && !audio.visual.held[activeRow]?.length)
      selectTrack(t)
    mark()
    setStep(t, i, !cell)
    return !cell
  }
  const press = (e: PE<HTMLButtonElement>, t: number, i: number) => {
    // In touch Edit mode wait for the click, so the same tap can't also
    // activate Add step or another control in the newly opened editor.
    if (s.editSteps && e.button === 0) return
    e.preventDefault()
    if (e.button === 2 || e.ctrlKey || e.shiftKey) {
      inspect(t, i, e.clientX, e.clientY)
      return
    }
    if (e.button !== 0) return
    const paint = activate(e.currentTarget, t, i)
    if (paint === undefined) return
    // Keep both the visible rows and the paint target on the starting
    // pattern until release, even if Follow crosses a bar boundary.
    setStroke(pattern)
    drag(
      e,
      (_, __, event) => {
        if (s.song !== song) return
        const step = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('.step')
        if (step) setStep(Number(step.dataset.row), Number(step.dataset.column), paint)
      },
      () => setStroke(null),
    )
  }
  const selectPattern = (i: number) => {
    if (copy) {
      setCopy(null)
      if (i === copy.source) return
      edit(() => {
        song.patterns[i] = copy.rows
        if (song.punches) song.punches[i] = copy.punches
      })
      const label = 'Copied ' + patterns[copy.source] + ' → ' + patterns[i]
      toast(label + ' · Undo to restore', label)
      return
    }
    focusPattern(i)
  }
  return (
    <section className="panel sequencer">
      {s.writer ? (
        <WriteHeader phone={phone} />
      ) : (
        <header>
          {(!phone || !tools) && (
            <>
              {copy ? (
                <b className="copy-label">Copy {patterns[copy.source]} to</b>
              ) : touch ? (
                <button
                  className="edit-steps"
                  aria-pressed={s.editSteps}
                  onClick={() => {
                    s.editSteps = !s.editSteps
                    notify()
                  }}
                >
                  {s.editSteps ? (
                    'Done'
                  ) : (
                    <>
                      Edit<span className="steps-label">steps</span>
                    </>
                  )}
                </button>
              ) : (
                <h2>
                  <Blocks />
                  Sequencer
                </h2>
              )}
              <div
                className={'seg pattern ' + (copy ? 'copying' : '')}
                role="group"
                aria-label={copy ? 'Copy destination' : song.chain ? 'Edit a pattern' : 'Loop a pattern'}
              >
                {patterns.map((name, i) => (
                  <button
                    key={name}
                    title={
                      copy
                        ? 'Copy to pattern ' + name
                        : song.chain
                          ? 'Edit pattern ' + name + ' · Keep the chain on'
                          : 'Loop pattern ' + name
                    }
                    aria-pressed={copy ? undefined : i === pattern}
                    className={
                      (i === (copy?.source ?? pattern) ? 'active' : '') + (emptyBar(song, i) ? ' empty' : '')
                    }
                    onClick={() => selectPattern(i)}
                  >
                    {name}
                  </button>
                ))}
              </div>
              {!copy && <ChainControls grid={pattern} />}
              {!copy && !phone && <TipsButton topic="Chain" />}
              <button
                className={'icon copy-pattern ' + (copy ? 'active' : '')}
                aria-label={copy ? 'Cancel copy' : 'Copy pattern ' + patterns[pattern]}
                title={copy ? 'Cancel copy' : 'Copy current pattern to another slot'}
                onClick={() =>
                  setCopy(
                    copy
                      ? null
                      : {
                          source: pattern,
                          song,
                          rows: structuredClone(rows),
                          punches: structuredClone(punches ?? []),
                        },
                  )
                }
              >
                {copy ? (
                  <X />
                ) : (
                  <>
                    <Copy />
                    <span>Copy</span>
                  </>
                )}
              </button>
            </>
          )}
          {(!phone || tools) && (
            <>
              <div className="spacer" />
              <span className="grid-hint">
                Pick a step, then play a key · Paint drums · Right-click to edit
              </span>
              <div className="swing">
                <Slider value={song.swing} label="Swing" max={0.65} set={(n) => (song.swing = n)} reset={0} />
              </div>
              <div className="sep" />
              {(!touch || phone) && (
                <>
                  <HistoryButtons />
                  <div className="sep" />
                </>
              )}
              <button
                className="icon vary"
                title="Vary or clear track or pattern"
                onClick={() => {
                  setCopy(null)
                  setGroove(pattern)
                }}
              >
                <Dice5 /> Vary
              </button>
            </>
          )}
          {phone && (
            <button
              className={'icon ' + (tools ? 'active' : '')}
              aria-label="Pattern tools"
              aria-pressed={tools}
              onClick={() => {
                setCopy(null)
                showTools(!tools)
              }}
            >
              {tools ? <X /> : <SlidersHorizontal />}
            </button>
          )}
        </header>
      )}
      {groove !== null && <GrooveMenu pattern={groove} close={() => setGroove(null)} />}
      {phone && (
        <div className="lane-picker" aria-label="Choose track">
          {song.tracks.map((track, t) => {
            const Icon = track.chromatic ? Piano : icons[t]
            return (
              <button
                key={t}
                style={tint(colors[t])}
                aria-label={'Sequence ' + track.name}
                aria-pressed={activeRow === t}
                className={(s.mask & (1 << t) ? 'lit ' : '') + (hasEffects(track.rack) ? 'has-fx' : '')}
                onClick={() => {
                  setMix(-1)
                  selectTrack(t)
                }}
              >
                <Icon />
                <span>{track.name}</span>
              </button>
            )
          })}
        </div>
      )}
      <div className="sequence">
        <div className="grid-row numbers">
          <div className="track-head">TRACKS</div>
          {rows[0].map((_, i) => (
            <span
              key={i}
              className={(playhead === i ? 'now ' : '') + (i % 4 === 0 ? 'beat' : '')}
              data-punch={fxSteps[i]}
              title={fxSteps[i] && 'Punch FX · ' + fxSteps[i]}
            >
              {i + 1}
            </span>
          ))}
        </div>
        {rows.map((row, t) => {
          if (phone && t !== activeRow) return null
          const track = song.tracks[t],
            melodic = t < synthCount,
            Icon = track.chromatic ? Piano : icons[t],
            lit = (s.hit === t && !melodic) || Boolean(s.mask & (1 << t))
          return (
            <div key={t} className={'grid-row ' + (audible(song, t) ? '' : 'quiet')} style={tint(colors[t])}>
              <div
                className="track"
                onDrop={(e) => {
                  if (!melodic && e.dataTransfer.files.length) {
                    e.stopPropagation()
                    e.preventDefault()
                    clipDrop(e.dataTransfer.files[0], t)
                  }
                }}
              >
                <button
                  className={'track-icon ' + (lit ? 'lit' : '')}
                  title={'Audition ' + track.name}
                  onClick={() => {
                    selectTrack(t)
                    if (melodic) preview(t, makeStep(lastNote[t]))
                    else hit(t)
                  }}
                >
                  <Icon />
                  <span className="lamp">
                    <Icon />
                  </span>
                </button>
                <button
                  className={
                    'track-name ' +
                    (t === activeRow ? 'selected ' : '') +
                    (hasEffects(track.rack) ? 'has-fx' : '')
                  }
                  aria-pressed={t === activeRow}
                  title={melodic ? 'Play and edit ' + track.name : 'Open ' + track.name + ' in sampler'}
                  onClick={() => {
                    if (touch && !s.writer) s.page = 'Sound'
                    selectTrack(t)
                  }}
                >
                  {track.name}
                </button>
                <button
                  className={'ms ' + (track.mute ? 'muted-track' : '')}
                  title={'Mute ' + track.name}
                  aria-pressed={track.mute}
                  onClick={() => edit(() => (track.mute = !track.mute), !isDemo())}
                >
                  M
                </button>
                <button
                  className={'ms ' + (track.solo ? 'solo' : '')}
                  title={'Solo ' + track.name}
                  aria-pressed={track.solo}
                  onClick={() => edit(() => (track.solo = !track.solo), !isDemo())}
                >
                  S
                </button>
                <button className="mix" title="Volume and pan" onClick={() => setMix(mix === t ? -1 : t)}>
                  <Ellipsis />
                </button>
                {mix === t && (
                  <>
                    <div className="shield" onClick={() => setMix(-1)} />
                    <div className="popover mix-edit">
                      <Slider
                        label="Track volume"
                        caption="Volume"
                        value={track.volume}
                        set={(n) => (track.volume = n)}
                        reset={t < synthCount ? 0.78 : 0.76}
                      />
                      <Slider
                        label="Track pan"
                        caption="Pan"
                        pan
                        unit="%"
                        format={(n) =>
                          !n ? 'C' : Number((Math.abs(n) * 100).toFixed(1)) + (n < 0 ? 'L' : 'R')
                        }
                        min={-1}
                        value={track.pan}
                        set={(n) => (track.pan = n)}
                        reset={0}
                      />
                    </div>
                  </>
                )}
              </div>
              {row.map((cell, i) => {
                const tail = cell ? 0 : tailLength(t, row, i)
                const pitched = playsNotes(track, cell ?? undefined)
                const writing = !s.audition && s.writer?.column === i && activeRow === t
                return (
                  <button
                    key={i}
                    ref={writing ? target : undefined}
                    className={
                      'step ' +
                      (Math.floor(i / 4) % 2 ? 'alt ' : '') +
                      (cell ? 'filled ' : '') +
                      (playhead === i ? 'now ' : '') +
                      (writing ? 'write-cursor' : '')
                    }
                    aria-label={track.name + ' step ' + (i + 1)}
                    data-row={t}
                    data-column={i}
                    data-aftertouch={(pitched && cell?.aftertouch?.some(Boolean)) || undefined}
                    aria-pressed={!!cell}
                    aria-current={writing ? 'step' : undefined}
                    title={
                      (cell && pitched
                        ? cell.notes.map(noteName).join(' ') +
                          ' · ' +
                          Number(cell.gate.toFixed(2)) +
                          ' steps · ' +
                          signed(cell.bend) +
                          ' st · '
                        : '') +
                      (pitched && cell?.aftertouch?.some(Boolean) ? 'Aftertouch · ' : '') +
                      (playsNotes(track)
                        ? 'Select a step, then play a key or chord · Right-click to edit'
                        : 'Click or paint · Right-click to edit · Scroll for velocity')
                    }
                    onPointerDown={(e) => press(e, t, i)}
                    onClick={(e) => {
                      if (s.editSteps) inspect(t, i, e.clientX, e.clientY)
                      else if (!e.detail) activate(e.currentTarget, t, i)
                    }}
                    onWheel={(e) => {
                      if (!scroll.accepts(e.currentTarget, pattern, performance.now()) || !cell) return
                      wheelEdit(cell, e, (delta) => {
                        if (!pitched || e.shiftKey) {
                          const velocity = clamp(cell.velocity + delta * 0.05, 0.05, 1)
                          if (velocity === cell.velocity) return
                          return () => {
                            cell.velocity = velocity
                            if (!s.playing) preview(t, cell)
                          }
                        }
                        const notes = cell.notes.map((n) => clamp(n + delta, 12, 108))
                        if (notes.every((n, i) => n === cell.notes[i])) return
                        return () => {
                          cell.notes = notes
                          if (melodic) lastNote[t] = notes[0]
                          if (!s.playing) preview(t, cell)
                        }
                      })
                    }}
                  >
                    {phone && (
                      <span className="step-number" data-punch={fxSteps[i]}>
                        {i + 1}
                      </span>
                    )}
                    {writing && (!cell || !pitched) && <Piano className="write-target" />}
                    {!cell && tail > 0 && <span className="tail" style={{ width: pct(tail) }} />}
                    {cell && (
                      <>
                        {pitched && (
                          <>
                            <span className="note-text">
                              {noteName(cell.notes[0])}
                              {cell.notes.length > 1 ? '+' : ''}
                              {cell.bend !== 0 && <em>{cell.bend > 0 ? '↗' : '↘'}</em>}
                            </span>
                            {!phone && !s.editSteps && !s.writer && (
                              <NoteEdge cell={cell} row={t} hold={(active) => setStroke(active ? pattern : null)} />
                            )}
                          </>
                        )}
                        <i
                          style={{ width: pct((pitched ? Math.min(1, cell.gate) : cell.velocity) * 0.78) }}
                        />
                        {cell.repeats > 1 && <small>×{cell.repeats}</small>}
                      </>
                    )}
                  </button>
                )
              })}
            </div>
          )
        })}
      </div>
    </section>
  )
}
