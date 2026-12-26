/** Free Play keeps the survey camera vertical. The optional second camera is a photographic orbit. */
import * as T from 'three'
import type { Target } from '../contract'
import type { ObstacleTest } from '../metro/lowFlight'
import type { MetroCity } from '../metro/atlas'
import type { Stage } from '../stage'
import { clamp } from '../util'
import { capture, countFrames, rollSize, type Frame } from './album'
import { conditions } from './dispatch'
import type { Gimbal } from './gimbal'
import './explore.css'

const skies = { day: 'Daylight', dusk: 'Golden hour', night: 'Night', storm: 'Storm' }
const optics = { colour: 'Colour', infrared: 'Thermal', night: 'Night vision' }
const stations = [
  ['market', 'Market streets'],
  ['pier', 'Waterfront'],
  ['terminal', 'Passenger terminal'],
  ['workshop', 'Workshops'],
  ['square', 'Civic square'],
  ['base', 'Depot'],
  ['safehouse', 'Old quarter'],
] as const
const deg = Math.PI / 180
const write = (el: HTMLElement, s: string) => {
  if (el.textContent !== s) el.textContent = s
}

/** Shorten the boom at a wall between the subject and the camera, then ease it out again.
 * A landmark's shaped roof is part of the subject, not an obstruction. */
