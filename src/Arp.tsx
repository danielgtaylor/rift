import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { ChevronUp, X } from 'lucide-react'
import { audio } from './audio.ts'
import { gridPattern, transportPattern } from './pattern-focus.ts'
import { arpOrders, arpRates, arpTone, arpPool, rhythmStart } from './arp.ts'
import { clamp, colors, noteName, pct, playsNotes } from './model.ts'
import { drag, MenuSelect, Slider, tint, Toggle } from './controls.tsx'
import { changed, edit, mark, state as s, selectedTrack } from './store.ts'

// A single undo gesture for painting. Arp cells cycle through hit, rest and
// accent. Trance Gate cells follow the height of the pointer continuously.
export function Rhythm({
  values,
  paint,
  gate = false,
}: {
  values: number[]
  paint: (index: number, value: number) => void
  gate?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const track = selectedTrack()
  useEffect(() => {
    const update = () => {
      const active = gate ? audio.visual.glitches[track]?.step : audio.visual.arpSteps[track]
      const children = ref.current?.children
      if (children)
        for (let i = 0; i < children.length; i++) children[i].classList.toggle('now', i === active)
    }
    update()
    return audio.subscribeVisual(update)
  }, [track, gate])
  const cycle = (n: number) => (gate ? (n ? 0 : 1) : (n + 2) % 3)
  return (
    <div
      className="rhythm"
      ref={ref}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        const rect = e.currentTarget.getBoundingClientRect()
        const column = (x: number) => Math.floor(clamp((x - rect.left) / rect.width, 0, 0.999) * 16)
        let last = column(e.clientX)
        const value = cycle(values[last])
        const level = (y: number) =>
          gate ? Math.round(clamp((rect.bottom - y) / rect.height) * 10) / 10 : value
        mark()
        paint(last, level(e.clientY))
        changed()
        drag(e, (_, __, ev) => {
          const to = column(ev.clientX)
          for (let i = Math.min(last, to); i <= Math.max(last, to); i++) paint(i, level(ev.clientY))
          last = to
          changed()
        })
      }}
    >
      {values.map((v, i) => (
        <button
          key={i}
          aria-label={
            (gate ? 'Gate ' : 'Rhythm ') + (i + 1) + ' · ' + (gate ? pct(v) : ['Rest', 'Hit', 'Accent'][v])
          }
          onClick={(e) => {
            if (!e.detail) edit(() => paint(i, cycle(v)))
          }}
        >
          <i style={{ height: pct(gate ? v : v === 2 ? 1 : v * 0.57) }} />
        </button>
      ))}
    </div>
  )
}

function ArpTrace() {
  const ref = useRef<HTMLDivElement>(null)
  const t = selectedTrack()
  useEffect(() => {
    const draw = () => {
      const el = ref.current
      if (!el) return
      const arp = s.song.tracks[t].arp
      const live =
        audio.visual.held[t] ?? [...s.keys.values()].filter((k) => k.track === t).map((k) => k.note)
      const column = s.writer?.column ?? Math.max(0, s.step)
      const pattern = s.writer?.pattern ?? (s.playing ? transportPattern(s) : gridPattern(s))
      const row = s.song.patterns[pattern][t]
      const origin = row
        .slice(0, column + 1)
        .map(Boolean)
        .lastIndexOf(true)
      const cell = row[origin] ?? row.find(Boolean)
      const notes = live.length ? live : (cell?.notes ?? [60, 64, 67])
      const active = audio.visual.arpSteps[t]
      const voices = audio.visual.parts[t]?.voices
      const note = voices
        ? [...voices].reverse().find((v) => v.stage < 3)?.note
        : [...audio.visual.heads].reverse().find((h) => h.track === t)?.note
      const offset = rhythmStart(arp, live.length ? (audio.visual.arpOrigins[t] ?? 0) : Math.max(0, origin))
      const pool = arpPool(arp, notes)
      const sequence = Array.from({ length: 16 }, (_, i) => arpTone(arp, pool, i)?.note ?? 60)
      const low = Math.min(...sequence),
        span = Math.max(7, Math.max(...sequence) - low)
      for (let i = 0, j = 0; i < 16; i++) {
        const index = (i + offset) % 16
        const dot = el.children[index] as HTMLElement
        const pitch = index === active && note !== undefined ? note : sequence[j]
        dot.style.bottom = 12 + clamp((pitch - low) / span) * 74 + '%'
        dot.title = noteName(pitch)
        dot.hidden = !arp.rhythm[index]
        if (!dot.hidden) j++
        dot.classList.toggle('now', index === active)
      }
    }
    draw()
    return audio.subscribeVisual(draw)
  })
  return (
    <div ref={ref} className="arp-trace">
      {Array.from({ length: 16 }, (_, i) => (
        <i key={i} />
      ))}
    </div>
  )
}

