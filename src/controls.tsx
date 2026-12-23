import { createSlider, type SliderOptions } from '../vmkit/web/slider.ts'
import { dragPointer, parameter, position } from '../vmkit/web/controls.ts'
import { X } from 'lucide-react'
import {
  ModRings,
  useModulation,
  destination,
  connect,
  targetLabel,
  sources,
  sourceNames,
  available,
} from './Routing.tsx'
import { useLayoutEffect, useRef, type ReactNode, type CSSProperties, type PointerEvent as PE } from 'react'
import { ChevronDown, Power } from 'lucide-react'
import { clamp, pct } from './model.ts'
import { touch } from './layout.ts'
import { destinations, lfoColors, type ModSource } from './modulation.ts'
import { changed, mark, gesture, wheelEdit, edit, selectedTrack, state as s, notify } from './store.ts'

export const tint = (color: string) => ({ '--accent': color }) as CSSProperties
interface Param {
  slot?: number
  label: string
  value: number
  set: (n: number) => void
  min?: number
  max?: number
  step?: number
  log?: boolean
  format?: (n: number) => string
  reset?: number
  color?: string
  title?: string
  content?: boolean
}
export function drag(
  e: PE,
  move: (x: number, y: number, ev: PointerEvent) => void,
  end?: (ev: PointerEvent) => void,
) {
  e.preventDefault()
  dragPointer(e.currentTarget, e.nativeEvent, move, end)
}
export function Knob(p: Param) {
  const { label, value, set, min = 0, max = 1, log, format = pct, reset = 0.5 } = p
  const curve = log ? 'log' : 'linear'
  const fraction = position(value, min, max, curve)
  const motion = useModulation(p.slot, fraction)
  const at = (f: number) => {
    const n = parameter(f, min, max, curve)
    return p.step ? Math.round(n / p.step) * p.step : n
  }
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={format(value)}
      {...destination(p.slot)}
      className="knob"
      style={p.color ? tint(p.color) : undefined}
      title={p.title || label + ' · Drag up or scroll · Shift for fine control · Double-click to reset'}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        const begin = gesture()
        let last = value
        drag(e, (x, y, ev) => {
          // Back at the start is exactly the original value, also on a log scale.
          const next = x === y ? value : at(fraction + (x - y) / (ev.shiftKey ? 800 : 150))
          if (next === last) return
          begin()
          last = next
          set(next)
          changed()
        })
      }}
      onDoubleClick={() => {
        const next = clamp(reset, min, max)
        if (next !== value) edit(() => set(next))
      }}
      onWheel={(e) => {
        const increment = p.step ? p.step / (max - min) : e.shiftKey ? 0.005 : 0.025
        wheelEdit(
          e.currentTarget,
          e,
          (delta) => {
            const next = at(fraction + delta * increment)
            if (next !== value) return () => set(next)
          },
          p.step ? 40 : 10,
        )
      }}
      onKeyDown={(e) => {
        if (!e.key.startsWith('Arrow')) return
        e.preventDefault()
        const direction = /Up|Right/.test(e.key) ? 1 : -1
        const next = at(fraction + direction * (p.step ? p.step / (max - min) : 0.02))
        if (next === value) return
        // Holding the key down is one edit.
        if (!e.repeat) mark()
        set(next)
        changed()
      }}
    >
      <div className="dial">
        <svg viewBox="0 0 60 60">
          <circle cx="30" cy="30" r="26" pathLength="360" stroke="#383d49" strokeDasharray="276 360" />
          <circle
            cx="30"
            cy="30"
            r="26"
            pathLength="360"
            stroke="var(--accent)"
            strokeDasharray={Math.max(0.01, 276 * fraction) + ' 360'}
          />
          {motion.liveColor && (
            <circle
              cx="30"
              cy="30"
              r="26"
              pathLength="360"
              stroke={motion.liveColor}
              strokeDasharray={276 * Math.abs(motion.value - fraction) + ' 360'}
              strokeDashoffset={-276 * Math.min(motion.value, fraction)}
            />
          )}
        </svg>
        {p.slot !== undefined && <ModRings motion={motion} />}
        <div className="cap" style={{ transform: 'rotate(' + (-138 + fraction * 276) + 'deg)' }}>
          <i />
        </div>
      </div>
      <span>{label}</span>
      <b style={{ color: motion.liveColor }} title={motion.liveColor && 'Base ' + format(value)}>
        {motion.liveColor ? pct(motion.value) : format(value)}
      </b>
    </div>
  )
}
const sliderPercent = (n: number) => Number((n * 100).toFixed(1)) + '%'

