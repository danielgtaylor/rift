import { useEffect, useState, useRef, type PointerEvent as PE } from 'react'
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
  Link2,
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
  changed,
  edit,
  hit,
  selectTrack,
  selectedTrack,
  activePattern,
  beginWriting,
  finishWriting,
  writerAction,
  undo,
  toast,
} from './store.ts'
import { audio } from './audio.ts'
import { touch } from './layout.ts'
import { holdSource } from './step-entry.ts'
import {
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
  pct,
  clamp,
  audible,
  type Step,
} from './model.ts'
import { tint, drag, Slider, MenuSelect } from './controls.tsx'
import { clipDrop } from './Panels.tsx'

function preview(row: number, step: Step, column = s.cell?.col ?? 0) {
  if (!playsNotes(s.song.tracks[row], step)) audio.send('hit', { track: row, velocity: step.velocity })
  else
    step.notes.forEach((note) =>
      audio.send('note', {
        note,
        id: 'preview',
        velocity: step.velocity,
        duration: gateSeconds(s.song, column, step.gate) / step.repeats,
        part: row,
        bend: step.bend,
        bendStart: step.bendStart,
      }),
    )
}
export function StepEditor() {
  const { row, col, x, y } = s.cell!,
    steps = s.song.patterns[s.song.pattern][row],
    step = steps[col]!
  const [pitch, setPitch] = useState(0)
  if (!step) return null
  const melodic = playsNotes(s.song.tracks[row], step)
  const index = Math.min(pitch, step.notes.length - 1)
  const change = (delta: number) =>
    edit(() => {
      step.notes[index] = clamp(step.notes[index] + delta, 12, 108)
      preview(row, step)
    })
  return (
    <div
      className="popover step-edit"
      style={{
        ...tint(colors[row]),
        left: clamp(x - 127, 12, window.innerWidth - 282),
        top: clamp(y - 150, 12, window.innerHeight - (melodic ? 500 : 272)),
      }}
    >
      <div>
        <h3>
          {s.song.tracks[row].name} · Step {col + 1}
        </h3>
        <div className="spacer" />
        <button
          title="Clear step"
          onClick={() => {
            s.cell = null
            edit(() => (steps[col] = null))
          }}
        >
          <Trash2 />
        </button>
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
                  edit(() => {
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
              <button title="Remove note" onClick={() => edit(() => step.notes.splice(index, 1))}>
                <X />
              </button>
            )}
          </div>
        </>
      )}
      <label>
        Velocity
        <Slider label="Velocity" min={0.05} value={step.velocity} set={(n) => (step.velocity = n)} reset={0.85} />
        <b>{pct(step.velocity)}</b>
      </label>
      {melodic && (
        <>
          <label>
            Length
            <Slider
              label="Length"
              value={step.gate}
              min={0.0625}
              max={16}
              step={0.0625}
              set={(n) => (step.gate = n)}
              reset={1}
            />
            <b>{Number(step.gate.toFixed(2))}×</b>
          </label>
          <div className="durations">
            {[0.25, 0.5, 1, 2, 4, 8, 16].map((n, i) => (
              <button
                key={n}
                className={step.gate === n ? 'active' : ''}
                title={n + ' steps'}
                onClick={() => edit(() => (step.gate = n))}
              >
                {['¼', '½', '1', '2', '4', '8', '16'][i]}
              </button>
            ))}
          </div>
          <label>
            Bend
            <Slider
              label="Bend"
              value={step.bend}
              min={-24}
              max={24}
              step={1}
              reset={0}
              set={(n) => (step.bend = n)}
            />
            <b>{signed(step.bend)} st</b>
          </label>
          {step.bend !== 0 && (
            <label>
              Start bend
              <Slider
                label="Start bend"
                value={step.bendStart}
                max={0.95}
                step={0.05}
                reset={0.5}
                set={(n) => (step.bendStart = n)}
              />
              <b>{pct(step.bendStart)}</b>
            </label>
          )}
        </>
      )}
      <label>
        Chance
        <Slider label="Chance" value={step.chance} set={(n) => (step.chance = n)} reset={1} />
        <b>{pct(step.chance)}</b>
      </label>
      <label>
        Repeat
        <MenuSelect
          label="Repeats"
          list={['1 hit', '2 hits', '3 hits', '4 hits']}
          index={step.repeats - 1}
          select={(i) => edit(() => (step.repeats = i + 1))}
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
function NoteEdge({ cell, row }: { cell: Step; row: number }) {
  const [hint, setHint] = useState('')
  return (
    <span
      className="note-edge"
      title="Drag horizontally for length · Vertically for bend · Double-click to reset"
      onPointerDown={(e) => {
        if (e.button !== 0 || e.ctrlKey || e.shiftKey) return
        e.stopPropagation()
        const { gate, bend } = cell
        const strip = e.currentTarget.closest('.grid-row')!
        const pitch =
          (strip.querySelector('.step:last-child')!.getBoundingClientRect().right -
            strip.querySelector('.step')!.getBoundingClientRect().left) /
          16
        mark()
        drag(
          e,
          (dx, dy, ev) => {
            cell.gate =
              Math.abs(dx) <= 3
                ? gate
                : clamp(
                    Math.round((gate + dx / pitch) * (ev.shiftKey ? 16 : 4)) / (ev.shiftKey ? 16 : 4),
                    0.0625,
                    16,
                  )
            cell.bend = Math.abs(dy) <= 3 ? bend : clamp(bend - Math.round(dy / 6), -24, 24)
            setHint(Number(cell.gate.toFixed(2)) + ' steps · ' + signed(cell.bend) + ' st')
            changed()
          },
          () => {
            setHint('')
            if (!s.playing) preview(row, cell)
          },
        )
      }}
      onDoubleClick={() =>
        edit(() => {
          cell.gate = 1
          cell.bend = 0
        })
      }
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
          <span className="write-hint">Choose a step, then play a key or chord</span>
          <div className="spacer" />
          <button className="write-action" onClick={() => writerAction('back')} title="Previous step (←)">
            <ArrowLeft /> Back
          </button>
        </>
      )}
      <button className="write-action" onClick={() => writerAction('skip')} title="Leave this step unchanged (→)">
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
      <button className="icon" title="Undo (⌘Z)" onClick={() => undo()}>
        <Undo2 />
      </button>
      {!phone && (
        <button className="icon" title="Redo (⇧⌘Z)" onClick={() => undo(true)}>
          <Redo2 />
        </button>
      )}
    </header>
  )
}

