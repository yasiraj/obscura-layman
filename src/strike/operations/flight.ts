/** Meridian's continuous city flight, from establishing shot through debrief. */
import { makeCrafts } from '../craft'
import { makeEffects } from '../effects'
import { lines } from '../script'
import type { Target } from '../contract'
import { makeMetro } from '../metro/world'
import { makeStage, type Flight, type Tools } from '../stage'
import { clamp } from '../util'
import type { Weather } from '../weather'
import { cityFor, operationFor, operations } from './briefs'
import { campaignBook } from './logbook'
import { makeConvoy } from './convoy'
import { makeDefence } from './defence'
import { makeDirector } from './director'
import { makeField } from './field'
import { makeGimbal } from './gimbal'
import { makeInstruments } from './instruments'
import { makePayload } from './payload'
import { makeRoute } from './route'
import { failureText, makeRules, type Feedback, type Observation } from './rules'
import type { Kind } from './shots'

export async function makeMeridian(
  tools: Tools,
  weather: Weather,
  progress: (f: number) => void,
): Promise<Flight & { debug: object }> {
  const { settings, free, hud, input, sound, mission } = tools
  const op = free
    ? operations.find((ticket) => ticket.city === cityFor(settings.city))!
    : operationFor(settings.operation)
  const stage = await makeStage(tools, weather, (ctx) => makeMetro(ctx, op.city), makeCrafts, makeEffects)
  const { world, look, state } = stage
  progress(0.56)
  const route = makeRoute(world.roads, op.seed, op.metres)
  const convoy = makeConvoy(stage, route, {
    seed: op.seed,
    speed: op.speed,
    kind: free ? 'none' : op.fleet,
    count: free ? 0 : op.count,
  })
  const run = makeRules(op, settings.difficulty, convoy.length)
  const s = run.state
  const field = makeField(stage, op, convoy, run)
  const gimbal = makeGimbal(stage, free ? field.landmark.position : convoy.at(0))
  const defence = makeDefence(stage, op, run, convoy, field, gimbal)
  const kit = makePayload(stage, gimbal, defence, run)
  const instruments = makeInstruments(stage, op, run, gimbal, convoy, field, defence, kit)
  const director = makeDirector(stage, {
    title: op.name,
    number: op.number,
    seed: op.seed,
    intro: op.intro,
    ending: op.ending,
    callsign: 'Overwatch',
  })
  const observation: Observation = {
    distance: 0,
    vehicles: op.count,
    dead: 0,
    injured: 0,
    landmark: true,
    liftAlive: true,
    delivered: false,
    wingClear: true,
    stopped: 0,
    leaks: 0,
    sensor: 'colour',
    zoom: 1,
    aligned: false,
    correct: false,
  }
  let film: Kind | null = null
  let launching = true
  let warning = false
  let low = false
  let suppress = false
  let gone = false
  const call = (kind: Kind, words?: string) => {
    film = kind
    // A search must not show which beacon is the true one.
    const t = kind === 'turn' ? (field.pins[0]?.target ?? field.focus()) : field.anchor()
    sound.hush()
    hud.caption(null)
    instruments.cut(true)
    look.sensor = 'colour'
    director.play(kind, t.position, t, words, kind === 'loss' ? undefined : lines[op.id + '-' + kind])
    sound.music(kind === 'win' ? 'calm' : kind === 'loss' ? 'none' : kind === 'turn' ? 'hunt' : 'watch')
  }
  function startBeat() {
    const b = run.current()
    field.reset(b)
    defence.reset(b)
    const t = field.pins[0]?.target ?? field.lead() ?? field.landmark
    // Settle on the new area at a contextual field of view. Search starts on the first, not the true, contact.
    gimbal.focus(
      t,
      b.kind === 'drive'
        ? 7.3
        : b.kind === 'watch'
          ? 9
          : b.kind === 'defend'
            ? 3.5
            : b.kind === 'choice'
              ? 4
              : 6.7,
    )
    warning = false
  }
  function direct() {
    const b = run.current()
    const voice = {
      drive: 'convoyHelp',
      watch: 'watchRoad',
      defend: b.kind === 'defend' && b.silent ? 'quietSector' : '',
      link: 'tapPulse',
      drop: 'droneDrop',
      search: 'markBeacon',
      inspect: 'camHint',
      choice: 'sparePower',
      airlift: '',
    }[b.kind]
    if (voice) stage.once(voice)
    sound.music(b.kind === 'defend' ? 'strike' : b.kind === 'drive' || b.kind === 'airlift' ? 'hunt' : 'watch')
  }
  function feedback(what: Feedback | undefined) {
    if (s.outcome !== 'active') {
      mission.state.stage = s.outcome
      if (s.outcome === 'won') {
        // Kept at once, so leaving during the last scene cannot lose the flight.
        const r = run.result(mission.state.shots, mission.state.hits)
        campaignBook.complete(op, { rating: r.rating, score: r.score, difficulty: settings.difficulty })
        call('win')
      } else call('loss', failureText(s.reason!, op))
      return
    }
    if (what === 'next') {
      const old = op.beats[s.index - 1]
      startBeat()
      if (s.index === op.interlude) call('turn', op.turn)
      else {
        sound.cue('evidence', 0.55)
        if (old.kind === 'link') stage.say('radioFixed')
        if (old.kind === 'airlift' || old.kind === 'drop') stage.say('droneHome')
        if (old.kind === 'choice')
          hud.toast(s.assist === 'charge' ? 'Fast recharge online' : 'Vehicle armour fitted', 'good')
        direct()
      }
    } else if (what === 'go' || what === 'stop') stage.say(what === 'go' ? 'march' : 'halt')
    else if (what === 'launch') {
      field.launch()
      stage.say('liftAway')
      gimbal.focus(field.lift!.target, 4.5)
    } else if (what === 'off') hud.toast('Check the marker, sensor and zoom', 'info', 1.6)
    else if (what === 'wrong') {
      stage.say('wrongBeacon')
      hud.toast('Wrong beacon  ·  6 seconds lost', 'warn', 2)
    } else if (what === 'drop' || what === 'miss') {
      if (run.current().kind === 'drop') {
        field.release(run.meter().offset)
        sound.cue('bombAway', 0.48)
        if (what === 'miss') stage.say('droneMiss')
      } else hud.toast('Missed pulse  ·  2 seconds lost', 'warn', 1.5)
    } else if (what === 'good') sound.cue('locked', 0.5)
    // Not over the voice of a scene; it comes when the flight goes on.
    if (film) return
    if (!low && s.left <= 60) {
      low = true
      stage.say('minuteLeft')
    }
    if (!warning && s.signal < 6) {
      warning = true
      stage.say('linkWeak')
    }
  }
  const subjects = () => {
    if (free) return stage.targets.filter((t) => t.kind === 'vehicle' && t.hp > 0)
    const incoming = defence.targets()
    if (incoming.length) return incoming
    if (field.pins.length) return field.pins.map((p) => p.target)
    return convoy.units.map((u) => u.target).filter((t) => t.hp > 0)
  }
  function read() {
    const b = run.current()
    const pin = field.pins.find((p) => gimbal.centred(p.target))
    const lead = field.lead()
    observation.distance = convoy.progress
    observation.vehicles = convoy.units.filter((u) => u.target.hp > 0).length
    observation.dead = mission.state.civilianDead
    observation.injured = mission.state.civilianHurt
    observation.landmark = field.landmark.hp > 0
    observation.liftAlive = !field.lift || field.lift.target.hp > 0
    observation.delivered = field.progress >= 1
    observation.sensor = look.sensor
    observation.zoom = gimbal.zoom
    observation.aligned = b.kind === 'watch' ? !!lead && gimbal.centred(lead, 15) : !!pin
    observation.correct = !!pin?.correct
  }
  function operate(dt: number) {
    const keys = input
    convoy.update(dt, !free && s.moving)
    field.update(dt)
    if (!free) defence.advance(dt)
    const list = subjects()
    const priority: Target = free
      ? field.landmark
      : (field.lift?.target ?? field.lead() ?? list[0] ?? field.landmark)
    gimbal.update(dt, priority, list, field.pins.length ? [...list, ...stage.targets] : stage.targets)
    if (!suppress) kit.update(dt)
    else if (!keys.held('Space') && !keys.state.fire) suppress = false
    stage.advance(dt)
    if (!free) {
      Object.assign(observation, defence.collect())
      read()
      const what = run.advance(dt, observation, {
        command: keys.hit('KeyC'),
        press: keys.hit('KeyE'),
        hold: keys.held('KeyE'),
        select: keys.hit('Digit1') ? 1 : keys.hit('Digit2') ? 2 : 0,
      })
      mission.state.time = s.time
      feedback(what)
    }
  }
  look.sensor = weather === 'night' ? 'night' : 'colour'
  let sensor = look.sensor as typeof stage.look.sensor
  const enter = () => {
    if (!free) {
      startBeat()
      call('intro')
    } else {
      hud.objectives([])
      gimbal.focus(null)
    }
  }
  hud.mission(free ? op.city.name : op.name, 'Warden 3')
  sound.ambience(weather === 'storm' ? 'storm' : 'city')
  sound.music('watch')
  progress(1)
  const flight: Flight & { debug: object } = {
    stage,
    done: null,
    debug: { stage, mission, op, convoy, run, field, gimbal, defence, kit, director, observation },
    suspend: (on) => director.show(!on),
    debrief: () => run.result(mission.state.shots, mission.state.hits),
    update(dt) {
      if (gone || flight.done) return
      if (launching) {
        launching = false
        enter()
      }
      if (film) {
        // Game time and dangers are frozen during the film. Street life and the recorded shot still animate.
        convoy.update(dt, false)
        stage.advance(dt)
        const skip = input.hit('Space', 'Fire', 'Enter')
        if (director.update(dt, skip)) return
        const over = film === 'win' || film === 'loss'
        film = null
        sound.hush()
        hud.caption(null)
        if (over) {
          flight.done = 'over'
          return
        }
        look.sensor = sensor
        instruments.cut(false)
        suppress = skip
        input.endFrame()
        direct()
        dt = 0
      }
      sensor = look.sensor
      operate(dt)
      if (film) return
      const z = gimbal.zoom
      state.near = clamp(z * 45, 180, 1900)
      state.limit = clamp(z * 100, 980, 3100)
      sound.engine('drone', 0.46, gimbal.speed)
      stage.draw(dt, gimbal.aim, clamp(1120 / z, 155, 970))
      if (!state.quiet) instruments.draw(dt, observation)
    },
    dispose() {
      if (gone) return
      gone = true
      director.dispose()
      instruments.dispose()
      field.dispose()
      convoy.dispose()
      stage.dispose()
    },
  }
  return flight
}
