/** Operator readouts sit inside the flight HUD, so pause, cutscenes and results can cover them together. */
import type { Target } from '../contract'
import type { MapPoint } from '../hud'
import type { MetroCity } from '../metro/atlas'
import type { Stage } from '../stage'
import type { RecoveryGuide } from './guide'
import { bearing, compass, lampPhase, readPattern } from './rescue'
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
  for (const lot of city.plan.lots) {
    ctx.save()
    ctx.translate(lot.x, lot.z)
    ctx.rotate(lot.heading)
    ctx.fillRect(-lot.w / 2, -lot.d / 2, lot.w, lot.d)
    ctx.restore()
  }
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
  const monitor = makeEscortCamera(stage, left)
  const cue = create(flight, 'cue')
  const order = create(cue, 'order')
  const repeater = create(cue, 'pulses')
  const requested = create(repeater, 'pulse-row')
  const received = create(repeater, 'pulse-row')
  let lastLight = '',
    lastChirp = -1
  const pattern = (row: HTMLElement, name: string, code: string, phase = -1) => {
    const key = name + code
    if (row.dataset.key !== key) {
      row.dataset.key = key
      row.replaceChildren()
      create(row, 'pulse-name', 'span').textContent = name
      for (const v of code) create(row, v === '.' ? 'short' : 'long', 'i')
      row.setAttribute('aria-label', name + ' ' + readPattern(code))
    }
    for (let i = 1; i < row.children.length; i++) row.children[i].classList.toggle('lit', i === phase + 1)
  }
  const strip = create(cue, 'strip')
  const zone = create(strip, 'zone')
  const tick = create(strip, 'tick')
  const clock = create(cue, 'track')
  const line = create(clock, 'line')
  const write = (el: HTMLElement, text: string) => {
    if (el.textContent !== text) el.textContent = text
  }
  const plan = chartFor(world, convoy, op.count > 0 && !free)
  let wide = false
  const points: MapPoint[] = []
  const hp = (t: Target) => Math.round((100 * t.hp) / t.maxHp)
  const point = (t: Target, label?: string) => {
    points.push({ x: t.position.x, z: t.position.z, selected: cam.current() === t, side: t.side, label })
  }
  const footprint = { x: 0, y: 0 }
  const mark = (t: Target, label = t.name, main = false) => {
    // From overhead the bracket follows the rotated footprint, not the vehicle's height.
    const a = Math.abs(Math.cos(t.heading)),
      b = Math.abs(Math.sin(t.heading))
    footprint.x = a * t.half.x + b * t.half.z
    footprint.y = a * t.half.z + b * t.half.x
    board.add(t.position, footprint, label, t.side, cam.current() === t || main)
  }
  host.classList.add('on-meridian')
  brief.hidden = cue.hidden = free
  function draw(dt: number, o: Observation) {
    const b = run.current()
    const working = !free || s.onCall
    brief.hidden = cue.hidden = !working
    repeater.hidden = b.kind !== 'signal'
    let guide: RecoveryGuide | undefined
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
    if (working) {
      for (const u of live) point(u.target, u.target === lead ? 'LEAD' : undefined)
      if (lead)
        mark(lead, 'Convoy  ·  ' + s.fleet + ' / ' + op.count + ' safe', !t && !threats.length && isMoving(b))
      if (field.lift && field.lift.target.hp > 0) {
        point(field.lift.target, 'LIFT')
        mark(field.lift.target, 'Rescue drone')
      }
      for (const p of field.pins) {
        if (b.kind === 'locate' && !cam.centred(p.target, 40)) continue
        const seen = pin === p && !vision && s.visible > 0.32
        if (b.kind !== 'winch')
          mark(
            p.target,
            seen && p.code && b.kind === 'search' ? 'Signal  ' + p.code : p.target.name,
            !t && p === field.pins[0],
          )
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
    if (working) {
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
        case 'locate': {
          const pos = field.focus().position
          const loc = bearing(pos.x - cam.aim.x, pos.z - cam.aim.z)
          const near = loc.metres < 40
          if (!o.aligned) guide = { type: 'bearing', ...loc, time: s.since }
          show(b.label + '  ·  ' + Math.round(loc.strength * 100) + '% signal', loc.strength)
          show(optics[b.sensor] + '  ·  Zoom ' + run.tune.zoom + '× or closer', s.hold / run.tune.scan)
          task = !near
            ? 'Pan ' + loc.direction + '  ·  ' + Math.round(loc.metres) + ' m to signal'
            : !o.aligned
              ? 'T  ·  Lock onto the transmitter'
              : vision || 'Hold E  ·  Confirm the roof'
          if (!near) key('W A S D', 'Pan')
          else key('T', 'Centre')
          key('G', 'Reset search')
          key('V', 'Sensor')
          key('E', 'Scan')
          progress = s.hold / run.tune.scan
          if (!o.aligned && (lastChirp > s.since || s.since - lastChirp > 1.45 - loc.strength)) {
            lastChirp = s.since
            stage.tools.sound.cue('click', 0.12 + loc.strength * 0.12)
          }
          break
        }
        case 'signal': {
          const code = pin?.code ?? ''
          const reading = !!pin && !vision && s.visible > 0.32
          const phase = reading ? lampPhase(code, s.since) : -1
          pattern(requested, 'Call', b.pattern)
          pattern(received, pin?.target.name ?? 'Roof', reading ? code : '', phase)
          const light = phase >= 0 ? pin?.target.id + '-' + phase : ''
          if (light && lastLight !== light) stage.tools.sound.cue('click', 0.18)
          lastLight = light
          show(b.label + '  ·  ' + readPattern(b.pattern), s.hold / run.tune.scan)
          show('Match the flashes on one of three roofs')
          task = !pin
            ? 'T  ·  Check a roof'
            : vision || (!reading ? 'Reading lamp…' : 'Hold E to confirm    /    T to change roof')
          progress = s.hold / run.tune.scan
          key('T', 'Next light')
          key('Shift T', 'Previous')
          key('E', 'Confirm')
          break
        }
        case 'lifeline': {
          const f = s.lifeline!.state,
            sea = field.water!
          const q = stage.project(sea.pip),
            swimmer = f.people[f.selected]
          const dx = swimmer.x - f.x,
            dz = swimmer.z - f.z
          const d = Math.hypot(dx, dz)
          const done = f.saved === b.count
          const pack = f.pack
          const crew = sea.people.map(({ target }, i) => ({
            ...stage.project(target.position),
            safe: f.people[i].safe,
          }))
          guide = {
            type: 'lifeline',
            crew,
            selected: f.selected,
            aimX: q.x,
            aimY: q.y,
            radius: f.radius * q.scale,
            ready: f.ready,
            inside: f.inside,
            falling: pack.active ? { ...stage.project(sea.parcel.position), height: pack.y } : undefined,
          }
          for (const { target } of sea.people) point(target)
          point(sea.boat.target, 'LAUNCH')
          show(b.label + '  ·  ' + f.saved + ' / ' + b.count + ' secured', f.saved / b.count, done)
          if (!done) show('Swimmer ' + swimmer.number + '  ·  ' + compass(dx, dz) + '  ' + Math.ceil(d) + ' m')
          show(
            'Wind  ·  ' + Math.hypot(f.windX, f.windZ).toFixed(1) + ' m/s toward ' + compass(f.windX, f.windZ),
          )
          task = done
            ? 'All floats in reach  ·  Launch approaching'
            : pack.active
              ? 'Float away  ·  ' + pack.y.toFixed(1) + ' m'
              : f.cooldown > 0
                ? 'Loading next float…'
                : f.inside
                  ? 'E  ·  Release float'
                  : f.edge
                    ? 'Edge of search area  ·  Fly ' + compass(dx, dz)
                    : d > 21
                      ? 'WASD  ·  Fly ' + compass(dx, dz) + ' to swimmer ' + swimmer.number
                      : 'Put the diamond inside the ring  ·  Shift for fine control'
          key('W A S D', 'Fly')
          key('Shift', 'Fine control')
          key('T', 'Next swimmer')
          key('E', 'Drop float')
          break
        }
        case 'winch': {
          const w = s.winch!.state
          const load = stage.project(field.load.position),
            pad = stage.project(field.focus().position)
          guide = {
            type: 'sling',
            loadX: load.x,
            loadY: load.y,
            padX: pad.x,
            padY: pad.y,
            radius: w.radius * pad.scale,
            aligned: w.aligned,
            height: w.height,
          }
          show('Lower ' + b.label.toLowerCase(), 1 - w.height / 12, w.planted)
          show(
            'Wind  ·  ' + Math.hypot(w.windX, w.windZ).toFixed(1) + ' m/s toward ' + compass(w.windX, w.windZ),
          )
          show('Load offset  ·  ' + w.offset.toFixed(1) + ' m', 0, w.aligned)
          task = w.planted
            ? 'Delivered  ·  Releasing cable'
            : w.aligned
              ? w.lowering
                ? 'Hold steady  ·  ' + w.height.toFixed(1) + ' m'
                : 'Hold E  ·  Lower onto the pad'
              : w.offset < w.radius
                ? 'Steady the load'
                : 'Steer ' + compass(-w.x, -w.z) + '  ·  Bring the diamond inside the ring'
          progress = 1 - w.height / 12
          key('W A S D', 'Steer load')
          key('Shift', 'Fine control')
          key('E', 'Lower')
          break
        }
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
            (b.to === 1 ? 'Destination' : 'Checkpoint') +
              '  ·  ' +
              Math.min(meters, Math.round(convoy.length * b.to)) +
              ' / ' +
              Math.round(convoy.length * b.to) +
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
          } else if (kit.inFlight()) {
            task = threats.length > 1 ? 'Missile away  ·  T for next drone' : 'Missile away  ·  Tracking'
          } else if (kit.weapon === 1 && kit.ammo[1] === 0) {
            task = 'Rack empty  ·  Hold J to jam or press 1 for cannon'
          } else if (!kit.ready()) task = 'Rack recharging'
          else task = kit.lock >= 1 ? 'Fire  ·  Click or Space' : 'Hold for a lock'
        }
        key('T', 'Next drone')
        if (!defence.quiet()) key('Space', 'Fire')
        key('J', 'Hold to jam')
        // A drone stays locked until it is down, or until the player lets go.
        if (t?.side === 'network') key('R', 'Let go')
      } else if (b.kind === 'defend') key('G', 'Lead vehicle')
      if (free) key('I', 'Leave call')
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
      write(part, s.index + 1 + ' / ' + run.count() + '   ' + label)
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
      const relief =
        b.kind === 'lifeline' || b.kind === 'winch' || b.kind === 'signal' || b.kind === 'locate' || s.onCall
      write(
        power,
        relief
          ? s.onCall
            ? 'Free play  /  I to leave call'
            : b.kind === 'winch'
              ? 'Cable  ' + s.winch!.state.cable.toFixed(1) + ' m'
              : 'Rescue channel  /  Weapons safe'
          : hint + boost + 'Jammer  ' + (defence.jamWait > 0 ? defence.jamWait.toFixed(1) + ' s' : 'ready'),
      )
    } else {
      hud.hints([
        ['W A S D', 'Move'],
        ['T', 'Follow car'],
        ['Y', 'Fly Kite 6'],
        ['I', 'Take call'],
        ['L', 'Places'],
        ['N', 'Weather'],
        ['O', 'Photo mode'],
        ['M', 'Map'],
      ])
    }
    flight.classList.toggle('mr-safe', !kit.active())
    const pilot = s.lifeline?.state
    const height = 2 * (cam.eye.y - cam.aim.y) * Math.tan((stage.camera.fov * Math.PI) / 360)
    hud.drone(
      {
        sensor: look.sensor,
        zoom: cam.zoom,
        altitude: pilot ? (field.carrier?.target.position.y ?? 14) : cam.eye.y,
        speed: pilot ? Math.hypot(pilot.vx, pilot.vz) : cam.speed,
        heading: cam.heading,
        range: pilot
          ? Math.hypot(pilot.people[pilot.selected].x - pilot.x, pilot.people[pilot.selected].z - pilot.z)
          : cam.range(),
        ...kit.display(),
        guide,
        chain: -1,
        evidence: [],
        marks: board.marks,
        markCount: board.count,
        map: {
          x: wide ? 0 : cam.eye.x,
          z: wide ? 0 : cam.eye.z,
          heading: cam.heading,
          fov: 0,
          footprint: { w: height * stage.camera.aspect, h: height },
          range: wide
            ? world.extent / 2
            : pilot
              ? 170
              : Math.min(world.extent / 2, Math.max(950, cam.range() * 0.8)),
          aim: cam.aim,
          points,
          count: points.length,
          chart: plan,
          extent: world.extent,
        },
      },
      dt,
    )
    return monitor.draw(
      dt,
      field.carrier?.target ?? field.lift?.target ?? live.at(-1)?.target,
      field.water?.focus ?? (field.carrier ? field.load.position : undefined),
      !!field.water,
    )
  }
  return {
    draw,
    chart: plan,
    cut(on: boolean) {
      if (on) monitor.hide()
      host.classList.toggle('in-film', on)
    },
    dispose() {
      monitor.dispose()
      cue.remove()
      brief.remove()
      host.classList.remove('on-meridian', 'in-film')
      flight.classList.remove('mr-safe')
    },
  }
}
