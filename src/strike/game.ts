/** The shell: menus, loading, pause, results and the frame loop around whichever flight is running. */
import * as T from 'three'
import { files, loadAssets, type Assets } from './assets'
import { Offline, warm } from './bytes'
import { makeHud, type Settings } from './hud'
import { makeInput } from './input'
import { places } from './maps'
import { raidFor } from './raids/campaign'
import { makeRaid } from './raids/flight'
import { passage } from './raids/record'
import { roomFiles } from './raids/walls'
import { ticketFor } from './operations/dispatch'
import { cityFor, type Operation } from './operations/briefs'
import { makeMeridian } from './operations/flight'
import { bookFor } from './operations/logbook'
import { makeMission } from './mission'
import { makePatrol } from './patrol'
import { makePost } from './post'
import { lines } from './script'
import { makePace } from './sharp'
import { makeSortie } from './sortie'
import { makeClock } from './steady'
import { makeSound, voiceFiles } from './sound'
import { stories, type StoryId } from './stories'
import type { Flight, Tools } from './stage'

const breathe = () => new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)))

export function startGame(host: HTMLElement) {
  const canvas = document.createElement('canvas')
  canvas.className = 'strike-view'
  canvas.tabIndex = -1
  host.append(canvas)
  const hud = makeHud(host)
  const sound = makeSound()
  let renderer: T.WebGLRenderer
  try {
    renderer = new T.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: 'high-performance',
      stencil: false,
    })
  } catch {
    hud.show('loading')
    hud.loading(
      -1,
      'This game needs 3D graphics',
      'Turn on hardware acceleration in the browser settings, then reload the page.',
    )
    return { dispose() {} }
  }
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFShadowMap
  renderer.info.autoReset = false
  const post = makePost(renderer)
  const input = makeInput(canvas)
  const bench = new URLSearchParams(location.search).has('lab')

  let assets: Assets | null = null
  let flight: (Flight & { debug: object }) | null = null
  let tools: Tools | null = null
  let last: Settings = { ...hud.settings }
  let state: 'menu' | 'loading' | 'play' | 'pause' | 'result' = 'menu'
  let ending = 0
  let paused = 0
  let gone = false
  let chosen = hud.settings.quality
  let followUp: Operation | undefined

  // ---- picture size follows the frame rate
  /** Scene pixels for each screen point: the most each quality asks for, and the least it accepts. */
  const most = { low: 1, medium: 1.5, high: 2 }
  const fewest = { low: 0.58, medium: 0.77, high: 1 }
  const wanted = () => Math.min(devicePixelRatio, most[quality()])
  /** Set when the chosen quality is too much for this computer. */
  let tired = false
  const quality = () => (tired ? 'low' : hud.settings.quality)
  const sharp = makePace(0.77)
  /** Starts again from the sharpest picture. */
  function refresh() {
    sharp.reset(Math.min(0.88, fewest[quality()] / wanted()))
    resize()
  }
  function resize() {
    const q = quality()
    const size = (ratio: number): [number, number] => [
      Math.max(320, Math.round(innerWidth * ratio)),
      Math.max(180, Math.round(innerHeight * ratio)),
    ]
    const scene = wanted() * sharp.scale
    // The last step always draws at screen resolution, so grain and edges stay crisp.
    const out = size(Math.max(scene, Math.min(devicePixelRatio, q === 'low' ? 1.5 : 2)))
    if (tools) tools.scale = scene / Math.max(scene, Math.min(devicePixelRatio, q === 'low' ? 1.5 : 2))
    renderer.setPixelRatio(1)
    renderer.setSize(...out, false)
    post.resize(...size(scene), q, ...out)
    if (flight) {
      flight.stage.camera.aspect = innerWidth / innerHeight
      flight.stage.camera.updateProjectionMatrix()
      trim(q === 'low')
    }
  }
  /** On Low, distant and small things cast no shadow, and the shadow picture is a quarter of the size. */
  let trimmed: object | null = null
  const spared: T.Object3D[] = []
  function trim(on: boolean) {
    const scene = flight!.stage.scene
    flight!.stage.world.root.userData.lean = on
    if ((trimmed === scene) === on) return
    trimmed = on ? scene : null
    if (on) {
      spared.length = 0
      scene.traverse((o) => {
        if (o.castShadow && / far$|stall/.test(o.name)) ((o.castShadow = false), spared.push(o))
      })
    } else for (const o of spared) o.castShadow = true
    scene.traverse((o) => {
      if (!(o instanceof T.DirectionalLight) || !o.castShadow) return
      o.shadow.mapSize.setScalar(on ? 1024 : 2048)
      o.shadow.map?.dispose()
      o.shadow.map = null
    })
    renderer.shadowMap.needsUpdate = true
  }
  function pace(ms: number) {
    if (bench) return
    if (sharp.frame(ms)) resize()
    // Fewer effects come before a really soft picture.
    if (sharp.strained && !tired && hud.settings.quality !== 'low') ((tired = true), refresh())
  }

  const volumes = (s: Settings) => {
    for (const k of ['master', 'voice', 'music', 'effects'] as const) sound.volume(k, s.volume[k])
  }

  async function load(craft: 'drone' | 'jet' | 'raid', settings: Settings, keep: Tools['mission'] | null) {
    state = 'loading'
    input.stop()
    hud.pause(false)
    hud.result(null)
    hud.show('loading')
    // A restart from the pause menu comes here with the sound still frozen and the old engine running.
    sound.hush()
    hud.caption(null)
    sound.engine('none', 0, 0)
    sound.pause(false)
    const free = settings.mode === 'free'
    followUp = undefined
    const raid = craft === 'raid' ? raidFor(settings.raid) : null
    const ticket = ticketFor(settings)
    const metro =
      ticket?.city ??
      (craft === 'drone' && free && settings.city && settings.city !== 'amara' ? cityFor(settings.city) : null)
    const story = stories[free || ticket ? 'harbour' : settings.story]
    const map = free ? settings.map : story.jet.map
    const title = raid?.place ?? metro?.name ?? (craft === 'drone' ? 'Port Amara' : places[map])
    const note = raid
      ? raid.name + '  /  ' + raid.time
      : ticket
        ? ticket.name + '  /  Warden 3'
        : craft === 'drone'
          ? 'Warden 3 is climbing to its station'
          : (Object.values(stories).find((s) => s.jet.map === map) ?? story).jet.loading
    hud.loading(0, title, note)
    await breathe()
    flight?.dispose()
    flight = null
    try {
      assets ??= await loadAssets((f) => hud.loading(f * 0.55, title, note))
      if (gone) return
      hud.loading(0.58, title, note)
      await breathe()
      tools = {
        renderer,
        post,
        assets,
        hud,
        sound,
        input,
        settings,
        free,
        map,
        mission:
          keep ?? makeMission(settings.difficulty, craft === 'jet' ? 'jet' : 'drone', free, story, !!metro),
      }
      const weather = ticket
        ? ticket.weather
        : free
          ? settings.weather
          : craft === 'drone'
            ? 'day'
            : story.jet.weather
      const make = metro ? makeMeridian : craft === 'drone' ? makePatrol : makeSortie
      const step = (f: number) => hud.loading(0.58 + f * 0.3, title, note)
      flight = raid ? await makeRaid(tools, step) : await make(tools, weather, step)
      refresh()
      hud.loading(0.92, title, note)
      await breathe()
      // Compile every shader now, so the first seconds are smooth.
      flight.update(0)
      await breathe()
      flight.update(1 / 60)
      hud.loading(1, title, note)
    } catch (e) {
      console.error(e)
      state = 'menu'
      if (e instanceof Offline)
        hud.loading(-1, 'The download stopped', 'Check the internet connection, then reload the page.')
      else
        hud.loading(
          -1,
          'The game could not start',
          'Close other heavy apps and reload the page. Your settings are kept.',
        )
      return
    }
    hud.show(craft)
    sound.pause(false)
    state = 'play'
    ending = 0
    begun()
    input.start(() => pause())
    if (bench) Object.assign(window, { bench: { flight, tools, hud, input, step, craft, renderer } })
  }
  function pause() {
    if (state !== 'play') return
    state = 'pause'
    paused = performance.now()
    input.stop()
    flight?.suspend?.(true)
    sound.pause(true)
    hud.pause(true)
  }
  function resume() {
    if (state !== 'pause') return
    state = 'play'
    hud.pause(false)
    flight?.suspend?.(false)
    sound.pause(false)
    begun()
    input.start(() => pause())
  }
  function quit() {
    state = 'menu'
    input.stop()
    sound.hush()
    sound.pause(false)
    sound.music('none')
    sound.engine('none', 0, 0)
    sound.ambience('none')
    hud.pause(false)
    hud.result(null)
    flight?.dispose()
    flight = null
    renderer.setRenderTarget(null)
    renderer.clear()
    hud.show('title')
  }
  const first = (s: Settings) =>
    s.mode === 'ground'
      ? 'raid'
      : s.mode === 'campaign' || s.mode === 'dispatch'
        ? 'drone'
        : s.mode === 'free'
          ? s.craft
          : stories[s.story].flights[0].craft
  const begin = (s: Settings) => {
    sound.start()
    sound.hush()
    volumes(s)
    last = structuredClone(s)
    delete s.revisit
    const ticket = ticketFor(s)
    if (ticket) bookFor(s.mode).select(ticket.id)
    if (s.mode === 'ground') passage.select(raidFor(s.raid).id)
    void load(first(last), last, null)
  }
  hud.on = {
    start: begin,
    settings: (s) => {
      volumes(s)
      if (s.quality === chosen) return
      chosen = s.quality
      tired = false
      if (state !== 'loading') refresh()
    },
    resume,
    next: () => {
      if (state !== 'result') return
      if (last.mode === 'ground') {
        hud.settings.raid = passage.data.focus
        delete hud.settings.gear
        return begin(hud.settings)
      }
      if (!followUp) return
      Object.assign(
        hud.settings,
        last.mode === 'dispatch'
          ? { dispatch: followUp.id, mode: 'dispatch' }
          : { operation: followUp.id, mode: 'campaign' },
      )
      begin(hud.settings)
    },
    retry: () => {
      // A failed strike flight restarts from the strike, not from the beginning.
      const jet =
        tools &&
        last.mode === 'mission' &&
        !tools.free &&
        !tools.mission.drone() &&
        tools.mission.state.stage !== 'won' &&
        tools.mission.state.reason !== 'civilians'
      sound.hush()
      void load(jet ? 'jet' : first(last), last, null)
    },
    quit,
    press: () => sound.cue('click', 0.5),
  }
  sound.onSpeak = (line, seconds) => hud.caption(line, seconds)

  const events = new AbortController()
  window.addEventListener('resize', resize, { signal: events.signal })
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.code === 'Escape' || e.code === 'KeyP') {
        if (state === 'play') pause()
        // The press that lets go of the pointer also pauses, so it must not resume in the same breath.
        else if (state === 'pause' && !e.repeat && performance.now() - paused > 250) resume()
        // Otherwise the desktop app takes the key as "leave full screen".
        if (e.code === 'Escape') e.preventDefault()
      }
    },
    { signal: events.signal },
  )
  document.addEventListener('visibilitychange', () => document.hidden && pause(), { signal: events.signal })

  // ---- results, and the best rating of each operation
  const KEY = 'obscura-layman:strike-best'
  let best: Partial<Record<StoryId, string>> = {}
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}')
    if (kept && typeof kept === 'object')
      for (const id of Object.keys(stories) as StoryId[])
        if (/^[SABC]$/.test((kept as Record<string, string>)[id]))
          best[id] = (kept as Record<string, string>)[id]
  } catch {
    // Private windows may refuse storage; ratings then last for the visit.
  }
  hud.best(best)
  function report({ mission, free }: Tools) {
    if (last.mode === 'ground' && flight?.debrief) {
      const r = flight.debrief()
      if (r.won)
        passage.complete(raidFor(last.raid), {
          rating: r.rating,
          score: r.score,
          difficulty: last.difficulty,
        })
      hud.result(r)
      return
    }
    const ticket = ticketFor(last)
    if (flight?.debrief && ticket) {
      const r = flight.debrief()
      if (r.won) {
        followUp = bookFor(last.mode).complete(ticket, {
          rating: r.rating,
          score: r.score,
          difficulty: last.difficulty,
        })
        if (followUp) r.next = 'Next  ·  ' + followUp.name
      }
      hud.result(r)
      return
    }
    const r = mission.result()
    const { id, ending } = mission.story
    hud.result({
      ...r,
      ...(r.won && r.rating !== 'C' && !r.civilianDead ? { title: ending.title, summary: ending.text } : {}),
    })
    // Only a whole operation counts, not a strike flown again on its own.
    const whole = mission.full || stories[id].flights.length === 1
    if (free || !r.won || !whole || (best[id] && 'SABC'.indexOf(best[id]!) <= 'SABC'.indexOf(r.rating))) return
    best = { ...best, [id]: r.rating }
    hud.best(best)
    try {
      localStorage.setItem(KEY, JSON.stringify(best))
    } catch {
      // As above.
    }
  }

  let frames = 0
  function step(dt: number) {
    if (state !== 'play' || !flight || !tools) return
    renderer.info.reset()
    // Weak computers redraw the shadows every second frame.
    renderer.shadowMap.autoUpdate = post.quality !== 'low' || ++frames % 2 === 0
    flight.update(dt)
    input.endFrame()
    if (flight.done === 'handover') {
      flight.done = null
      state = 'loading'
      const mission = tools.mission
      void (async () => {
        input.stop()
        await Promise.race([
          sound
            .say(lines.intel)
            .then(() => sound.say(lines.reactorIntel))
            .then(() => sound.say(lines.handover)),
          new Promise((r) => setTimeout(r, bench ? 0 : 26000)),
        ])
        await load('jet', last, mission)
      })()
      hud.show('loading')
      hud.loading(0, 'Port Amara is safe', 'The search team is going through the documents')
    } else if (flight.done === 'over') {
      ending += dt
      if (ending > 4.5 || flight.debrief) {
        flight.done = null
        state = 'result'
        input.stop()
        sound.music('none')
        sound.engine('none', 0, 0)
        if (!flight.debrief) sound.cue(tools.mission.state.stage === 'won' ? 'win' : 'fail')
        report(tools)
      }
    }
  }

  let before = performance.now()
  let frame = 0
  const clock = makeClock()
  const begun = () => ((before = performance.now()), clock.reset())
  function loop(now: number) {
    if (gone) return
    frame = requestAnimationFrame(loop)
    if (state !== 'play' || bench) return
    // The first frame's time can be a little older than the click that started play.
    const ms = Math.max(0, now - before)
    before = now
    pace(ms)
    step(clock.tick(ms))
  }
  frame = requestAnimationFrame(loop)

  hud.controls([
    {
      group: 'Ground · False Passage',
      items: [
        ['W A S D', 'Move'],
        ['Mouse', 'Look  /  click to fire'],
        ['Right click', 'Hold to aim'],
        ['Shift', 'Run'],
        ['C', 'Crouch or stand'],
        ['Q E', 'Lean around cover'],
        ['Hold F', 'Open, free, arrest or use'],
        ['V', 'Order hands up'],
        ['R', 'Reload'],
        ['1 2', 'Main weapon or sidearm'],
        ['G', 'Throw a stun'],
        ['H', 'Use a medkit'],
        ['B', 'Mace waits or follows'],
        ['T', 'Torch'],
        ['N', 'Night vision'],
        ['M', 'Floor plan'],
      ],
    },
    {
      group: 'Meridian · Drone crew',
      items: [
        ['Mouse', 'Pan the map when unlocked'],
        ['Wheel or Z', 'Zoom in  /  X to zoom out'],
        ['T', 'Next contact or objective'],
        ['G', 'Return to convoy or rescue drone'],
        ['R', 'Track under sight or release'],
        ['C', 'Move or halt the convoy'],
        ['V', 'Cycle camera sensor'],
        ['E', 'Scan, connect or deliver'],
        ['J', 'Hold to jam a tracked drone'],
        ['1 2', 'Choose weapon or power upgrade'],
        ['Click or Space', 'Fire  /  skip cinematic'],
        ['F', 'Show or hide escort camera'],
        ['M', 'Local or city map'],
        ['W A S D', 'Release and pan  /  Shift for speed'],
        ['B', 'Wide view or close-up'],
      ],
    },
    {
      group: 'Relief · Search and rescue',
      items: [
        ['T', 'Compare rooftop lights'],
        ['V', 'Match the requested sensor'],
        ['Hold E', 'Confirm a signal or lamp pattern'],
        ['G', 'Return to the search sector'],
        ['W A S D', 'Steer a suspended load'],
        ['Shift', 'Fine control on a rescue'],
        ['Hold E or Space', 'Lower  /  release to brake'],
        ['W A S D', 'Fly over the water'],
        ['T', 'Select the next swimmer'],
        ['E or Click', 'Release a float over the ring'],
      ],
    },
    {
      group: 'Explore · City Free Play',
      items: [
        ['I', 'Accept or leave a dispatch call'],
        ['Y', 'Pilot Kite 6 or return to patrol'],
        ['L', 'Next place  /  Shift for previous'],
        ['N', 'Change the conditions'],
        ['T', 'Track passing vehicles'],
        ['O', 'Enter or leave photo mode'],
        ['H', 'Hide or restore the display'],
        ['Mouse or W A S D', 'Orbit in photo mode'],
        ['Wheel or Z X', 'Change orbit distance'],
        ['Q E', 'Adjust the camera lens'],
        ['K', 'Toggle the composition grid'],
        ['Space', 'Freeze or resume the city'],
        ['Enter or Click', 'Save to the flight album'],
      ],
    },
    {
      group: 'Kite 6 · Free flight and trials',
      items: [
        ['W S', 'Forward and reverse'],
        ['A D', 'Strafe left and right'],
        ['Q E', 'Descend and climb'],
        ['Mouse', 'Turn and tilt the camera'],
        ['← →', 'Turn left or right'],
        ['Shift', 'Boost'],
        ['Space', 'Brake to a hover'],
        ['C', 'Chase or first-person camera'],
        ['T', 'Toggle automatic heading'],
        ['M', 'Local or city map'],
        ['Enter', 'Stage a trial, start it or fly again'],
        ['B', 'Show or hide your best flight'],
        ['R', 'Return to the last gate  /  +3 seconds'],
        ['G', 'Leave a trial for open flight'],
        ['Y', 'Return to Warden 3'],
        ['Gamepad', 'Left stick to fly, right to look'],
        ['LT RT', 'Down and up  /  LB brake  /  RB boost'],
      ],
    },
    {
      group: 'Jet · Weapon systems officer',
      items: [
        ['Mouse', 'Aim the sensor sight'],
        ['R or T', 'Cycle contacts'],
        ['Wheel or Z', 'Zoom to identify'],
        ['E', 'Track or release'],
        ['X', 'Clear designation'],
        ['G', 'Track mission target'],
        ['V', 'Change sensor'],
        ['C', 'Pod or rear seat'],
        ['1 2 3', 'Select weapon'],
        ['Click or Space', 'Fire or release'],
        ['F', 'Flares'],
        ['J', 'Jammer'],
      ],
    },
    {
      group: 'Drone · Port Amara',
      items: [
        ['Mouse', 'Move the camera'],
        ['Wheel', 'Zoom'],
        ['R or right click', 'Track what is under the reticle'],
        ['V', 'Colour, infrared, night'],
        ['W A S D', 'Move the drone'],
        ['E', 'Confirm identity'],
        ['C', 'Call the harbour patrol'],
        ['1 2 3', 'Choose a weapon'],
        ['Click', 'Fire'],
        ['T', 'Next moving target'],
      ],
    },
    {
      group: 'Jet · Free flight',
      items: [
        ['Mouse', 'Point where to fly'],
        ['A D and arrows', 'Fly by hand'],
        ['W S', 'Throttle'],
        ['Shift or E', 'Afterburner'],
        ['1 2 3', 'Choose a weapon'],
        ['Click', 'Fire'],
        ['R', 'Next target'],
        ['F', 'Flares'],
        ['J', 'Jammer'],
        ['C', 'Cockpit or outside view'],
        ['B', 'Look back'],
      ],
    },
    { group: 'Both', items: [['Esc or P', 'Pause']] },
  ])
  refresh()
  hud.show('title')
  // Download while the player reads the menu.
  void warm([...files, ...voiceFiles, ...roomFiles], () => !gone && state === 'menu')
  if (bench) Object.assign(window, { ready: true, begin, load, hud, over: () => state })
  return {
    dispose() {
      gone = true
      cancelAnimationFrame(frame)
      events.abort()
      flight?.dispose()
      input.dispose()
      hud.dispose()
      sound.dispose()
      post.dispose()
      renderer.dispose()
      canvas.remove()
    },
  }
}
