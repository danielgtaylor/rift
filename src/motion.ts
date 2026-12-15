import { clamp } from './model.ts'

const rad = Math.PI / 180
// Project gravity onto the current screen axes. Using gamma directly would
// invert the gesture after a rotation and jump at the ±90 degree boundary.
export function screenTilt(beta: number, gamma: number, angle: number) {
  const x = Math.sin(gamma * rad) * Math.cos(beta * rad)
  const y = Math.sin(beta * rad)
  const z = Math.cos(gamma * rad) * Math.cos(beta * rad)
  const c = Math.cos(angle * rad),
    s = Math.sin(angle * rad)
  return { angle, roll: Math.asin(clamp(x * c + y * s, -1, 1)) / rad, lean: Math.atan2(y * c - x * s, z) / rad }
}

// Keep fingers steady near centre. The full range needs only a small tilt.
export function deflection(delta: number) {
  const degrees = ((delta + 540) % 360) - 180
  return Math.sign(degrees) * clamp((Math.abs(degrees) - 2) / 18)
}

type Position = ReturnType<typeof screenTilt>
class Tilt {
  status: 'off' | 'asking' | 'waiting' | 'on' | 'denied' | 'missing' = 'off'
  range = 2
  velocity = true
  x = 0
  y = 0
  private origin?: Position
  private last?: Position
  private timer = 0
  onChange?: () => void
  onBend?: (value: number) => void

  get bend() {
    return this.range * this.x
  }
  strike(velocity: number) {
    if (this.status !== 'on' || !this.velocity) return velocity
    // Leave headroom for a louder hit even at the bottom of a white key.
    return clamp(velocity * 0.72 + 0.11 + this.y * (this.y > 0 ? 0.28 : 0.54), 0.06, 1)
  }
  update() {
    this.onBend?.(this.bend)
    this.onChange?.()
  }
  center() {
    this.origin = this.last
    this.x = this.y = 0
    this.update()
  }
  private read = (e: DeviceOrientationEvent) => {
    if (document.hidden || !Number.isFinite(e.beta) || !Number.isFinite(e.gamma)) return
    // WebKit can report a landscape-relative screen.angle even in portrait.
    // Its legacy window angle follows the portrait sensor frame.
    const angle = window.orientation ?? screen.orientation?.angle ?? 0
    const current = (this.last = screenTilt(e.beta!, e.gamma!, angle))
    if (this.status === 'waiting') {
      clearTimeout(this.timer)
      this.status = 'on'
      document.documentElement.classList.add('tilt-on')
    }
    if (!this.origin || this.origin.angle !== angle) return this.center()
    this.x = deflection(this.origin.roll - current.roll)
    this.y = deflection(this.origin.lean - current.lean)
    this.update()
  }
  private recenter = () => {
    this.last = undefined
    this.center()
    if (this.status === 'waiting') {
      clearTimeout(this.timer)
      if (!document.hidden) this.timer = window.setTimeout(() => this.stop('missing'), 5000)
    }
  }
  stop(reason: 'off' | 'missing' | 'denied' = 'off') {
    clearTimeout(this.timer)
    window.removeEventListener('deviceorientation', this.read)
    document.removeEventListener('visibilitychange', this.recenter)
    document.documentElement.classList.remove('tilt-on')
    this.status = reason
    this.recenter()
  }
  async enable() {
    const source = window.DeviceOrientationEvent as
      (typeof DeviceOrientationEvent & { requestPermission?: () => Promise<string> }) | undefined
    if (!source) return this.stop('missing')
    this.status = 'asking'
    this.onChange?.()
    try {
      if (source.requestPermission && (await source.requestPermission()) !== 'granted') return this.stop('denied')
      this.status = 'waiting'
      document.addEventListener('visibilitychange', this.recenter)
      window.addEventListener('deviceorientation', this.read)
      this.recenter()
    } catch {
      this.stop('denied')
    }
  }
}
export const tilt = new Tilt()
