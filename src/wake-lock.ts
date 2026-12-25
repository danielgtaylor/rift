interface Lock {
  release(): Promise<void>
  addEventListener(type: 'release', listener: () => void): void
}

// Keep the screen on only while it is wanted. The browser drops the lock
// whenever the page is hidden, so call update() when it becomes visible again.
export class WakeLock {
  private request: () => Promise<Lock>
  private available: () => boolean
  private wanted = false
  private pending = false
  private lock?: Lock

  constructor(request: () => Promise<Lock>, available: () => boolean) {
    this.request = request
    this.available = available
  }

  set(wanted: boolean) {
    if (wanted === this.wanted) return
    this.wanted = wanted
    void this.update()
  }

  async update() {
    if (!this.wanted) {
      const lock = this.lock
      this.lock = undefined
      await lock?.release().catch(() => {})
      return
    }
    if (this.lock || this.pending || !this.available()) return
    this.pending = true
    try {
      const lock = await this.request()
      // Playback can stop while the request is pending.
      if (!this.wanted) await lock.release()
      else {
        this.lock = lock
        lock.addEventListener('release', () => {
          if (this.lock === lock) this.lock = undefined
        })
      }
    } catch {
      // Low Power Mode or a browser setting can refuse. Playback continues as usual.
    } finally {
      this.pending = false
    }
  }
}
