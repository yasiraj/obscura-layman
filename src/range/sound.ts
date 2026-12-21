/** Original synthesized interface tones. No external audio or volume changes. */
export function cue(ctx: AudioContext, name: 'ready' | 'launch' | 'hit') {
  const start = ctx.currentTime
  const notes =
    name === 'hit'
      ? [
          [492, 660, 0.18, 0],
          [659, 880, 0.34, 0.115],
        ]
      : name === 'launch'
        ? [
            [940, 158, 0.38, 0],
            [145, 53, 0.29, 0.012],
          ]
        : [[529, 680, 0.105, 0]]
  for (const [from, to, duration, offset] of notes) {
    const oscillator = ctx.createOscillator(),
      gain = ctx.createGain()
    oscillator.type = 'sine'
    const t = start + offset
    oscillator.frequency.setValueAtTime(from, t)
    oscillator.frequency.exponentialRampToValueAtTime(to, t + duration)
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(0.084, t + 0.018)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    oscillator.connect(gain).connect(ctx.destination)
    oscillator.start(t)
    oscillator.stop(t + duration + 0.01)
  }
}
