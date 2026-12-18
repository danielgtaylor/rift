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

type Source = 'Touch size' | 'Force Touch' | 'Pen' | 'Pressure'
export type Reading = { source: Source; value: number }

// A contact patch depends on finger size. Keep this estimate opt-in.
export let estimateTouch = false
export function setEstimateTouch(enabled: boolean) {
  estimateTouch = enabled
  try {
    localStorage.setItem(storageName + '.touchSize', String(enabled))
  } catch {}
}

function reading(source: Source, raw: number): Reading | undefined {
  if (!response || !Number.isFinite(raw)) return
  const value = clamp(raw)
  return { source, value: Math.round(100 * value ** [1, 0.58, 1, 1.65][response]) / 100 }
}

// Width and height are diameters in CSS pixels. A small fingertip and a
// flattened finger can have very different contact areas at the same force.
export function contactSize(width: number, height: number) {
  if (!estimateTouch || !(width > 2 && height > 2)) return
  const span = response === 3 ? 46 : 32
  return reading('Touch size', (Math.sqrt(width * height) - 6) / span)
}

export function pointerReading(
  e: Pick<PointerEvent, 'pressure' | 'pointerType' | 'width' | 'height'>,
  prior?: Reading,
) {
  const p = e.pressure
  // Non-pressure pointer devices report exactly 0.5 while held.
  if (p > 0 && p <= 1 && (p !== 0.5 || prior?.source === 'Pressure' || prior?.source === 'Pen'))
    return reading(e.pointerType === 'pen' ? 'Pen' : 'Pressure', p)
  if (e.pointerType === 'touch' && (!prior || prior.source === 'Touch size'))
    return contactSize(e.width, e.height)
}

export function trackpadReading(force: number, click = 1, deepClick = 2) {
  if (!(force >= click && deepClick > click)) return
  return reading('Force Touch', (force - click) / (deepClick - click))
}

interface Contact {
  target: EventTarget | null
  x: number
  y: number
  type: string
  touchId?: number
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
  const contact: Contact = {
    target: surface(e.target),
    x: e.clientX,
    y: e.clientY,
    type: e.pointerType,
    current: pointerReading(e),
    update,
  }
  contacts.set(e.pointerId, contact)
  // Touch and pointer events can arrive in either order in WebKit.
  if (e.pointerType === 'touch') {
    for (const t of touches.values())
      if (match(t) === contact) contact.current = touchReading(t, contact.current) ?? contact.current
  }
  return contact.current
}

const touches = new Map<number, Touch>()
function match(t: Touch) {
  // Touch.identifier and pointerId need not agree. Associate once, even
  // for adjacent fingers playing the same key, then follow the identifier.
  let nearest: Contact | undefined,
    distance = 24
  for (const c of contacts.values()) {
    if (c.type !== 'touch') continue
    if (c.touchId === t.identifier) return c
    if (c.touchId !== undefined || c.target !== surface(t.target)) continue
    const d = Math.hypot(c.x - t.clientX, c.y - t.clientY)
    if (d < distance) {
      nearest = c
      distance = d
    }
  }
  if (nearest) nearest.touchId = t.identifier
  return nearest
}
function touchReading(t: Touch, prior?: Reading) {
  if (prior?.source === 'Pen') return
  if (t.force > 0 && t.force <= 1 && (t.force !== 0.5 || prior?.source === 'Pressure'))
    return reading('Pressure', t.force)
  if (prior?.source !== 'Pressure') return contactSize(t.radiusX * 2, t.radiusY * 2)
}
function touchInput(e: TouchEvent) {
  for (const t of Array.from(e.changedTouches)) {
    if (e.type === 'touchend' || e.type === 'touchcancel') {
      touches.delete(t.identifier)
      continue
    }
    if (!response || !surface(t.target)) continue
    touches.set(t.identifier, t)
    const c = match(t)
    if (c) change(c, touchReading(t, c.current))
  }
}
function trackpad(next?: Reading) {
  for (const c of contacts.values()) if (c.type === 'mouse') change(c, next)
}

export function resetContacts() {
  contacts.clear()
  touches.clear()
}

export function connectPressure() {
  try {
    estimateTouch = localStorage.getItem(storageName + '.touchSize') === 'true'
    const saved = responses.indexOf(localStorage.getItem(storageName + '.pressure') ?? '')
    if (saved >= 0) response = saved
  } catch {}
  const passive = { capture: true, passive: true }
  window.addEventListener(
    'pointermove',
    (e) => {
      const c = contacts.get(e.pointerId)
      if (!c) return
      c.x = e.clientX
      c.y = e.clientY
      change(c, pointerReading(e, c.current))
    },
    passive,
  )
  const finish = (e: PointerEvent) => contacts.delete(e.pointerId)
  window.addEventListener('pointerup', finish, passive)
  window.addEventListener('pointercancel', finish, passive)
  window.addEventListener('lostpointercapture', finish, passive)
  for (const name of ['touchstart', 'touchmove', 'touchend', 'touchcancel', 'touchforcechange'])
    window.addEventListener(name, touchInput as EventListener, passive)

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
