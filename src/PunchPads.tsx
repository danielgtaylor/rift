import { useRef, useEffect, useState, useSyncExternalStore, type PointerEvent } from 'react'
import { createPortal } from 'react-dom'
import { ChevronDown, Zap, Play, Pause, X } from 'lucide-react'
import { audio } from './audio.ts'
import { touch } from './layout.ts'
import { clamp } from './model.ts'
import { followPressure } from './pressure.ts'
import { axes, punchNames, punchValues } from './punch.ts'
import { state as s, punch, movePunch, assignPad, notify, play } from './store.ts'
import { tint } from './controls.tsx'

const padColors = [
  '#4de8ce',
  '#b3a1ff',
  '#f78ac8',
  '#ffab75',
  '#91a6ff',
  '#79cbff',
  '#c4f482',
  '#ce95ff',
  '#ffc961',
  '#54d7fa',
  '#ff8469',
  '#ff698e',
]
const descriptions = [
  'Beat repeats',
  'Backwards slices',
  'Lo-fi steps',
  'Brake & scratch',
  'Talking vowels',
  'Grain clouds',
  'Metallic ring',
  'Shimmer reverb',
  'Rising tension',
  'Liquid warble',
  'Pulsing growl',
  'Resonant steel',
]

const icons = [
  'M1 23V6h4v17h4V6h4v17h4V6h4v17h4V6h4v17h4V6h4v17',
  'M18 5 4 14l14 9z M34 5 20 14l14 9z',
  'M1 20h5V10h5V5h5v6h5v8h5v4h5v-7h6',
  'M1 7h9c14 0 9 16 23 16h4 M30 3v8 M35 3v8',
  'M2 14Q13 2 19 8Q25 2 36 14Q20 32 2 14Z M4 14Q20 9 34 14Q20 19 4 14',
  'M2 14h2M7 6h2M8 21h2M13 10h2M15 16h2M19 4h2M19 22h2M22 12h2M26 18h2M28 6h2M33 12h2M32 23h2',
  'M3 24L26 9M19 7L4 5M25 2l1 4M29 11l6 5M29 6l5-4M25 13l-2 11',
  'M7 14a12 11 0 1 0 24 0a12 11 0 1 0-24 0M5 15Q-6 27 19 17T33 11M17 10q5-3 6 2',
  'M3 23v-3M9 23v-5M15 23v-8M21 23V9M27 23V4M33 23V1M2 15Q17 11 21 2',
  'M2 14q4-5 8 0t8 0t8 0t9 0M2 21q4-5 8 0t8 0t8 0t9 0M12 5a2 2 0 1 0 4 0a2 2 0 1 0-4 0M24 6h1',
  'M1 14C6-15 9 43 14 14S22 43 26 14S33 42 37 14',
  'M2 23 11 8l-1 12L21 3l-3 20L29 5l-1 13 8-12',
]

function Glyph({ id, x = 0, y = 0, mix = 0 }: { id: number; x?: number; y?: number; mix?: number }) {
  return (
    <svg
      viewBox="0 0 38 28"
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.1"
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {id === 4 && (mix || x || y) ? (
        <g transform={'translate(19 14) scale(' + (0.8 + x * 0.19) + ' ' + (0.82 + y * 0.16) + ')'}>
          <path d="M-19 0 Q-7 -16 0 -10 Q7 -16 19 0 Q0 24 -19 0Z" />
          <ellipse
            rx={10 + 5 * x}
            ry={2 + (1 - Math.abs(x)) * 4 + mix * 2}
            fill="currentColor"
            stroke="none"
          />
        </g>
      ) : (
        <path d={icons[id]} />
      )}
    </svg>
  )
}

export function PunchPads() {
  const replay = useSyncExternalStore(audio.subscribeVisual, () => audio.visual.punch?.index)
  const hint = s.countdown ? 'Ready' : s.recording ? 'Recording' : touch ? 'Drag' : 'Drag + press'
  return (
    <section className="panel punches">
      <h2>
        <Zap /> Punch FX
        <span className="spacer" />
        <small>{replay !== undefined ? punchNames[replay] : hint}</small>
      </h2>
      <div className="pads">
        {s.song.pads.map((_, i) => (
          <PunchPad key={i} i={i} />
        ))}
      </div>
    </section>
  )
}

