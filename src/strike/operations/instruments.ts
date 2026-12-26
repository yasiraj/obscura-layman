/** Operator readouts sit inside the flight HUD, so pause, cutscenes and results can cover them together. */
import type { Target } from '../contract'
import type { MapPoint } from '../hud'
import type { MetroCity } from '../metro/atlas'
import type { Stage } from '../stage'
import type { Operation } from './briefs'
import type { Convoy } from './convoy'
import type { Defence } from './defence'
import type { Field } from './field'
import type { Gimbal } from './gimbal'
import { makeEscortCamera } from './escortCamera'
import type { Payload } from './payload'
import { beatName, formatTime, isMoving, optics, type Observation, type OperationRules } from './rules'
import './instruments.css'

function chartFor(city: MetroCity, convoy: Convoy, route: boolean) {
  const cv = document.createElement('canvas')
  cv.width = cv.height = 768
  const ctx = cv.getContext('2d')!
  const scale = cv.width / city.extent
  const raster = ctx.createImageData(384, 384)
  const step = city.extent / 384
  for (let i = 0; i < 384 * 384; i++) {
    const h = city.height(((i % 384) - 192) * step, (((i / 384) | 0) - 192) * step)
    const n = h < 0 ? 0 : 24 + Math.min(18, h * 0.18)
    raster.data.set([12 + n, 29 + n, 41 + 0.75 * n, 255], i * 4)
  }
  ctx.putImageData(raster, 0, 0)
  ctx.drawImage(cv, 0, 0, 384, 384, 0, 0, 768, 768)
  ctx.translate(384, 384)
  ctx.scale(scale, scale)
  ctx.fillStyle = '#384853'
  for (const lot of city.plan.lots) ctx.fillRect(lot.x - lot.w / 2, lot.z - lot.d / 2, lot.w, lot.d)
  ctx.strokeStyle = '#78878a'
  ctx.lineWidth = 5
  ctx.beginPath()
  city.roads.nodes.forEach((a, i) => {
    for (const j of city.roads.links[i])
      if (j > i) {
        const b = city.roads.nodes[j]
        ctx.moveTo(a.x, a.z)
        ctx.lineTo(b.x, b.z)
      }
  })
  ctx.stroke()
  if (route) {
    ctx.strokeStyle = '#ffd186'
    ctx.lineWidth = 16
    ctx.lineJoin = 'round'
    ctx.beginPath()
    for (let i = 0; i <= 200; i++) {
      const p = convoy.at(i / 200)
      if (!i) ctx.moveTo(p.x, p.z)
      else ctx.lineTo(p.x, p.z)
    }
    ctx.stroke()
  }
  return cv
}
export function makeInstruments(
  stage: Stage<MetroCity>,
  op: Operation,
  run: OperationRules,
  cam: Gimbal,
  convoy: Convoy,
  field: Field,
  defence: Defence,
  kit: Payload,
) {
  const {
    board,
    tools: { hud, renderer, free, input },
    look,
    world,
  } = stage
  const { state: s } = run
  const host = renderer.domElement.parentElement!
  const flight = host.querySelector('.strike-hud .flight')!
  const left = flight.querySelector('.left')!
  const create = (parent: Element, cls: string, tag = 'div') => {
    const el = document.createElement(tag)
    el.className = 'mr-' + cls
    parent.append(el)
    return el
  }
  const brief = create(left, 'info')
  const header = create(brief, 'row')
  const part = create(header, 'part')
  const time = create(header, 'time')
  const fleet = create(brief, 'fleet')
  const fleetItems = convoy.units.map(() => create(fleet, 'car', 'i'))
  const power = create(brief, 'power')
  const monitor = free ? null : makeEscortCamera(stage, left)
  const cue = create(flight, 'cue')
  const order = create(cue, 'order')
  const strip = create(cue, 'strip')
  const zone = create(strip, 'zone')
  const tick = create(strip, 'tick')
  const clock = create(cue, 'track')
  const line = create(clock, 'line')
  const write = (el: HTMLElement, text: string) => {
    if (el.textContent !== text) el.textContent = text
  }
  const chart = chartFor(world, convoy, op.count > 0 && !free)
  let wide = false
  const points: MapPoint[] = []
  const hp = (t: Target) => Math.round((100 * t.hp) / t.maxHp)
  const point = (t: Target, label?: string) => {
    points.push({ x: t.position.x, z: t.position.z, selected: cam.current() === t, side: t.side, label })
  }
  const mark = (t: Target, label = t.name, main = false) => {
    board.add(t.position, t.half, label, t.side, cam.current() === t || main)
  }
  host.classList.add('on-meridian')
  brief.hidden = cue.hidden = free
  function draw(dt: number, o: Observation) {
    const b = run.current()
    const t = cam.current()
    const threats = defence.targets()
    const live = convoy.units.filter((u) => u.target.hp > 0)
    const pin = field.pins.find((p) => cam.centred(p.target))
    const sensor = 'sensor' in b ? b.sensor : null
    const vision =
      sensor !== null && sensor !== look.sensor
        ? 'V  ·  Switch to ' + optics[sensor]
        : cam.zoom < run.tune.zoom
          ? 'Zoom to ' + run.tune.zoom + '× or closer'
          : ''
    board.clear()
    points.length = 0
    const lead = field.lead()
    const call = field.lift?.target ?? lead
    if (input.hit('KeyM')) wide = !wide
    if (!free) {
      for (const u of live) point(u.target, u.target === lead ? 'LEAD' : undefined)
      if (lead)
        mark(lead, 'Convoy  ·  ' + s.fleet + ' / ' + op.count + ' safe', !t && !threats.length && isMoving(b))
      if (field.lift && field.lift.target.hp > 0) {
        point(field.lift.target, 'LIFT')
        mark(field.lift.target, 'Rescue drone')
      }
      for (const p of field.pins) {
        const seen = pin === p && !vision && s.visible > 0.32
        mark(p.target, seen && p.code ? 'Signal  ' + p.code : p.target.name, !t && p === field.pins[0])
        point(p.target, p.target.name)
      }
      for (const r of defence.active()) {
        const u = r.u.target
        const left = Math.ceil(r.duration - r.time)
        mark(u, 'Raider  ·  ' + left + ' s', u === threats[0] && t !== u)
        point(u, left + 's')
      }
    } else {
      for (const u of stage.units) if (u.target.hp > 0) point(u.target)
      if (t) mark(t)
    }
    if (!free) {
      let label = beatName(b),
        task = '',
        hint = '',
        progress = 0
      const meters = Math.round(convoy.length * s.travel)
      const goals: { text: string; progress: number; done: boolean }[] = []
      const show = (text: string, progress = 0, done = false) => goals.push({ text, progress, done })
      const controls: [string, string][] = []
      const key = (k: string, v: string) => controls.push([k, v])
      switch (b.kind) {
        case 'drive':
        case 'watch': {
          const at = s.travel >= b.to - 0.00001
          task = at ? 'Checkpoint reached' : s.moving ? 'Cover the convoy' : 'C  ·  Send the convoy forward'
          if (!at) key('C', s.moving ? 'Hold convoy' : 'Move convoy')
          if (b.kind === 'watch') {
            show(
              'Keep the lead in ' + optics[b.sensor] + ' at ' + run.tune.zoom + '× or more',
              s.signal / run.tune.signal,
            )
            if (!o.aligned || vision)
              task =
                (!o.aligned ? 'G  ·  Return to the lead' : vision) +
                (s.launched ? '  /  ' + Math.ceil(s.signal) + ' s' : '')
            else if (at) task = 'Stay on the lead for a clear read'
          }
          show(
            'Escort to ' +
              Math.round(b.to * 100) +
              '%  ·  ' +
              meters +
              ' / ' +
              Math.round(convoy.length) +
              ' m',
            s.travel / b.to,
            at,
          )
          if (at && threats.length === 0 && defence.remaining() > 0)
            task = 'Hold position until the road is clear'
          key('G', 'Lead vehicle')
          break
        }
        case 'defend':
          task = b.silent ? 'No live fire  ·  Track with T, hold J to jam' : 'Protect the stopped vehicles'
          show(
            'Hold for ' + Math.max(0, Math.ceil(b.seconds - s.since)) + ' seconds',
            s.since / b.seconds,
            s.since >= b.seconds,
          )
          if (b.silent) show('Weapons restricted at this stop')
          break
        case 'choice':
          task = '1  ·  Reinforce vehicles     /     2  ·  Faster recharge'
          show('Assign spare power for the rest of this flight')
          show('Armour cuts incoming damage by 47%')
          show('Recharge speeds up the rack and jammer')
          key('1', 'Armour')
          key('2', 'Recharge')
          break
        case 'airlift':
          show('Deliver ' + b.label.toLowerCase(), field.progress)
          task = !s.launched
            ? !o.aligned
              ? 'T  ·  Find delivery site'
              : 'E  ·  Dispatch the rescue drone'
            : 'Guard the rescue drone'
          if (!s.launched) {
            key('T', 'Find site')
            key('E', 'Launch')
          } else key('G', 'Rescue drone')
          break
        case 'inspect':
        case 'search':
          show(
            b.kind === 'search' ? b.label + '  ·  Find code ' + b.code : 'Scan ' + b.label,
            s.hold / run.tune.scan,
          )
          show(optics[b.sensor] + '  ·  Zoom ' + run.tune.zoom + '× or closer')
          task = !o.aligned
            ? 'T  ·  Locate ' + (b.kind === 'search' ? 'a beacon' : 'the marker')
            : vision ||
              (b.kind === 'search'
                ? s.visible < 0.32
                  ? 'Reading signal…'
                  : pin?.code === b.code
                    ? 'Hold E  ·  Confirm ' + pin.code
                    : 'Code ' + pin?.code + '  ·  T to check the next beacon'
                : 'Hold E  ·  Scan ' + b.label)
          progress = s.hold / run.tune.scan
          key('T', b.kind === 'search' ? 'Next beacon' : 'Centre')
          key('V', 'Sensor')
          key('E', 'Hold to scan')
          break
        case 'drop':
        case 'link': {
          const drop = b.kind === 'drop'
          show(
            drop
              ? 'Deliver ' + b.label.toLowerCase()
              : b.label + '  ·  ' + s.pulses + ' / ' + b.pulses + ' pulses',
            drop ? 0 : s.pulses / b.pulses,
          )
          if (drop) show('Crosswind ' + b.wind.toFixed(1) + ' m/s')
          task = !o.aligned
            ? 'T  ·  Centre the marker'
            : s.packageTime > 0
              ? 'Package descending  ·  ' + s.packageTime.toFixed(1) + ' s'
              : 'Tap E inside the band to ' + (drop ? 'release' : 'connect')
          key('T', 'Centre')
          key('E', drop ? 'Release' : 'Connect')
          break
        }
      }
      if (defence.total && s.hazardTime > 0) {
        const complete = defence.total - defence.remaining()
        show(
          'Air contacts resolved  ·  ' + complete + ' / ' + defence.total,
          complete / defence.total,
          defence.remaining() === 0,
        )
      }
      if (op.count) show('Keep ' + run.minimum + ' of ' + op.count + ' vehicles safe')
      const jammer = defence.selected()
      if (threats.length) {
        const urgent = b.kind === 'watch' && s.signal < 6
        if (!urgent) {
          if (!jammer) task = 'T  ·  Track the next incoming drone'
          else if (defence.quiet() || jammer.jam > 0 || input.held('KeyJ')) {
            task =
              defence.jamWait > 0
                ? 'Jammer cooling  ·  ' + defence.jamWait.toFixed(1) + ' s'
                : 'Hold J  ·  Break the drone signal'
            progress = jammer.jam
          } else task = kit.lock >= 1 ? 'Fire  ·  Click or Space' : 'Hold for a lock'
        }
        key('T', 'Next drone')
        if (!defence.quiet()) key('Space', 'Fire')
        key('J', 'Hold to jam')
      } else if (b.kind === 'defend') key('G', 'Lead vehicle')
      if (!sensor && controls.length < 4) key('V', 'Sensor')
      if (controls.length < 5) key('M', 'Map')
      hud.objectives(goals)
      hud.hints(controls)
      const timed = b.kind === 'drop' || b.kind === 'link'
      strip.hidden = !timed || s.packageTime > 0 || !o.aligned
      if (!strip.hidden) {
        const m = run.meter()
        zone.style.width = m.width * 100 + '%'
        tick.style.left = ((m.offset + 1) * 50).toFixed(2) + '%'
        strip.classList.toggle('in', m.inZone)
      }
      write(order, task)
      cue.dataset.alert = String(threats.length > 0 || (b.kind === 'watch' && s.signal < 6))
      clock.hidden = progress <= 0
      line.style.transform = 'scaleX(' + progress.toFixed(3) + ')'
      write(part, s.index + 1 + ' / ' + op.beats.length + '   ' + label)
      write(time, formatTime(s.left))
      time.classList.toggle('urgent', s.left < 30)
      fleet.hidden = !op.count
      fleetItems.forEach((x, i) => {
        const t = convoy.units[i].target
        x.style.setProperty('--hp', hp(t) + '%')
        x.dataset.hurt = String(t.hp < t.maxHp * 0.55)
      })
      if (call && field.lift) hint = 'Rescue drone  ' + hp(call) + '%  /  '
      const boost = s.assist === 'charge' ? 'Fast charge  /  ' : s.assist === 'armour' ? 'Armoured  /  ' : ''
      write(
        power,
        hint + boost + 'Jammer  ' + (defence.jamWait > 0 ? defence.jamWait.toFixed(1) + ' s' : 'ready'),
      )
    } else {
      hud.hints([
        ['W A S D', 'Move'],
        ['Wheel', 'Zoom'],
        ['R', 'Track'],
        ['V', 'Sensor'],
        ['M', 'Map'],
        ['Click', 'Fire'],
      ])
    }
    flight.classList.toggle('mr-safe', !kit.active())
    hud.drone(
      {
        sensor: look.sensor,
        zoom: cam.zoom,
        altitude: cam.eye.y,
        speed: cam.speed,
        heading: cam.heading,
        range: cam.range(),
        ...kit.display(),
        chain: -1,
        evidence: [],
        marks: board.marks,
        markCount: board.count,
        map: {
          x: wide ? 0 : cam.eye.x,
          z: wide ? 0 : cam.eye.z,
          heading: cam.heading,
          fov: (stage.camera.fov * stage.camera.aspect * Math.PI) / 180,
          range: wide ? world.extent / 2 : Math.min(world.extent / 2, Math.max(950, cam.range() * 0.8)),
          aim: cam.aim,
          points,
          count: points.length,
          chart,
          extent: world.extent,
        },
      },
      dt,
    )
    monitor?.draw(dt, field.lift?.target ?? live.at(-1)?.target)
  }
  return {
    draw,
    cut(on: boolean) {
      host.classList.toggle('in-film', on)
    },
    dispose() {
      monitor?.dispose()
      cue.remove()
      brief.remove()
      host.classList.remove('on-meridian', 'in-film')
      flight.classList.remove('mr-safe')
    },
  }
}
