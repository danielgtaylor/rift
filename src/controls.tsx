import { X } from 'lucide-react'
import { ModRings, destination, connect, targetLabel } from './Routing.tsx'
import { useLayoutEffect, useRef, type ReactNode, type CSSProperties, type PointerEvent as PE } from 'react'
import { ChevronDown, Power } from 'lucide-react'
import { clamp, pct } from './model.ts'
import { destinations, lfoColors, type Lfo } from './modulation.ts'
import { changed, mark, wheelEdit, edit, currentPart, state as s, notify } from './store.ts'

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
export function drag(e: PE, move: (x: number, y: number, ev: PointerEvent) => void, end?: () => void) {
  e.preventDefault()
  const el = e.currentTarget
  el.setPointerCapture(e.pointerId)
  const startX = e.clientX,
    startY = e.clientY
  const run = (ev: PointerEvent) => {
    if (ev.pointerId === e.pointerId) move(ev.clientX - startX, ev.clientY - startY, ev)
  }
  const finish = (ev: PointerEvent) => {
    if (ev.pointerId !== e.pointerId) return
    window.removeEventListener('pointermove', run)
    window.removeEventListener('pointerup', finish)
    window.removeEventListener('pointercancel', finish)
    end?.()
  }
  window.addEventListener('pointermove', run)
  window.addEventListener('pointerup', finish)
  window.addEventListener('pointercancel', finish)
}
export function Knob(p: Param) {
  const { label, value, set, min = 0, max = 1, log, format = pct, reset = 0.5 } = p
  const fraction = log ? Math.log(value / min) / Math.log(max / min) : (value - min) / (max - min)
  const put = (f: number) => {
    const pos = clamp(f),
      n = log ? min * (max / min) ** pos : min + (max - min) * pos
    set(p.step ? Math.round(n / p.step) * p.step : n)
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
        mark()
        drag(e, (x, y, ev) => {
          put(fraction + (x - y) / (ev.shiftKey ? 800 : 150))
          changed()
        })
      }}
      onDoubleClick={() => edit(() => set(clamp(reset, min, max)))}
      onWheel={(e) => {
        const increment = p.step ? p.step / (max - min) : e.shiftKey ? 0.005 : 0.025
        wheelEdit(e.currentTarget, e, (delta) => put(fraction + delta * increment), p.step ? 40 : 10)
      }}
      onKeyDown={(e) => {
        if (e.key.startsWith('Arrow')) {
          e.preventDefault()
          mark()
          put(fraction + (/Up|Right/.test(e.key) ? 1 : -1) * (p.step ? p.step / (max - min) : 0.02))
          changed()
        }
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
        </svg>
        {p.slot !== undefined && <ModRings base={fraction} slot={p.slot} />}
        <div className="cap" style={{ transform: 'rotate(' + (-138 + fraction * 276) + 'deg)' }}>
          <i />
        </div>
      </div>
      <span>{label}</span>
      <b>{format(value)}</b>
    </div>
  )
}
export function Slider({
  slot,
  label,
  value,
  set,
  min = 0,
  max = 1,
  step = 0.001,
  reset = 0.5,
  title,
  content = true,
}: Param) {
  return (
    <input
      {...destination(slot)}
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      title={title || label}
      aria-label={label}
      style={{ '--pct': pct((value - min) / (max - min)) } as CSSProperties}
      onPointerDown={() => mark()}
      onKeyDown={(e) => {
        if (e.key.startsWith('Arrow') || ['Home', 'End', 'PageUp', 'PageDown'].includes(e.key)) mark()
      }}
      onChange={(e) => {
        set(+e.target.value)
        changed(content)
      }}
      onDoubleClick={() => {
        mark()
        set(reset)
        changed(content)
      }}
    />
  )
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
  index,
  select,
  children,
  caption,
}: {
  label: string
  list: string[]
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
  const lfos = currentPart().lfos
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
        (editor ? top + (bottom - top - el.offsetHeight) / 2 : clamp(y + 9, top, bottom - el.offsetHeight)) + 'px'
    }
    place()
    window.addEventListener('resize', place)
    return () => window.removeEventListener('resize', place)
  }, [x, y, lfos[index].routes.length])
  const close = () => {
    s.routing = null
    notify()
  }
  const control = (l: Lfo, id: number, target: number) => {
    const route = l.routes.find((r) => r.slot === target)
    const name = slot === undefined ? targetLabel(target) : 'LFO ' + (id + 1)
    return (
      <div key={id + '-' + target} style={tint(lfoColors[id])} className="route-line">
        <span>{name}</span>
        {route ? (
          <>
            <Slider
              label={name + ' amount'}
              value={route.amount}
              min={-1}
              step={0.01}
              set={(n) => (route.amount = n)}
              reset={0.65}
            />
            <b>{pct(route.amount)}</b>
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
            {s.song.tracks[s.part].name} ·{' '}
            {slot === undefined ? 'LFO ' + (index + 1) + ' targets' : targetLabel(slot)}
          </h3>
          <button onClick={close} title="Close">
            <X />
          </button>
        </div>
        {slot === undefined ? (
          <>
            <select aria-label="Add target" value="" onChange={(e) => connect(index, +e.target.value)}>
              <option disabled value="">
                + Add target
              </option>
              {destinations.map((_, i) => (
                <option key={i} value={i} disabled={lfos[index].routes.some((r) => r.slot === i)}>
                  {targetLabel(i)}
                </option>
              ))}
            </select>
            {lfos[index].routes.map((r) => control(lfos[index], index, r.slot))}
          </>
        ) : (
          lfos.map((l, id) => control(l, id, slot))
        )}
      </div>
    </>
  )
}