function PunchPad({ i }: { i: number }) {
  const id = s.song.pads[i]
  const [horizontal, vertical] = axes[id]
  const choose = () => {
    if (s.punch >= 0) punch(-1)
    s.choosePad = i
    notify()
  }
  const color = tint(padColors[id])
  const held = s.punch === i
  const replay = useSyncExternalStore(audio.subscribeVisual, () =>
    s.punch < 0 && audio.visual.punch?.index === id ? audio.visual.punch : undefined,
  )
  const drag = useRef<{ id: number; x: number; y: number } | null>(null)
  const dragging = held && drag.current?.id === s.punchOwner
  const [point, move] = useState({ x: 0, y: 0, left: 0, top: 0, mix: undefined as number | undefined })
  const diameter = point.mix === undefined ? 7 : 4 + point.mix * 10
  const [xLabel, yLabel] = punchValues(id, point.x, point.y)
  const end = (e: PointerEvent<HTMLButtonElement>) => {
    if (drag.current?.id !== e.pointerId) return
    drag.current = null
    if (s.punchOwner === e.pointerId) punch(-1)
  }
  useEffect(
    () => () => {
      if (drag.current && s.punchOwner === drag.current.id) punch(-1)
    },
    [i],
  )
  return (
    <div
      className="punch-slot"
      style={color}
      onContextMenu={(e) => {
        e.preventDefault()
        if (!drag.current) choose()
      }}
    >
      <button
        title={
          'Hold ' +
          (i + 1) +
          ' · ' +
          punchNames[id] +
          ' · ↔ ' +
          horizontal +
          ' · ↕ ' +
          vertical +
          ' · Pressure controls mix'
        }
        aria-pressed={held}
        className={'punch-play' + (held || replay ? ' held' : '')}
        onPointerDown={(e) => {
          if (e.button !== 0 || drag.current) return
          e.preventDefault()
          const rect = e.currentTarget.getBoundingClientRect()
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY }
          const wet = (z: number) => 0.12 + 0.88 * z
          const start = followPressure(e.nativeEvent, ({ value }) => {
            if (s.punchOwner !== e.pointerId || drag.current?.id !== e.pointerId) return
            const mix = wet(value)
            move((prev) => ({ ...prev, mix }))
            movePunch({ mix })
          })
          const mix = start && wet(start.value)
          move({
            mix,
            x: 0,
            y: 0,
            left: clamp(rect.left + rect.width / 2, 113, innerWidth - 113),
            top: Math.max(87, rect.top - 10),
          })
          e.currentTarget.setPointerCapture(e.pointerId)
          punch(i, e.pointerId, mix)
        }}
        onPointerMove={(e) => {
          const start = drag.current
          if (!start || start.id !== e.pointerId || s.punchOwner !== e.pointerId) return
          // Keep the full range reachable on pads next to a screen edge.
          const axis = (d: number, space: number) => clamp(d / clamp(space - 8, 16, touch ? 68 : 96), -1, 1)
          const x = axis(e.clientX - start.x, e.clientX < start.x ? start.x : innerWidth - start.x)
          const y = axis(start.y - e.clientY, e.clientY < start.y ? start.y : innerHeight - start.y)
          move((prev) => ({ ...prev, x, y }))
          movePunch({ x, y })
        }}
        onPointerUp={end}
        onPointerCancel={end}
        onLostPointerCapture={end}
      >
        <Glyph
          id={id}
          x={dragging ? point.x : replay?.x}
          y={dragging ? point.y : replay?.y}
          mix={dragging ? point.mix : replay?.mix}
        />
        <span>{punchNames[id]}</span>
        <small className="punch-axes">
          <span>↔ {horizontal}</span>
          <span>↕ {vertical}</span>
        </small>
        {replay && (
          <i
            className="punch-replay"
            aria-hidden="true"
            style={{
              left: 50 + replay.x * 40 + '%',
              top: 50 - replay.y * 36 + '%',
              width: 5 + replay.mix * 8,
            }}
          />
        )}
      </button>
      <button className="pad-choice" title={'Choose effect for pad ' + (i + 1)} onClick={choose}>
        <ChevronDown />
      </button>
      {dragging &&
        createPortal(
          <div className="punch-meter" style={{ ...color, left: point.left, top: point.top }}>
            <div className="xy-field">
              <i
                style={{
                  left: 50 + point.x * 46 + '%',
                  top: 50 - point.y * 46 + '%',
                  width: diameter,
                  height: diameter,
                }}
              />
            </div>
            <div>
              <span>
                ↔ {horizontal} <b>{xLabel}</b>
              </span>
              <span>
                ↕ {vertical} <b>{yLabel}</b>
              </span>
              {point.mix !== undefined && (
                <span className="z-mix">
                  Z · Mix{' '}
                  <i>
                    <i style={{ width: point.mix * 100 + '%' }} />
                  </i>
                  <b>{Math.round(100 * point.mix)}%</b>
                </span>
              )}
            </div>
          </div>,
          document.body,
        )}
    </div>
  )
}