export function Grid({ phone = false }: { phone?: boolean }) {
  const song = s.song,
    pattern = s.writer?.pattern ?? activePattern(),
    rows = song.patterns[pattern]
  const playhead = pattern === activePattern() ? s.step : -1
  // Leaving Steps on touch devices should always restore the performance keyboard.
  useEffect(
    () => () => {
      if (s.writer) finishWriting()
    },
    [],
  )
  const [mix, setMix] = useState(-1)
  const [copy, setCopy] = useState(false)
  const [tools, showTools] = useState(false)
  const activeRow = selectedTrack()
  const target = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    // Keep the keyboard focus ring with the cursor after a chord advances it.
    if (document.activeElement?.classList.contains('step')) target.current?.focus({ preventScroll: true })
  }, [activeRow, s.writer?.column])
  const painting = useRef<boolean | null>(null)
  const setStep = (t: number, i: number, on: boolean) => {
    if (playsNotes(song.tracks[t]) || on === !!rows[t][i]) return
    const cell = on ? makeStep() : null
    rows[t][i] = cell
    if (cell && !s.playing) preview(t, cell)
    changed()
  }
  const press = (e: PE<HTMLButtonElement>, t: number, i: number) => {
    e.preventDefault()
    if (e.button === 2 || e.ctrlKey || e.shiftKey || s.editSteps) {
      if (s.writer) finishWriting()
      selectTrack(t)
      if (!rows[t][i]) edit(() => (rows[t][i] = makeStep(lastNote[t] ?? sampleRoot)))
      s.song.pattern = pattern
      s.cell = { row: t, col: i, x: e.clientX, y: e.clientY }
      notify()
      return
    }
    if (e.button !== 0) return
    const cell = rows[t][i]
    if (playsNotes(song.tracks[t])) {
      setCopy(false)
      showTools(false)
      e.currentTarget.focus({ preventScroll: true })
      beginWriting(t, pattern, i)
      if (cell && !s.playing) preview(t, cell, i)
      return
    }
    if (s.writer) finishWriting()
    mark()
    setStep(t, i, !cell)
    if (e.pointerType !== 'mouse') {
      drag(e, (_, __, event) => {
        const step = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('.step')
        if (step) setStep(Number(step.dataset.row), Number(step.dataset.column), !cell)
      })
      return
    }
    painting.current = !cell
    const end = () => {
      painting.current = null
    }
    window.addEventListener('pointerup', end, { once: true })
  }
  const selectPattern = (i: number) => {
    if (copy) {
      edit(() => (song.patterns[i] = structuredClone(rows)))
      setCopy(false)
      toast('Copied to pattern ' + patterns[i])
    }
    song.pattern = i
    song.chain = false
    s.pattern = i
    changed()
  }
  const randomize = () =>
    edit(() => {
      const scale = [0, 3, 5, 7, 10, 12, 15],
        root = clamp((s.octave + (s.part === 1 ? 2 : 1)) * 12, 36, 84)
      for (let i = 0; i < 16; i++) {
        rows[0][i] =
          !i || Math.random() < 0.42
            ? makeStep(root + scale[Math.floor(Math.random() * scale.length)], 0.6 + Math.random() * 0.36)
            : null
        if (i % 4 === 0 || Math.random() < 0.14) {
          const n = makeStep(root - 24 + scale[Math.floor(Math.random() * 4)], 0.88)
          n.gate = i % 4 === 0 ? 2.6 : 0.6
          rows[1][i] = n
        } else rows[1][i] = null
        for (let t = synthCount; t < rows.length; t++) {
          const odds = [
            0,
            0,
            i % 4 === 0 ? 0.94 : 0.09,
            i % 8 === 4 ? 0.94 : 0.06,
            i % 2 === 0 ? 0.88 : 0.22,
            i % 8 === 4 ? 0.67 : 0.08,
            0.2,
          ]
          rows[t][i] =
            Math.random() < odds[t] ? makeStep(sampleRoot, i % 4 ? 0.48 + Math.random() * 0.37 : 0.97) : null
        }
      }
    })
  return (
    <section className="panel sequencer">
      {s.writer ? (
        <WriteHeader phone={phone} />
      ) : (
        <header>
          {(!phone || !tools) && (
            <>
              {touch ? (
                <button
                  className="edit-steps"
                  aria-pressed={s.editSteps}
                  onClick={() => {
                    s.editSteps = !s.editSteps
                    notify()
                  }}
                >
                  Edit<span className="steps-label">steps</span>
                </button>
              ) : (
                <h2>
                  <Blocks />
                  Sequencer
                </h2>
              )}
              <div className={'seg pattern ' + (copy ? 'copying' : '')}>
                {patterns.map((name, i) => (
                  <button
                    key={name}
                    title={(copy ? 'Copy to ' : 'Play ') + 'pattern ' + name}
                    className={i === pattern ? 'active' : ''}
                    onClick={() => selectPattern(i)}
                  >
                    {name}
                  </button>
                ))}
              </div>
              <button
                className={'icon ' + (song.chain ? 'active' : '')}
                title="Chain patterns A → B → C → D"
                onClick={() =>
                  edit(() => {
                    song.pattern = pattern
                    song.chain = !song.chain
                  })
                }
              >
                <Link2 />
              </button>
              <button
                className={'icon ' + (copy ? 'active' : '')}
                title="Copy current pattern to another slot"
                onClick={() => {
                  setCopy(!copy)
                  if (!copy) toast('Choose a destination pattern')
                }}
              >
                <Copy />
              </button>
            </>
          )}
          {(!phone || tools) && (
            <>
              <div className="spacer" />
              <span className="grid-hint">Pick a step, then play a key · Paint one-shots</span>
              <div className="swing">
                Swing
                <Slider value={song.swing} label="Swing" max={0.65} set={(n) => (song.swing = n)} reset={0} />
                <b>{pct(song.swing)}</b>
              </div>
              <div className="sep" />
              <button className="icon" title="Undo (⌘Z)" onClick={() => undo()}>
                <Undo2 />
              </button>
              <button className="icon" title="Redo (⇧⌘Z)" onClick={() => undo(true)}>
                <Redo2 />
              </button>
              <div className="sep" />
              <button className="icon" title="Generate a new groove" onClick={randomize}>
                <Dice5 />
              </button>
              <button
                className="icon"
                title="Clear pattern"
                onClick={() => edit(() => (song.patterns[pattern] = emptyPattern()))}
              >
                <Trash2 />
              </button>
            </>
          )}
          {phone && (
            <button
              className={'icon ' + (tools ? 'active' : '')}
              aria-label="Pattern tools"
              aria-pressed={tools}
              onClick={() => showTools(!tools)}
            >
              {tools ? <X /> : <SlidersHorizontal />}
            </button>
          )}
        </header>
      )}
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
                className={s.mask & (1 << t) ? 'lit' : ''}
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
            <span key={i} className={(playhead === i ? 'now ' : '') + (i % 4 === 0 ? 'beat' : '')}>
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
                </button>
                <button
                  className={'track-name ' + (t === activeRow ? 'selected' : '')}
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
                  onClick={() => edit(() => (track.mute = !track.mute))}
                >
                  M
                </button>
                <button
                  className={'ms ' + (track.solo ? 'solo' : '')}
                  title={'Solo ' + track.name}
                  onClick={() => edit(() => (track.solo = !track.solo))}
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
                      <label>
                        Volume
                        <Slider
                          label="Track volume"
                          value={track.volume}
                          set={(n) => (track.volume = n)}
                          reset={t < synthCount ? 0.78 : 0.76}
                        />
                        <b>{pct(track.volume)}</b>
                      </label>
                      <label>
                        Pan
                        <Slider
                          label="Track pan"
                          min={-1}
                          value={track.pan}
                          set={(n) => (track.pan = n)}
                          reset={0}
                        />
                        <b>
                          {!track.pan ? 'C' : Math.round(Math.abs(track.pan) * 100) + (track.pan < 0 ? 'L' : 'R')}
                        </b>
                      </label>
                    </div>
                  </>
                )}
              </div>
              {row.map((cell, i) => {
                const tail = cell ? 0 : tailLength(t, row, i)
                const pitched = playsNotes(track, cell ?? undefined)
                const writing = s.writer?.column === i && activeRow === t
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
                      (playsNotes(track)
                        ? 'Select a step, then play a key or chord · Right-click to edit'
                        : 'Click or paint · Right-click to edit · Scroll for velocity')
                    }
                    onPointerDown={(e) => press(e, t, i)}
                    onPointerEnter={(e) => {
                      if (e.buttons === 1 && painting.current !== null) setStep(t, i, painting.current)
                    }}
                    onWheel={(e) => {
                      if (!cell) return
                      edit(() => {
                        const delta = Math.sign(-e.deltaY)
                        if (!pitched || e.shiftKey) cell.velocity = clamp(cell.velocity + delta * 0.05, 0.05, 1)
                        else {
                          cell.notes = cell.notes.map((n) => clamp(n + delta, 12, 108))
                          if (melodic) lastNote[t] = cell.notes[0]
                        }
                        if (!s.playing) preview(t, cell)
                      })
                    }}
                  >
                    {phone && <span className="step-number">{i + 1}</span>}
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
                            {!phone && !s.editSteps && !s.writer && <NoteEdge cell={cell} row={t} />}
                          </>
                        )}
                        <i style={{ width: pct((pitched ? Math.min(1, cell.gate) : cell.velocity) * 0.78) }} />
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