export function Slider({
  slot, label, caption, value, set, min = 0, max = 1, step = 0.001, reset = 0.5,
  title, content = true, format = sliderPercent, scale = 100, unit = '%', pan = false,
}: Param & { caption?: string; scale?: number; unit?: string; pan?: boolean }) {
  const routing = destination(slot)
  const box = useRef<HTMLDivElement>(null)
  const slider = useRef<ReturnType<typeof createSlider> | null>(null)
  useLayoutEffect(() => {
    const options: SliderOptions = {
      label, caption, min, max, step, value, defaultValue: reset, format,
      unit,
      entry: {
        show: n => n * scale, read: n => n / scale,
        parse: pan ? text => {
          if (/^C$/i.test(text)) return 0
          const pair = /^(\d+(?:\.\d+)?)\s*([LR])$/i.exec(text)
          if (pair) return Number(pair[1]) / 100 * (pair[2].toUpperCase() === 'L' ? -1 : 1)
        } : undefined,
      },
      before: mark,
      set: n => { set(n); changed(content) },
      customContext: !!routing.onContextMenu,
      hint: routing.onContextMenu ? label + ' · Right-click for routing' : title,
    }
    if (slider.current) slider.current.update(options)
    else slider.current = createSlider(options, box.current!)
  })
  useLayoutEffect(() => () => {
    slider.current?.destroy()
    slider.current = null
  }, [])
  return <div ref={box} className="vm-slider" {...routing} />
}
export function Toggle({ on, flip, label }: { on: boolean; flip: () => void; label: string }) {
  return (
    <button
      className={'power ' + (on ? 'enabled' : '')}
      title={(on ? 'Disable ' : 'Enable ') + label}
      aria-label={label}
      aria-pressed={on}
      onClick={() => edit(flip)}
    >
      <Power />
    </button>
  )
}
export function MenuSelect({
  label,
  list,
  group,
  index,
  select,
  children,
  caption,
}: {
  label: string
  list: string[]
  group?: ReactNode
  index: number
  select: (n: number) => void
  children?: ReactNode
  caption?: string
}) {
  return (
    <div className="select" title={label}>
      <span>
        {caption && <small>{caption}</small>}
        {children || list[index]}
      </span>
      <ChevronDown />
      <select aria-label={label} value={index} onChange={(e) => select(+e.target.value)}>
        {group}
        {list.map((t, i) => (
          <option value={i} key={i}>
            {t}
          </option>
        ))}
      </select>
    </div>
  )
}

export function Routing() {
  const { x, y, index, slot } = s.routing!
  const mods = sources()
  // A source can disappear under an open editor. Show it empty, never crash.
  const source = mods[index] ?? { on: false, routes: [] }
  const panel = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    // Keep the routing controls above the keys, or beside them in landscape.
    const place = () => {
      const el = panel.current!
      const editor = document.querySelector('.phone-module')?.getBoundingClientRect()
      const keyboard = document.querySelector('.keyboard')!.getBoundingClientRect()
      const bottom = (editor?.bottom ?? keyboard.top) - 8
      const top = editor?.top ?? 10
      el.style.width = Math.min(340, (editor?.width ?? window.innerWidth) - 12) + 'px'
      el.style.maxHeight = Math.min(300, bottom - top) + 'px'
      el.style.left =
        (editor
          ? editor.left + (editor.width - el.offsetWidth) / 2
          : clamp(x - 152, 10, window.innerWidth - 352)) + 'px'
      el.style.top =
        (editor ? top + (bottom - top - el.offsetHeight) / 2 : clamp(y + 9, top, bottom - el.offsetHeight)) +
        'px'
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [x, y, source.routes.length])
  const close = () => {
    s.routing = null
    notify()
  }
  const control = (l: ModSource, id: number, target: number) => {
    const route = l.routes.find((r) => r.slot === target)
    const name = slot === undefined ? targetLabel(target) : sourceNames[id]
    return (
      <div key={id + '-' + target} style={tint(lfoColors[id])} className="route-line">
        {!route && <span>{name}</span>}
        {route ? (
          <>
            <Slider
              label={name + ' amount'}
              caption={name}
              value={route.amount}
              min={-1}
              step={0.01}
              set={(n) => (route.amount = n)}
              reset={0.65}
            />
            <button
              title={'Remove ' + name}
              onClick={() => edit(() => l.routes.splice(l.routes.indexOf(route), 1))}
            >
              <X />
            </button>
          </>
        ) : (
          <button className="soft" onClick={() => connect(id, target)}>
            Assign
          </button>
        )}
      </div>
    )
  }
  return (
    <>
      <div className="shield" onClick={close} />
      <div className="popover routing" role="dialog" ref={panel} style={tint(lfoColors[index])}>
        <div>
          <h3>
            {s.song.tracks[selectedTrack()].name} ·{' '}
            {slot === undefined ? sourceNames[index] + ' targets' : targetLabel(slot)}
          </h3>
          <button onClick={close} title="Close">
            <X />
          </button>
        </div>
        {slot === undefined ? (
          <>
            {index === 2 && (
              <p className="touch-hint">
                {touch ? 'Slide up on a held key or press harder with a pen.' : 'Press deeper on a held key.'}{' '}
                Pitch, vibrato, volume and pan follow each note. Other targets follow the strongest aftertouch.
              </p>
            )}
            <select aria-label="Add target" value="" onChange={(e) => connect(index, +e.target.value)}>
              <option disabled value="">
                + Add target
              </option>
              {destinations.map(
                (_, i) =>
                  available(index, i) && (
                    <option key={i} value={i} disabled={source.routes.some((r) => r.slot === i)}>
                      {targetLabel(i)}
                    </option>
                  ),
              )}
            </select>
            {source.routes.map((r) => control(source, index, r.slot))}
          </>
        ) : (
          mods.map((l, id) => l && control(l, id, slot))
        )}
      </div>
    </>
  )
}
