// Modes: title sound controls free menu-jet title-lantern title-shadow load-lantern load stop free-drone free-jet drone hunt danger ir jet bomb alarm pause win fail perf keys, each with an optional size, e.g. drone@1024x640
import { makeHud, type DroneView, type JetView, type Mark, type MapPoint, type Result } from '../../src/strike/hud'
import { lines } from '../../src/strike/script'
import { stories } from '../../src/strike/stories'
const host = document.getElementById('host')!, sky = document.getElementById('sky')!
const hud = makeHud(host)
// The game's own list, so the longest rows are tested
hud.controls([
    { group: 'Drone, Warden 3', items: [['Mouse', 'Move the camera'], ['Wheel', 'Zoom'], ['R or right click', 'Track what is under the reticle'], ['V', 'Colour, infrared, night'], ['W A S D', 'Move the drone'], ['E', 'Confirm identity'], ['C', 'Call the harbour patrol'], ['1 2 3', 'Choose a weapon'], ['Click', 'Fire'], ['T', 'Next moving target']] },
    { group: 'Jet, Tern 21', items: [['Mouse', 'Point where to fly'], ['A D and arrows', 'Fly by hand'], ['W S', 'Throttle'], ['Shift', 'Afterburner'], ['1 2 3', 'Choose a weapon'], ['Click', 'Fire'], ['R', 'Next target'], ['F', 'Flares'], ['J', 'Jammer'], ['C', 'Cockpit or outside view'], ['B', 'Look back']] },
    { group: 'Both', items: [['Esc or P', 'Pause']] },
  ])
