// Reload after an isolated crash. The third within a minute needs a person to
// decide, so a project that always crashes cannot reload forever.
class Recovery {
  constructor(limit = 3, period = 60000) {
    this.limit = limit
    this.period = period
    this.crashes = []
  }
  shouldReload(now = Date.now()) {
    this.crashes = this.crashes.filter((time) => now - time < this.period)
    this.crashes.push(now)
    return this.crashes.length < this.limit
  }
  reset() {
    this.crashes = []
  }
}
module.exports = { Recovery }
