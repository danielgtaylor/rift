type Point = Pick<PointerEvent, 'pointerId' | 'pointerType' | 'isPrimary' | 'clientX' | 'clientY'>

const travel = 10
const clickWindow = 1000

// Browsers send a click only for a lone finger. This recognizes a clean tap by
// any further finger, and drops the click if the browser delivers one as well.
export class SecondTap {
  private start?: { id: number; x: number; y: number }
  private tapped = -Infinity

  down(e: Point) {
    // A new press owns the next click, however soon it follows a second-finger tap.
    this.tapped = -Infinity
    if (e.pointerType === 'touch' && !e.isPrimary)
      this.start = { id: e.pointerId, x: e.clientX, y: e.clientY }
  }
  move(e: Point) {
    const { start } = this
    if (start?.id === e.pointerId && Math.hypot(e.clientX - start.x, e.clientY - start.y) > travel)
      this.start = undefined
  }
  cancel(id: number) {
    if (this.start?.id === id) this.start = undefined
  }
  // True when lifting this finger should activate the button.
  up(e: Point & { timeStamp: number }, inside: boolean) {
    this.move(e)
    if (this.start?.id !== e.pointerId) return false
    this.start = undefined
    if (!inside) return false
    this.tapped = e.timeStamp
    return true
  }
  // True unless this click repeats a tap that already activated the button.
  // Keyboard and assistive clicks have no click count and always pass.
  click(e: { detail: number; timeStamp: number }) {
    if (e.detail === 0) return true
    const repeat = e.timeStamp - this.tapped < clickWindow
    this.tapped = -Infinity
    return !repeat
  }
}
