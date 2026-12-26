/** Meridian's continuous city flight, from establishing shot through debrief. */
import { makeCrafts } from '../craft'
import { makeEffects } from '../effects'
import { lines } from '../script'
import type { Nearby, Target } from '../contract'
import { makeMetro } from '../metro/world'
import { makeStage, type Flight, type Tools } from '../stage'
import { clamp } from '../util'
import type { Weather } from '../weather'
import { cityFor, operations, type Operation } from './briefs'
import { ticketFor, incidentFor, type Incident } from './dispatch'
import { bookFor } from './logbook'
import { makeConvoy } from './convoy'
import { makeDefence } from './defence'
import { makeDirector } from './director'
import { makeExplore } from './explore'
import { makeKite } from './kite'
import { makeField } from './field'
import { makeGimbal } from './gimbal'
import { makeInstruments } from './instruments'
import { makePayload } from './payload'
import { makeRecord } from './record'
import { makeRoute } from './route'
import { failureText, makeRules, type Feedback, type Observation } from './rules'
import type { Kind } from './shots'

export async function makeMeridian(
  tools: Tools,
  weather: Weather,
  progress: (f: number) => void,
): Promise<Flight & { debug: object }> {
  const { settings, free, hud, input, sound, mission } = tools
  const op: Operation = free
    ? {
        ...operations.find((ticket) => ticket.city === cityFor(settings.city))!,
        count: 0,
        fleet: 'none',
        weather,
      }
    : ticketFor(settings)!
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
  const record = free ? null : makeRecord(op, run, convoy, field, gimbal, defence)
  const explore = free ? makeExplore(stage, gimbal, field.landmark, instruments.cut) : null
  const kite = explore ? makeKite(stage, gimbal, explore, instruments.cut, instruments.chart) : null
  // The main optic is high enough to hear only its own aircraft. A street
  // feed has a separate listening point, as does the low-flying lifter.
  const nearby: Nearby = { camera: stage.camera, height: world.height }
  let hearing = false
  function listen(camera?: Nearby['camera']) {
    if (state.quiet || !sound.nearby) return
    if (!camera) {
      if (hearing) sound.nearby(null)
      hearing = false
      return
    }
    hearing = true
    nearby.camera = camera
    nearby.cars = explore?.frozen ? undefined : convoy.traffic.cars
    const weather = stage.sky.state.name
    nearby.night = weather === 'night' ? 1 : weather === 'dusk' ? 0.48 : 0
    nearby.level = camera === stage.camera ? 1 : 0.5
    sound.nearby(nearby)
  }
  const director = makeDirector(stage, {
    title: op.name,
    number: op.number,
    seed: op.seed,
    intro: op.intro,
    ending: op.ending,
    callsign: 'Overwatch',
    series: settings.mode === 'dispatch' ? 'Dispatch' : 'Meridian',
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
  let incident: Incident | null = null
  let callNumber = 0,
    completed = 0
  let film: Kind | null = null
  let launching = true
  let warning = false
  let low = false
  let suppress = false
  let gone = false
  /** A scene waiting for the last hit to be seen */
  let after: (() => void) | null = null
  const call = (kind: Kind, words?: string) => {
    if (gimbal.holding) after = () => play(kind, words)
    else play(kind, words)
  }
  const play = (kind: Kind, words?: string) => {
    listen()
    film = kind
    // A search must not show which beacon is the true one.
    const b = run.current()
    const t =
      kind === 'turn' && b.kind !== 'locate'
        ? (field.pins[0]?.target ?? field.focus())
        : kind === 'win' && field.carrier
          ? field.focus()
          : field.anchor()
    sound.hush()
    hud.caption(null)
    instruments.cut(true)
    look.sensor = 'colour'
    director.play(kind, t.position, t, words, kind === 'loss' ? undefined : lines[op.id + '-' + kind])
    sound.music(kind === 'win' ? 'calm' : kind === 'loss' ? 'none' : kind === 'turn' ? 'hunt' : 'watch')
  }
  function startBeat() {
    // A quick pilot can complete one task while its advice is queued behind
    // other traffic. Let a sentence already on air finish. Retire the rest.
    sound.discardPending?.(
      'findSource',
      'findLamp',
      'signalLost',
      'wrongBeacon',
      'winchGuide',
      'seaGuide',
      'seaMiss',
      'seaSafe',
      'convoyHelp',
      'watchRoad',
      'quietSector',
      'tapPulse',
      'droneDrop',
      'droneMiss',
      'markBeacon',
      'camHint',
      'sparePower',
      'march',
      'halt',
      'droneInbound',
      'linkWeak',
    )
    const b = run.current()
    field.reset(b)
    defence.reset(b)
    const t = field.pins[0]?.target ?? field.lead() ?? field.landmark
    // Settle on the new area at a contextual field of view. Search starts on the first, not the true, contact.
    if (b.kind === 'lifeline') gimbal.focus(field.carrier!.target, 9)
    else if (b.kind === 'locate') gimbal.panTo(field.sector, 2.15)
    else
      gimbal.focus(
        t,
        b.kind === 'winch'
          ? 23
          : b.kind === 'signal'
            ? 12
            : b.kind === 'drive'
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
      lifeline: 'seaGuide',
      locate: 'findSource',
      signal: 'findLamp',
      winch: 'winchGuide',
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
  function leaveCall(success = false) {
    if (!incident) return
    const name = incident.name
    sound.hush()
    if (success) {
      completed++
      sound.cue('win', 0.5)
      stage.say('returnPatrol')
      hud.toast(incident.end + '  ·  ' + completed + ' complete', 'good', 4)
    } else hud.toast(name + '  ·  Back on patrol', 'info', 2)
    incident = null
    field.clear()
    run.call(null)
    gimbal.focus(null, 3.1)
    hud.objectives([])
    hud.mission(op.city.name, 'Warden 3')
    suppress = true
  }
  function takeCall() {
    incident = incidentFor(op.seed, callNumber++, op.city.id)
    run.call(incident.beats)
    hud.mission(incident.name, 'Dispatch')
    startBeat()
    direct()
    suppress = true
    low = false
  }
  function feedback(what: Feedback | undefined) {
    if (s.outcome !== 'active') {
      if (free) return leaveCall(s.outcome === 'won')
      mission.state.stage = s.outcome
      if (s.outcome === 'won') {
        // Kept at once, so leaving during the last scene cannot lose the flight.
        const r = run.result(mission.state.shots, mission.state.hits)
        bookFor(settings.mode).complete(op, {
          rating: r.rating,
          score: r.score,
          difficulty: settings.difficulty,
        })
        call('win')
      } else call('loss', failureText(s.reason!, op))
      return
    }
    if (what === 'next') {
      const old = (incident?.beats ?? op.beats)[s.index - 1]
      startBeat()
      if (!free && s.index === op.interlude) call('turn', op.turn)
      else {
        sound.cue('evidence', 0.55)
        if (old.kind === 'link') stage.say('radioFixed')
        if (old.kind === 'winch') stage.say('loadDown')
        if (old.kind === 'airlift' || old.kind === 'drop') stage.say('droneHome')
        if (old.kind === 'choice')
          hud.toast(s.assist === 'charge' ? 'Fast recharge online' : 'Vehicle armour fitted', 'good')
        direct()
      }
    } else if (what === 'go' || what === 'stop') {
      sound.discardPending?.('march', 'halt', 'convoyHelp')
      stage.say(what === 'go' ? 'march' : 'halt')
    } else if (what === 'released') {
      sound.cue('bombAway', 0.37)
    } else if (what === 'saved') {
      const all = s.lifeline!.state.saved === s.lifeline!.state.people.length
      sound.cue('evidence', 0.62)
      sound.discardPending?.('seaMiss', 'seaSafe')
      stage.say(all ? 'seaClear' : 'seaSafe')
      hud.toast(
        all ? 'All swimmers have a float' : 'Float reached swimmer ' + (s.lifeline!.state.pack.hit + 1),
        'good',
        1.8,
      )
    } else if (what === 'short') {
      stage.say('seaMiss')
      hud.toast('Out of reach  ·  Try again', 'warn', 1.8)
    } else if (what === 'launch') {
      field.launch()
      stage.say('liftAway')
      gimbal.focus(field.lift!.target, 4.5)
    } else if (what === 'off') hud.toast('Check the marker, sensor and zoom', 'info', 1.6)
    else if (what === 'wrong') {
      const light = run.current().kind === 'signal'
      stage.say(light ? 'signalLost' : 'wrongBeacon')
      hud.toast((light ? 'Wrong pattern' : 'Wrong beacon') + '  ·  6 seconds lost', 'warn', 2)
    } else if (what === 'drop' || what === 'miss') {
      if (run.current().kind === 'drop') {
        field.release(run.meter().offset)
        sound.cue('bombAway', 0.48)
        if (what === 'miss') stage.say('droneMiss')
      } else hud.toast('Missed pulse  ·  2 seconds lost', 'warn', 1.5)
    } else if (what === 'good') sound.cue('locked', 0.5)
    // Not over the voice of a scene; it comes when the flight goes on.
    if (film || after) return
    if (!free && !low && s.left <= 60) {
      low = true
      stage.say('minuteLeft')
    }
    if (!warning && s.signal < 6) {
      warning = true
      stage.say('linkWeak')
    }
  }
  const subjects = () => {
    if (free && !s.onCall) return stage.targets.filter((t) => t.kind === 'vehicle' && t.hp > 0)
    if (run.current().kind === 'locate' && !gimbal.centred(field.focus(), 40)) return []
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
    observation.dead = free ? 0 : mission.state.civilianDead
    observation.injured = free ? 0 : mission.state.civilianHurt
    observation.landmark = free || field.landmark.hp > 0
    observation.liftAlive = !field.lift || field.lift.target.hp > 0
    observation.delivered = field.progress >= 1
    observation.sensor = look.sensor
    observation.zoom = gimbal.zoom
    observation.aligned = b.kind === 'watch' ? !!lead && gimbal.centred(lead, 15) : !!pin
    observation.correct = !!pin?.correct
    observation.pin = pin?.target.id
  }
  function operate(dt: number) {
    const keys = input
    // While a scene waits, the flight is already decided: nothing advances it.
    const waiting = !!after
    if (free && keys.hit('KeyI')) {
      if (incident) leaveCall()
      else takeCall()
    }
    const working = !free || s.onCall
    const seeking = working && run.current().kind === 'locate'
    if (seeking && keys.hit('KeyG')) gimbal.panTo(field.sector, 2.15)
    convoy.update(dt, !free && !waiting && s.moving)
    field.update(dt)
    if (!free && !waiting) defence.advance(dt)
    const list = subjects()
    const priority: Target | null = !working
      ? field.landmark
      : seeking
        ? null
        : (field.lift?.target ?? field.lead() ?? list[0] ?? field.landmark)
    gimbal.update(
      dt,
      priority,
      list,
      seeking ? list : field.pins.length ? [...list, ...stage.targets] : stage.targets,
      !!kit.inFlight(),
      !!s.winch || !!s.lifeline,
    )
    if (waiting) suppress = true
    if (!suppress) kit.update(dt)
    else if (!keys.held('Space') && !keys.state.fire) suppress = false
    stage.advance(dt)
    if (waiting) {
      if (!gimbal.holding) {
        const next = after!
        after = null
        next()
      }
    } else if (working) {
      Object.assign(observation, defence.collect(record?.contact))
      read()
      const what = run.advance(dt, observation, {
        command: keys.hit('KeyC'),
        press: keys.hit('KeyE'),
        hold: keys.held('KeyE'),
        select: keys.hit('Digit1') ? 1 : keys.hit('Digit2') ? 2 : 0,
        sea: s.lifeline
          ? {
              x: keys.axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']),
              z: keys.axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']),
              fine: keys.held('ShiftLeft', 'ShiftRight'),
              release: keys.hit('KeyE', 'Space', 'Fire'),
              cycle: keys.hit('KeyT', 'Tab'),
            }
          : undefined,
        steer: s.winch
          ? {
              x: keys.axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']),
              z: keys.axis(['KeyW', 'ArrowUp'], ['KeyS', 'ArrowDown']),
              lower: keys.held('KeyE', 'Space'),
              fine: keys.held('ShiftLeft', 'ShiftRight'),
            }
          : undefined,
      })
      if (s.winch) field.rig()
      if (s.lifeline) field.water?.show(0)
      if (!free) mission.state.time = s.time
      record?.log(what)
      feedback(what)
    }
  }
  const roam = (dt: number) => {
    convoy.update(dt, false)
    field.update(dt)
    stage.advance(dt)
  }
  look.sensor = weather === 'night' ? 'night' : 'colour'
  let sensor = look.sensor as typeof stage.look.sensor
  const enter = () => {
    if (!free) {
      startBeat()
      record?.start()
      call('intro')
    } else {
      hud.objectives([])
      gimbal.focus(null)
      kite?.launch()
    }
  }
  hud.mission(free ? op.city.name : op.name, 'Warden 3')
  sound.ambience(weather === 'storm' ? 'storm' : 'city')
  sound.music('watch')
  progress(1)
  const flight: Flight & { debug: object } = {
    stage,
    done: null,
    debug: {
      stage,
      mission,
      record,
      explore,
      kite,
      op,
      convoy,
      run,
      field,
      gimbal,
      defence,
      kit,
      director,
      observation,
      get incident() {
        return incident
      },
      get completed() {
        return completed
      },
    },
    suspend(on) {
      director.show(!on)
      explore?.suspend(on)
      kite?.suspend(on)
    },
    debrief: () => ({
      ...run.result(mission.state.shots, mission.state.hits),
      replay: record ? { ...record.data, chart: instruments.chart } : undefined,
    }),
    update(dt) {
      if (gone || flight.done) return
      if (launching) {
        launching = false
        enter()
      }
      if (film) {
        // Game time and dangers are frozen during the film. Street life and the recorded shot still animate.
        convoy.update(dt, false)
        field.update(dt)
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
      if (explore?.active || input.hit('KeyO')) suppress = true
      look.drops = stage.sky.state.preset.rain * 0.14
      if (kite && explore) {
        if (input.hit('KeyY') && !kite.active) {
          if (s.onCall) hud.toast('Leave the call with I to fly Kite 6', 'info', 2)
          else if (!explore.active) {
            explore.reveal()
            kite.enter(false, gimbal.aim)
            input.endFrame()
          }
        }
        if (kite.active) {
          suppress = true
          if (kite.update(dt, roam)) return listen(stage.camera)
        }
      }
      if (explore?.update(dt, s.onCall, roam)) return listen(stage.camera)
      sensor = look.sensor
      operate(dt)
      if (film) return
      const z = gimbal.zoom
      state.near = clamp(z * 45, 180, 1900)
      state.limit = clamp(z * 100, 980, 3100)
      sound.engine('drone', 0.46, gimbal.speed)
      stage.draw(dt, gimbal.aim, clamp(1120 / z, 155, 970))
      if (!state.quiet) listen(explore?.hidden ? undefined : instruments.draw(dt, observation))
    },
    dispose() {
      if (gone) return
      gone = true
      if (hearing) sound.nearby?.(null)
      kite?.dispose()
      explore?.dispose()
      director.dispose()
      instruments.dispose()
      field.dispose()
      convoy.dispose()
      stage.dispose()
    },
  }
  return flight
}