export function boom(
  at: T.Vector3,
  ray: T.Vector3,
  range: number,
  clear: number,
  surface: (x: number, z: number) => number,
  obstacle?: ObstacleTest,
) {
  const step = clamp(range / 80, 0.6, 4)
  for (let r = Math.min(range, clear); r <= range + step; r += step) {
    const d = Math.min(r, range)
    const x = at.x + ray.x * d,
      y = at.y + ray.y * d,
      z = at.z + ray.z * d
    if (y < surface(x, z) + 0.85 || obstacle?.(x, y, z, 0.4, 0.4)) return Math.max(2, d - 1.3 * step)
    if (d === range) break
  }
  return range
}
export function makeExplore(
  stage: Stage<MetroCity>,
  gimbal: Gimbal,
  landmark: Target,
  hideInstruments: (hidden: boolean) => void,
) {
  const {
    world,
    camera,
    look,
    sky,
    tools: { hud, input, sound, renderer, settings },
  } = stage
  const city = world.plan.spec
  const home = renderer.domElement.parentElement!.querySelector<HTMLElement>('.strike-hud')!
  const item = (parent: HTMLElement, cls: string, label = '') => {
    const node = document.createElement('div')
    node.className = 'fp-' + cls
    node.textContent = label
    parent.append(node)
    return node
  }
  const overlay = item(home, 'view')
  const grid = item(overlay, 'grid')
  const top = item(overlay, 'top')
  const left = item(top, 'subject')
  const caption = item(left, 'tag')
  const name = item(left, 'name')
  const right = item(top, 'readings')
  const lensLabel = item(right, 'lens')
  const exposure = item(right, 'params')
  const notice = item(overlay, 'note')
  notice.setAttribute('role', 'status')
  const hints = item(overlay, 'keys')
  const action = (key: string, text: string) => {
    const span = document.createElement('span'),
      k = document.createElement('kbd')
    k.textContent = key
    span.append(k, text)
    hints.append(span)
    return span
  }
  action('W A S D', 'Orbit')
  action('Wheel', 'Distance')
  action('Q E', 'Lens')
  action('L', 'Places')
  action('N', 'Weather')
  const freeze = action('Space', 'Play')
  action('H', 'Hide')
  action('Enter', 'Save')
  action('O', 'Exit')
  overlay.hidden = grid.hidden = true
  const aim = new T.Vector3(),
    dir = new T.Vector3()
  const span = () => Math.max(landmark.half.x, landmark.half.z)
  const atLandmark = () =>
    landmark.hp > 0 && Math.hypot(aim.x - landmark.position.x, aim.z - landmark.position.z) < span() + 3
  let serving = false,
    active = false,
    hidden = false,
    paused = false,
    still = true,
    gone = false,
    writing = false
  let subject: Target | null = null
  let spot = 0,
    yaw = 0.55,
    pitch = 28 * deg,
    radius = 200,
    lens = 43,
    reach = 0
  let title = '',
    remaining = 0,
    frames = 0,
    request = 0
  let pending = sky.state.name
  const show = () => {
    overlay.hidden = !active || paused
    overlay.classList.toggle('fp-clean', hidden)
    hideInstruments(active || hidden)
  }
  const message = (s: string, seconds = 2.6) => {
    if (gone) return
    if (active) {
      notice.textContent = s
      remaining = seconds
    } else hud.toast(s, 'info', seconds)
  }
  const weather = async () => {
    const n = ++request
    pending = conditions[(conditions.indexOf(pending) + 1) % conditions.length]
    const next = pending
    message(next === sky.state.name ? skies[next] : 'Changing to ' + skies[next].toLowerCase() + '…')
    try {
      const changed = await stage.setWeather(next)
      if (!changed || gone || request !== n) return
      settings.weather = hud.settings.weather = next
      sound.ambience(next === 'storm' ? 'storm' : 'city')
      // A player deliberately using thermal can continue surveying through the change.
      if (!active && !serving && look.sensor !== 'infrared') look.sensor = next === 'night' ? 'night' : 'colour'
      message(skies[next] + '  ·  ' + city.name)
    } catch {
      if (gone || request !== n) return
      pending = sky.state.name
      message('Sky unavailable  ·  Keeping ' + skies[pending].toLowerCase())
    }
  }
  function place() {
    const back = input.held('ShiftLeft', 'ShiftRight')
    spot = (spot + (back ? stations.length : 1)) % (stations.length + 1)
    const [key, label] = stations[spot - 1] ?? []
    const v = spot ? world.places[key] : landmark.position
    title = spot ? label : city.landmark
    if (active) {
      aim.copy(v)
      if (spot) aim.y += 2.7
      subject = null
      pitch = spot ? 32 * deg : 25 * deg
      radius = spot ? 78 : Math.max(165, landmark.half.length() * 2.5)
      reach = 0
    } else {
      if (spot || landmark.hp <= 0) gimbal.panTo(v, 3.9)
      else gimbal.focus(landmark, 3.3)
      message(title + '  ·  ' + (spot + 1) + ' / ' + (stations.length + 1))
    }
  }
  let previous = look.sensor
  let airborne = false
  function enter(frame?: Frame, pilot?: Target) {
    airborne = !!pilot
    active = true
    previous = look.sensor
    hidden = false
    still = true
    remaining = 0
    reach = 0
    subject = pilot ?? gimbal.current()
    aim.copy(subject?.position ?? gimbal.aim)
    if (frame) {
      aim.set(frame.x, frame.y, frame.z)
      title = frame.name
      yaw = frame.yaw
      pitch = frame.pitch
      lens = frame.lens
      radius = frame.radius
      look.sensor = frame.sensor
      subject = null
      gimbal.panTo(aim, 3.3)
    } else {
      if (!airborne && atLandmark()) {
        subject = landmark
        aim.copy(landmark.position)
      } else if (!subject) aim.y = Math.max(0, stage.surface(aim.x, aim.z)) + 2.6
      title = subject?.name ?? city.name
      // Start behind a tracked car, or high enough to frame the entire subject.
      yaw =
        pilot?.kind === 'drone'
          ? 0.55 - pilot.heading
          : subject?.kind === 'vehicle'
            ? 0.5 - subject.heading
            : 0.55
      pitch = (subject === landmark ? 26 : subject ? 19 : 36) * deg
      radius =
        subject === landmark
          ? Math.max(165, landmark.half.length() * 2.5)
          : subject
            ? 13
            : clamp(470 / gimbal.zoom, 25, 220)
      lens = 43
      look.sensor = 'colour'
    }
    sound.engine('none', 0, 0)
    sound.cue('click', 0.46)
    show()
    void countFrames().then((n) => {
      if (!gone && !writing) frames = n
    })
  }
  function leave() {
    active = hidden = false
    look.sensor = previous
    if (!airborne) {
      if (!subject || !subject.hp) gimbal.panTo(aim, clamp(880 / radius, 1.6, 21))
      else gimbal.focus(subject, gimbal.zoom)
    }
    airborne = false
    subject = null
    sound.cue('click', 0.4)
    show()
  }
  function save() {
    if (writing) return
    writing = true
    const inFrame = atLandmark()
    const details = {
      name: inFrame ? city.landmark : title,
      city: city.id,
      landmark: inFrame,
      weather: sky.state.name,
      sensor: look.sensor,
      x: aim.x,
      y: aim.y,
      z: aim.z,
      yaw,
      pitch,
      radius,
      lens,
    }
    sound.cue('click', 0.7)
    message('Writing photo…')
    void capture(renderer.domElement, details)
      .then((result) => {
        if (result === 'full') return message('Album full  ·  Remove a photo to make room', 4)
        frames++
        message(
          result === 'saved'
            ? 'Saved to flight album  ·  ' + frames + ' / ' + rollSize
            : 'Saved for this session  ·  Export before quitting',
          4,
        )
      })
      .catch(() => message('Could not save this photo', 4))
      .finally(() => {
        writing = false
      })
  }
  function draw(dt: number) {
    const fine = input.held('ShiftLeft', 'ShiftRight') ? 0.25 : 1
    const mouse = input.look(dt)
    yaw -= (mouse.x * 0.003 + input.axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']) * 1.4 * dt) * fine
    pitch = clamp(
      pitch + (mouse.y * 0.0028 + input.axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']) * dt) * fine,
      3 * deg,
      89.9 * deg,
    )
    const zoom = input.axis(['KeyZ', 'Equal'], ['KeyX', 'Minus'])
    const near = !airborne && atLandmark() ? span() * 1.38 + 6 : subject ? 5 : 4
    radius = clamp(radius * Math.exp((input.state.wheel * 0.13 + zoom * dt * 1.36) * fine), near, 750)
    lens = clamp(lens + input.axis(['KeyE'], ['KeyQ']) * 43 * dt * fine, 12, 81)
    if (subject && subject.hp > 0) aim.copy(subject.position)
    else subject = null
    dir.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch))
    const safe = boom(
      aim,
      dir,
      radius,
      !airborne && atLandmark() ? span() * 1.25 + 3 : 3,
      stage.surface,
      world.obstacle,
    )
    reach = reach ? Math.min(safe, reach + (safe - reach) * (1 - Math.exp(-dt * 5))) : safe
    camera.position.copy(aim).addScaledVector(dir, reach)
    const pos = camera.position
    pos.y = Math.max(pos.y, stage.surface(pos.x, pos.z) + 1.65, 2.1)
    camera.near = clamp(reach * 0.004, 0.15, 1.5)
    camera.up.set(0, 1, 0)
    camera.fov = lens
    camera.lookAt(aim)
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    stage.state.limit = 2000
    stage.state.near = 290
    stage.draw(still ? 0 : dt, aim, clamp(reach * 1.5, 95, 780))
    if (input.hit('Enter', 'NumpadEnter', 'Fire') && !stage.state.quiet) save()
    write(caption, 'PHOTO   /   ' + city.name + '   /   ' + (still ? 'Frozen' : 'Live'))
    write(name, title)
    write(
      lensLabel,
      Math.round(12 / Math.tan((lens * deg) / 2)) + ' mm   ·   ' + Math.round(pos.distanceTo(aim)) + ' m',
    )
    write(
      exposure,
      optics[look.sensor] + '   /   ' + skies[sky.state.name] + '   /   ' + frames + ' of ' + rollSize,
    )
    const label = still ? 'Play' : 'Freeze'
    if (freeze.lastChild?.textContent !== label) freeze.lastChild!.textContent = label
    notice.hidden = (remaining -= dt) <= 0
  }
  /** The simulation keeps its own clock. Orbit and zoom work even with every moving object paused. */
  function update(dt: number, onCall: boolean, move: (dt: number) => void) {
    serving = onCall || input.hit('KeyI')
    if (onCall) {
      if (input.hit('KeyO', 'KeyN', 'KeyL')) hud.toast('Leave the call with I to explore', 'info', 2)
      return false
    }
    if (settings.revisit) {
      enter(settings.revisit)
      delete settings.revisit
    } else if (input.hit('KeyO')) {
      if (active) leave()
      else enter()
    }
    if (input.hit('KeyH')) {
      hidden = !hidden
      show()
    }
    if (input.hit('KeyN')) void weather()
    if (input.hit('KeyL')) place()
    if (!active) {
      if (hidden && input.hit('KeyI')) {
        hidden = false
        show()
      }
      return false
    }
    if (input.hit('KeyK')) grid.hidden = !grid.hidden
    if (input.hit('KeyI')) message('O to return to patrol  ·  Then I to take a call')
    if (input.hit('Space')) still = !still
    if (input.hit('KeyV')) {
      look.sensor = look.sensor === 'colour' ? 'infrared' : look.sensor === 'infrared' ? 'night' : 'colour'
      sound.cue('click', 0.45)
    }
    if (!still) move(dt)
    draw(dt)
    return true
  }
  return {
    update,
    aim,
    weather,
    photo(target: Target) {
      enter(undefined, target)
      draw(0)
    },
    reveal() {
      hidden = false
      show()
    },
    get active() {
      return active
    },
    get frozen() {
      return active && still
    },
    get hidden() {
      return hidden
    },
    suspend(on: boolean) {
      paused = on
      show()
    },
    dispose() {
      gone = true
      request++
      overlay.remove()
    },
  }
}
