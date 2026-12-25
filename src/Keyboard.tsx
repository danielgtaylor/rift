import { currentPressure, followPressure, keyPoint } from './pressure.ts'
import { tilt } from './motion.ts'
import { ArpControls } from './Arp.tsx'
import { PunchPads } from './PunchPads.tsx'
import { SamplePads } from './Panels.tsx'
import { TapButton } from './TapButton.tsx'
import { useRef, useEffect, type ReactNode } from 'react'
import { Minus, Plus, ChevronDown, AudioLines, Activity, Grid2X2, Piano } from 'lucide-react'
import { audio } from './audio.ts'
import { touch } from './layout.ts'
import {
  state as s,
  changeOctave,
  keyPressure,
  noteOn,
  noteOff,
  notify,
  selectedTrack,
  selectTrack,
  firstKey,
  keyOctave,
  toggleAudition,
} from './store.ts'
import { patterns, noteName, pianoKeys, clamp, colors, sampleRoot, synthCount, playsNotes } from './model.ts'
import { tint, drag } from './controls.tsx'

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
      <TapButton aria-label="Octave down" onTap={() => changeOctave(-1)} title="Octave down [">
        <Minus />
      </TapButton>
      <b>
        <span>Oct </span>
        {keyOctave()}
      </b>
      <TapButton aria-label="Octave up" onTap={() => changeOctave(1)} title="Octave up ]">
        <Plus />
      </TapButton>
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
  const refresh = useRef(() => {})
  useEffect(() => {
    if (!piano.current) return
    let frame = 0,
      previous: typeof audio.visual | undefined
    const pressures = new Map<number, number>()
    let first = true
    let lastX = NaN,
      lastY = NaN
    function tick() {
      frame = 0
      if (!piano.current) return
      // Fingers and tilt move between reports from the engine.
      if (s.keys.size || tilt.status === 'on' || tilt.status === 'waiting') wake()
      if (tilt.status === 'on') {
        const x = pitched && tilt.range ? tilt.x : 0,
          y = tilt.velocity ? tilt.y : 0
        if (x !== lastX) piano.current.style.setProperty('--tilt-pos', 50 - x * 44 + '%')
        if (y !== lastY) piano.current.style.setProperty('--tilt-width', 32 + y * 20 + 'px')
        lastX = x
        lastY = y
      }
      const keys = piano.current.children
      const voices = audio.visual.parts[track]?.voices
      // Show pressure immediately, even before the first audio block arrives.
      if (first || pressures.size || s.keys.size || audio.visual.pressure[track]) {
        first = false
        pressures.clear()
        for (const voice of voices ?? audio.visual.heads) {
          if (!voice.pressure || voice.note === undefined || ('track' in voice && voice.track !== track))
            continue
          const index = voice.note - offset
          pressures.set(index, Math.max(pressures.get(index) ?? 0, Math.round(voice.pressure * 100) / 100))
        }
        for (const key of s.keys.values()) {
          if (key.track !== track || key.pressure === undefined) continue
          const index = key.note - offset
          pressures.set(index, Math.max(pressures.get(index) ?? 0, key.pressure))
        }
        for (let i = 0; i < keys.length; i++) {
          const el = keys[i] as HTMLElement
          const z = pressures.get(i)?.toString()
          if (el.dataset.pressure === z) continue
          if (z === undefined) delete el.dataset.pressure
          else {
            el.dataset.pressure = z
            el.style.setProperty('--pressure', z)
          }
        }
      }
      if (previous === audio.visual) return
      previous = audio.visual
      for (let i = 0; i < keys.length; i++) {
        const sounding = voices
          ? voices.some((v) => v.stage < 3 && v.note === i + offset)
          : audio.visual.heads.some((h) => h.track === track && h.note === i + offset)
        keys[i].classList.toggle('sounding', sounding)
        keys[i].classList.toggle('latched', audio.visual.held[track]?.includes(i + offset) ?? false)
      }
    }
    const wake = () => {
      frame ||= requestAnimationFrame(tick)
    }
    refresh.current = () => {
      previous = undefined
      wake()
    }
    tick()
    const stop = audio.subscribeVisual(wake)
    return () => {
      stop()
      cancelAnimationFrame(frame)
    }
  }, [offset, track, octaves, pitched])
  useEffect(() => refresh.current())
  let white = 0
  const whiteCount = octaves * 7 + 1
  const keys = Array.from({ length: octaves * 12 + 1 }, (_, i) => {
    const n = i + offset,
      black = [1, 3, 6, 8, 10].includes(n % 12),
      root = instrument.chromatic && n === sampleRoot
    const pos = white - (black ? 0.305 : 0)
    if (!black) white++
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
          const id = 'pointer' + e.pointerId
          const reading = followPressure(e.nativeEvent, (r) => keyPressure(id, r.value))
          const bounds = e.currentTarget.getBoundingClientRect()
          noteOn(
            n,
            id,
            clamp(0.59 + (0.48 * (e.clientY - bounds.top)) / bounds.height, 0.5, 1),
            reading?.value,
          )
          e.currentTarget.setPointerCapture(e.pointerId)
        }}
        onPointerMove={(e) => {
          if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
          const id = 'pointer' + e.pointerId
          const point = keyPoint(e.pointerId, e.clientX, e.clientY)
          const key = document.elementFromPoint(point.x, point.y)?.closest<HTMLElement>('.key')
          if (!key) {
            if (!s.writer || s.audition) noteOff(id)
            return
          }
          const next = Number(key.dataset.note)
          if (s.keys.get(id)?.note !== next) {
            const bounds = key.getBoundingClientRect()
            noteOn(
              next,
              id,
              clamp(0.59 + (0.48 * (point.y - bounds.top)) / bounds.height, 0.5, 1),
              currentPressure(e.pointerId)?.value,
            )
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
            <ArpControls key={track} />
            <WriteMode />
            <div>
              <OctaveControls />
            </div>
          </div>
        )}
        {pitched && <Wheel bend />}
        {!s.sampleSelected && <Wheel />}
        {touch && !pitched ? (
          <SamplePads playable />
        ) : (
          <div className="keys" data-arp={instrument.arp.on || undefined} ref={piano}>
            {keys}
          </div>
        )}
      </section>
      <PunchPads />
    </div>
  )
}
