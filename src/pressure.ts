import { trackpadForce } from '../vmkit/web/controls.ts'
import { clamp } from './model.ts'
import { storageName } from './storage.ts'

export const responses = ['Off', 'Light', 'Normal', 'Firm']
export let response = 2
export function setResponse(index: number) {
  if (!responses[index]) return
  response = index
  if (!index) resetContacts()
  try {
    localStorage.setItem(storageName + '.pressure', responses[index])
  } catch {
    // Still usable for this session when storage is disabled.
  }
}

type Source = 'Slide' | 'Force Touch' | 'Pen' | 'Pressure'
export type Reading = { source: Source; value: number }

function reading(source: Source, raw: number): Reading | undefined {
  if (!response || !Number.isFinite(raw)) return
  const value = clamp(raw)
  return { source, value: Math.round(100 * value ** [1, 0.58, 1, 1.65][response]) / 100 }
}

type Point = { x: number; y: number }

// One origin per finger. Leave room for natural movement on a tap, then
// traverse the full range in 75 CSS pixels, even above a short black key.
export function slideReading(origin: Point, y: number) {
  return reading('Slide', (origin.y - y - 5) / 75)
}

// Stay in the row where the finger landed. A vertical sweep can cross a
// black key without playing it. Sideways glissandos still change notes.
export function keyPoint(id: number, x: number, y: number) {
  const origin = contacts.get(id)?.origin
  return origin ? { x: Math.abs(x - origin.x) < 10 ? origin.x : x, y: origin.y } : { x, y }
}

export function pointerReading(e: Pick<PointerEvent, 'pressure' | 'pointerType'>, prior?: Reading) {
  if (e.pointerType === 'touch') return
  const p = e.pressure
  // Non-pressure pointer devices report exactly 0.5 while held.
  if (p > 0 && p <= 1 && (p !== 0.5 || prior?.source === 'Pressure' || prior?.source === 'Pen'))
    return reading(e.pointerType === 'pen' ? 'Pen' : 'Pressure', p)
}

export function trackpadReading(force: number, click = 1, deepClick = 2) {
  if (force < click) return
  const level = trackpadForce(force, click, deepClick)
  if (level !== undefined) return reading('Force Touch', level)
}

interface Contact {
  type: string
  origin?: Point
  current?: Reading
  update: (r: Reading) => void
}

const playable = '.key,.punch-play,.pressure-test'
function surface(target: EventTarget | null) {
  return target instanceof Element ? target.closest(playable) : null
}
const contacts = new Map<number, Contact>()
function change(c: Contact, next?: Reading) {
  if (!next || (c.current?.source === next.source && c.current.value === next.value)) return
  c.current = next
  c.update(next)
}
export function currentPressure(id: number) {
  return contacts.get(id)?.current
}

export function followPressure(e: PointerEvent, update: Contact['update']) {
  if (!response) return
  const type = e.pointerType
  // Punch pads already use both axes. Fingers play them at full mix.
  if (type === 'touch' && !surface(e.target)?.matches('.key,.pressure-test')) return
  const origin = type === 'touch' ? { x: e.clientX, y: e.clientY } : undefined
  const current = origin ? slideReading(origin, e.clientY) : pointerReading(e)
  contacts.set(e.pointerId, { type, origin, current, update })
  return current
}

function trackpad(next?: Reading) {
  for (const c of contacts.values()) if (c.type === 'mouse') change(c, next)
}

export function resetContacts() {
  contacts.clear()
}

export function connectPressure() {
  try {
    const saved = responses.indexOf(localStorage.getItem(storageName + '.pressure') ?? '')
    if (saved >= 0) response = saved
  } catch {}
  const passive = { capture: true, passive: true }
  window.addEventListener(
    'pointermove',
    (e) => {
      const c = contacts.get(e.pointerId)
      if (!c) return
      change(c, c.origin ? slideReading(c.origin, e.clientY) : pointerReading(e, c.current))
    },
    passive,
  )
  const finish = (e: PointerEvent) => contacts.delete(e.pointerId)
  window.addEventListener('pointerup', finish, passive)
  window.addEventListener('pointercancel', finish, passive)
  window.addEventListener('lostpointercapture', finish, passive)

  // Claim Safari force clicks only on playable surfaces.
  window.addEventListener(
    'webkitmouseforcewillbegin',
    (e) => {
      if (response && surface(e.target)) e.preventDefault()
    },
    true,
  )
  window.addEventListener(
    'webkitmouseforcechanged',
    (e) => {
      const mouse = MouseEvent as typeof MouseEvent & {
        WEBKIT_FORCE_AT_MOUSE_DOWN?: number
        WEBKIT_FORCE_AT_FORCE_MOUSE_DOWN?: number
      }
      trackpad(
        trackpadReading(
          (e as MouseEvent & { webkitForce: number }).webkitForce,
          mouse.WEBKIT_FORCE_AT_MOUSE_DOWN,
          mouse.WEBKIT_FORCE_AT_FORCE_MOUSE_DOWN,
        ),
      )
    },
    true,
  )
  const bridge = (window as Window & { riftTrackpad?: { listen: (cb: (pressure: number) => void) => void } })
    .riftTrackpad
  bridge?.listen((value) => trackpad(reading('Force Touch', value)))
}
