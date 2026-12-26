/** What the back seat sees on its glass: the pod's symbols, the scope and the two station panels. */
import './wso.css'
import { clamp } from './util'

export type Mark = {
  x: number
  y: number
  w: number
  h: number
  label: string
  detail: string
  kind: 'target' | 'threat' | 'air' | 'unknown' | 'civil' | 'friend'
  tracked: boolean
}
export type Blip = { bearing: number; distance: number; kind: Mark['kind'] | 'missile' | 'pilot' }
export type Glass = {
  view: 'pod' | 'seat'
  mode: string
  sensor: number
  zoom: string
  zoomStep: number
  bearing: number
  elevation: number
  /** Metres to what the sight rests on */
  range: number | null
  hold: 'TRACK' | 'GROUND' | 'SKY' | 'MASKED'
  /** Where the sight's centre is on screen; the pod's is the middle */
  centre: { x: number; y: number }
  /** Angle of the horizon in the picture */
  roll: number
  marks: Mark[]
  markCount: number
  /** Arrow at the edge toward something off screen */
  arrow: { angle: number; label: string } | null
  lock: number
  ident: { progress: number; text: string } | null
  /** Where an unguided bomb would fall now */
  fall: { x: number; y: number; ready: boolean } | null
  cue: { text: string; tone: '' | 'ready' | 'warn' | 'bad' | 'hot' }
  weapons: { name: string; ammo: number; ready: number }[]
  weapon: number
  flares: number
  jammer: { charge: number; on: boolean; hot: boolean }
  hull: number
  fuel: number
  pilot: { phase: string; say: string; urgent: boolean; speed: number; height: number; heading: number }
  blips: Blip[]
  blipCount: number
  /** Line of sight relative to the nose, for the scope's cone */
  look: number
  fov: number
  /** Seconds a kill or hit banner has left */
  flash: { text: string; left: number; tone: 'good' | 'bad' }
  missiles: number
}

const INK = '#b4f7da'
const AMBER = '#f8bc56'
const RED = '#ff7072'
const DARK = 'rgba(3,10,10,.78)'
const COLOUR: Record<Blip['kind'], string> = {
  target: AMBER,
  threat: '#ff9d5c',
  air: RED,
  unknown: '#e9f1f7',
  civil: '#b8c4cc',
  friend: '#64afff',
  missile: RED,
  pilot: INK,
}
const TAU = Math.PI * 2
const DEG = 180 / Math.PI
const pad = (n: number, w = 3) => String(Math.round(n)).padStart(w, '0')
const km = (m: number) => (m < 1000 ? `${Math.round(m / 10) * 10} m` : `${(m / 1000).toFixed(1)} km`)

