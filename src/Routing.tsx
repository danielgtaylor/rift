import { useSyncExternalStore, type DragEvent, type MouseEvent } from 'react'
import { Fingerprint, GripVertical, SlidersHorizontal } from 'lucide-react'
import { currentPart, selectedTrack, edit, state as s, toast, notify } from './store.ts'
import { destinations, lfoColors, effectSlots, vibratoSlot, pitchSlot, type ModSource } from './modulation.ts'
import { clamp, celloWave, guitarWave, pianoWave, playsNotes } from './model.ts'
import { audio } from './audio.ts'
import type { CSSProperties } from 'react'
const tint = (color: string) => ({ '--accent': color }) as CSSProperties

const dragType = 'rift/lfo'
const idle = () => () => {}
export const sourceNames = ['LFO 1', 'LFO 2', 'Aftertouch']
const track = () => s.song.tracks[selectedTrack()]
export const sources = (): (ModSource | undefined)[] => [
  ...(s.sampleSelected ? [undefined, undefined] : currentPart().lfos),
  playsNotes(track()) ? track().aftertouch : undefined,
]
export function available(index: number, slot: number) {
  if (slot === vibratoSlot) return index === 2
  return !s.sampleSelected || slot >= pitchSlot
}
export function targetLabel(slot: number) {
  if (slot === effectSlots[4] + 1 && track().rack.glitchMode !== 'Gate') return 'Glitch · Chaos'
  const osc = Math.floor(slot / 5)
  if (slot % 5 < 2 && currentPart().oscs[osc]?.wave === celloWave)
    return (osc ? 'B' : 'A') + (slot % 5 ? ' · Bite' : ' · Tone')
  if (slot % 5 < 2 && currentPart().oscs[osc]?.wave === pianoWave)
    return (osc ? 'B' : 'A') + (slot % 5 ? ' · Felt' : ' · Tone')
  if (slot % 5 < 2 && currentPart().oscs[osc]?.wave === guitarWave) {
    return (osc ? 'B' : 'A') + (slot % 5 ? ' · Gain' : ' · Tone')
  }
  return destinations[slot]
}
function effectFor(slot: number) {
  if (slot < effectSlots[0] || slot >= vibratoSlot) return -1
  return effectSlots.filter((start) => slot >= start).length - 1
}
export function connect(index: number, slot: number) {
  const l = sources()[index]
  if (!l || !available(index, slot)) return
  edit(() => {
    if (!l.routes.some((r) => r.slot === slot)) l.routes.push({ slot, amount: 0.65 })
    l.on = true
    const effect = effectFor(slot)
    if (effect >= 0) track().rack.fx[effect].on = true
  })
}
function showRoutes(e: MouseEvent, index: number, slot?: number) {
  e.preventDefault()
  s.routing = { x: e.clientX, y: e.clientY, index, slot }
  notify()
}
export function destination(slot?: number) {
  if (slot === undefined || !playsNotes(track())) return {}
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
      toast(sourceNames[index] + ' → ' + targetLabel(slot) + ' · Right-click to adjust')
    },
    onContextMenu: (e: MouseEvent) => showRoutes(e, s.sampleSelected ? 2 : 0, slot),
  }
}
export function SourceTab({ index }: { index: number }) {
  const after = index === 2
  const count = track().aftertouch.routes.length
  const id = selectedTrack()
  const pressure = useSyncExternalStore(after ? audio.subscribeVisual : idle, () =>
    after ? Math.round((audio.visual.pressure[id] || 0) * 100) : 0,
  )
  return (
    <button
      draggable
      aria-label={sourceNames[index]}
      className={
        'tab lfo-tab ' +
        (after ? 'aftertouch' + (count ? ' assigned' : '') : s.modTab === 2 + index ? 'active' : '')
      }
      style={{ ...tint(lfoColors[index]), '--force': pressure + '%' } as CSSProperties}
      title={sourceNames[index] + ' · Click to edit or drag to a knob'}
      onClick={(e) => {
        if (after) return showRoutes(e, index)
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
      {after ? (
        <>
          <Fingerprint />
          <span>Aftertouch</span>
          <b>AT</b>
        </>
      ) : (
        <>
          <GripVertical />
          {sourceNames[index]}
        </>
      )}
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
// Read the same combined, smoothed signal as the audio engine. Subscribe
// only mapped controls, keeping the editable setting independent of playback.
export function useModulation(slot: number | undefined, base: number) {
  const id = selectedTrack()
  const mods = sources()
  const mapped = mods.map((l) => l?.routes.some((r) => r.slot === slot))
  const source = mapped.findIndex((routed, i) => routed && mods[i]?.on)
  const rack = track().rack
  const effect = effectFor(slot ?? -1)
  const active = source >= 0 && (effect < 0 || (!rack.bypass && rack.fx[effect].on))
  const offset = useSyncExternalStore(active ? audio.subscribeVisual : idle, () =>
    active && slot !== undefined ? (audio.visual.values[id]?.[slot] ?? 0) : 0,
  )
  const value = clamp(base + offset * (slot === 3 || slot === 8 ? 0.25 : 0.5))
  const color = lfoColors[source >= 0 ? source : mapped.indexOf(true)]
  const liveColor = effect >= 0 && Math.abs(value - base) > 0.0005 ? color : undefined
  return { mods, mapped, value, color, liveColor }
}
export function ModRings({ motion }: { motion: ReturnType<typeof useModulation> }) {
  const { mods, mapped, value, color } = motion
  return color ? (
    <>
      <div
        className="mod-needle"
        style={{ ...tint(color), transform: 'rotate(' + (-138 + 276 * value) + 'deg)' }}
      >
        <i />
      </div>
      <div className="mapped">
        {mapped.map(
          (on, i) =>
            on && (
              <b key={i} style={{ color: lfoColors[i], opacity: mods[i]?.on ? 1 : 0.5 }}>
                {i === 2 ? 'AT' : i + 1}
              </b>
            ),
        )}
      </div>
    </>
  ) : null
}
