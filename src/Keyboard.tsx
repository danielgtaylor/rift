import { tilt } from './motion.ts'
import { createPortal } from 'react-dom'
import { axes, punchValues } from './punch.ts'
import { useRef, useEffect, useState, type ReactNode, type PointerEvent } from 'react'
import { Minus, Plus, Zap, ChevronDown, AudioLines, Activity, Grid2X2, Piano } from 'lucide-react'
import { audio } from './audio.ts'
import { touch } from './layout.ts'
import {
  state as s,
  changeOctave,
  noteOn,
  noteOff,
  punch,
  notify,
  selectedTrack,
  selectTrack,
  firstKey,
  keyOctave,
  toggleAudition,
} from './store.ts'
import {
  patterns,
  noteName,
  pianoKeys,
  punchNames,
  clamp,
  colors,
  sampleRoot,
  synthCount,
  playsNotes,
} from './model.ts'
import { tint, drag } from './controls.tsx'

const icons = [
  'M1 23V6h4v17h4V6h4v17h4V6h4v17h4V6h4v17h4V6h4v17',
  'M18 5 4 14l14 9z M34 5 20 14l14 9z',
  'M1 20h5V10h5V5h5v6h5v8h5v4h5v-7h6',
  'M1 7h9c14 0 9 16 23 16h4 M30 3v8 M35 3v8',
]
function Wheel({ bend = false }: { bend?: boolean }) {
  const type = bend ? 'bend' : 'mod',
    val = s[type]
  const set = (n: number) => {
    s[type] = n
    audio.send(type, { value: n })
    notify()
  }
  return (
    <div className="wheel-wrap">
      <div
        className="wheel"
        title={bend ? 'Pitch bend ±2 semitones' : 'Modulate cutoff and wavetable position'}
        onDoubleClick={() => set(0)}
        onPointerDown={(e) => {
          const h = e.currentTarget.clientHeight
          drag(
            e,
            (_, y) => set(clamp(val - (y / h) * (bend ? 2 : 1), bend ? -1 : 0, 1)),
            () => {
              if (bend) set(0)
            },
          )
        }}
      >
        <i style={{ top: (bend ? 0.5 - val * 0.38 : 0.88 - val * 0.76) * 100 + '%' }} />
      </div>
      <span>{bend ? 'Pitch' : 'Mod'}</span>
    </div>
  )
}

export function InstrumentPicker() {
  const track = selectedTrack()
  const Icon = s.sampleSelected
    ? s.song.tracks[track].chromatic
      ? Piano
      : Grid2X2
    : s.part
      ? Activity
      : AudioLines
  const name = s.song.tracks[track].name
  return (
    <div className="select part-picker" style={tint(colors[track])} title={name + ' · Switch instrument'}>
      <Icon />
      <span>{name}</span>
      <ChevronDown />
      <select aria-label="Keyboard instrument" value={track} onChange={(e) => selectTrack(+e.target.value)}>
        <optgroup label="Synths">
          <option value={0}>Lead</option>
          <option value={1}>Bass</option>
        </optgroup>
        <optgroup label="Samples">
          {s.song.tracks.slice(synthCount).map((t, i) => (
            <option key={i} value={i + synthCount}>
              {i + 1} · {t.name}
            </option>
          ))}
        </optgroup>
      </select>
    </div>
  )
}

export function OctaveControls() {
  if (!playsNotes(s.song.tracks[selectedTrack()])) return <b className="one-shot">One shot</b>
  return (
    <>
      <button aria-label="Octave down" onClick={() => changeOctave(-1)} title="Octave down [">
        <Minus />
      </button>
      <b>Oct {keyOctave()}</b>
      <button aria-label="Octave up" onClick={() => changeOctave(1)} title="Octave up ]">
        <Plus />
      </button>
    </>
  )
}

