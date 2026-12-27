import { makeHand } from './steady'

/** Mouse, keyboard and pointer lock. Falls back to edge steering where pointer lock is missing. */
export function makeInput(el: HTMLElement) {
  const down = new Set<string>()
  const pressed = new Set<string>()
  const s = {
    dx: 0,
    dy: 0,
    wheel: 0,
    fire: false,
    aim: false,
    x: 0,
    y: 0,
    locked: false,
    live: false,
    /** On foot the right button aims instead of tracking. */
    ground: false,
  }
  const hand = makeHand()
  let release: (() => void) | null = null
  let refused = false
  let failures = 0
  let promised = false
  const off = new AbortController()
  const on = <K extends keyof WindowEventMap>(name: K, f: (e: WindowEventMap[K]) => void) =>
    window.addEventListener(name, f, { signal: off.signal, passive: false })
  on('keydown', (e) => {
    if (!s.live || e.metaKey || e.ctrlKey) return
    if (/^(Space|Tab|Arrow|Digit)/.test(e.code)) e.preventDefault()
    if (!e.repeat) pressed.add(e.code)
    down.add(e.code)
  })
  on('keyup', (e) => {
    // macOS sends no keyup for keys released while Command is down.
    if (e.code.startsWith('Meta')) down.clear()
    down.delete(e.code)
  })
  on('blur', () => (down.clear(), (s.fire = s.aim = false)))
  on('mousemove', (e) => {
    if (!s.live) return
    s.dx += e.movementX
    s.dy += e.movementY
    s.x = (e.clientX / innerWidth) * 2 - 1
    s.y = (e.clientY / innerHeight) * 2 - 1
  })
  on('mousedown', (e) => {
    if (!s.live) return
    if (!s.locked) {
      lock()
      if (!refused) return
    }
    if (e.button === 0) ((s.fire = true), pressed.add('Fire'))
    if (e.button === 2) s.ground ? (s.aim = true) : pressed.add('KeyR')
  })
  on('mouseup', (e) => {
    if (e.button === 0) s.fire = false
    if (e.button === 2) s.aim = false
  })
  on('contextmenu', (e) => void (s.live && e.preventDefault()))
  on('wheel', (e) => {
    if (!s.live) return
    e.preventDefault()
    s.wheel += Math.max(-1, Math.min(1, e.deltaY / 60))
  })
  document.addEventListener(
    'pointerlockchange',
    () => {
      const was = s.locked
      s.locked = document.pointerLockElement === el
      // The lock can be granted after the game has already paused.
      if (s.locked && !s.live) return void document.exitPointerLock()
      if (s.locked) ((refused = false), (failures = 0))
      if (was && !s.locked && s.live) release?.()
    },
    { signal: off.signal },
  )
  document.addEventListener('pointerlockerror', () => promised || fail(), { signal: off.signal })
  function lock() {
    if (!el.requestPointerLock) return void (refused = true)
    // Browsers refuse for a moment after Escape. The next click tries again.
    const asked = el.requestPointerLock() as Promise<void> | undefined
    // Older browsers only send the error event; newer ones do both.
    promised = !!asked
    asked?.catch((e: Error) => fail(e.name === 'NotSupportedError'))
  }
  /** After a few refusals the free cursor takes over; a later click may still lock. */
  function fail(sure = false) {
    if (sure || ++failures > 3) refused = true
  }
  return {
    state: s,
    held: (...codes: string[]) => codes.some((c) => down.has(c)),
    axis: (minus: string[], plus: string[]) =>
      (plus.some((c) => down.has(c)) ? 1 : 0) - (minus.some((c) => down.has(c)) ? 1 : 0),
    hit: (...codes: string[]) => codes.some((c) => pressed.has(c)),
    /** Mouse travel in pixels for this frame. Call once a frame. */
    look(dt: number) {
      if (s.locked || !refused) return hand.take(s.dx, s.dy, dt)
      // Free cursor: moving it steers, and resting near an edge keeps turning.
      const push = (v: number) => Math.sign(v) * Math.max(0, Math.abs(v) - 0.62) * 2600 * dt
      return hand.take(s.dx + push(s.x), s.dy + push(s.y), dt)
    },
    endFrame() {
      s.dx = s.dy = s.wheel = 0
      pressed.clear()
    },
    start(onRelease: () => void) {
      s.live = true
      hand.reset()
      release = onRelease
      lock()
    },
    stop() {
      s.live = false
      s.fire = s.aim = false
      down.clear()
      pressed.clear()
      if (document.pointerLockElement) document.exitPointerLock()
    },
    dispose: () => off.abort(),
  }
}
export type Input = ReturnType<typeof makeInput>