export function ArpControls() {
  const t = selectedTrack()
  const track = s.song.tracks[t]
  const arp = track.arp
  const [open, show] = useState(false)
  const anchor = useRef<HTMLDivElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const close = (e: PointerEvent) => {
      if (
        !(e.target instanceof Element) ||
        panel.current?.contains(e.target) ||
        anchor.current?.contains(e.target)
      )
        return
      if (!e.target.closest('.key,.wheel,.play')) show(false)
    }
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') show(false)
    }
    document.addEventListener('pointerdown', close, true)
    window.addEventListener('keydown', escape)
    window.addEventListener('resize', escapePanel)
    function escapePanel() {
      show(false)
    }
    return () => {
      document.removeEventListener('pointerdown', close, true)
      window.removeEventListener('keydown', escape)
      window.removeEventListener('resize', escapePanel)
    }
  }, [open])
  if (!playsNotes(track)) return null
  const rect = open ? anchor.current?.closest('.performance')?.getBoundingClientRect() : undefined
  const wide = !!anchor.current?.closest('.wide')
  const full = !!anchor.current?.closest('.full-keys')
  const flip = () => {
    arp.on = !arp.on
  }
  return (
    <div ref={anchor} className="arp-control" style={tint(colors[t])}>
      <button title="Toggle arpeggiator" aria-pressed={arp.on} onClick={() => edit(flip)}>
        Arp
      </button>
      <button title="Arpeggiator settings" aria-expanded={open} onClick={() => show(!open)}>
        <ChevronUp />
      </button>
      {rect &&
        createPortal(
          <div
            ref={panel}
            className="arp-panel"
            style={{
              ...tint(colors[t]),
              left: wide ? 8 : Math.max(8, rect.left),
              bottom: wide ? 8 : Math.max(8, window.innerHeight - rect.top + 6),
              maxHeight: (wide ? window.innerHeight : rect.top) - 16,
              width: wide && !full ? Math.min(362, rect.left - 14) : undefined,
            }}
          >
            <div>
              <Toggle label="Arpeggiator" on={arp.on} flip={flip} />
              <strong>{track.name} · Arp</strong>
              <button
                className="arp-latch"
                aria-pressed={arp.latch}
                title="Keep playing until the next chord"
                onClick={() =>
                  edit(() => {
                    arp.latch = !arp.latch
                  })
                }
              >
                Latch
              </button>
              <button title="Close arpeggiator" onClick={() => show(false)}>
                <X />
              </button>
            </div>
            <ArpTrace />
            <div className="arp-clock">
              <MenuSelect
                label="Arp rhythm start"
                list={['Sync', 'Retrigger']}
                index={arp.retrigger ? 1 : 0}
                select={(n) => edit(() => (arp.retrigger = n === 1))}
              />
              <small>{arp.retrigger ? 'Restart with each chord' : 'Follow the playing bar'}</small>
            </div>
            <div className="arp-selects">
              <MenuSelect
                label="Arp order"
                list={arpOrders}
                index={arp.order}
                select={(n) => edit(() => (arp.order = n))}
              />
              <MenuSelect
                label="Arp rate"
                list={arpRates}
                index={arp.rate}
                select={(n) => edit(() => (arp.rate = n))}
              />
              <MenuSelect
                label="Arp octaves"
                list={['1 oct', '2 oct', '3 oct', '4 oct']}
                index={arp.octaves - 1}
                select={(n) => edit(() => (arp.octaves = n + 1))}
              />
            </div>
            <div>
              <Slider
                label="Arp gate"
                min={0.05}
                step={0.01}
                value={arp.gate}
                set={(n) => (arp.gate = n)}
                reset={0.6}
              />
            </div>
            <Rhythm values={arp.rhythm} paint={(i, v) => (arp.rhythm[i] = v)} />
            <small>
              {!arp.on ? 'Turn on Arp, then hold a chord.' : 'Tap for rest or accent · Drag to paint'}
            </small>
          </div>,
          document.body,
        )}
    </div>
  )
}