export function makeGlass(view: HTMLElement) {
  const host = view.parentElement!
  const root = document.createElement('div')
  root.className = 'wso'
  root.setAttribute('aria-label', 'Weapons officer station')
  root.innerHTML = `
    <div class="wso-bezel"></div>
    <div class="wso-keys" aria-hidden="true"><i></i><i></i><i></i></div>
    <div class="wso-keys far" aria-hidden="true"><i></i><i></i><i></i></div>
    <canvas></canvas>
    <div class="wso-strip">
      <div><span>SENSOR</span><u></u></div><div><span>FIELD</span><u></u></div><div><span>BEARING</span><u></u></div>
      <div><span>ELEVATION</span><u></u></div><div><span>SLANT RANGE</span><u></u></div><div><span>STABILISED</span><u></u></div>
    </div>
    <section class="wso-front">
      <header><b>Front seat</b><span></span></header>
      <p class="wso-say" role="status"></p>
      <div class="wso-flight">
        <div><span>KM/H</span><u></u></div><div><span>HEIGHT M</span><u></u></div><div><span>HEADING</span><u></u></div>
      </div>
    </section>
    <section class="wso-arms">
      <header><b>Your station</b><span>Weapons officer</span></header>
      <ol>${[1, 2, 3].map((n) => `<li><kbd>${n}</kbd><u></u><u></u><i></i></li>`).join('')}</ol>
      <div class="wso-cue"></div>
      <div class="wso-systems">
        <div>Flares <em></em></div><div>Jammer <em></em></div><div>Airframe <em></em></div><div>Fuel <em></em></div>
      </div>
    </section>`
  for (const u of root.querySelectorAll('u')) u.style.textDecoration = 'none'
  // Under the shared overlay, so menus, radio captions and objectives stay on top.
  host.insertBefore(root, view.nextSibling)
  host.classList.add('wso-on')

  const canvas = root.querySelector('canvas')!
  const c = canvas.getContext('2d')!
  const strip = [...root.querySelectorAll<HTMLElement>('.wso-strip div')]
  const stripText = strip.map((d) => d.querySelector('u')!)
  const phase = root.querySelector<HTMLElement>('.wso-front header span')!
  const sayLine = root.querySelector<HTMLElement>('.wso-say')!
  const flight = [...root.querySelectorAll<HTMLElement>('.wso-flight u')]
  const rows = [...root.querySelectorAll<HTMLElement>('.wso-arms li')]
  const rowText = rows.map((r) => [...r.querySelectorAll('u')])
  const rowBar = rows.map((r) => r.querySelector('i')!)
  const cue = root.querySelector<HTMLElement>('.wso-cue')!
  const systems = [...root.querySelectorAll<HTMLElement>('.wso-systems div')]
  const keys = [...root.querySelectorAll<HTMLElement>('.wso-keys')].map((k) => [...k.children])

  let W = 0,
    H = 0,
    s = 1
  function resize() {
    W = root.clientWidth
    H = root.clientHeight
    if (!W || !H) return
    s = clamp(Math.min(W / 1600, H / 900), 0.8, 1.6)
    root.style.fontSize = 14 * s + 'px'
    const ratio = Math.max(1, Math.min(devicePixelRatio, 2, Math.sqrt(5.2e6 / (W * H))))
    canvas.width = Math.round(W * ratio)
    canvas.height = Math.round(H * ratio)
    c.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0)
  }
  const watcher = new ResizeObserver(resize)
  watcher.observe(root)
  resize()

  const seen = new WeakMap<Element, string>()
  const set = (e: Element, v: string | number) => {
    const t = String(v)
    if (seen.get(e) === t) return
    seen.set(e, t)
    e.textContent = t
  }
  const tone = (e: HTMLElement, v: string) => e.dataset.tone !== v && (e.dataset.tone = v)

  const line = (colour: string, width = 1.5) => {
    c.lineWidth = (width + 2.6) * s
    c.strokeStyle = DARK
    c.stroke()
    c.lineWidth = width * s
    c.strokeStyle = colour
    c.stroke()
  }
  const text = (v: string, x: number, y: number, colour = INK, size = 12, align: CanvasTextAlign = 'left') => {
    c.font = `600 ${(size * s).toFixed(1)}px 'IBM Plex Mono', ui-monospace, monospace`
    c.textAlign = align
    c.lineWidth = 3.4 * s
    c.strokeStyle = DARK
    c.lineJoin = 'round'
    c.strokeText(v, x, y)
    c.fillStyle = colour
    c.fillText(v, x, y)
  }
  function corners(x: number, y: number, w: number, h: number, colour: string, width: number) {
    const k = Math.min(9 * s, w * 0.6)
    c.beginPath()
    for (const [a, b] of [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ]) {
      c.moveTo(x + a * w, y + b * h - b * k)
      c.lineTo(x + a * w, y + b * h)
      c.lineTo(x + a * w - a * k, y + b * h)
    }
    line(colour, width)
  }

  const taken: [number, number][] = []
  function marks(g: Glass) {
    taken.length = 0
    for (let i = 0; i < g.markCount; i++) {
      const m = g.marks[i]
      const colour = COLOUR[m.kind]
      const w = clamp(m.w, 10 * s, W * 0.3),
        h = clamp(m.h, 10 * s, H * 0.3)
      if (m.tracked) {
        // Track gates: heavy bars just outside the contact.
        c.beginPath()
        for (const d of [-1, 1]) {
          c.moveTo(m.x + d * (w + 8 * s), m.y - 7 * s)
          c.lineTo(m.x + d * (w + 8 * s), m.y + 7 * s)
          c.moveTo(m.x - 7 * s, m.y + d * (h + 8 * s))
          c.lineTo(m.x + 7 * s, m.y + d * (h + 8 * s))
        }
        line(colour, 3)
      }
      if (m.kind === 'air') {
        c.beginPath()
        c.moveTo(m.x, m.y - h - 4 * s)
        c.lineTo(m.x + w + 4 * s, m.y)
        c.lineTo(m.x, m.y + h + 4 * s)
        c.lineTo(m.x - w - 4 * s, m.y)
        c.closePath()
        line(colour, 1.7)
      } else corners(m.x, m.y, w, h, colour, m.kind === 'target' ? 2 : 1.4)
      // Labels never cover one another; the tracked one is listed first and always wins.
      const lx = m.x + w + 14 * s
      let ly = m.y - h
      // Unnamed contacts stay as brackets, and nothing is written under the panels.
      const hidden =
        !m.tracked &&
        ((lx < 310 * s && (ly < 170 * s || ly > H - 340 * s)) ||
          (lx > W - 290 * s && ly > H - 270 * s) ||
          (Math.abs(lx - W / 2) < 330 * s && ly > H - 150 * s))
      if (!m.label || hidden) continue
      if (!m.tracked && taken.some(([x, y]) => Math.abs(x - lx) < 120 * s && Math.abs(y - ly) < 28 * s))
        continue
      ly = clamp(ly, 90 * s, H - 20 * s)
      taken.push([lx, ly])
      text(m.label, lx, ly, colour, 12)
      text(m.detail, lx, ly + 14 * s, colour, 11)
    }
  }
  function reticle(g: Glass) {
    const { x, y } = g.centre
    const colour = g.lock >= 1 ? RED : g.hold === 'MASKED' ? AMBER : INK
    const gap = 14 * s,
      arm = 46 * s
    c.beginPath()
    for (const [a, b] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      c.moveTo(x + a * gap, y + b * gap)
      c.lineTo(x + a * arm, y + b * arm)
    }
    line(colour, 1.6)
    c.beginPath()
    c.arc(x, y, 1.6 * s, 0, TAU)
    line(colour, 2)
    if (g.view === 'seat') {
      c.beginPath()
      c.arc(x, y, 34 * s, 0, TAU)
      line(colour, 1.4)
    }
    if (g.lock > 0) {
      c.beginPath()
      c.arc(x, y, (g.lock >= 1 ? 58 : 100 - 42 * g.lock) * s, -Math.PI / 2, -Math.PI / 2 + TAU * g.lock)
      line(colour, 3)
      if (g.lock >= 1) text('LOCK', x, y - 68 * s, RED, 15, 'center')
    }
    if (g.ident) {
      const w = 150 * s
      c.fillStyle = DARK
      c.fillRect(x - w / 2, y + 66 * s, w, 5 * s)
      c.fillStyle = INK
      c.fillRect(x - w / 2, y + 66 * s, w * clamp(g.ident.progress), 5 * s)
      text(g.ident.text, x, y + 88 * s, INK, 12, 'center')
    }
    if (g.view === 'pod') {
      // Horizon tape at the sides of the reticle, so up stays obvious while the jet banks.
      c.save()
      c.translate(x, y)
      c.rotate(-g.roll)
      c.beginPath()
      for (const d of [-1, 1]) {
        c.moveTo(d * 170 * s, 0)
        c.lineTo(d * 240 * s, 0)
        c.lineTo(d * 240 * s, 7 * s)
      }
      line('rgba(180,247,218,.55)', 1.2)
      c.restore()
    }
  }
  function fall(g: Glass) {
    if (!g.fall) return
    const { x, y, ready } = g.fall
    const colour = ready ? AMBER : INK
    c.beginPath()
    c.moveTo(g.centre.x, g.centre.y)
    c.lineTo(x, y)
    c.setLineDash([5 * s, 7 * s])
    line(colour, 1)
    c.setLineDash([])
    c.beginPath()
    c.arc(x, y, 13 * s, 0, TAU)
    c.moveTo(x - 20 * s, y)
    c.lineTo(x - 6 * s, y)
    c.moveTo(x + 6 * s, y)
    c.lineTo(x + 20 * s, y)
    line(colour, 2)
    text('BOMB FALL', x, y + 30 * s, colour, 10.5, 'center')
  }
  function arrow(g: Glass) {
    if (!g.arrow) return
    const a = g.arrow.angle
    const r = Math.min(W, H) * 0.34
    const x = W / 2 + Math.cos(a) * r * 1.3,
      y = H / 2 + Math.sin(a) * r * 0.9
    c.save()
    c.translate(x, y)
    c.rotate(a)
    c.beginPath()
    c.moveTo(14 * s, 0)
    c.lineTo(-8 * s, -10 * s)
    c.lineTo(-3 * s, 0)
    c.lineTo(-8 * s, 10 * s)
    c.closePath()
    c.fillStyle = AMBER
    c.fill()
    line(AMBER, 1)
    c.restore()
    text(g.arrow.label, x, y + 28 * s, AMBER, 11, 'center')
  }
  /** Top-down picture with the nose upward: threats, targets and where the pod is looking. */
  function scope(g: Glass) {
    const r = 74 * s
    const x = 1.43 * 14 * s + r + 4 * s
    const panel = root.querySelector<HTMLElement>('.wso-front')!
    const y = panel.offsetTop - r - 14 * s
    c.beginPath()
    c.arc(x, y, r + 6 * s, 0, TAU)
    c.fillStyle = 'rgba(8,15,17,.82)'
    c.fill()
    const cone = Math.max(0.05, (g.fov / DEG) * 0.9)
    c.beginPath()
    c.moveTo(x, y)
    c.arc(x, y, r, g.look - Math.PI / 2 - cone / 2, g.look - Math.PI / 2 + cone / 2)
    c.closePath()
    c.fillStyle = 'rgba(180,247,218,.22)'
    c.fill()
    c.beginPath()
    c.arc(x, y, r, 0, TAU)
    c.moveTo(x + r / 2, y)
    c.arc(x, y, r / 2, 0, TAU)
    c.strokeStyle = 'rgba(130,190,168,.3)'
    c.lineWidth = 1.2 * s
    c.stroke()
    c.beginPath()
    c.moveTo(x, y - 7 * s)
    c.lineTo(x + 5 * s, y + 5 * s)
    c.lineTo(x - 5 * s, y + 5 * s)
    c.closePath()
    c.fillStyle = '#fff'
    c.fill()
    for (let i = 0; i < g.blipCount; i++) {
      const b = g.blips[i]
      const d = Math.min(1, Math.sqrt(b.distance / 9000)) * r
      const px = x + Math.sin(b.bearing) * d,
        py = y - Math.cos(b.bearing) * d
      c.fillStyle = c.strokeStyle = COLOUR[b.kind]
      if (b.kind === 'pilot') {
        c.lineWidth = 1.6 * s
        c.strokeRect(px - 6 * s, py - 6 * s, 12 * s, 12 * s)
        continue
      }
      c.beginPath()
      c.arc(px, py, (b.kind === 'target' || b.kind === 'air' ? 3.6 : 2.6) * s, 0, TAU)
      c.fill()
      if (b.kind === 'missile') {
        c.beginPath()
        c.arc(px, py, (6 + ((performance.now() / 90) % 5)) * s, 0, TAU)
        c.lineWidth = 1.4 * s
        c.stroke()
      }
    }
    text('9 km', x + 4 * s, y - r + 12 * s, '#83a99a', 9.5)
  }

  let said = '',
    fresh = 0
  return {
    root,
    draw(g: Glass, dt: number) {
      if (!W) resize()
      if (!W) return
      if (root.dataset.view !== g.view) root.dataset.view = g.view
      c.clearRect(0, 0, W, H)
      marks(g)
      fall(g)
      reticle(g)
      arrow(g)
      scope(g)
      if (g.flash.left > 0)
        text(g.flash.text, W / 2, H * 0.3, g.flash.tone === 'good' ? INK : RED, 22, 'center')
      if (g.missiles && performance.now() % 500 < 320)
        text('MISSILE INBOUND  —  F FLARES', W / 2, H * 0.24, RED, 20, 'center')

      set(stripText[0], g.mode)
      set(stripText[1], `${g.zoom} ${g.fov.toFixed(0)}°`)
      set(stripText[2], pad((((g.bearing * DEG) % 360) + 360) % 360) + '°')
      set(stripText[3], (g.elevation < 0 ? '−' : '+') + pad(Math.abs(g.elevation * DEG), 2) + '°')
      set(stripText[4], g.range === null ? '— — —' : km(g.range))
      set(stripText[5], g.hold)
      tone(strip[5], g.hold === 'TRACK' ? 'track' : g.hold === 'MASKED' ? 'warn' : '')

      set(phase, g.pilot.phase)
      if (g.pilot.say !== said) ((said = g.pilot.say), (fresh = 1.6))
      fresh -= dt
      sayLine.classList.toggle('fresh', fresh > 0)
      tone(sayLine, g.pilot.urgent ? 'bad' : '')
      set(sayLine, said)
      set(flight[0], Math.round(g.pilot.speed * 3.6))
      set(flight[1], Math.round(g.pilot.height / 5) * 5)
      set(flight[2], pad((((g.pilot.heading * DEG) % 360) + 360) % 360) + '°')

      g.weapons.forEach((w, i) => {
        set(rowText[i][0], w.name)
        set(rowText[i][1], w.ammo)
        rowBar[i].style.transform = `scaleX(${clamp(w.ready).toFixed(2)})`
        const state = (i === g.weapon ? 'on ' : '') + (w.ammo <= 0 ? 'empty' : '')
        if (rows[i].className !== state) rows[i].className = state
      })
      set(cue, g.cue.text)
      tone(cue, g.cue.tone)
      const values: [string, string][] = [
        [String(g.flares), g.flares === 0 ? 'bad' : g.flares < 6 ? 'warn' : ''],
        [
          g.jammer.hot ? 'HOT' : g.jammer.on ? 'ON ' + Math.round(g.jammer.charge * 100) + '%' : 'READY',
          g.jammer.hot ? 'bad' : g.jammer.on ? 'on' : '',
        ],
        [Math.round(g.hull * 100) + '%', g.hull < 0.35 ? 'bad' : g.hull < 0.7 ? 'warn' : ''],
        [Math.round(g.fuel * 100) + '%', g.fuel < 0.2 ? 'warn' : ''],
      ]
      values.forEach(([v, t], i) => {
        set(systems[i].querySelector('em')!, v)
        tone(systems[i], t)
      })
      for (const column of keys)
        column.forEach((k, i) => k.classList.toggle('on', i === (column === keys[0] ? g.sensor : g.zoomStep)))
    },
    dispose() {
      watcher.disconnect()
      root.remove()
      host.classList.remove('wso-on')
    },
  }
}