const chart = document.createElement('canvas'); chart.width = chart.height = 256
{ const g = chart.getContext('2d')!; g.fillStyle = '#0b2233'; g.fillRect(0, 0, 256, 256); g.fillStyle = '#26343f'; g.beginPath(); g.moveTo(0, 0); g.lineTo(256, 0); g.lineTo(256, 120); g.bezierCurveTo(200, 110, 170, 160, 120, 140); g.bezierCurveTo(80, 128, 40, 170, 0, 150); g.fill(); g.fillStyle = '#3a4a57'; for (let i = 0; i < 70; i++) g.fillRect((i * 53) % 250, (i * 31) % 105, 9, 6) }
const marks = (n: number, W: number, H: number): Mark[] => Array.from({ length: n }, (_, i) => ({ x: W * (0.24 + ((i * 0.137) % 0.53)), y: H * (0.2 + ((i * 0.211) % 0.5)), w: 12 + (i % 4) * 9, h: 18 + (i % 3) * 8, name: ['Fish seller', 'Ferry passenger', 'Courier', 'Dock worker', 'Repair shed', 'Harbour van'][i % 6], distance: 380 + i * 71, side: (['civilian', 'civilian', 'network', 'civilian', 'network', 'friendly'] as const)[i % 6], selected: i === 4 }))
const points: MapPoint[] = Array.from({ length: 30 }, (_, i) => ({ x: ((i * 137) % 1400) - 700, z: ((i * 211) % 1200) - 750, side: (['civilian', 'civilian', 'civilian', 'network', 'civilian', 'friendly'] as const)[i % 6], selected: i === 3, label: i === 3 ? 'Shed' : i === 11 ? 'Base' : undefined }))
const drone = (W: number, H: number): DroneView => ({ sensor: 'colour', zoom: 4.2, altitude: 1240, speed: 46, heading: 0.82, range: 1842, laser: true, weapons: [{ name: 'Cannon, 30 mm', ammo: 240, ready: 1 }, { name: 'Small guided missile', ammo: 4, ready: 0.6 }, { name: 'Guided bomb', ammo: 0, ready: 1 }], weapon: 1, lock: 0.62, impact: -1, civilians: 0, blastRadius: 25, risk: 'clear', evidence: [{ name: 'Courier route', detail: 'Same three stops, twice an hour', progress: 1 }, { name: 'Phone call', detail: 'Listening to the caller', progress: 0.45 }, { name: 'Crates', detail: 'Not found yet', progress: 0 }], chain: 2, hold: { text: 'Listening', progress: 0.45 }, marks: marks(9, W, H), markCount: 9, map: { x: 40, z: -60, range: 900, heading: 0.82, fov: 0.6, aim: { x: 330, z: -380 }, points, count: 30, chart, extent: 2400 } })
const jet = (W: number, H: number): JetView => ({ chain: 3, pitch: 0.06, roll: 0.3, heading: 6.18, speed: 262, altitude: 1480, radarAltitude: 1475, floor: 60, verticalSpeed: 12, g: 2.4, throttle: 0.72, fov: 1.05, path: { x: W / 2 + 14, y: H / 2 + 46 }, target: { x: W * 0.59, y: H * 0.36, behind: false, name: 'Interceptor', distance: 4200, lock: 0.55, inRange: true }, bomb: null, weapons: [{ name: 'Cannon, 25 mm', ammo: 480, ready: 1 }, { name: 'Air-to-air missile', ammo: 4, ready: 1 }, { name: 'Penetrating bomb', ammo: 3, ready: 1 }], weapon: 1, flares: 12, jammer: { charge: 0.8, on: true, hot: false }, threats: [{ bearing: 0.5, distance: 0.7, kind: 'radar', tracking: true }, { bearing: -1.3, distance: 0.9, kind: 'sam', tracking: false }, { bearing: 0.3, distance: 0.4, kind: 'air', tracking: true }], threatCount: 3, fuel: 0.64, bingo: 0.25, damage: 0.12, waypoint: { name: 'Korvane reactor', distance: 18400, bearing: 6.4 }, pullUp: false, marks: [{ x: W * 0.4, y: H * 0.56, w: 22, h: 14, name: 'Coastal radar', distance: 6300, side: 'rival' }], markCount: 1 })
const win: Result = { won: true, reason: '', rating: 'A', score: 11650, accuracy: 0.82, seconds: 742, civilianDead: 0, civilianHurt: 0, rows: [{ label: 'Evidence', points: 1500 }, { label: 'Network stopped', points: 2900 }, { label: 'Base defence', points: 950 }, { label: 'Reactor site', points: 4400 }, { label: 'Air combat', points: 1800 }, { label: 'Accuracy', points: 820 }, { label: 'Civilian harm', points: 0 }, { label: 'Friendly losses', points: -600 }] }
const log: string[] = []
hud.on = { start: (s) => log.push('start ' + s.mode + ' ' + s.weather), settings: () => log.push('settings'), resume: () => log.push('resume'), retry: () => log.push('retry'), quit: () => log.push('quit'), next: () => log.push('next') }
const pick = (v: string) => host.querySelector<HTMLInputElement>(`input[value=${v}]`)!.click()
const tab = (n: string) => [...host.querySelectorAll<HTMLButtonElement>('[role=tab]')].find((b) => b.textContent === n)!.click()
const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
/** Visible text boxes that overlap another or leave the screen */
const problems = () => {
  const out: string[] = []
  const W = host.clientWidth, H = host.clientHeight
  const boxes = [...host.querySelectorAll<HTMLElement>('.flight .panel, .bottom > *, .risk, .toasts li, .alarm, .kills li, .dialog, .setup, .side-panel, .brand, .tabs, .topbar > .btn, .status, .load-box')].filter((e) => e.offsetParent && e.getClientRects().length && getComputedStyle(e).display !== 'none' && !(e.closest('.flight') && host.querySelector('.pause:not([hidden])'))).map((e) => { const b = e.getBoundingClientRect(), k = host.getBoundingClientRect().width / W; return [e.className || e.tagName, new DOMRect(b.x / k, b.y / k, b.width / k, b.height / k)] as [string, DOMRect] })
  if (host.querySelector('.flight:not([hidden])') && !host.querySelector('.pause:not([hidden])')) { const s = parseFloat(getComputedStyle(host.firstElementChild!).fontSize) / 14, size = 212 * s; boxes.push(['map', new DOMRect(20 * s, H - 20 * s - size, size, size)], ['tape', new DOMRect(W / 2 - 230 * s, 8 * s, 460 * s, 46 * s)], ['reticle', new DOMRect(W / 2 - 250 * s, H / 2 - 150 * s, 500 * s, 300 * s)]) }
  boxes.forEach(([n, a], i) => {
    if (a.left < -1 || a.top < -1 || a.right > W + 1 || a.bottom > H + 1) out.push(`${n} leaves the screen`)
    for (const [m, b] of boxes.slice(i + 1)) if (a.left < b.right - 1 && b.left < a.right - 1 && a.top < b.bottom - 1 && b.top < a.bottom - 1) out.push(`${n} x ${m}`)
  })
  for (const e of host.querySelectorAll<HTMLElement>('.dialog, .dialog-body, .report, .page, .topbar, .status, .btn, .headline, .readout, .option, .weapons li, .gauge, .control-list dt')) if (e.offsetParent && e.scrollWidth > e.clientWidth + 1 || e.offsetParent && /dialog|page|report/.test(e.className) && e.scrollHeight > e.clientHeight + 1) out.push(`${e.className} overflows`)
  return out
}
;(window as any).shot = async (full: string) => {
  const [mode, size] = full.split('@')
  const [w, h_] = size ? size.split('x').map(Number) : [innerWidth, innerHeight]
  // The page keeps its viewport; the host is laid out at the wanted size and shown scaled to fit.
  const k = Math.min(innerWidth / w, innerHeight / h_)
  for (const e of [host, sky]) Object.assign(e.style, { width: w + 'px', height: h_ + 'px', inset: '0 auto auto 0', transformOrigin: '0 0', transform: `scale(${k})` })
  sky.className = mode === 'ir' ? 'ir' : ['alarm', 'fail'].includes(mode) ? 'night' : ''
  await frame()
  const W = w, H = h_
  hud.result(null)
  let info: unknown = null
  if (/^(title|sound|controls|free|(title|load)-(lantern|shadow)|menu-jet)$/.test(mode)) {
    hud.show('title'); tab(mode === 'free' || mode === 'menu-jet' ? 'Free play' : 'Mission')
    hud.best(mode === 'title' ? {} : { harbour: 'A', lantern: 'S' })
    pick(mode.split('-')[1] === 'lantern' || mode.split('-')[1] === 'shadow' ? mode.split('-')[1] : 'harbour'); pick(mode === 'menu-jet' ? 'jet' : 'drone'); pick('strait')
    if (mode.startsWith('load')) hud.loading(0.42, stories[hud.settings.story].jet.place, stories[hud.settings.story].jet.loading)
    if (mode === 'sound') tab('Sound')
    if (mode === 'controls') tab('Controls')
  } else if (mode === 'load') hud.loading(0.42, 'Port Amara', 'Civilians move through the market all day. Wait for the street to clear before you release a weapon.')
  else if (mode === 'free-drone' || mode === 'free-jet') {
    // Free play: no evidence, no step bar, and crowded maps
    const near = ([['Workshop', 330, -380, 'network'], ['Skiff', 345, -372, 'network'], ['Lorry', 352, -352, 'network'], ['Base', 338, -400, 'friendly']] as const).map(([label, x, z, side], i): MapPoint => ({ label, x, z, side, selected: i === 1 }))
    if (mode === 'free-drone') { hud.show('drone'); hud.mission('Port Amara', 'Warden 3'); const v = drone(W, H); Object.assign(v, { evidence: [], chain: -1, hold: null }); v.map.points = near; v.map.count = 4; hud.drone(v, 0.016) }
    else { hud.show('jet'); hud.mission('Korvane', 'Tern 21'); const v = jet(W, H); v.chain = -1; v.threats = [{ bearing: 0.5, distance: 0.7, kind: 'radar', tracking: false }, { bearing: 0.52, distance: 0.72, kind: 'sam', tracking: true }, { bearing: 0.47, distance: 0.69, kind: 'air', tracking: false }, { bearing: -1, distance: 0.6, kind: 'sam', tracking: false }]; v.threatCount = 4; hud.jet(v, 0.016) }
    hud.objectives([{ text: mode === 'free-jet' ? 'Free flight: strike the site, fight the interceptors' : 'Free flight', done: false, progress: 0 }])
    hud.hints([['1–3', 'Weapon'], ['Click', 'Fire']])
  }
  else if (mode === 'stop') hud.loading(-1, 'The game could not start', 'Close other heavy apps and reload the page. Your settings are kept.')
  else if (['drone', 'danger', 'ir', 'pause', 'win', 'perf'].includes(mode)) {
    hud.show('drone'); hud.mission('Operation Glass Harbour', 'Warden 3')
    hud.objectives([{ text: 'Follow the courier in the green vest', done: true, progress: 1 }, { text: 'Listen in on the lookout’s phone call', done: false, progress: 0.45 }, { text: 'Watch the crates in infrared', done: false, progress: 0 }])
    hud.hints([['E', 'Mark'], ['V', 'Sensor'], ['Wheel', 'Zoom'], ['Click', 'Fire']])
    const v = drone(W, H)
    hud.caption(lines.callHint, 9)
    if (mode === 'danger') { Object.assign(v, { civilians: 6, risk: 'danger', lock: 1, impact: 8.4, chain: 4, hold: null, markCount: 24 }); v.marks = marks(24, W, H); hud.caption(lines.identified, 9); hud.toast('Third piece of evidence logged', 'good'); hud.toast('Civilians in the blast area', 'bad'); hud.kill('Attack drone destroyed', 'network'); hud.kill('Truck destroyed', 'network'); hud.damage(0.7, 1.2); hud.hit('hit') }
    if (mode === 'ir') Object.assign(v, { sensor: 'infrared', lock: 1, hold: null, civilians: 2, risk: 'caution' })
    hud.drone(v, 0.016)
    if (mode === 'pause') hud.pause(true)
    if (mode === 'win') { hud.result(win); await new Promise((r) => setTimeout(r, 1100)) }
    if (mode === 'perf') {
      v.marks = marks(24, W, H); v.markCount = 24
      const t = performance.now(); for (let i = 0; i < 600; i++) { v.heading += 0.01; v.altitude += 1; hud.drone(v, 0.016) }
      const a = (performance.now() - t) / 600
      hud.show('jet'); const j = jet(W, H); const u = performance.now(); for (let i = 0; i < 600; i++) { j.roll += 0.01; j.speed += 0.2; hud.jet(j, 0.016) }
      info = { droneMs: a, jetMs: (performance.now() - u) / 600 }
    }
  } else if (mode === 'keys') {
    tab('Mission')
    hud.show('title'); log.length = 0
    const first = document.activeElement?.textContent; (document.activeElement as HTMLElement).click()
    hud.show('jet'); hud.mission('Korvane', 'Tern 21'); hud.pause(true); const second = document.activeElement?.textContent; (document.activeElement as HTMLElement).click(); hud.pause(false)
    hud.result(win); const third = document.activeElement?.textContent; (document.activeElement as HTMLElement).click()
    const buttons = [...log]
    pick('harbour')
    // Arrows walk the tabs without opening them; opening Sound or Controls must leave the mode alone
    hud.result(null); hud.show('title'); log.length = 0
    const press = (key: string) => document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }))
    const seen = () => `${document.activeElement?.textContent}|${hud.settings.mode}|${host.querySelector('.setup .primary')!.textContent}|weather ${!!host.querySelector<HTMLElement>('.weather')!.offsetParent}`
    const walk: string[] = []
    tab('Mission'); host.querySelector<HTMLElement>('[role=tab][aria-selected=true]')!.focus()
    for (const k of ['ArrowRight', 'ArrowRight', 'open', 'ArrowLeft', 'open', 'End', 'open', 'Home', 'ArrowLeft', 'Home', 'open']) { if (k === 'open') (document.activeElement as HTMLElement).click(); else press(k); walk.push(k + ' ' + seen()) }
    info = { first, second, third, buttons, tabs: [...log], walk }
  } else {
    hud.show('jet'); hud.mission('Korvane strike', 'Tern 21')
    hud.objectives([{ text: 'Destroy the unfinished dome', done: true, progress: 0 }, { text: 'Destroy the turbine hall', done: false, progress: 0 }, { text: 'Destroy the switchyard', done: false, progress: 0 }])
    hud.hints([['F', 'Flares'], ['J', 'Jammer'], ['Space', 'Release']])
    const v = jet(W, H)
    hud.caption(lines.interceptors, 9)
    if (mode === 'bomb') { Object.assign(v, { roll: -0.05, pitch: -0.12, weapon: 2, bomb: { x: W / 2 + 6, y: H * 0.66, time: 3.2, valid: true }, target: { x: W / 2 + 30, y: H * 0.62, behind: false, name: 'Reactor dome', distance: 2600, lock: 1, inRange: true } }); v.jammer = { charge: 0.1, on: false, hot: true }; hud.caption(lines.siteEmpty, 9) }
    if (mode === 'alarm') { Object.assign(v, { pullUp: true, radarAltitude: 38, altitude: 41, fuel: 0.1, damage: 0.72, flares: 1, target: { ...v.target!, behind: true } }); v.threats.push({ bearing: 2.4, distance: 0.5, kind: 'missile', tracking: true }); v.threatCount = 4; hud.damage(0.5, 2.4); hud.toast('Fuel low', 'warn'); hud.kill('Launcher destroyed', 'rival'); hud.caption(lines.samLaunch, 9) }
    hud.jet(v, 0.016)
    if (mode === 'fail') { hud.result({ ...win, won: false, reason: 'civilians', rating: 'F', score: 0, civilianDead: 6, civilianHurt: 3, next: 'Next flight', rows: win.rows.map((x) => (x.label === 'Civilian harm' ? { ...x, points: -6150 } : x)) }); await new Promise((r) => setTimeout(r, 1100)) }
  }
  await frame()
  return { problems: problems(), ...(info ? { info } : {}) }
}
await document.fonts.ready; await Promise.all([document.fonts.load("14px 'IBM Plex Mono'"), document.fonts.load('650 14px Inter')])
;Object.assign(window, { hud, log, win })
;(window as any).ready = true
