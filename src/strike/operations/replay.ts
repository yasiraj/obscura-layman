/** North-up reconstruction from the real flight clock. The simulation has already stopped. */
import { icon } from '../icons'
import { clamp } from '../util'
import { sample, type FlightReplay, type TrackKind } from './record'
import './replay.css'

const clock = (t: number) =>
  Math.floor(t / 60) +
  ':' +
  Math.floor(t % 60)
    .toString()
    .padStart(2, '0')
const colours = { convoy: '#acddff', site: '#ffd29b', rescue: '#4fe7b0', camera: '#f7fbff', raider: '#ff757c' }
const names = { convoy: 'Convoy', site: 'Objective', rescue: 'Rescue', camera: 'Camera', raider: 'Raider' }
const tones = { note: '#f6c48a', good: '#60deb9', bad: '#ff8089' }
function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, ...content: (Node | string)[]) {
  const v = document.createElement(tag)
  v.className = cls
  v.append(...content)
  return v
}
const div = (cls: string, ...content: (Node | string)[]) => el('div', cls, ...content)
const write = (v: HTMLElement, s: string) => {
  if (v.textContent !== s) v.textContent = s
}
export function replayPanel(box: HTMLElement, flight: FlightReplay, press: () => void) {
  const report = box.querySelector<HTMLElement>('.report')!
  const foot = box.querySelector<HTMLElement>('.panel-foot')!
  const { extent, frames, events, chart } = flight
  const start = frames[0],
    end = frames.at(-1)!.t
  const view = el('canvas', 'rv-map')
  view.setAttribute('role', 'img')
  view.setAttribute('aria-label', 'Map of your flight over ' + flight.city + ', north up')
  const c = view.getContext('2d')!
  const position = el('input', 'rv-seek')
  position.type = 'range'
  position.min = '0'
  position.max = String(end)
  position.step = 'any'
  position.setAttribute('aria-label', 'Flight time')
  const button = (text: string, cls = '') => {
    const b = el('button', 'btn ' + cls, text)
    b.type = 'button'
    return b
  }
  const opener = button('Flight replay', 'rv-open')
  opener.prepend(icon('navigation'))
  foot.firstChild?.after(opener)
  const back = button('Report')
  back.prepend(icon('file-text'))
  const toggler = button('Play', 'rv-play')
  const speed = button('', 'rv-speed')
  const framing = button('Follow camera', 'rv-follow')
  const legend = div('rv-key')
  const kinds = new Set<TrackKind>()
  let xmin = Infinity,
    xmax = -Infinity,
    zmin = Infinity,
    zmax = -Infinity
  for (const f of frames)
    for (const p of f.points) {
      kinds.add(p.kind)
      xmin = Math.min(xmin, p.x)
      xmax = Math.max(xmax, p.x)
      zmin = Math.min(zmin, p.z)
      zmax = Math.max(zmax, p.z)
    }
  for (const kind of ['camera', 'convoy', 'site', 'rescue', 'raider'] as const) {
    if (!kinds.has(kind)) continue
    const entry = el('span', '', names[kind])
    entry.style.setProperty('--key', colours[kind])
    legend.append(entry)
  }
  const time = el('output', 'rv-time')
  const state = div('rv-status')
  const task = div('rv-task')
  const track = div('rv-track')
  const log = div('rv-log')
  const panel = div(
    'rv-panel',
    div('rv-head', div('rv-title', el('span', 'meta', 'Flight replay  /  ' + flight.city), task), back),
    div('rv-body', div('rv-plot', view, state), log),
    legend,
    div('rv-bar', toggler, div('rv-slider', track, position), time, speed, framing),
  )
  panel.hidden = true
  box.prepend(panel)
  let active = false,
    playing = false,
    follow = false,
    at = 0,
    request = 0,
    last = 0,
    index = -1,
    width = 0,
    height = 0
  const speeds = [1, 2, 4, 8, 16]
  let rate = end > 160 ? 3 : end > 65 ? 2 : 1
  speed.textContent = speeds[rate] + '×'
  speed.title = 'Playback speed'
  const ticks = events.map((e, i) => {
    const dot = el('i', '')
    dot.style.left = (100 * e.t) / Math.max(0.01, end) + '%'
    dot.style.backgroundColor = tones[e.tone]
    track.append(dot)
    const row = el('button', 'rv-event', el('time', '', clock(e.t)), el('span', '', e.title))
    row.type = 'button'
    row.style.setProperty('--event', tones[e.tone])
    row.onclick = () => {
      press()
      at = e.t
      pause()
      render(i)
    }
    log.append(row)
    return row
  })
  log.setAttribute('aria-label', 'Flight events')
  function draw() {
    const f = sample(flight, at)
    const focus = f.points[0] ?? start.points[0]
    const metres = follow
      ? clamp(1860 / f.zoom, 175, 830)
      : Math.max(zmax - zmin, ((xmax - xmin) * height) / width, 240) * 1.26
    const s = height / metres
    const cx = follow ? focus.x : (xmin + xmax) / 2
    const cz = follow ? focus.z : (zmin + zmax) / 2
    const x = (v: number) => width / 2 + (v - cx) * s
    const y = (v: number) => height / 2 + (v - cz) * s
    c.fillStyle = '#102232'
    c.fillRect(0, 0, width, height)
    c.globalAlpha = 0.8
    c.drawImage(chart, x(-extent / 2), y(-extent / 2), extent * s, extent * s)
    c.globalAlpha = 1
    const step = metres > 1100 ? 250 : metres > 500 ? 100 : 50
    c.beginPath()
    for (let a = Math.floor((cx - width / s / 2) / step) * step; a < cx + width / s / 2; a += step) {
      c.moveTo(x(a), 0)
      c.lineTo(x(a), height)
    }
    for (let a = Math.floor((cz - metres / 2) / step) * step; a < cz + metres / 2; a += step) {
      c.moveTo(0, y(a))
      c.lineTo(width, y(a))
    }
    c.strokeStyle = '#b8cee01a'
    c.lineWidth = 1
    c.stroke()
    // A short trail for each contact shows its course, even when the cursor is still.
    const trails = new Map<string, { x: number; z: number }>()
    for (let i = frames.length - 1; i >= 0; i--) {
      const a = frames[i]
      if (a.t > at) continue
      if (at - a.t > 14) break
      for (const v of a.points) {
        if (v.kind === 'site') continue
        const q = trails.get(v.id)
        if (q) {
          c.strokeStyle = colours[v.kind]
          c.lineWidth = v.kind === 'camera' ? 1.6 : 2.4
          c.globalAlpha = 0.74 * (1 - (at - a.t) / 14)
          c.beginPath()
          c.moveTo(x(q.x), y(q.z))
          c.lineTo(x(v.x), y(v.z))
          c.stroke()
        }
        trails.set(v.id, v)
      }
    }
    c.globalAlpha = 1
    for (let j = 0; j <= index; j++) {
      const mark = events[j]
      const a = x(mark.x),
        b = y(mark.z)
      c.strokeStyle = tones[mark.tone]
      c.lineWidth = j === index ? 2 : 1.3
      c.beginPath()
      c.arc(a, b, j === index ? 14 : 3, 0, Math.PI * 2)
      c.stroke()
    }
    for (let i = f.points.length - 1; i >= 0; i--) {
      const p = f.points[i],
        a = x(p.x),
        b = y(p.z)
      if (p.kind === 'camera') {
        const box = clamp((750 / f.zoom) * s, 15, height * 0.55)
        c.setLineDash([5, 3])
        c.strokeStyle = '#fff9'
        c.lineWidth = 1.1
        c.strokeRect(a - box * 0.78, b - box * 0.5, box * 1.56, box)
        c.setLineDash([])
        c.beginPath()
        c.moveTo(a - 9, b)
        c.lineTo(a + 9, b)
        c.moveTo(a, b - 9)
        c.lineTo(a, b + 9)
        c.strokeStyle = '#fff'
        c.lineWidth = 1.6
        c.stroke()
        continue
      }
      c.fillStyle = colours[p.kind]
      c.strokeStyle = '#0b1621'
      c.lineWidth = 1.5
      c.beginPath()
      if (p.kind === 'site') {
        c.moveTo(a, b - 7)
        c.lineTo(a + 7, b)
        c.lineTo(a, b + 7)
        c.lineTo(a - 7, b)
        c.closePath()
      } else if (p.kind === 'raider') {
        c.moveTo(a, b - 7)
        c.lineTo(a + 6, b + 5)
        c.lineTo(a - 6, b + 5)
        c.closePath()
      } else c.arc(a, b, p.kind === 'convoy' ? 4.5 : 6, 0, Math.PI * 2)
      c.fill()
      c.stroke()
    }
    c.fillStyle = '#f7fbff'
    c.font = '12px "IBM Plex Mono",monospace'
    c.fillText('N ↑', 14, 21)
    c.fillText(step + ' m', 14, height - 21)
    c.fillRect(14, height - 15, step * s, 2)
    write(task, f.step + 1 + ' / ' + flight.steps.length + '   ' + flight.steps[f.step])
    write(
      state,
      (flight.count ? f.fleet + ' of ' + flight.count + ' vehicles   ·   ' : '') +
        (kinds.has('raider') ? f.defended + ' stopped   ·   ' : '') +
        f.zoom.toFixed(1) +
        '×',
    )
  }
  function render(force?: number) {
    if (!active || !width || !height) return
    let j = force ?? events.length - 1
    if (force === undefined) while (j >= 0 && events[j].t > at + 0.00001) j--
    if (index !== j) {
      ticks[index]?.removeAttribute('aria-current')
      index = j
      if (j >= 0) {
        ticks[j].setAttribute('aria-current', 'step')
        if (playing || j === 0 || at === end) ticks[j].scrollIntoView({ block: 'nearest' })
      }
    }
    position.value = String(at)
    position.style.setProperty('--v', ((100 * at) / Math.max(0.01, end)).toFixed(2) + '%')
    position.setAttribute('aria-valuetext', clock(at) + ' of ' + clock(end))
    write(time, clock(at) + ' / ' + clock(end))
    draw()
  }
  function resize() {
    if (!active) return
    const dpr = Math.min(2, devicePixelRatio)
    width = view.clientWidth
    height = view.clientHeight
    view.width = Math.round(width * dpr)
    view.height = Math.round(height * dpr)
    c.setTransform(dpr, 0, 0, dpr, 0, 0)
    render()
  }
  function pause() {
    cancelAnimationFrame(request)
    playing = false
    write(toggler, at >= end ? 'Replay' : 'Play')
  }
  function advance(now: number) {
    if (!playing || !active) return
    at = Math.min(end, at + Math.max(0, Math.min(0.12, (now - last) / 1000)) * speeds[rate])
    last = now
    render()
    if (at < end) request = requestAnimationFrame(advance)
    else pause()
  }
  toggler.onclick = () => {
    press()
    if (playing) return pause()
    if (at >= end) at = 0
    playing = true
    write(toggler, 'Pause')
    last = performance.now()
    request = requestAnimationFrame(advance)
  }
  speed.onclick = () => {
    press()
    rate = (rate + 1) % speeds.length
    speed.textContent = speeds[rate] + '×'
  }
  framing.onclick = () => {
    press()
    follow = !follow
    framing.textContent = follow ? 'Full route' : 'Follow camera'
    render()
  }
  position.oninput = () => {
    at = +position.value
    pause()
    render()
  }
  position.onkeydown = (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault()
      at = clamp(at + (e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 10 : 1), 0, end)
      pause()
      render()
    }
  }
  const watch = new ResizeObserver(resize)
  const close = () => {
    pause()
    active = false
    panel.hidden = true
    report.hidden = foot.hidden = false
    box.classList.remove('rv-opened')
    watch.disconnect()
    opener.focus({ preventScroll: true })
  }
  back.onclick = () => {
    press()
    close()
  }
  panel.onkeydown = (e) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      close()
    }
    if (e.code === 'Space' && e.target === position) {
      e.preventDefault()
      toggler.click()
    }
  }
  opener.onclick = () => {
    press()
    report.hidden = foot.hidden = active = true
    panel.hidden = false
    box.classList.add('rv-opened')
    watch.observe(view)
    resize()
    toggler.focus({ preventScroll: true })
  }
  return () => {
    watch.disconnect()
    cancelAnimationFrame(request)
    box.classList.remove('rv-opened')
    panel.remove()
    opener.remove()
    report.hidden = foot.hidden = false
  }
}
