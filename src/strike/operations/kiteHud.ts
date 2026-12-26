/** Fly by the instruments or by looking out of the window. All guides are separate from the photo frame. */
import * as T from 'three'
import type { MetroCity } from '../metro/atlas'
import type { Stage } from '../stage'
import { angle, clamp } from '../util'
import { clockTime, medal, type Waypoint } from './courses'
import { distance, type Pilot } from './pilot'
import type { TrialRecord } from './trialLog'
import './kite.css'

export type Display = {
  first: boolean
  hidden: boolean
  map: boolean
  ghost: boolean
  note: string
  noteTime: number
  subject: string
  best?: TrialRecord
  saved: string
  pad: boolean
}
const pad = (v: number) => String(v).padStart(2, '0')
const write = (node: HTMLElement, value: string) => {
  if (node.textContent !== value) node.textContent = value
}
const delta = (d: number) => (d > 0 ? '+' : d < 0 ? '−' : '±') + Math.abs(d).toFixed(2) + ' s'

export function makeKiteHud(stage: Stage<MetroCity>, pilot: Pilot, chart: HTMLCanvasElement) {
  const {
    tools: { renderer },
    camera,
    world,
  } = stage
  const host = renderer.domElement.parentElement!.querySelector<HTMLElement>('.strike-hud')!
  const { course, state: s } = pilot
  const city = world.plan.spec
  const item = (parent: HTMLElement, name: string, text = '') => {
    const el = document.createElement('div')
    el.className = 'kt-' + name
    el.textContent = text
    parent.append(el)
    return el
  }
  const home = item(host, 'hud')
  home.hidden = true
  const target = document.createElement('canvas')
  target.className = 'kt-glass'
  home.append(target)
  const c = target.getContext('2d')!
  const left = item(home, 'left')
  const eyebrow = item(left, 'tag'),
    title = item(left, 'title'),
    record = item(left, 'record')
  const progress = item(left, 'progress')
  const progressBar = item(progress, 'fill')
  const right = item(home, 'right')
  const mode = item(right, 'tag'),
    toggles = item(right, 'record')
  const panel = item(home, 'brief')
  const badge = item(panel, 'tag'),
    name = item(panel, 'heading'),
    details = item(panel, 'desc')
  const goals = item(panel, 'medals')
  for (const [i, level] of ['Gold', 'Silver', 'Bronze'].entries()) {
    const goal = item(goals, 'goal')
    item(goal, 'tag', level)
    item(goal, 'time', clockTime(course.limits[i]))
  }
  const best = item(panel, 'best'),
    ready = item(panel, 'enter')
  const countdown = item(home, 'count')
  const lower = item(home, 'lower')
  const status = item(home, 'notice')
  status.setAttribute('role', 'status')
  const keys = item(home, 'keys')
  const nav = item(home, 'nav')
  const panelValue = (unit: string) => {
    const group = item(lower, 'gauge')
    const value = item(group, 'value')
    item(group, 'unit', unit)
    return value
  }
  const speed = panelValue('km/h'),
    height = panelValue('m AGL'),
    climb = panelValue('m/s ↑')
  let labels = ''
  function hints(list: string) {
    if (labels === list) return
    labels = list
    const parts = list.split('|').map((pair) => {
      const [k, label] = pair.split('=')
      const hint = document.createElement('span')
      const key = document.createElement('kbd')
      key.textContent = k
      hint.append(key, label)
      return hint
    })
    keys.replaceChildren(...parts)
  }
  const pointer = new T.Vector3()
  const gold = '#ffca80',
    cool = '#8de2eb',
    white = '#fbfdff'
  const heading = (a: number) => ((((a * 180) / Math.PI) % 360) + 360) % 360
  function line(x: number, y: number, x2: number, y2: number) {
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(x2, y2)
    c.stroke()
  }
  function compass(w: number, u: number, dest: Waypoint) {
    const h = heading(s.yaw),
      cx = w / 2
    const y = 28 * u
    const span = w > 900 ? 40 : 29,
      scale = 3.15 * u
    c.save()
    c.font = '500 ' + 11 * u + 'px "IBM Plex Mono", monospace'
    c.textAlign = 'center'
    c.shadowColor = '#000'
    c.shadowBlur = 4
    for (let i = Math.ceil((h - span) / 5) * 5; i < h + span; i += 5) {
      const x = cx + (i - h) * scale,
        n = (i + 360) % 360
      if (Math.abs(i - h) < 8) continue
      c.strokeStyle = '#e9f6ff99'
      line(x, y + 14 * u, x, y + (n % 15 === 0 ? 7 : 10) * u)
      if (n % 15 === 0) {
        c.fillStyle = white
        c.fillText(({ 0: 'N', 90: 'E', 180: 'S', 270: 'W' } as Record<number, string>)[n] ?? String(n), x, y)
      }
    }
    c.fillStyle = '#081317db'
    c.fillRect(cx - 22 * u, y - 11 * u, 44 * u, 24 * u)
    c.fillStyle = white
    c.font = '600 ' + 14 * u + 'px "IBM Plex Mono", monospace'
    c.fillText(String(Math.round(h) % 360).padStart(3, '0'), cx, y + 6 * u)
    const offset = (angle(Math.atan2(dest.x - s.x, s.z - dest.z) - s.yaw) * 180) / Math.PI
    const x = cx + clamp(offset, -span, span) * scale
    c.fillStyle = gold
    c.beginPath()
    c.moveTo(x, y + 15 * u)
    c.lineTo(x - 4 * u, y + 21 * u)
    c.lineTo(x + 4 * u, y + 21 * u)
    c.closePath()
    c.fill()
    c.restore()
  }
  function map(w: number, h: number, u: number, dest: Waypoint, display: Display) {
    const full = display.map
    const size = full ? Math.min(0.55 * h, 0.48 * w) : Math.min(158 * u, h * 0.225)
    const x = full ? w / 2 : size / 2 + 23 * u,
      y = full ? h / 2 : h - size / 2 - 79 * u
    const span = full ? world.extent : 820
    const zoom = size / span
    const left = -(full ? 0 : s.x) * zoom,
      top = -(full ? 0 : s.z) * zoom
    c.save()
    c.translate(x, y)
    c.fillStyle = '#081317cc'
    c.fillRect(-size / 2 - 2, -size / 2 - 2, size + 4, size + 4)
    c.beginPath()
    c.rect(-size / 2, -size / 2, size, size)
    c.strokeStyle = '#e5f3f455'
    c.stroke()
    c.clip()
    const extent = world.extent * zoom
    c.globalAlpha = 0.86
    c.drawImage(chart, left - extent / 2, top - extent / 2, extent, extent)
    c.globalAlpha = 1
    c.font = '600 ' + 10 * u + 'px "IBM Plex Mono", monospace'
    c.fillStyle = '#d5e8f4'
    c.fillText('N', -size / 2 + 10 * u, -size / 2 + 16 * u)
    c.translate(left, top)
    const racing = s.phase !== 'roam'
    if (racing) {
      c.lineWidth = 1.8 * u
      c.strokeStyle = '#fbd191d0'
      c.beginPath()
      c.moveTo(s.x * zoom, s.z * zoom)
      for (let i = s.gate; i < course.gates.length; i++) {
        const g = course.gates[i]
        c.lineTo(g.x * zoom, g.z * zoom)
      }
      c.stroke()
      c.fillStyle = '#f6e4fe'
      for (const g of course.gates.slice(s.gate + 1)) {
        c.beginPath()
        c.arc(g.x * zoom, g.z * zoom, 2 * u, 0, Math.PI * 2)
        c.fill()
      }
    } else {
      c.strokeStyle = '#86cfe577'
      c.lineWidth = 1.5 * u
      line(s.x * zoom, s.z * zoom, dest.x * zoom, dest.z * zoom)
    }
    c.strokeStyle = racing ? gold : cool
    c.fillStyle = '#122430'
    c.lineWidth = 2.5 * u
    c.beginPath()
    c.arc(dest.x * zoom, dest.z * zoom, 5 * u, 0, Math.PI * 2)
    c.fill()
    c.stroke()
    c.translate(s.x * zoom, s.z * zoom)
    c.rotate(s.yaw)
    c.beginPath()
    c.moveTo(0, -9 * u)
    c.lineTo(6 * u, 7 * u)
    c.lineTo(0, 4 * u)
    c.lineTo(-6 * u, 7 * u)
    c.closePath()
    c.fillStyle = white
    c.strokeStyle = '#0e1e29'
    c.lineWidth = 2
    c.stroke()
    c.fill()
    c.restore()
  }
  function marker(w: number, h: number, u: number, dest: Waypoint) {
    const roam = s.phase === 'roam',
      flight = roam ? cool : gold
    pointer.set(dest.x, dest.y, dest.z).project(camera)
    const gap = distance(s, dest),
      dy = Math.round(dest.y - s.y)
    const behind = pointer.z > 1 || pointer.z < -1
    const x = pointer.x * w * 0.5 * (behind ? -1 : 1),
      y = -pointer.y * h * 0.5 * (behind ? -1 : 1)
    const off = behind || Math.abs(x) > w * 0.41 || Math.abs(y) > h * 0.35
    const climb = Math.abs(dy) < 3 ? 'Level' : (dy > 0 ? '↑ ' : '↓ ') + Math.abs(dy) + ' m'
    write(
      nav,
      (roam ? 'Waypoint' : 'Gate ' + pad(s.gate + 1)) + '    ' + Math.round(gap) + ' m    /    ' + climb,
    )
    nav.style.color = flight
    c.save()
    c.strokeStyle = flight
    c.lineWidth = 2.1 * u
    c.shadowColor = '#0009'
    c.shadowBlur = 4
    if (off) {
      const turn = angle(Math.atan2(dest.x - s.x, s.z - dest.z) - s.yaw)
      const bearing = behind ? (turn > 0 ? 0 : Math.PI) : Math.atan2(y, x)
      const r = Math.min(
        (w * 0.37) / Math.max(0.001, Math.abs(Math.cos(bearing))),
        (h * 0.285) / Math.max(0.001, Math.abs(Math.sin(bearing))),
      )
      c.translate(w / 2 + Math.cos(bearing) * r, h / 2 + Math.sin(bearing) * r)
      c.rotate(bearing)
      c.beginPath()
      c.moveTo(-6 * u, -10 * u)
      c.lineTo(5 * u, 0)
      c.lineTo(-6 * u, 10 * u)
      c.lineWidth = 4 * u
      c.stroke()
    } else if (gap > 5) {
      c.translate(w / 2 + x, h / 2 + y)
      const r = roam ? 11 * u : clamp(900 / gap, 2, 6) * u
      if (roam) {
        c.rotate(Math.PI / 4)
        c.strokeRect(-r * 0.68, -r * 0.68, r * 1.36, r * 1.36)
      } else {
        c.beginPath()
        c.arc(0, 0, r, 0, Math.PI * 2)
        c.fillStyle = flight
        c.fill()
      }
    }
    c.restore()
  }
  let size = 0
  function paint(d: Display, dest: Waypoint) {
    const w = home.clientWidth,
      h = home.clientHeight
    if (!w || !h) return
    const u = clamp(Math.min(w / 1330, h / 820), 0.81, 1.65)
    const ratio = Math.min(1.6, window.devicePixelRatio)
    if (target.width !== Math.round(w * ratio) || target.height !== Math.round(h * ratio) || size !== ratio) {
      size = ratio
      target.width = Math.round(w * ratio)
      target.height = Math.round(h * ratio)
      c.setTransform(ratio, 0, 0, ratio, 0, 0)
    }
    c.clearRect(0, 0, w, h)
    compass(w, u, dest)
    if (!d.map) marker(w, h, u, dest)
    if (s.phase !== 'countdown') map(w, h, u, dest, d)
    c.save()
    c.translate(w / 2, h / 2)
    c.lineWidth = 1.2 * u
    c.strokeStyle = '#ffffff99'
    line(-9 * u, 0, -4 * u, 0)
    line(9 * u, 0, 4 * u, 0)
    line(0, -3 * u, 0, 3 * u)
    c.restore()
  }
  function draw(d: Display, dest: Waypoint) {
    const done = s.phase === 'finish',
      menu = s.phase === 'ready' || done,
      roam = s.phase === 'roam'
    home.hidden = d.hidden && !menu
    if (home.hidden) return
    home.dataset.phase = s.phase
    const pb = d.best
    const time = pilot.time()
    panel.hidden = !menu
    target.hidden = left.hidden = right.hidden = lower.hidden = menu
    nav.hidden = menu || d.map
    keys.hidden = s.phase === 'countdown'
    if (menu) {
      const tier = medal(course.id, time)
      write(
        badge,
        (done ? (tier === 'Complete' ? 'Course complete' : tier + ' medal') : 'Flight trial') +
          '   /   ' +
          city.name,
      )
      write(name, done ? clockTime(time) : course.name)
      write(
        details,
        done
          ? course.name +
              '   ·   ' +
              s.gate +
              ' gates   ·   ' +
              (s.recoveries ? '+' + s.penalty + ' s recovery' : 'Clean run')
          : course.briefing +
              '   ' +
              course.gates.length +
              ' gates over ' +
              (course.length / 1000).toFixed(2) +
              ' km.',
      )
      write(
        best,
        d.noteTime > 0
          ? d.note
          : done
            ? d.saved
            : pb
              ? 'Personal best   ' + clockTime(pb.time) + '  ·  ' + medal(course.id, pb.time)
              : 'Fly through each gold ring. Cyan marks the next gate.',
      )
      write(
        ready,
        d.pad
          ? done
            ? 'A    Fly again'
            : 'A    Start countdown'
          : done
            ? 'Enter    Fly again'
            : 'Enter    Start countdown',
      )
      countdown.hidden = status.hidden = true
      hints(
        d.pad
          ? 'B=Open flight|Y=View|Back=Ghost'
          : done
            ? 'G=Open flight|B=Ghost|Y=Patrol'
            : 'W S=Speed|A D=Strafe|Q E=Down / up|Shift=Boost|Space=Brake|C=View|G=Open flight',
      )
      return
    }
    const starting = s.phase === 'countdown'
    countdown.hidden = !starting
    if (starting) write(countdown, String(Math.ceil(s.countdown)))
    write(
      eyebrow,
      roam
        ? 'Kite 6   /   ' + city.name
        : course.name + '   /   ' + pad(s.gate) + ' of ' + pad(course.gates.length),
    )
    write(title, roam ? d.subject : clockTime(time))
    write(
      record,
      roam ? 'Open flight' : pb ? 'Best   ' + clockTime(pb.time) : 'Gold   ' + clockTime(course.limits[0]),
    )
    progress.hidden = roam
    if (!roam) progressBar.style.transform = 'scaleX(' + s.gate / course.gates.length + ')'
    write(
      mode,
      (d.first ? 'Onboard' : 'Chase') +
        '  /  ' +
        { colour: 'Optical', infrared: 'Thermal', night: 'Night vision' }[stage.look.sensor],
    )
    write(
      toggles,
      (s.assist ? 'Auto heading' : 'Manual heading') +
        (!roam && pb ? (d.ghost ? '  ·  Ghost on' : '  ·  Ghost off') : ''),
    )
    write(speed, String(Math.round(s.speed * 3.6)))
    write(height, String(Math.round(s.y - Math.max(0, world.height(s.x, s.z)))))
    write(climb, (s.vy > 0.05 ? '+' : '') + (Math.abs(s.vy) < 0.05 ? '0.0' : s.vy.toFixed(1)))
    const split = s.gate - 1
    const msg = starting
      ? ''
      : s.bounds > 0
        ? 'Flight limit   /   Turn back'
        : s.obstacle > 0
          ? 'Obstacle   /   Steer clear'
          : d.noteTime > 0
            ? d.note
            : s.splitTime > 0 && split >= 0
              ? 'Gate ' +
                pad(s.gate) +
                '    ' +
                (pb ? delta(s.splits[split] - pb.splits[split]) : clockTime(s.splits[split]))
              : ''
    status.hidden = !msg
    if (msg) write(status, msg)
    hints(
      d.pad
        ? 'Left stick=Fly|Right stick=Look|LT RT=Down / up|LB=Brake|RB=Boost|X=Heading|Y=View|' +
            (roam ? 'A=Trial' : 'R3=Recover|B=Free') +
            ''
        : roam
          ? 'W A S D=Fly|Q E=Down / up|Mouse=Look|C=View|L=Place|O=Photo|Enter=Trial|Y=Patrol'
          : 'W A S D=Fly|Q E=Down / up|Shift=Boost|Space=Brake|T=Heading|C=View|R=Recover|G=Free',
    )
    paint(d, dest)
  }
  return {
    draw,
    hide() {
      home.hidden = true
    },
    dispose() {
      home.remove()
    },
  }
}
