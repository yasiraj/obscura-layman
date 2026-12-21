import { clamp, duration, initialTime } from './geo'

/** All views read the same time. React can display whole seconds while a camera
 * samples a continuous timestamp on each animation frame. Rebase when a user
 * changes speed, even if the tab was backgrounded between display updates. */
export class Playhead {
  private start: number
  private base = initialTime
  private stamp: number
  private rate = 1
  private running = true
  private atLive = true
  constructor(private source = () => performance.now()) {
    this.start = this.stamp = source()
  }
  now = () => Math.min(duration, initialTime + (this.source() - this.start) / 1000)
  sample = () =>
    this.atLive
      ? this.now()
      : Math.min(duration, this.base + (this.running ? ((this.source() - this.stamp) * this.rate) / 1000 : 0))
  private rebase(t: number, running: boolean) {
    this.base = clamp(t, 0, duration)
    this.stamp = this.source()
    this.running = running
    this.atLive = false
    return this.base
  }
  seek = (t: number) => this.rebase(t, false)
  play = () => this.rebase(this.base >= duration ? 0 : this.base, true)
  pause = () => this.rebase(this.sample(), false)
  change = (rate: number) => {
    const t = this.rebase(this.sample(), this.running)
    this.rate = rate
    return t
  }
  goLive = () => {
    if (this.now() >= duration) this.start = this.source()
    this.stamp = this.source()
    this.rate = 1
    this.running = true
    this.atLive = true
    return this.sample()
  }
}