export function WriteMode() {
  if (!s.writer) return null
  const { pattern, column } = s.writer
  const position = patterns[pattern] + String(column + 1).padStart(2, '0')
  return (
    <div className="write-mode" role="group" aria-label="Keyboard mode" style={tint(colors[selectedTrack()])}>
      <button
        aria-pressed={!s.audition}
        title={'Write to ' + s.song.tracks[selectedTrack()].name + ' ' + position}
        onClick={() => s.audition && toggleAudition()}
      >
        Write <span>{position}</span>
      </button>
      <button
        aria-pressed={s.audition}
        title="Play without writing steps"
        onClick={() => !s.audition && toggleAudition()}
      >
        Jam
      </button>
    </div>
  )
}

export function Keyboard({ octaves = touch ? 2 : 3, controls }: { octaves?: number; controls?: ReactNode }) {
  const offset = firstKey(octaves),
    track = selectedTrack(),
    active = [...s.keys.values()].filter((key) => key.track === track)
  const step = !s.audition && s.writer && s.song.patterns[s.writer.pattern][track][s.writer.column]
  const instrument = s.song.tracks[track]
  const pitched = playsNotes(instrument)
  const pitches = step && playsNotes(instrument, step) ? step.notes : []
  const piano = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let frame = 0,
      previous: typeof audio.visual | undefined
    let lastX = NaN,
      lastY = NaN
    function tick() {
      frame = requestAnimationFrame(tick)
      if (!piano.current) return
      if (tilt.status === 'on') {
        const x = pitched && tilt.range ? tilt.x : 0,
          y = tilt.velocity ? tilt.y : 0
        if (x !== lastX) piano.current.style.setProperty('--tilt-pos', 50 - x * 44 + '%')
        if (y !== lastY) piano.current.style.setProperty('--tilt-width', 32 + y * 20 + 'px')
        lastX = x
        lastY = y
      }
      if (previous === audio.visual) return
      previous = audio.visual
      const voices = audio.visual.parts[track]?.voices
      const keys = piano.current.children
      for (let i = 0; i < keys.length; i++) {
        const sounding = voices
          ? voices.some((v) => v.stage < 3 && v.note === i + offset)
          : audio.visual.heads.some((h) => h.track === track && h.note === i + offset)
        keys[i].classList.toggle('sounding', sounding)
      }
    }
    tick()
    return () => cancelAnimationFrame(frame)
  }, [offset, track, octaves, pitched])
  let white = 0
  const whiteCount = octaves * 7 + 1
  const keys = Array.from({ length: octaves * 12 + 1 }, (_, i) => {
    const n = i + offset,
      black = [1, 3, 6, 8, 10].includes(n % 12),
      root = instrument.chromatic && n === sampleRoot
    const pos = white - (black ? 0.305 : 0)
    if (!black) white++
    const play = (id: number, y: number, height: number) =>
      noteOn(n, 'pointer' + id, clamp(0.59 + (0.48 * y) / height, 0.5, 1))
    return (
      <button
        key={n}
        title={pitched ? noteName(n) + (root ? ' · Matches the pad' : '') : instrument.name + ' · One shot'}
        data-note={n}
        data-written={pitches.includes(n) || undefined}
        aria-label={pitched ? noteName(n) : 'Trigger ' + instrument.name}
        className={
          'key ' +
          (black ? 'black ' : 'white ') +
          (root ? 'root-key ' : '') +
          (active.some((k) => k.note === n) ? 'down' : '')
        }
        style={{ left: (pos / whiteCount) * 100 + '%', width: ((black ? 0.61 : 1) / whiteCount) * 100 + '%' }}
        onPointerDown={(e) => {
          if (e.button !== 0) return
          e.preventDefault()
          play(e.pointerId, e.nativeEvent.offsetY, e.currentTarget.clientHeight)
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
          const id = 'pointer' + e.pointerId
          const key = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('.key')
          if (!key) {
            if (!s.writer || s.audition) noteOff(id)
            return
          }
          const next = Number(key.dataset.note)
          if (s.keys.get(id)?.note !== next) {
            const bounds = key.getBoundingClientRect()
            noteOn(next, id, clamp(0.59 + (0.48 * (e.clientY - bounds.top)) / bounds.height, 0.5, 1))
          }
        }}
        onLostPointerCapture={(e) => noteOff('pointer' + e.pointerId)}
        onPointerUp={(e) => noteOff('pointer' + e.pointerId)}
        onPointerCancel={(e) => noteOff('pointer' + e.pointerId)}
      >
        {pitched && n % 12 === 0 && <small>{noteName(n)}</small>}
        <span>{pianoKeys[i]?.toUpperCase()}</span>
      </button>
    )
  })
  return (
    <div className="performance">
      {controls}
      <section className="panel keyboard" style={tint(colors[track])}>
        {!controls && (
          <div className="octave">
            <InstrumentPicker />
            <WriteMode />
            <div>
              <OctaveControls />
            </div>
          </div>
        )}
        {pitched && <Wheel bend />}
        {!s.sampleSelected && <Wheel />}
        <div className="keys" ref={piano}>
          {keys}
        </div>
      </section>
      <section className="panel punches">
        <h2>
          <Zap />
          Punch FX
          <span className="spacer" />
          <small>Hold + drag ↔ ↕</small>
        </h2>
        <div className="pads">
          {punchNames.map((name, i) => (
            <PunchPad key={name} i={i} />
          ))}
        </div>
      </section>
    </div>
  )
}