// Holding a candidate auditions it on the running mix. A short tap assigns it.
// Separate chooser buttons leave long, stationary musical gestures uninterrupted.
export function PunchChooser() {
  const [preview, setPreview] = useState(-1)
  const active = useRef<{ pointer: number; timer: number; effect: number } | null>(null)
  const slot = s.choosePad
  const close = () => {
    s.choosePad = -1
    notify()
  }
  const cancel = () => {
    const held = active.current
    if (!held) return
    clearTimeout(held.timer)
    if (held.effect >= 0) audio.send('punch', { index: -1 })
    active.current = null
  }
  useEffect(() => cancel, [])
  const end = (e: PointerEvent<HTMLButtonElement>, i: number) => {
    const held = active.current
    if (!held || held.pointer !== e.pointerId) return
    cancel()
    setPreview(-1)
    if (
      held.effect === -1 &&
      e.type === 'pointerup' &&
      e.currentTarget.contains(document.elementFromPoint(e.clientX, e.clientY))
    )
      assignPad(i)
  }
  return (
    <div
      className="backdrop"
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <section className="dialog punch-picker" role="dialog" aria-modal="true" aria-label="Choose Punch FX">
        <header>
          <h2>
            <Zap /> Punch FX · Pad {slot + 1}
          </h2>
          <span className="spacer" />
          <button className="soft" onClick={play}>
            {s.playing ? <Pause /> : <Play />}
            {s.playing ? 'Pause' : 'Play'}
          </button>
          <button title="Close" onClick={close}>
            <X />
          </button>
        </header>
        <p>
          {s.playing
            ? 'Hold to hear each effect. Tap to assign or swap.'
            : 'Press Play to try effects. Tap to assign or swap.'}
        </p>
        <div className="punch-list">
          {punchNames.map((name, i) => {
            const position = s.song.pads.indexOf(i)
            return (
              <button
                key={name}
                style={tint(padColors[i])}
                aria-pressed={slot === position}
                className={preview === i ? 'listening' : ''}
                onPointerDown={(e) => {
                  if (e.button !== 0 || active.current) return
                  e.preventDefault()
                  e.currentTarget.setPointerCapture(e.pointerId)
                  const timer = window.setTimeout(() => {
                    if (!s.playing || !active.current) return
                    active.current.effect = i
                    setPreview(i)
                    audio.send('punch', { index: i, mix: 1 })
                  }, 230)
                  active.current = { pointer: e.pointerId, timer, effect: -1 }
                }}
                onPointerUp={(e) => end(e, i)}
                onPointerCancel={(e) => end(e, i)}
                onLostPointerCapture={(e) => end(e, i)}
                onClick={(e) => {
                  if (!e.detail) assignPad(i)
                }}
              >
                <Glyph id={i} />
                <span>
                  {name}
                  <small>{descriptions[i]}</small>
                </span>
                {position >= 0 && <b>{position + 1}</b>}
              </button>
            )
          })}
        </div>
      </section>
    </div>
  )
}
