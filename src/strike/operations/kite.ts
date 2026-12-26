/** Free Play's manually piloted rescue drone. No combat input is read while flying it. */
import * as T from 'three'
import type { MetroCity } from '../metro/atlas'
import type { Stage } from '../stage'
import { controller } from './flightPad'
import { clockTime, makeCourse, type Waypoint } from './courses'
import type { makeExplore } from './explore'
import type { Gimbal } from './gimbal'
import { makeKiteHud, type Display } from './kiteHud'
import { makeKiteRig, type KiteRig } from './kiteRig'
import { clearance, direction, makePilot, neutral } from './pilot'
import { bestOf, keepBest } from './trialLog'

const places = [
  ['market', 'Market streets'],
  ['pier', 'Waterfront'],
  ['terminal', 'Passenger terminal'],
  ['workshop', 'Workshops'],
  ['square', 'Civic square'],
  ['base', 'Depot'],
  ['safehouse', 'Old quarter'],
] as const

export function makeKite(
  stage: Stage<MetroCity>,
  gimbal: Gimbal,
  explore: ReturnType<typeof makeExplore>,
  cut: (on: boolean) => void,
  chart: HTMLCanvasElement,
) {
  const {
    tools: { hud, sound, input, settings },
    world,
    look,
  } = stage
  const city = world.plan.spec
  const course = makeCourse(city.id, world.plan.plaza)
  const pilot = makePilot(world, course),
    s = pilot.state
  const panel = makeKiteHud(stage, pilot, chart)
  const pad = controller()
  const stick = { ...neutral }
  const view: Display = {
    first: false,
    hidden: false,
    map: false,
    ghost: true,
    note: '',
    noteTime: 0,
    subject: city.landmark,
    saved: '',
    pad: false,
  }
  const waypoint = new T.Vector3()
  const aim = new T.Vector3()
  let rig: KiteRig | null = null
  let paused = false,
    spot = 0,
    photo = false
  let previous = look.sensor
  const note = (line: string, seconds = 2.2) => {
    view.note = line
    view.noteTime = seconds
  }
  function waypointAt(i: number) {
    spot = (i + places.length + 1) % (places.length + 1)
    const [key, name] = places[spot - 1] ?? []
    const point = spot ? world.places[key] : world.plan.plaza
    view.subject = spot ? name : city.landmark
    waypoint.set(point.x, Math.max(12, stage.surface(point.x, point.z) + (spot ? 12 : 8)), point.z)
  }
  function prepare() {
    pilot.prepare()
    rig?.reset()
    view.map = view.hidden = false
    view.noteTime = 0
    view.best = bestOf(city.id)
    sound.engine('kite', 0.47, 0, view.first)
    sound.music('watch')
  }
  function enter(trial: boolean, at?: Waypoint) {
    if (rig) return
    previous = look.sensor
    rig = makeKiteRig(stage, pilot)
    view.first = view.hidden = view.map = false
    view.noteTime = 0
    photo = false
    cut(true)
    waypointAt(0)
    look.sensor = 'colour'
    if (trial) prepare()
    else {
      const point = at ?? course.start
      const pos = at ? { x: point.x, y: clearance(world, point.x, point.z) + 27, z: point.z } : point
      if (Math.hypot(pos.x - waypoint.x, pos.z - waypoint.z) < 45) waypointAt(1)
      pilot.roam(pos, direction(pos, waypoint))
      note('Kite 6   ·   Mouse to turn   /   Shift to boost   /   Space to brake', 4)
      sound.music('calm')
    }
  }
  function exit() {
    if (!rig) return
    gimbal.panTo(aim.set(s.x, Math.max(0, stage.surface(s.x, s.z)), s.z), 3.6)
    look.sensor = previous
    rig.dispose()
    rig = null
    panel.hide()
    cut(false)
    sound.cue('click', 0.4)
    sound.music('watch')
    hud.toast('Warden 3   ·   Patrol resumed', 'info', 1.6)
  }
  function open() {
    pilot.roam(s, s.yaw)
    rig?.reset()
    view.hidden = view.map = false
    sound.music('calm')
    note('Open flight  ·  Enter to stage a new trial')
  }
  function update(dt: number, move: (dt: number) => void) {
    if (!rig) return false
    if (photo) {
      if (explore.update(dt, false, move)) return true
      photo = false
      cut(true)
      input.endFrame()
      rig.reset()
    }
    const hit = input.hit
    const turn = input.look(dt)
    stick.thrust = input.axis(['KeyS'], ['KeyW'])
    stick.strafe = input.axis(['KeyA'], ['KeyD'])
    stick.turn = input.axis(['ArrowLeft'], ['ArrowRight'])
    stick.climb = input.axis(['KeyQ', 'ArrowDown'], ['KeyE', 'ArrowUp'])
    stick.brake = input.held('Space')
    stick.boost = input.held('ShiftLeft', 'ShiftRight')
    stick.yaw = turn.x * 0.003
    stick.tilt = -turn.y * 0.0027
    const taps = pad.read(stick, dt)
    view.pad = pad.enabled
    if (hit('KeyY')) {
      exit()
      input.endFrame()
      return false
    }
    if (hit('KeyG') || taps & 2) open()
    else if (hit('Enter', 'NumpadEnter') || taps & 1) {
      if (s.phase === 'roam') prepare()
      else if (s.phase === 'ready' || s.phase === 'finish') {
        prepare()
        pilot.begin()
        sound.music('hunt')
        sound.cue('lock', 0.5)
      }
    }
    if (hit('KeyC') || taps & 8) {
      view.first = !view.first
      rig.reset()
      sound.cue('click', 0.4)
    }
    if (hit('KeyB') || taps & 256) {
      view.ghost = !view.ghost
      note(view.ghost ? 'Show best flight  ·  On' : 'Show best flight  ·  Off')
    }
    if (hit('KeyN')) void explore.weather()
    if (hit('KeyV')) {
      look.sensor = look.sensor === 'colour' ? 'infrared' : look.sensor === 'infrared' ? 'night' : 'colour'
      sound.cue('click', 0.4)
    }
    if (hit('KeyI')) note('Y to return to patrol   /   I to take a call')
    if (hit('KeyO')) {
      if (s.phase === 'roam') {
        photo = true
        panel.hide()
        rig.craft.craft.root.visible = true
        explore.photo(rig.craft.target)
        return true
      }
      note('G for open flight   /   O for photo mode')
    }
    if (s.phase === 'roam' || s.phase === 'racing') {
      if (hit('KeyH')) view.hidden = !view.hidden
      if (hit('KeyM') || taps & 1024) view.map = !view.map
      if (s.phase === 'roam' && (hit('KeyL') || taps & 32768)) {
        waypointAt(spot + (stick.boost ? -1 : 1))
        note(view.subject + '  ·  T for auto heading')
      }
      if (hit('KeyT') || taps & 4) {
        pilot.follow()
        note(s.assist ? 'Auto heading   ·   Keep control of speed and height' : 'Manual heading')
      }
      if (s.phase === 'racing' && (hit('KeyR') || taps & 2048)) {
        pilot.recover()
        rig.reset()
        view.map = false
        sound.cue('click', 0.5)
        note('Back at last gate   /   +3 seconds')
      }
    }
    const gate = s.gate,
      count = Math.ceil(s.countdown)
    view.noteTime -= dt
    pilot.advance(dt, stick, waypoint)
    if (s.phase === 'countdown' && Math.ceil(s.countdown) !== count) sound.cue('lock', 0.48)
    if (s.phase === 'racing' && count) {
      note('Go   /   E climb   ·   Q descend', 1.7)
      sound.cue('locked', 0.72)
    }
    if (s.gate > gate && pilot.result) {
      view.noteTime = 0
      const run = pilot.result
      const saved = keepBest(city.id, run)
      view.saved =
        saved === 'saved'
          ? view.best
            ? 'New personal best'
            : 'First finish   ·   Ghost saved'
          : saved === 'session'
            ? 'Session best   ·   Storage unavailable'
            : saved === 'invalid'
              ? 'Record could not be saved'
              : 'Personal best   ' + clockTime(view.best?.time ?? run.time)
      if (saved === 'saved' && view.best)
        view.saved += '   ·   ' + (view.best.time - run.time).toFixed(2) + ' s faster'
      sound.cue('win', 0.74)
      sound.music('calm')
    } else if (s.gate > gate) sound.cue('evidence', 0.49)
    sound.engine('kite', s.throttle, s.speed, view.first)
    move(dt)
    rig.update(dt, view.first, view.ghost ? view.best : undefined)
    if (!stage.state.quiet && !paused)
      panel.draw(view, s.phase === 'racing' || s.phase === 'countdown' ? pilot.next() : waypoint)
    return true
  }
  return {
    pilot,
    view,
    enter,
    update,
    get active() {
      return !!rig
    },
    get photo() {
      return photo
    },
    get rig() {
      return rig
    },
    launch() {
      if (settings.kite && !settings.revisit) enter(settings.kite === 'trial')
    },
    suspend(on: boolean) {
      paused = on
      if (on) panel.hide()
      if (rig && !photo) cut(true)
    },
    dispose() {
      rig?.dispose()
      rig = null
      panel.dispose()
    },
  }
}