function PunchPad({ i }: { i: number }) {
  const [horizontal, vertical] = axes[i]
  const color = tint(['#4de8ce', '#91a6ff', '#f78ac8', '#ffab75'][i])
  const held = s.punch === i
  const drag = useRef<{ id: number; x: number; y: number } | null>(null)
  const [point, move] = useState({ x: 0, y: 0, left: 0, top: 0 })
  const [xLabel, yLabel] = punchValues(i, point.x, point.y)
  const end = (e: PointerEvent<HTMLButtonElement>) => {
    if (drag.current?.id !== e.pointerId) return
    drag.current = null
    if (s.punch === i) punch(-1)
  }
  useEffect(
    () => () => {
      if (drag.current && s.punch === i) punch(-1)
    },
    [i],
  )
  return (
    <>
      <button
        title={'Hold ' + (i + 1) + ' · ' + punchNames[i] + ' · ↔ ' + horizontal + ' · ↕ ' + vertical}
        style={color}
        aria-pressed={held}
        className={held ? 'held' : ''}
        onPointerDown={(e) => {
          if (e.button !== 0 || drag.current) return
          e.preventDefault()
          const rect = e.currentTarget.getBoundingClientRect()
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
          move({
            x: 0,
            y: 0,
            left: clamp(rect.left + rect.width / 2, 113, innerWidth - 113),
            top: Math.max(66, rect.top - 10),
          })
          e.currentTarget.setPointerCapture(e.pointerId)
          punch(i)
        }}
        onPointerMove={(e) => {
          const start = drag.current
          if (!start || start.id !== e.pointerId || s.punch !== i) return
          // Keep the full range reachable on pads next to a screen edge.
          const axis = (d: number, space: number) => clamp(d / clamp(space - 8, 16, touch ? 68 : 96), -1, 1)
          const x = axis(e.clientX - start.x, e.clientX < start.x ? start.x : innerWidth - start.x)
          const y = axis(start.y - e.clientY, e.clientY < start.y ? start.y : innerHeight - start.y)
          move((prev) => ({ ...prev, x, y }))
          audio.send('punchMove', { index: i, x, y })
        }}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
      >
        <svg
          viewBox="0 0 38 28"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.1"
          strokeLinejoin="round"
          strokeLinecap="round"
        >
          <path d={icons[i]} />
        </svg>
        {punchNames[i]}
      </button>
      {held &&
        drag.current &&
        createPortal(
          <div className="punch-meter" style={{ ...color, left: point.left, top: point.top }}>
            <div className="xy-field">
              <i style={{ left: 50 + point.x * 46 + '%', top: 50 - point.y * 46 + '%' }} />
            </div>
            <div>
              <span>
                ↔ {horizontal} <b>{xLabel}</b>
              </span>
              <span>
                ↕ {vertical} <b>{yLabel}</b>
              </span>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
