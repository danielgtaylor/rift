import { useEffect, useRef, type DragEvent, type MouseEvent } from 'react'
import { GripVertical, SlidersHorizontal } from 'lucide-react'
import { currentPart, edit, state as s, toast, notify } from './store.ts'
import { destinations, lfoColors, effectSlots } from './modulation.ts'
import { clamp, guitarWave } from './model.ts'
import { audio } from './audio.ts'
import type { CSSProperties } from 'react'
const tint = (color: string) => ({ '--accent': color }) as CSSProperties

const dragType = 'rift/lfo'
export function targetLabel(slot: number) {
  if (slot === effectSlots[4] + 1 && s.song.glitchMode !== 'Gate') return 'Glitch · Chaos'
  const osc = Math.floor(slot / 5)
  if (slot % 5 < 2 && currentPart().oscs[osc]?.wave === guitarWave) {
    return (osc ? 'B' : 'A') + (slot % 5 ? ' · Gain' : ' · Tone')
  }
  return destinations[slot]
}
export function connect(index: number, slot: number) {
  const l = currentPart().lfos[index]
  edit(() => {
    if (!l.routes.some((r) => r.slot === slot)) l.routes.push({ slot, amount: 0.65 })
    l.on = true
    const effect = effectSlots.filter((start) => slot >= start).length - 1
    if (effect >= 0) s.song.fx[effect].on = true
  })
}
function showRoutes(e: MouseEvent, index: number, slot?: number) {
  e.preventDefault()
  s.routing = { x: e.clientX, y: e.clientY, index, slot }
  notify()
}
export function destination(slot?: number) {
  if (slot === undefined) return {}
  return {
    'data-slot': slot,
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes(dragType)) return
      e.preventDefault()
      e.currentTarget.classList.add('over')
      e.dataTransfer.dropEffect = 'copy'
    },
    onDragLeave: (e: DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node)) e.currentTarget.classList.remove('over')
    },
    onDrop: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes(dragType)) return
      e.preventDefault()
      e.stopPropagation()
      e.currentTarget.classList.remove('over')
      const index = Number(e.dataTransfer.getData(dragType))
      connect(index, slot)
      toast('LFO ' + (index + 1) + ' → ' + targetLabel(slot) + ' · Right-click to adjust')
    },
    onContextMenu: (e: MouseEvent) => showRoutes(e, 0, slot),
  }
}
export function LfoTab({ index }: { index: number }) {
  return (
    <button
      draggable
      className={'tab lfo-tab ' + (s.modTab === 2 + index ? 'active' : '')}
      style={tint(lfoColors[index])}
      title="Click to edit · Drag to a knob to assign modulation"
      onClick={() => {
        s.modTab = 2 + index
        notify()
      }}
      onDragStart={(e) => {
        e.dataTransfer.setData(dragType, String(index))
        e.dataTransfer.effectAllowed = 'copy'
        document.body.style.setProperty('--drag-color', lfoColors[index])
        // Keep Filter or Envelope visible while dragging from an inactive tab.
        document.body.classList.add('mapping')
      }}
      onDragEnd={() => {
        document.body.classList.remove('mapping')
        document.querySelectorAll('.over').forEach((el) => el.classList.remove('over'))
      }}
    >
      <GripVertical />
      LFO {index + 1}
    </button>
  )
}
export function RouteButton({ index }: { index: number }) {
  const routes = currentPart().lfos[index].routes
  return (
    <button className="routes" title="Add or edit modulation routes" onClick={(e) => showRoutes(e, index)}>
      <SlidersHorizontal />
      {routes.length === 1
        ? targetLabel(routes[0].slot)
        : routes.length
          ? routes.length + ' targets'
          : 'Add target'}
    </button>
  )
}
export function ModRings({ slot, base }: { slot: number; base: number }) {
  const ref = useRef<HTMLDivElement>(null)
  const lfos = currentPart().lfos
  const mapped = lfos.map((l) => l.routes.some((r) => r.slot === slot))
  const visible = mapped.some(Boolean)
  useEffect(() => {
    if (!visible) return
    const el = ref.current!
    let request = 0,
      previous = -1
    function tick() {
      const parts = audio.visual.parts
      let offset = parts[s.part]?.values[slot] ?? 0
      if (slot >= effectSlots[0]) offset += parts[1 - s.part]?.values[slot] ?? 0
      if (slot === 3 || slot === 8) offset *= 0.5
      const value = clamp(base + offset * 0.5)
      if (previous !== value) el.style.transform = 'rotate(' + (-138 + 276 * value) + 'deg)'
      previous = value
      request = requestAnimationFrame(tick)
    }
    tick()
    return () => cancelAnimationFrame(request)
  }, [slot, base, visible])
  return visible ? (
    <>
      <div ref={ref} className="mod-needle" style={tint(lfoColors[mapped.indexOf(true)])}>
        <i />
      </div>
      <div className="mapped">
        {mapped.map(
          (on, i) =>
            on && (
              <b key={i} style={{ color: lfoColors[i], opacity: lfos[i].on ? 1 : 0.5 }}>
                {i + 1}
              </b>
            ),
        )}
      </div>
    </>
  ) : null
}
