/** Menus and flight overlays: DOM panels plus one 2D canvas. It only draws what it is given.
 * Screen positions are CSS pixels from the top left of the host. Angles are radians. */
import './hud.css'
import type { RadioLine, Side } from './contract'
import { flag, icon, logo, type IconName } from './icons'
import { order, stories, type StoryId } from './stories'
import { angle, clamp, random } from './util'

export interface Settings {
  mode: 'mission' | 'free'
  /** Which operation mission mode plays */
  story: StoryId
  /** Which aircraft free play starts in */
  craft: 'drone' | 'jet'
  /** Where the free play jet flies; the drone always has Port Amara */
  map: 'korvane' | 'strait' | 'valley'
  weather: 'day' | 'dusk' | 'night' | 'storm'
  difficulty: 'easy' | 'normal' | 'hard'
  quality: 'low' | 'medium' | 'high'
  volume: { master: number; voice: number; music: number; effects: number }
}
export interface HudEvents {
  start(settings: Settings): void
  /** Any menu change, volume included. The object is the live `hud.settings`. */
  settings(settings: Settings): void
  resume(): void
  retry(): void
  /** The optional extra button on the result screen */
  next(): void
  quit(): void
  /** Any menu press, for a click sound */
  press(): void
}
export interface Mark {
  x: number
  y: number
  /** Half width and half height of the bracket */
  w: number
  h: number
  name: string
  distance: number
  side: Side
  selected?: boolean
  /** Behind the camera; only drawn as an edge arrow when selected */
  behind?: boolean
}
export interface Weapon {
  name: string
  ammo: number
  /** 0 just fired .. 1 ready */
  ready: number
}
export interface MapPoint {
  x: number
  z: number
  side: Side
  selected?: boolean
  label?: string
}
export interface TacticalMap {
  /** Centre in world metres, and metres from the centre to the edge */
  x: number
  z: number
  range: number
  heading: number
  /** Horizontal view angle of the camera */
  fov: number
  /** Where the camera looks on the ground */
  aim?: { x: number; z: number } | null
  points: MapPoint[]
  /** How many of `points` are in use, so callers can pool them */
  count: number
  /** North-up picture covering `extent` metres around the world origin */
  chart?: CanvasImageSource | null
  extent?: number
}
export interface Evidence {
  name: string
  detail: string
  /** 0 not found .. 1 logged */
  progress: number
}
export interface DroneView {
  sensor: 'colour' | 'infrared' | 'night'
  zoom: number
  altitude: number
  speed: number
  heading: number
  /** Laser range in metres; 0 or less shows no return */
  range: number
  laser: boolean
  weapons: Weapon[]
  weapon: number
  lock: number
  /** Seconds to impact; below 0 when nothing is in the air */
  impact: number
  /** People inside the blast radius; below 0 hides the readout */
  civilians: number
  blastRadius: number
  risk: 'clear' | 'caution' | 'danger'
  /** An empty list hides the panel */
  evidence: Evidence[]
  /** `mission.state.step`: 0..5 for Find, Fix, Track, Target, Engage, Assess; 6 when all are done; negative hides the bar */
  chain: number
  /** Hold-to-observe progress by the reticle */
  hold?: { text: string; progress: number } | null
  marks: Mark[]
  markCount: number
  map: TacticalMap
}
export interface Threat {
  /** Relative to the nose, clockwise */
  bearing: number
  /** 0 on top of us .. 1 at the edge of detection */
  distance: number
  kind: 'radar' | 'sam' | 'air' | 'missile'
  tracking: boolean
}
export interface JetView {
  /** `mission.state.step`, as in DroneView */
  chain: number
  /** Nose up is positive */
  pitch: number
  /** Right wing down is positive */
  roll: number
  heading: number
  /** Metres per second and metres */
  speed: number
  altitude: number
  radarAltitude: number
  /** Radar altitude below which the readout warns */
  floor: number
  verticalSpeed: number
  g: number
  throttle: number
  /** Vertical field of view, for a ladder that lines up with the world */
  fov: number
  /** Where the nose points; omitted means the centre of the screen */
  nose?: { x: number; y: number } | null
  path: { x: number; y: number } | null
  target: {
    x: number
    y: number
    behind: boolean
    name: string
    distance: number
    lock: number
    inRange: boolean
  } | null
  bomb: { x: number; y: number; time: number; valid: boolean } | null
  gun?: { x: number; y: number } | null
  weapons: Weapon[]
  weapon: number
  flares: number
  jammer: { charge: number; on: boolean; hot: boolean }
  threats: Threat[]
  threatCount: number
  fuel: number
  /** Fuel fraction below which the gauge warns */
  bingo: number
  damage: number
  waypoint: { name: string; distance: number; bearing: number } | null
  pullUp: boolean
  marks: Mark[]
  markCount: number
}
/** One row of `mission.objectives()` */
export interface Objective {
  text: string
  done: boolean
  /** 0..1; a bar appears once it is above 0 */
  progress: number
}
/** `mission.result()` fits as it is; the last three fields are optional extras. */
export interface Result {
  won: boolean
  reason: string
  rating: string
  score: number
  accuracy: number
  seconds: number
  rows: { label: string; points: number }[]
  civilianDead: number
  civilianHurt: number
  title?: string
  summary?: string
  /** Label of an extra first button, such as the next flight; fires `next` */
  next?: string
}
export interface Controls {
  /** Groups that start with "Drone" or "Jet" are left out of the pause screen of the other aircraft. */
  group: string
  items: [keys: string, text: string][]
}
export type Screen = 'title' | 'loading' | 'drone' | 'jet' | 'none'
export interface Hud {
  readonly settings: Settings
  /** Assign the callbacks you need */
  on: Partial<HudEvents>
  show(screen: Screen): void
  /** 'chart' draws the animated title art; 'clear' lets a live scene show through the menus. */
  backdrop: 'chart' | 'clear'
  controls(list: Controls[]): void
  /** 0..1. A negative value means loading has stopped: the note stays and the progress bar goes. */
  loading(done: number, title?: string, note?: string): void
  pause(on: boolean): void
  result(data: Result | null): void
  /** Best rating per operation, shown in the mission list */
  best(list: Partial<Record<StoryId, string>>): void
  /** Call one of these once per frame. The data is read at once and never kept. */
  drone(view: DroneView, dt: number): void
  jet(view: JetView, dt: number): void
  mission(name: string, callsign: string): void
  /** Safe to call every frame; only changes reach the page. Shows up to four rows. */
  objectives(list: Objective[]): void
  caption(line: RadioLine | null, seconds?: number): void
  toast(text: string, tone?: 'info' | 'good' | 'warn' | 'bad', seconds?: number): void
  hit(kind: 'hit' | 'kill' | 'harm'): void
  /** Red flash of 0..1, with an optional direction relative to the nose */
  damage(amount: number, bearing?: number): void
  kill(text: string, side: Side): void
  hints(list: [keys: string, text: string][]): void
  dispose(): void
}

const INK = '#eaf3fb'
const MINT = '#b4f7da'
const BLUE = '#64afff'
const GREEN = '#51d5a5'
const AMBER = '#f8bc56'
const RED = '#ff7072'
const DARK = 'rgba(5,11,18,.82)'
const SIDE: Record<Side, string> = { civilian: '#d5dfe8', friendly: BLUE, network: RED, rival: '#ff9d5c' }
const SIDE_NAME: Record<Side, string> = {
  civilian: 'CIVILIAN',
  friendly: 'FRIENDLY',
  network: 'ASHEN TIDE',
  rival: 'VESKARAN',
}
const SENSOR = { colour: 'Colour', infrared: 'White-hot', night: 'Night' }
const RISK = { clear: 'Clear', caution: 'Caution', danger: 'Hold fire' }
const STEPS = ['Find', 'Fix', 'Track', 'Target', 'Engage', 'Assess']
const WHO: Record<RadioLine['who'], string> = {
  Overwatch: BLUE,
  Analyst: '#b69cff',
  Lead: INK,
  Wing: GREEN,
  Warning: RED,
}
const ENDINGS = {
  partial: 'The targets are down, but the report will not make easy reading.',
  failure: 'The operation ended early.',
}
const MAPS: Record<Settings['map'], string> = {
  korvane: 'Korvane',
  strait: 'Sable Strait',
  valley: 'Tarn Valley',
}
const PORT = 'Port Amara'
const PLACES = new Set([PORT, ...Object.values(MAPS)])
const REASONS: Record<string, string> = {
  civilians: 'Civilians were killed, so command stopped the operation. An inquiry will follow.',
  crash: 'The aircraft was lost. Rescue is on its way.',
  shotDown: 'The aircraft was shot down. Rescue is on its way.',
  base: 'Too many attack drones reached the base.',
}
const TAU = Math.PI * 2
const DEG = 180 / Math.PI

const defaultControls: Controls[] = [
  {
    group: 'Drone',
    items: [
      ['Mouse', 'Aim camera'],
      ['Wheel', 'Zoom'],
      ['W A S D', 'Move orbit'],
      ['V', 'Change sensor'],
      ['E', 'Mark or identify'],
      ['1 2 3', 'Choose weapon'],
      ['Click', 'Fire'],
    ],
  },
  {
    group: 'Jet',
    items: [
      ['Mouse', 'Steer'],
      ['W S', 'Throttle'],
      ['A D', 'Rudder'],
      ['Click', 'Cannon'],
      ['Space', 'Release weapon'],
      ['F', 'Flares'],
      ['J', 'Jammer'],
    ],
  },
  {
    group: 'Both',
    items: [
      ['Esc', 'Pause'],
      ['Tab', 'Next target'],
    ],
  },
]

type Child = Node | string
function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  name = '',
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag)
  if (name) e.className = name
  e.append(...children)
  return e
}
/** A text element that touches the DOM only when its value changes. */
class Label {
  el: HTMLElement
  private last: string | number | undefined
  constructor(name: string, tag: 'span' | 'b' | 'p' | 'div' = 'span') {
    this.el = h(tag, name)
  }
  set(value: string | number) {
    if (value === this.last) return
    this.last = value
    this.el.textContent = String(value)
  }
}
class Bar {
  el = h('i', 'bar')
  private fill = h('i')
  private last = -1
  constructor(name = '') {
    if (name) this.el.classList.add(name)
    this.el.append(this.fill)
  }
  set(value: number) {
    const v = Math.round(clamp(value) * 200) / 200
    if (v === this.last) return
    this.last = v
    this.fill.style.transform = `scaleX(${v})`
  }
}
const keycaps = (keys: string) => {
  const box = h('span', 'keys')
  // Single letters get a cap each; a longer name such as "right click" shares one
  for (const part of keys.split(/ (or|and) /)) {
    if (part === 'or' || part === 'and') box.append(h('span', 'joint', part))
    else if (/^\S( \S)*$/.test(part)) for (const k of part.split(' ')) box.append(h('kbd', '', k))
    else box.append(h('kbd', '', part[0].toUpperCase() + part.slice(1)))
  }
  return box
}
const state = (el: HTMLElement, value: string) => {
  if (el.dataset.state !== value) el.dataset.state = value
}
const visible = (el: HTMLElement, on: boolean) => {
  if (el.hidden === on) el.hidden = !on
}

const SAVED = 'obscura-layman:strike-settings'
/** Difficulty, graphics and sound carry over to the next visit. */
function recall(s: Settings) {
  try {
    const kept = JSON.parse(localStorage.getItem(SAVED) ?? '{}') as Partial<Settings>
    if (kept.quality && ['low', 'medium', 'high'].includes(kept.quality)) s.quality = kept.quality
    if (kept.difficulty && ['easy', 'normal', 'hard'].includes(kept.difficulty)) s.difficulty = kept.difficulty
    for (const k of ['master', 'voice', 'music', 'effects'] as const) {
      const v = kept.volume?.[k]
      if (typeof v === 'number' && v >= 0 && v <= 1) s.volume[k] = v
    }
  } catch {
    // Storage may be blocked or damaged. The defaults still work.
  }
}
function keep({ quality, difficulty, volume }: Settings) {
  try {
    localStorage.setItem(SAVED, JSON.stringify({ quality, difficulty, volume }))
  } catch {
    // As above.
  }
}

export function makeHud(host: HTMLElement): Hud {
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  const settings: Settings = {
    mode: 'mission',
    story: 'harbour',
    craft: 'drone',
    map: 'korvane',
    weather: 'day',
    difficulty: 'normal',
    quality: 'medium',
    volume: { master: 0.8, voice: 1, music: 0.6, effects: 0.8 },
  }
  recall(settings)
  const keys = new AbortController()
  const root = h('div', 'strike-hud')
  const canvas = h('canvas')
  const c = canvas.getContext('2d')!
  const vignette = h('div', 'vignette')
  root.append(canvas, vignette)
  host.append(root)

  let W = 0
  let H = 0
  let s = 1
  let screen: Screen = 'none'
  let backdrop: Hud['backdrop'] = 'chart'
  let clock = 0
  let F = { tiny: '', small: '', label: '', number: '', big: '', alarm: '' }
  const widths = new Map<string, number>()

  // ---------- menus ----------
  const press = () => hud.on.press?.()
  const changed = () => {
    keep(settings)
    hud.on.settings?.(settings)
  }
  let radios = 0
  type Option<V> = [value: V, text: string, detail?: string, icon?: IconName]
  /** A group of real radio buttons. The look decides between plain rows and picture tiles. */
  const choice = <V extends string>(
    title: string,
    options: Option<V>[],
    get: () => V,
    set: (v: V) => void,
    look = 'rows',
  ) => {
    const name = `strike-${++radios}`
    const row = h('div', 'options')
    for (const [value, text, detail, picture] of options) {
      const input = h('input')
      input.type = 'radio'
      input.name = name
      input.value = value
      input.checked = get() === value
      input.onchange = () => {
        set(value)
        press()
        changed()
      }
      const words = h('span', 'words', h('span', '', text), ...(detail ? [h('small', '', detail)] : []))
      row.append(
        h('label', `option ${value}`, input, ...(picture ? [h('i', 'tile', icon(picture))] : []), words),
      )
    }
    return h('fieldset', `choice ${look}`, h('legend', '', title), row)
  }
  const sliders: (() => void)[] = []
  const mixer = () => {
    const box = h('div', 'mixer')
    for (const [key, text] of [
      ['master', 'Overall'],
      ['voice', 'Radio voices'],
      ['music', 'Music'],
      ['effects', 'Effects'],
    ] as const) {
      const input = h('input')
      input.type = 'range'
      input.min = '0'
      input.max = '100'
      input.step = '5'
      const value = new Label('value')
      const sync = () => {
        const v = Math.round(settings.volume[key] * 100)
        input.value = String(v)
        input.style.setProperty('--v', v + '%')
        value.set(v)
      }
      input.oninput = () => {
        settings.volume[key] = +input.value / 100
        for (const f of sliders) f()
        changed()
      }
      sliders.push(sync)
      sync()
      box.append(h('label', '', h('span', '', text), input, value.el))
    }
    return box
  }
  const button = (
    text: string,
    event: 'resume' | 'retry' | 'next' | 'quit' | 'start',
    picture: IconName,
    look = '',
  ) => {
    const b = h('button', `btn ${look}`, icon(picture), h('span', '', text))
    b.type = 'button'
    b.onclick = () => {
      press()
      if (event === 'start') hud.on.start?.(settings)
      else hud.on[event]?.()
    }
    return b
  }
  const workspace = () => {
    const a = h('a', 'btn', icon('panels-top-left'), h('span', '', 'Workspace'))
    a.href = './index.html'
    return a
  }
  /** School and office browsers lose a lot of height to their own bars. */
  const wideScreen = () => {
    const word = h('span', '', 'Full screen')
    const b = h('button', 'btn', icon('maximize'), word)
    b.type = 'button'
    b.hidden = !document.fullscreenEnabled
    b.onclick = () => {
      press()
      if (document.fullscreenElement) void document.exitFullscreen()
      else void document.documentElement.requestFullscreen().catch(() => (b.hidden = true))
    }
    document.addEventListener(
      'fullscreenchange',
      () => (word.textContent = document.fullscreenElement ? 'Leave full screen' : 'Full screen'),
      { signal: keys.signal },
    )
    return b
  }
  const divider = () => h('i', 'divider')
  const topbar = (heading: 'h1' | 'span', ...rest: Child[]) =>
    h('header', 'topbar', h('div', 'brand', logo(), divider(), h(heading, 'game', 'Strike')), ...rest)
  const statusBar = () =>
    h(
      'footer',
      'status',
      flag(),
      h('span', '', 'Republic of Asteria'),
      divider(),
      h('span', 'fiction', icon('shield-check'), 'Fiction'),
      divider(),
      h('span', '', 'All people, places and forces are invented'),
    )
  const panelTitle = (picture: IconName, text: string) => h('h2', 'panel-title', icon(picture), text)
  const block = (name: string, ...children: Child[]) => h('section', 'block', h('h3', '', name), ...children)
  /** An icon tile beside a name and a line about it */
  const entry = (picture: IconName, name: string, detail: string) =>
    h(
      'li',
      'entry',
      h('i', 'tile', icon(picture)),
      h('span', 'words', h('b', '', name), h('small', '', detail)),
    )

  // Title
  const startButton = button('Start mission', 'start', 'play', 'primary')
  const startText = startButton.lastChild as HTMLElement
  const planName = new Label('', 'b')
  const planKind = new Label('', 'span')
  const planPlace = new Label('', 'span')
  const planCraft = new Label('', 'span')
  const planWeather = new Label('', 'span')
  const planIcons = { mission: icon('clipboard-list'), drone: icon('drone'), jet: icon('plane') }
  const planTile = h('i', 'tile', ...Object.values(planIcons))
  const WEATHER: Option<Settings['weather']>[] = [
    ['day', 'Day'],
    ['dusk', 'Dusk'],
    ['night', 'Night'],
    ['storm', 'Storm'],
  ]
  /** The right panel always says what Start will do. */
  const showPlan = () => {
    const story = settings.mode === 'mission' ? stories[settings.story] : null
    const jet = settings.craft === 'jet'
    const shown = story ? 'mission' : settings.craft
    for (const [k, el] of Object.entries(planIcons)) el.style.display = k === shown ? '' : 'none'
    planName.set(story ? story.name : 'Free play')
    planKind.set(
      !story
        ? 'No mission to finish'
        : story.flights.length > 1
          ? 'Mission, two flights'
          : 'Mission, one flight',
    )
    planPlace.set(story ? story.place : jet ? MAPS[settings.map] : PORT)
    planCraft.set(story ? story.flights.map((f) => f.name).join(', then ') : jet ? 'Tern 21' : 'Warden 3')
    planWeather.set(story ? story.weather : WEATHER.find(([v]) => v === settings.weather)![1])
    startText.textContent = story ? 'Start mission' : 'Start free play'
    mapChoice.hidden = !jet
  }
  /** After a choice: the panel, and the chart too when it stands still */
  const replan = () => {
    showPlan()
    wakeArt()
  }
  const showStory = () => {
    const story = stories[settings.story]
    briefing.replaceChildren(
      block('Situation', ...story.situation.map((t) => h('p', '', t))),
      block('Before you fire', h('ol', 'orders', ...story.rules.map((t) => h('li', '', t)))),
      block(
        story.flights.length > 1 ? 'Flights' : 'Flight',
        h(
          'ol',
          'entries',
          ...story.flights.map((f) => entry(f.craft === 'jet' ? 'plane' : 'drone', f.name, f.text)),
        ),
      ),
    )
  }
  const briefing = h('div', 'briefing')
  const storyChoice = choice<StoryId>(
    'Missions',
    order.map((id) => [id, stories[id].name, stories[id].tagline]),
    () => settings.story,
    (v) => {
      settings.story = v
      showStory()
      replan()
    },
    'stories',
  )
  const ratings = order.map((id) => {
    const el = h('span', 'best')
    el.hidden = true
    storyChoice.querySelector(`.${id}`)!.append(el)
    return [id, el] as const
  })
  const mapChoice = choice<Settings['map']>(
    'Place',
    (Object.keys(MAPS) as Settings['map'][]).map((id) => [id, MAPS[id]]),
    () => settings.map,
    (v) => {
      settings.map = v
      replan()
    },
    'segments',
  )
  const field = (name: string, value: Label) => h('div', '', h('dt', '', name), h('dd', '', value.el))
  const setup = h(
    'aside',
    'setup',
    panelTitle('sliders-horizontal', 'Setup'),
    h(
      'div',
      'page',
      h('div', 'plan', planTile, h('span', 'words', planName.el, planKind.el)),
      h('dl', 'fields', field('Place', planPlace), field('Aircraft', planCraft), field('Weather', planWeather)),
      choice<Settings['difficulty']>(
        'Difficulty',
        [
          ['easy', 'Easy', 'Weaker enemies'],
          ['normal', 'Normal', 'Balanced'],
          ['hard', 'Hard', 'Stronger enemies'],
        ],
        () => settings.difficulty,
        (v) => (settings.difficulty = v),
      ),
      choice<Settings['quality']>(
        'Graphics',
        [
          ['low', 'Low', 'Smoothest'],
          ['medium', 'Medium', 'Balanced'],
          ['high', 'High', 'Sharpest'],
        ],
        () => settings.quality,
        (v) => (settings.quality = v),
      ),
    ),
    h('div', 'panel-foot', startButton),
  )
  const allControls = h('div', 'control-list')
  const pages: { name: string; picture: IconName; mode?: Settings['mode']; el: HTMLElement }[] = [
    {
      name: 'Mission',
      picture: 'clipboard-list',
      mode: 'mission',
      el: h('div', 'page', storyChoice, briefing),
    },
    {
      name: 'Free play',
      picture: 'gamepad-2',
      mode: 'free',
      el: h(
        'div',
        'page',
        h(
          'div',
          'lead',
          h('p', 'headline', 'Free play'),
          h('p', '', 'Pick an aircraft and the weather, then fly.'),
        ),
        choice<Settings['craft']>(
          'Aircraft',
          [
            ['drone', 'Warden 3', `Surveillance drone, ${PORT}`, 'drone'],
            ['jet', 'Tern 21', 'Strike jet', 'plane'],
          ],
          () => settings.craft,
          (v) => {
            settings.craft = v
            replan()
          },
          'cards',
        ),
        mapChoice,
        choice<Settings['weather']>(
          'Weather',
          WEATHER,
          () => settings.weather,
          (v) => {
            settings.weather = v
            replan()
          },
          'weather',
        ),
      ),
    },
    {
      name: 'Sound',
      picture: 'volume-2',
      el: h('div', 'page', h('div', 'lead', h('p', 'headline', 'Sound')), mixer()),
    },
    {
      name: 'Controls',
      picture: 'keyboard',
      el: h('div', 'page', h('div', 'lead', h('p', 'headline', 'Controls')), allControls),
    },
  ]
  const tabs = h('div', 'tabs')
  tabs.setAttribute('role', 'tablist')
  tabs.setAttribute('aria-label', 'Strike menu')
  const side = h('div', 'side-panel', ...pages.map((p) => p.el))
  const tabButtons = pages.map((p, i) => {
    const b = h('button', '', icon(p.picture), h('span', '', p.name))
    b.type = 'button'
    b.id = `strike-tab-${i}`
    if (p.mode) b.value = p.mode
    b.setAttribute('role', 'tab')
    p.el.id = `strike-page-${i}`
    p.el.setAttribute('role', 'tabpanel')
    p.el.setAttribute('aria-labelledby', b.id)
    b.setAttribute('aria-controls', p.el.id)
    b.onclick = () => {
      press()
      openTab(i)
    }
    tabs.append(b)
    return b
  })
  const openTab = (at: number) => {
    pages.forEach((p, i) => {
      p.el.hidden = i !== at
      tabButtons[i].setAttribute('aria-selected', String(i === at))
      tabButtons[i].tabIndex = i === at ? 0 : -1
    })
    side.classList.toggle('wide', pages[at].name === 'Controls')
    const { mode } = pages[at]
    if (mode && mode !== settings.mode) {
      settings.mode = mode
      replan()
      changed()
    }
  }
  // Arrows only move the focus; Enter or Space opens. Passing over a tab must not change the mode.
  tabs.onkeydown = (e) => {
    const at = tabButtons.indexOf(document.activeElement as HTMLButtonElement)
    const n = tabButtons.length
    const to = { ArrowRight: (at + 1) % n, ArrowLeft: (at + n - 1) % n, Home: 0, End: n - 1 }[e.key]
    if (at < 0 || to === undefined) return
    e.preventDefault()
    tabButtons[to].focus()
  }
  showStory()
  showPlan()
  openTab(0)
  const title = h(
    'section',
    'screen title',
    topbar('h1', tabs, h('div', 'actions', wideScreen(), workspace())),
    h('main', 'work', side, setup),
    statusBar(),
  )

  // Loading
  const loadTitle = new Label('load-title', 'p')
  let loadPlace = ''
  const loadNote = new Label('load-note', 'p')
  const loadBar = new Bar('wide')
  const loadValue = new Label('value')
  const loadLine = h('div', 'load-line', loadBar.el, loadValue.el)
  const loadBox = h('div', 'load-box panel', loadTitle.el, loadNote.el, loadLine)
  loadBox.setAttribute('role', 'status')
  const loadExit = workspace()
  loadExit.hidden = true
  const loadScreen = h(
    'section',
    'screen load',
    topbar('span', loadExit),
    h('div', 'work', loadBox),
    statusBar(),
  )

  // Pause
  const pauseName = new Label('callsign')
  const resumeButton = button('Resume', 'resume', 'play', 'primary')
  const pauseControls = h('div', 'control-list')
  const pauseScreen = h(
    'section',
    'screen pause',
    h(
      'div',
      'dialog',
      h('div', 'dialog-heading', panelTitle('pause', 'Paused'), pauseName.el),
      h('div', 'dialog-body', block('Sound', mixer()), pauseControls),
      h(
        'div',
        'panel-foot',
        button('Quit to title', 'quit', 'log-out'),
        button('Restart flight', 'retry', 'rotate-ccw'),
        resumeButton,
      ),
    ),
  )
  // Result
  const resultBox = h('div', 'dialog result')
  const resultScreen = h('section', 'screen pause', resultBox)
  for (const [el, text] of [
    [pauseScreen, 'Paused'],
    [resultScreen, 'After-action report'],
  ] as const) {
    el.setAttribute('role', 'dialog')
    el.setAttribute('aria-modal', 'true')
    el.setAttribute('aria-label', text)
  }
  // A key held in flight, such as Space, must not press the button a dialog has just focused.
  // Space and Enter wait until every key that was down when a menu opened has been let go.
  const held = new Set<string>()
  const waiting = new Set<string>()
  const guard = () => {
    waiting.clear()
    for (const code of held) waiting.add(code)
  }
  const letGo = () => {
    held.clear()
    waiting.clear()
  }
  const listen = { capture: true, signal: keys.signal }
  const presses = (code: string) => code === 'Space' || code === 'Enter' || code === 'NumpadEnter'
  window.addEventListener(
    'keydown',
    (e) => {
      // A fresh press means the earlier release was missed
      if (!e.repeat) waiting.delete(e.code)
      // macOS sends no keyup for keys pressed together with Command
      if (!e.metaKey) held.add(e.code)
      const menu = [title, pauseScreen, resultScreen].some((el) => !el.hidden)
      // Holding P would otherwise switch between pause and play
      if ((e.repeat && e.code === 'KeyP') || (menu && presses(e.code) && (e.repeat || waiting.size))) {
        e.preventDefault()
        e.stopPropagation()
      }
    },
    listen,
  )
  window.addEventListener(
    'keyup',
    (e) => {
      if (waiting.size && presses(e.code)) e.preventDefault()
      if (e.code.startsWith('Meta')) return letGo()
      held.delete(e.code)
      waiting.delete(e.code)
    },
    listen,
  )
  window.addEventListener('blur', letGo, listen)
  // Menu typing must not fly the aircraft; Escape and P stay available to the game.
  for (const el of [title, pauseScreen, resultScreen])
    el.addEventListener('keydown', (e) => {
      const typing = (e.target as Element).matches('input:not([type=radio], [type=range])')
      if (e.code !== 'Escape' && (e.code !== 'KeyP' || typing)) e.stopPropagation()
    })

  // ---------- flight panels ----------
  const missionName = new Label('', 'b')
  const callsign = new Label('callsign')
  const goalRows = Array.from({ length: 4 }, () => {
    const name = new Label('')
    const bar = new Bar()
    return { el: h('li', '', h('i'), h('div', '', name.el, bar.el)), name, bar }
  })
  const goals = h('ul', '', ...goalRows.map((r) => r.el))
  const goalPanel = h('div', 'goals panel', h('header', '', missionName.el, callsign.el), goals)
  const evidenceRows = [0, 1, 2].map((i) => {
    const name = new Label('', 'b')
    const detail = new Label('detail')
    const bar = new Bar()
    const el = h('li', '', h('i', 'slot', String(i + 1)), h('div', '', name.el, detail.el, bar.el))
    return { el, name, detail, bar }
  })
  const evidenceCount = new Label('callsign')
  const evidencePanel = h(
    'div',
    'evidence panel drone-only',
    h('header', '', h('b', 'head', icon('scan-search'), 'Evidence'), evidenceCount.el),
    h('ol', '', ...evidenceRows.map((r) => r.el)),
  )
  const left = h('div', 'left', goalPanel, evidencePanel)

  const readout = (name: string, unit = '') => {
    const value = new Label('value')
    return {
      value,
      el: h(
        'div',
        'readout',
        h('span', '', name),
        h('div', '', value.el, ...(unit ? [h('small', '', unit)] : [])),
      ),
    }
  }
  const zoom = readout('Zoom', '×')
  const altitude = readout('Altitude', 'm')
  const speed = readout('Speed', 'km/h')
  const laser = readout('Laser range', 'm')
  const sensorTabs = (['colour', 'infrared', 'night'] as const).map(
    (k) => [k, h('span', '', SENSOR[k])] as const,
  )
  const sensorPanel = h(
    'div',
    'sensor panel drone-only',
    h('div', 'sensors', ...sensorTabs.map(([, e]) => e)),
    h('div', 'readouts', zoom.el, altitude.el, speed.el, laser.el),
  )
  const wayName = new Label('', 'b')
  const wayDistance = new Label('value')
  const wayTurn = new Label('callsign')
  const wayPanel = h(
    'div',
    'waypoint panel jet-only',
    h('header', '', h('span', 'head', icon('navigation'), wayName.el), wayTurn.el),
    h('div', 'readout', h('div', '', wayDistance.el)),
  )
  const kills = Array.from({ length: 4 }, () => ({ el: h('li'), left: 0 }))
  const killList = h('ul', 'kills', ...kills.map((k) => k.el))
  const right = h('div', 'right', sensorPanel, wayPanel, killList)

  const weaponRows = Array.from({ length: 4 }, (_, i) => {
    const name = new Label('name')
    const ammo = new Label('value')
    const bar = new Bar()
    return { el: h('li', '', h('kbd', '', String(i + 1)), name.el, ammo.el, bar.el), name, ammo, bar }
  })
  const lockText = new Label('callsign')
  const lockBar = new Bar('lock')
  const fuelBar = new Bar()
  const hullBar = new Bar()
  const fuelText = new Label('value')
  const hullText = new Label('value')
  const flareText = new Label('value')
  const jamText = new Label('value')
  const jamBar = new Bar()
  const fuelRow = h('div', 'gauge', h('span', '', 'Fuel'), fuelBar.el, fuelText.el)
  const hullRow = h('div', 'gauge', h('span', '', 'Airframe'), hullBar.el, hullText.el)
  const jamRow = h('div', 'gauge', h('span', '', 'Jammer'), jamBar.el, jamText.el)
  const flareRow = h('div', 'gauge', h('span', '', 'Flares'), h('i'), flareText.el)
  const systems = h('div', 'systems panel jet-only', fuelRow, hullRow, jamRow, flareRow)
  const weaponPanel = h(
    'div',
    'weapons panel',
    h('header', '', h('b', 'head', icon('crosshair'), 'Weapons'), lockText.el),
    lockBar.el,
    h('ol', '', ...weaponRows.map((r) => r.el)),
  )
  const corner = h('div', 'corner', systems, weaponPanel)

  const capWho = new Label('who', 'b')
  const capText = new Label('', 'p')
  const caption = h('div', 'caption', capWho.el, capText.el)
  caption.setAttribute('aria-live', 'polite')
  const hintBar = h('div', 'hints')
  const steps = STEPS.map((t) => h('li', '', h('span', '', t)))
  const chain = h('ol', 'chain', ...steps)
  const bottom = h('div', 'bottom', caption, hintBar, chain)

  const riskCount = new Label('value', 'b')
  const riskWord = new Label('word', 'b')
  const riskRadius = new Label('detail')
  const risk = h('div', 'risk drone-only', riskWord.el, h('span', '', riskCount.el), riskRadius.el)
  const alarm = h('div', 'alarm jet-only', 'Missile')
  const toasts = Array.from({ length: 3 }, () => ({ el: h('li'), left: 0 }))
  const toastList = h('ul', 'toasts', ...toasts.map((t) => t.el))
  toastList.setAttribute('role', 'status')
  const flight = h('section', 'flight', left, right, corner, bottom, risk, alarm, toastList)
  root.append(flight, title, loadScreen, pauseScreen, resultScreen)
  for (const el of [flight, title, loadScreen, pauseScreen, resultScreen, caption, hintBar, risk, alarm])
    el.hidden = true
  for (const x of [...kills, ...toasts, ...weaponRows]) x.el.hidden = true

  // ---------- canvas tools ----------
  /** Strokes the current path twice so it reads on sky and on dark water. */
  const line = (colour: string, width = 1.5) => {
    c.lineWidth = (width + 3) * s
    c.strokeStyle = DARK
    c.stroke()
    c.lineWidth = width * s
    c.strokeStyle = colour
    c.stroke()
  }
  const text = (
    value: string,
    x: number,
    y: number,
    colour: string,
    font = F.small,
    align: CanvasTextAlign = 'center',
  ) => {
    c.font = font
    c.textAlign = align
    c.lineWidth = 4 * s
    c.strokeStyle = DARK
    c.strokeText(value, x, y)
    c.fillStyle = colour
    c.fillText(value, x, y)
  }
  const wide = (value: string, font: string) => {
    const key = font + value
    let w = widths.get(key)
    if (w === undefined) {
      c.font = font
      w = c.measureText(value).width
      if (widths.size > 500) widths.clear()
      widths.set(key, w)
    }
    return w
  }
  const integers: string[] = []
  const int = (n: number) => {
    n = Math.round(n)
    return n >= 0 && n < 10000 ? (integers[n] ??= String(n)) : String(n)
  }
  const spaced = (n: number) => {
    n = Math.round(n)
    return n < 10000 ? int(n) : `${Math.floor(n / 1000)}\u2009${String(n % 1000).padStart(3, '0')}`
  }
  const metres = (d: number) =>
    d < 1000 ? int(d / 5 < 40 ? d : Math.round(d / 10) * 10) + ' m' : (d / 1000).toFixed(1) + ' km'
  const degrees = (a: number) => {
    const d = ((Math.round(a * DEG) % 360) + 360) % 360
    return d < 10 ? '00' + d : d < 100 ? '0' + d : String(d)
  }
  /** On for most of each half second; always on when motion is reduced. */
  const blink = () => still.matches || clock % 0.6 < 0.4

  const NAMES: Record<number, string> = {
    0: 'N',
    45: 'NE',
    90: 'E',
    135: 'SE',
    180: 'S',
    225: 'SW',
    270: 'W',
    315: 'NW',
  }
  let tapeFade: CanvasGradient | null = null
  const tape = (heading: number, colour: string, mark: number | null) => {
    const half = 230 * s
    const y = 18 * s
    const per = 6.2 * s
    const deg = heading * DEG
    c.fillStyle = tapeFade!
    c.fillRect(W / 2 - half, y - 6 * s, half * 2, 44 * s)
    c.beginPath()
    for (let d = Math.ceil((deg - 36) / 5) * 5; d <= deg + 36; d += 5) {
      const x = W / 2 + (d - deg) * per
      c.moveTo(x, y)
      c.lineTo(x, y + (d % 15 === 0 ? 9 : 5) * s)
    }
    line(colour, 1.2)
    for (let d = Math.ceil((deg - 34) / 15) * 15; d <= deg + 34; d += 15) {
      const x = W / 2 + (d - deg) * per
      if (Math.abs(x - W / 2) < 34 * s) continue
      const n = ((d % 360) + 360) % 360
      text(NAMES[n] ?? degrees(n / DEG), x, y + 25 * s, NAMES[n] ? '#fff' : colour, F.small)
    }
    c.fillStyle = 'rgba(10,16,23,.88)'
    c.beginPath()
    c.roundRect(W / 2 - 27 * s, y + 9 * s, 54 * s, 26 * s, 3 * s)
    c.fill()
    c.strokeStyle = colour
    c.lineWidth = 1.2 * s
    c.stroke()
    c.font = F.number
    c.textAlign = 'center'
    c.fillStyle = '#fff'
    c.fillText(degrees(heading), W / 2, y + 28 * s)
    if (mark !== null) {
      const x = W / 2 + clamp(angle(mark - heading) * DEG * per, -half + 8 * s, half - 8 * s)
      c.beginPath()
      c.moveTo(x, y - 1 * s)
      c.lineTo(x - 6 * s, y - 10 * s)
      c.lineTo(x + 6 * s, y - 10 * s)
      c.closePath()
      c.fillStyle = AMBER
      line(DARK, 1)
      c.fill()
    }
  }

  const shown = (x: { left: number }) => x.left > 0
  // Labels already placed this frame, so they never print over each other
  const boxes = new Float32Array(80 * 4)
  let boxCount = 0
  /** `from` skips earlier boxes, so a map can keep its own set inside a reserved column. */
  const free = (x: number, y: number, w: number, hh: number, from = 0) => {
    for (let i = from; i < boxCount; i++) {
      const k = i * 4
      if (
        x < boxes[k] + boxes[k + 2] &&
        x + w > boxes[k] &&
        y < boxes[k + 1] + boxes[k + 3] &&
        y + hh > boxes[k + 1]
      )
        return false
    }
    return true
  }
  const claim = (x: number, y: number, w: number, hh: number) => {
    const k = boxCount++ * 4
    boxes[k] = x
    boxes[k + 1] = y
    boxes[k + 2] = w
    boxes[k + 3] = hh
  }
  /** Panel columns and toasts are off limits for labels. */
  const reserve = () => {
    claim(0, 0, 292 * s, H)
    claim(W - 278 * s, 0, 278 * s, H)
    claim(W / 2 - 232 * s, 0, 464 * s, 56 * s)
    if (toasts.some(shown)) claim(W / 2 - 170 * s, 142 * s, 340 * s, 130 * s)
  }
  const edge = (x: number, y: number, behind: boolean, colour: string) => {
    let dx = x - W / 2
    let dy = y - H / 2
    if (behind) {
      dx = -dx
      dy = Math.abs(dy) + H
    }
    const k = Math.min(
      (W / 2 - 330 * s) / Math.max(1, Math.abs(dx)),
      (H / 2 - 190 * s) / Math.max(1, Math.abs(dy)),
    )
    c.save()
    c.translate(W / 2 + dx * k, H / 2 + dy * k)
    c.rotate(Math.atan2(dy, dx))
    c.beginPath()
    c.moveTo(12 * s, 0)
    c.lineTo(-6 * s, -9 * s)
    c.lineTo(-1 * s, 0)
    c.lineTo(-6 * s, 9 * s)
    c.closePath()
    line(colour, 1.6)
    c.fillStyle = colour
    c.fill()
    c.restore()
  }
  const drawMarks = (marks: Mark[], count: number) => {
    const n = Math.min(24, count, marks.length)
    // Selected first, then hostile, then the rest, so the important labels win the space
    for (let pass = 0; pass < 3; pass++)
      for (let i = 0; i < n; i++) {
        const m = marks[i]
        const hostile = m.side === 'network' || m.side === 'rival'
        if ((m.selected ? 0 : hostile ? 1 : 2) !== pass) continue
        // Nobody has looked at it yet, so the label must not vouch for it.
        const unsure = m.name.startsWith('Unknown')
        const colour = unsure ? AMBER : SIDE[m.side]
        const who = unsure ? 'NOT CHECKED' : SIDE_NAME[m.side]
        const outside = m.behind || m.x < 0 || m.y < 0 || m.x > W || m.y > H
        if (outside) {
          if (m.selected) edge(m.x, m.y, !!m.behind, colour)
          continue
        }
        const w = Math.max(m.w, 9 * s)
        const hh = Math.max(m.h, 9 * s)
        const k = Math.min(w, hh, 16 * s) * (m.selected ? 0.75 : 0.5)
        c.beginPath()
        for (let q = 0; q < 4; q++) {
          const sx = q & 1 ? 1 : -1
          const sy = q & 2 ? 1 : -1
          c.moveTo(m.x + sx * (w - k), m.y + sy * hh)
          c.lineTo(m.x + sx * w, m.y + sy * hh)
          c.lineTo(m.x + sx * w, m.y + sy * (hh - k))
        }
        line(colour, m.selected ? 2.2 : 1.4)
        const distance = metres(m.distance)
        const tw = Math.max(wide(m.name, F.label), wide(who, F.tiny) + 8 * s + wide(distance, F.small))
        let x = m.x + w + 8 * s
        let y = m.y - hh
        let room = boxCount < 40 && free(x - 3 * s, y - 3 * s, tw + 6 * s, 33 * s)
        if (!room && boxCount < 40) {
          x = m.x - w - 8 * s - tw
          room = free(x - 3 * s, y - 3 * s, tw + 6 * s, 33 * s)
          if (!room) {
            x = m.x - w
            y = m.y + hh + 5 * s
            room = free(x - 3 * s, y - 3 * s, tw + 6 * s, 33 * s)
          }
        }
        if (room) {
          claim(x - 3 * s, y - 3 * s, tw + 6 * s, 33 * s)
          text(m.name, x, y + 10 * s, '#fff', F.label, 'left')
          text(who, x, y + 25 * s, colour, F.tiny, 'left')
          text(distance, x + wide(who, F.tiny) + 8 * s, y + 25 * s, INK, F.small, 'left')
        }
      }
  }

  const effects = { hit: 0, kind: 'hit' as 'hit' | 'kill' | 'harm', hurt: 0, from: NaN, caption: 0 }
  const drawHit = (x: number, y: number) => {
    if (effects.hit <= 0) return
    const t = 1 - effects.hit / 0.45
    const r = (still.matches ? 14 : 10 + 8 * t) * s
    c.globalAlpha = clamp(effects.hit * 5)
    c.beginPath()
    for (let i = 0; i < 4; i++) {
      const sx = i & 1 ? 1 : -1
      const sy = i & 2 ? 1 : -1
      c.moveTo(x + sx * r, y + sy * r)
      c.lineTo(x + sx * (r + 9 * s), y + sy * (r + 9 * s))
    }
    line(effects.kind === 'hit' ? '#fff' : effects.kind === 'kill' ? AMBER : RED, 2.4)
    c.globalAlpha = 1
  }
  const drawHurt = () => {
    if (effects.hurt <= 0 || Number.isNaN(effects.from)) return
    c.globalAlpha = clamp(effects.hurt * 2)
    c.beginPath()
    c.arc(W / 2, H / 2, 150 * s, effects.from - Math.PI / 2 - 0.35, effects.from - Math.PI / 2 + 0.35)
    line(RED, 5)
    c.globalAlpha = 1
  }

  const pointShape = (x: number, y: number, side: Side, r: number) => {
    c.beginPath()
    if (side === 'civilian') c.arc(x, y, r * 0.62, 0, TAU)
    else if (side === 'friendly') c.rect(x - r * 0.8, y - r * 0.8, r * 1.6, r * 1.6)
    else {
      c.moveTo(x, y - r * 1.25)
      c.lineTo(x + r * 1.25, y)
      c.lineTo(x, y + r * 1.25)
      c.lineTo(x - r * 1.25, y)
      c.closePath()
    }
    c.fillStyle = SIDE[side]
    c.fill()
  }
  const drawMap = (m: TacticalMap) => {
    const size = 212 * s
    const x0 = 20 * s
    const y0 = H - 20 * s - size
    const cx = x0 + size / 2
    const cy = y0 + size / 2
    const k = size / 2 / m.range
    c.save()
    c.beginPath()
    c.roundRect(x0, y0, size, size, 4 * s)
    c.fillStyle = '#0c151e'
    c.fill()
    c.clip()
    if (m.chart && m.extent) {
      const e = m.extent * k
      c.globalAlpha = 0.9
      c.drawImage(m.chart, cx - m.x * k - e / 2, cy - m.z * k - e / 2, e, e)
      c.globalAlpha = 1
    }
    c.strokeStyle = 'rgba(157,190,215,.17)'
    c.lineWidth = s
    c.beginPath()
    for (let i = 1; i < 4; i++) {
      c.moveTo(x0 + (size * i) / 4, y0)
      c.lineTo(x0 + (size * i) / 4, y0 + size)
      c.moveTo(x0, y0 + (size * i) / 4)
      c.lineTo(x0 + size, y0 + (size * i) / 4)
    }
    c.stroke()
    const dir = m.heading - Math.PI / 2
    c.beginPath()
    c.moveTo(cx, cy)
    c.arc(cx, cy, size * 0.48, dir - m.fov / 2, dir + m.fov / 2)
    c.closePath()
    c.fillStyle = 'rgba(100,175,255,.2)'
    c.fill()
    c.strokeStyle = 'rgba(100,175,255,.6)'
    c.stroke()
    for (let i = 0; i < Math.min(m.count, m.points.length); i++) {
      const p = m.points[i]
      const x = cx + (p.x - m.x) * k
      const y = cy + (p.z - m.z) * k
      if (x < x0 || y < y0 || x > x0 + size || y > y0 + size) continue
      pointShape(x, y, p.side, (p.side === 'civilian' ? 3 : 4.2) * s)
      if (p.selected) {
        c.strokeStyle = '#fff'
        c.lineWidth = 1.5 * s
        c.strokeRect(x - 8 * s, y - 8 * s, 16 * s, 16 * s)
      }
    }
    // Labels after every symbol, the selected one first; each takes the first free side or is left out
    const from = boxCount
    claim(x0 + size - 24 * s, y0, 24 * s, 24 * s)
    claim(x0, y0 + size - 28 * s, size / 4 + 14 * s, 28 * s)
    claim(cx - 8 * s, cy - 8 * s, 16 * s, 16 * s)
    for (let pass = 0; pass < 2; pass++)
      for (let i = 0; i < Math.min(m.count, m.points.length) && boxCount < 80; i++) {
        const p = m.points[i]
        if (!p.label || !!p.selected !== (pass === 0)) continue
        const x = cx + (p.x - m.x) * k
        const y = cy + (p.z - m.z) * k
        if (x < x0 || y < y0 || x > x0 + size || y > y0 + size) continue
        const w = wide(p.label, F.tiny)
        const gap = (p.selected ? 12 : 8) * s
        const high = 13 * s
        for (let place = 0; place < 4; place++) {
          const lx = place === 0 ? x + gap : place === 1 ? x - gap - w : x - w / 2
          const ly = place === 2 ? y + gap : place === 3 ? y - gap - high : y - high / 2
          const inside = lx > x0 + s && ly > y0 + s && lx + w < x0 + size - s && ly + high < y0 + size - s
          if (!inside || !free(lx, ly, w, high, from)) continue
          claim(lx, ly, w, high)
          text(p.label, lx, ly + 10 * s, INK, F.tiny, 'left')
          break
        }
      }
    if (m.aim) {
      const x = cx + (m.aim.x - m.x) * k
      const y = cy + (m.aim.z - m.z) * k
      c.beginPath()
      c.moveTo(x - 5 * s, y)
      c.lineTo(x + 5 * s, y)
      c.moveTo(x, y - 5 * s)
      c.lineTo(x, y + 5 * s)
      line('#fff', 1.4)
    }
    c.translate(cx, cy)
    c.rotate(m.heading)
    c.beginPath()
    c.moveTo(0, -8 * s)
    c.lineTo(6 * s, 7 * s)
    c.lineTo(0, 4 * s)
    c.lineTo(-6 * s, 7 * s)
    c.closePath()
    line(BLUE, 1)
    c.fillStyle = '#fff'
    c.fill()
    c.restore()
    text('N', x0 + size - 13 * s, y0 + 17 * s, '#fff', F.label)
    text(metres(m.range / 2), x0 + 9 * s, y0 + size - 15 * s, INK, F.tiny, 'left')
    c.fillStyle = INK
    c.fillRect(x0 + 9 * s, y0 + size - 9 * s, size / 4, 1.5 * s)
    c.strokeStyle = 'rgba(157,174,187,.34)'
    c.lineWidth = s
    c.beginPath()
    c.roundRect(x0, y0, size, size, 4 * s)
    c.stroke()
  }

  const drawDrone = (v: DroneView) => {
    const x = W / 2
    const y = H / 2
    const locked = v.lock >= 1
    const colour = v.risk === 'danger' && v.civilians > 0 ? RED : locked ? AMBER : INK
    reserve()
    claim(x - 62 * s, y - 80 * s, 124 * s, 142 * s)
    claim(x - 250 * s, y + 108 * s, 110 * s, 42 * s)
    if (v.impact >= 0) claim(x + 170 * s, y + 108 * s, 80 * s, 42 * s)
    if (v.civilians >= 0) claim(x - 140 * s, y + 158 * s, 280 * s, 42 * s)
    if (v.hold) claim(x - 100 * s, y - 146 * s, 200 * s, 36 * s)
    drawMarks(v.marks, v.markCount)
    // Camera frame
    const fw = 250 * s
    const fh = 150 * s
    c.beginPath()
    for (let q = 0; q < 4; q++) {
      const sx = q & 1 ? 1 : -1
      const sy = q & 2 ? 1 : -1
      c.moveTo(x + sx * (fw - 26 * s), y + sy * fh)
      c.lineTo(x + sx * fw, y + sy * fh)
      c.lineTo(x + sx * fw, y + sy * (fh - 26 * s))
    }
    line('rgba(234,243,251,.75)', 1.3)
    c.beginPath()
    for (const [dx, dy] of CROSS) {
      c.moveTo(x + dx * 12 * s, y + dy * 12 * s)
      c.lineTo(x + dx * 40 * s, y + dy * 40 * s)
    }
    for (let i = 2; i < 5; i++) {
      c.moveTo(x - 5 * s, y + (12 + i * 9) * s)
      c.lineTo(x + 5 * s, y + (12 + i * 9) * s)
    }
    line(colour)
    c.beginPath()
    c.arc(x, y, 1.8 * s, 0, TAU)
    c.fillStyle = colour
    c.fill()
    if (v.lock > 0) {
      c.beginPath()
      c.arc(x, y, 54 * s, -Math.PI / 2, -Math.PI / 2 + TAU * clamp(v.lock))
      line(locked ? AMBER : BLUE, 2.6)
      if (locked) text('LOCKED', x, y - 64 * s, AMBER, F.label)
    }
    text('LRF', x - fw + 10 * s, y + fh - 26 * s, v.laser ? AMBER : INK, F.tiny, 'left')
    text(
      v.range > 0 ? spaced(v.range) + ' m' : 'no return',
      x - fw + 10 * s,
      y + fh - 10 * s,
      '#fff',
      F.number,
      'left',
    )
    if (v.impact >= 0) {
      text('IMPACT', x + fw - 10 * s, y + fh - 26 * s, AMBER, F.tiny, 'right')
      text(v.impact.toFixed(1) + ' s', x + fw - 10 * s, y + fh - 10 * s, '#fff', F.number, 'right')
    }
    if (v.hold) {
      const hw = 92 * s
      text(v.hold.text, x, y - fh + 22 * s, '#fff', F.label)
      c.fillStyle = 'rgba(8,14,21,.75)'
      c.fillRect(x - hw, y - fh + 30 * s, hw * 2, 5 * s)
      c.fillStyle = BLUE
      c.fillRect(x - hw, y - fh + 30 * s, hw * 2 * clamp(v.hold.progress), 5 * s)
    }
    drawHit(x, y)
    drawHurt()
    tape(v.heading, INK, null)
    drawMap(v.map)
  }

  const drawLadder = (v: JetView, x: number, y: number) => {
    const k = H / 2 / Math.tan(v.fov / 2)
    c.save()
    c.translate(x, y)
    c.rotate(-v.roll)
    const reach = 205 * s
    c.font = F.small
    for (let d = -90; d <= 90; d += 5) {
      const a = d / DEG - v.pitch
      if (Math.abs(a) > 1) continue
      const py = -Math.tan(a) * k
      if (Math.abs(py) > reach) continue
      c.globalAlpha = clamp((reach - Math.abs(py)) / (50 * s))
      c.beginPath()
      if (d === 0) {
        c.moveTo(-190 * s, py)
        c.lineTo(-44 * s, py)
        c.moveTo(44 * s, py)
        c.lineTo(190 * s, py)
      } else {
        // Climb bars point down to the horizon and dive bars point up; dive bars are also dashed
        const tip = Math.sign(d) * 8 * s
        if (d < 0) c.setLineDash(dash)
        c.moveTo(-104 * s, py + tip)
        c.lineTo(-104 * s, py)
        c.lineTo(-50 * s, py)
        c.moveTo(104 * s, py + tip)
        c.lineTo(104 * s, py)
        c.lineTo(50 * s, py)
      }
      line(MINT, d === 0 ? 1.8 : 1.4)
      c.setLineDash(solid)
      if (d !== 0) {
        text(int(Math.abs(d)), -114 * s, py + 4 * s, MINT, F.small, 'right')
        text(int(Math.abs(d)), 114 * s, py + 4 * s, MINT, F.small, 'left')
      }
    }
    c.globalAlpha = 1
    c.restore()
  }
  /** Boxed value with a caption above it, like a cockpit readout. */
  const box = (value: string, label: string, x: number, y: number, right: boolean, colour: string) => {
    const w = 84 * s
    const left_ = right ? x : x - w
    c.beginPath()
    c.roundRect(left_, y - 17 * s, w, 34 * s, 3 * s)
    c.fillStyle = 'rgba(8,14,21,.62)'
    c.fill()
    c.strokeStyle = colour
    c.lineWidth = 1.4 * s
    c.stroke()
    c.font = F.big
    c.textAlign = 'right'
    c.fillStyle = '#fff'
    c.fillText(value, left_ + w - 9 * s, y + 7 * s)
    text(label, right ? left_ + 1 * s : left_ + w - 1 * s, y - 25 * s, colour, F.tiny, right ? 'left' : 'right')
  }
  const drawThreats = (v: JetView) => {
    const r = 92 * s
    const x = 20 * s + 106 * s
    const y = H - 20 * s - 106 * s
    c.beginPath()
    c.arc(x, y, r + 14 * s, 0, TAU)
    c.fillStyle = 'rgba(11,18,26,.8)'
    c.fill()
    c.strokeStyle = 'rgba(157,190,215,.4)'
    c.lineWidth = 1.2 * s
    c.stroke()
    c.beginPath()
    c.arc(x, y, r * 0.66, 0, TAU)
    c.moveTo(x + r * 0.33, y)
    c.arc(x, y, r * 0.33, 0, TAU)
    c.strokeStyle = 'rgba(157,190,215,.24)'
    c.stroke()
    c.beginPath()
    for (let i = 0; i < 12; i++) {
      const a = (i * TAU) / 12
      const k = i % 3 ? 7 : 12
      c.moveTo(x + Math.sin(a) * (r + 14 * s), y - Math.cos(a) * (r + 14 * s))
      c.lineTo(x + Math.sin(a) * (r + (14 - k) * s), y - Math.cos(a) * (r + (14 - k) * s))
    }
    c.strokeStyle = 'rgba(200,222,240,.55)'
    c.stroke()
    c.beginPath()
    c.moveTo(x, y - 9 * s)
    c.lineTo(x + 7 * s, y + 7 * s)
    c.lineTo(x, y + 3 * s)
    c.lineTo(x - 7 * s, y + 7 * s)
    c.closePath()
    c.fillStyle = '#fff'
    c.fill()
    let missile = false
    const from = boxCount
    // Missiles first, then whatever is tracking us, so the important letters win the space
    for (let pass = 0; pass < 3; pass++)
      for (let i = 0; i < Math.min(v.threatCount, v.threats.length); i++) {
        const t = v.threats[i]
        if ((t.kind === 'missile' ? 0 : t.tracking ? 1 : 2) !== pass) continue
        const colour = t.kind === 'missile' ? RED : t.tracking ? AMBER : INK
        const d = (0.2 + 0.8 * clamp(t.distance)) * r
        const tx = x + Math.sin(t.bearing) * d
        const ty = y - Math.cos(t.bearing) * d
        if (t.kind === 'missile') {
          missile = true
          if (blink()) {
            c.beginPath()
            c.moveTo(x + Math.sin(t.bearing) * r, y - Math.cos(t.bearing) * r)
            c.lineTo(tx, ty)
            line(RED, 1.6)
            // The same direction again around the nose, where the eyes are
            c.beginPath()
            c.arc(W / 2, H / 2, 222 * s, t.bearing - Math.PI / 2 - 0.16, t.bearing - Math.PI / 2 + 0.16)
            line(RED, 5)
          }
        }
        if (t.tracking && t.kind !== 'missile') {
          c.beginPath()
          c.arc(tx, ty, 13 * s, 0, TAU)
          c.strokeStyle = colour
          c.lineWidth = 1.4 * s
          c.stroke()
        }
        if (boxCount < 80 && free(tx - 6 * s, ty - 6 * s, 12 * s, 12 * s, from)) {
          claim(tx - 6 * s, ty - 6 * s, 12 * s, 12 * s)
          const letter = t.kind === 'radar' ? 'R' : t.kind === 'sam' ? 'S' : t.kind === 'air' ? 'A' : 'M'
          text(letter, tx, ty + 4.5 * s, colour, F.label)
        } else if (free(tx - 3 * s, ty - 3 * s, 6 * s, 6 * s, from)) {
          // No room for the letter; a dot still shows the threat, unless it would sit on another letter
          c.beginPath()
          c.arc(tx, ty, 2.5 * s, 0, TAU)
          c.fillStyle = colour
          c.fill()
        }
      }
    return missile
  }
  const drawJet = (v: JetView) => {
    const nx = v.nose?.x ?? W / 2
    const ny = v.nose?.y ?? H / 2
    reserve()
    claim(W / 2 - 336 * s, H / 2 - 62 * s, 108 * s, 126 * s)
    claim(W / 2 + 248 * s, H / 2 - 40 * s, 90 * s, 104 * s)
    if (v.pullUp) claim(W / 2 - 90 * s, H / 2 - 20 * s, 180 * s, 116 * s)
    if (v.target) claim(v.target.x - 50 * s, v.target.y - 50 * s, 220 * s, 100 * s)
    drawLadder(v, nx, ny)
    drawMarks(v.marks, v.markCount)
    // Nose mark
    c.beginPath()
    c.moveTo(nx - 26 * s, ny)
    c.lineTo(nx - 11 * s, ny)
    c.lineTo(nx - 5.5 * s, ny + 8 * s)
    c.lineTo(nx, ny)
    c.lineTo(nx + 5.5 * s, ny + 8 * s)
    c.lineTo(nx + 11 * s, ny)
    c.lineTo(nx + 26 * s, ny)
    line(MINT, 1.8)
    if (v.path) {
      const { x, y } = v.path
      c.beginPath()
      c.arc(x, y, 7 * s, 0, TAU)
      c.moveTo(x - 7 * s, y)
      c.lineTo(x - 18 * s, y)
      c.moveTo(x + 7 * s, y)
      c.lineTo(x + 18 * s, y)
      c.moveTo(x, y - 7 * s)
      c.lineTo(x, y - 15 * s)
      line('#fff', 1.7)
    }
    // Speed on the left, altitude on the right
    const lx = W / 2 - 250 * s
    const rx = W / 2 + 250 * s
    const y = H / 2
    box(int(v.speed * 3.6), 'KM/H', lx, y, false, MINT)
    const low = v.radarAltitude < v.floor
    box(spaced(Math.max(0, v.altitude)), 'ALT M', rx, y, true, MINT)
    if (!low || blink())
      text(
        'R ' + spaced(Math.max(0, v.radarAltitude)),
        rx + 82 * s,
        y + 37 * s,
        low ? RED : MINT,
        F.number,
        'right',
      )
    text(
      (v.verticalSpeed < 0 ? '−' : '+') + int(Math.abs(v.verticalSpeed)) + ' m/s',
      rx + 82 * s,
      y + 57 * s,
      MINT,
      F.small,
      'right',
    )
    text('G ' + v.g.toFixed(1), lx - 1 * s, y + 37 * s, v.g > 7 ? AMBER : MINT, F.number, 'right')
    // Throttle beside the speed box, reheat zone in amber
    const th = 118 * s
    const tx = lx + 12 * s
    const ty = y + th / 2
    c.fillStyle = 'rgba(8,14,21,.62)'
    c.fillRect(tx - 1 * s, ty - th - 1 * s, 8 * s, th + 2 * s)
    c.fillStyle = v.throttle > 0.85 ? AMBER : MINT
    c.fillRect(tx, ty - th * clamp(v.throttle), 6 * s, th * clamp(v.throttle))
    c.fillStyle = '#fff'
    c.fillRect(tx - 3 * s, ty - th * 0.85, 12 * s, 1.5 * s)
    if (v.gun) {
      c.beginPath()
      c.arc(v.gun.x, v.gun.y, 17 * s, 0, TAU)
      c.moveTo(v.gun.x + 1.5 * s, v.gun.y)
      c.arc(v.gun.x, v.gun.y, 1.5 * s, 0, TAU)
      line(MINT, 1.6)
    }
    if (v.bomb) {
      const { x, y: by, valid } = v.bomb
      const colour = valid ? AMBER : MINT
      c.beginPath()
      c.moveTo(nx, ny + 12 * s)
      c.lineTo(x, by - 14 * s)
      line(colour, 1.2)
      c.beginPath()
      c.arc(x, by, 14 * s, 0, TAU)
      c.moveTo(x - 20 * s, by)
      c.lineTo(x + 20 * s, by)
      c.moveTo(x, by - 5 * s)
      c.lineTo(x, by + 5 * s)
      line(colour, 2)
      text(valid ? 'RELEASE' : v.bomb.time.toFixed(1) + ' s', x, by + 32 * s, valid ? AMBER : '#fff', F.label)
    }
    if (v.target) {
      const t = v.target
      const locked = t.lock >= 1
      const colour = locked ? RED : t.inRange ? AMBER : MINT
      if (t.behind || t.x < 0 || t.y < 0 || t.x > W || t.y > H) edge(t.x, t.y, t.behind, colour)
      else {
        const r = 17 * s
        c.beginPath()
        c.moveTo(t.x, t.y - r)
        c.lineTo(t.x + r, t.y)
        c.lineTo(t.x, t.y + r)
        c.lineTo(t.x - r, t.y)
        c.closePath()
        line(colour, 2)
        if (t.lock > 0) {
          c.beginPath()
          c.arc(
            t.x,
            t.y,
            (locked ? 27 : 46 - 19 * t.lock) * s,
            -Math.PI / 2,
            -Math.PI / 2 + TAU * clamp(t.lock),
          )
          line(colour, 2.2)
        }
        // Beside the symbol, so it stays clear of the bomb fall line below
        text(t.name, t.x + 54 * s, t.y - 2 * s, '#fff', F.label, 'left')
        text(
          locked ? 'LOCKED ' + metres(t.distance) : metres(t.distance),
          t.x + 54 * s,
          t.y + 14 * s,
          colour,
          F.small,
          'left',
        )
      }
    }
    drawHit(W / 2, H / 2)
    drawHurt()
    if (v.pullUp && blink()) {
      c.beginPath()
      for (const k of [0, 1]) {
        const py = H / 2 + (42 - k * 20) * s
        c.moveTo(W / 2 - 58 * s, py)
        c.lineTo(W / 2, py - 34 * s)
        c.lineTo(W / 2 + 58 * s, py)
      }
      line(RED, 5)
      text('PULL UP', W / 2, H / 2 + 84 * s, RED, F.alarm)
    }
    tape(v.heading, MINT, v.waypoint ? v.waypoint.bearing : null)
    visible(alarm, drawThreats(v))
  }

  // ---------- title art: an invented coast drawn as contour lines ----------
  let art: HTMLCanvasElement | null = null
  const chartArt = () => {
    const out = h('canvas')
    out.width = canvas.width
    out.height = canvas.height
    const g = out.getContext('2d')!
    g.scale(out.width / W, out.height / H)
    const rnd = random(47)
    const N = 64
    const grid = Array.from({ length: N * N }, rnd)
    const value = (x: number, y: number) => {
      const i = Math.floor(x)
      const j = Math.floor(y)
      const u = (x - i) ** 2 * (3 - 2 * (x - i))
      const v = (y - j) ** 2 * (3 - 2 * (y - j))
      const at = (a: number, b: number) => grid[(((b % N) + N) % N) * N + (((a % N) + N) % N)]
      return (
        (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v
      )
    }
    // Land rises toward the upper right, with a bay cut into it
    const land = (x: number, y: number) => {
      const u = (x - W / 2) / H + 0.1
      const v = y / H
      const bay = Math.exp(-(((u - 0.1) / 0.17) ** 2 + ((v - 0.55) / 0.2) ** 2))
      return (
        u * 0.75 -
        v * 0.62 +
        0.3 +
        (value(u * 4 + 9, v * 4) - 0.5) * 0.75 +
        (value(u * 11 + 30, v * 11) - 0.5) * 0.28 +
        (value(u * 29, v * 29) - 0.5) * 0.07 -
        bay * 0.55
      )
    }
    const back = g.createLinearGradient(0, 0, W, H)
    back.addColorStop(0, '#081422')
    back.addColorStop(0.55, '#0a1c2e')
    back.addColorStop(1, '#071019')
    g.fillStyle = back
    g.fillRect(0, 0, W, H)
    const step = Math.max(5, W / 230)
    const nx = Math.ceil(W / step) + 1
    const ny = Math.ceil(H / step) + 1
    const f = new Float32Array(nx * ny)
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) f[j * nx + i] = land(i * step, j * step)
    // Land gets a faint fill, scaled up from one pixel per cell so its edge stays soft
    const ground = h('canvas')
    ground.width = nx
    ground.height = ny
    const gg = ground.getContext('2d')!
    const px = gg.createImageData(nx, ny)
    f.forEach((v, i) => px.data.set([88, 140, 180, clamp(v * 40 + 0.5) * 38], i * 4))
    gg.putImageData(px, 0, 0)
    g.drawImage(ground, -step / 2, -step / 2, nx * step, ny * step)
    for (let level = -6; level <= 9; level++) {
      const at = level * 0.075
      g.beginPath()
      const fill = level === 0
      for (let j = 0; j < ny - 1; j++)
        for (let i = 0; i < nx - 1; i++) {
          const a = f[j * nx + i] - at,
            b = f[j * nx + i + 1] - at,
            d = f[(j + 1) * nx + i] - at,
            e = f[(j + 1) * nx + i + 1] - at
          const x = i * step,
            y = j * step
          const cuts: [number, number][] = []
          if (a > 0 !== b > 0) cuts.push([x + (step * a) / (a - b), y])
          if (b > 0 !== e > 0) cuts.push([x + step, y + (step * b) / (b - e)])
          if (d > 0 !== e > 0) cuts.push([x + (step * d) / (d - e), y + step])
          if (a > 0 !== d > 0) cuts.push([x, y + (step * a) / (a - d)])
          for (let q = 0; q + 1 < cuts.length; q += 2) {
            g.moveTo(...cuts[q])
            g.lineTo(...cuts[q + 1])
          }
        }
      g.strokeStyle = fill
        ? 'rgba(140,200,255,.85)'
        : level > 0
          ? `rgba(120,185,240,${0.3 - level * 0.02})`
          : `rgba(70,140,205,${0.24 + level * 0.03})`
      g.lineWidth = (fill ? 1.7 : 0.9) * s
      g.stroke()
    }
    g.strokeStyle = 'rgba(130,180,220,.09)'
    g.lineWidth = s
    g.beginPath()
    for (let x = (W / 2) % (120 * s); x < W; x += 120 * s) {
      g.moveTo(x, 0)
      g.lineTo(x, H)
    }
    for (let y = (H / 2) % (120 * s); y < H; y += 120 * s) {
      g.moveTo(0, y)
      g.lineTo(W, y)
    }
    g.stroke()
    // Even light in the middle, a little darker where the chart meets the panels
    const shade = g.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, W * 0.55)
    shade.addColorStop(0, 'rgba(6,12,19,0)')
    shade.addColorStop(1, 'rgba(6,12,19,.5)')
    g.fillStyle = shade
    g.fillRect(0, 0, W, H)
    return out
  }
  let frame = 0
  let lastArt = 0
  const paintArt = (now: number) => {
    frame = 0
    if (backdrop !== 'chart' || (screen !== 'title' && screen !== 'loading') || !W) return
    if (!still.matches) frame = requestAnimationFrame(paintArt)
    // Thirty frames a second is plenty behind a menu
    if (now - lastArt < 30 && art) return
    lastArt = now
    art ??= chartArt()
    c.drawImage(art, 0, 0, W, H)
    const t = still.matches ? 3 : now / 1000
    const px = W / 2 + 0.06 * H
    const py = H * 0.4
    const mission = settings.mode === 'mission'
    const jet = mission || settings.craft === 'jet'
    // While loading, the flight that is loading; otherwise the first place on the plan
    const planned = mission ? stories[settings.story].place.split(',')[0] : jet ? MAPS[settings.map] : PORT
    const place = screen === 'loading' && PLACES.has(loadPlace) ? loadPlace : planned
    // The drone's orbit over the port, with its camera cone
    if (place === PORT) {
      const a = t * 0.12
      const ox = px + Math.cos(a) * 130 * s
      const oy = py + Math.sin(a) * 84 * s
      c.setLineDash(dash)
      c.beginPath()
      c.ellipse(px, py, 130 * s, 84 * s, 0, 0, TAU)
      c.strokeStyle = 'rgba(100,175,255,.5)'
      c.lineWidth = 1.2 * s
      c.stroke()
      c.setLineDash(solid)
      const look = Math.atan2(py - oy, px - ox)
      c.beginPath()
      c.moveTo(ox, oy)
      c.arc(ox, oy, Math.hypot(px - ox, py - oy) * 1.22, look - 0.2, look + 0.2)
      c.closePath()
      c.fillStyle = 'rgba(100,175,255,.16)'
      c.fill()
      c.beginPath()
      c.arc(ox, oy, 4 * s, 0, TAU)
      c.fillStyle = '#fff'
      c.fill()
    }
    // The jet's route in from the sea
    if (jet) {
      c.beginPath()
      c.moveTo(W * 0.36, H * 1.02)
      c.bezierCurveTo(W * 0.4, H * 0.75, W * 0.46, H * 0.72, px, py)
      c.strokeStyle = 'rgba(248,188,86,.75)'
      c.lineWidth = 1.6 * s
      c.setLineDash(dash)
      c.lineDashOffset = -t * 9 * s
      c.stroke()
      c.setLineDash(solid)
      c.lineDashOffset = 0
    }
    c.beginPath()
    const r = 15 * s
    for (let q = 0; q < 4; q++) {
      const sx = q & 1 ? 1 : -1
      const sy = q & 2 ? 1 : -1
      c.moveTo(px + sx * r * 0.4, py + sy * r)
      c.lineTo(px + sx * r, py + sy * r)
      c.lineTo(px + sx * r, py + sy * r * 0.4)
    }
    line(RED, 2)
    text(place.toUpperCase(), px, py + 34 * s, INK, F.tiny)
  }
  const wakeArt = () => {
    if (!frame) frame = requestAnimationFrame(paintArt)
  }

  // ---------- size ----------
  let dash = [6, 5]
  const solid: number[] = []
  const CROSS = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]
  const resize = () => {
    W = root.clientWidth
    H = root.clientHeight
    if (!W || !H) return
    s = clamp(Math.min(W / 1600, H / 900), 0.8, 1.6)
    root.style.fontSize = 14 * s + 'px'
    // Cap the canvas near five megapixels; a sharper overlay would cost more than it shows
    const ratio = Math.max(1, Math.min(devicePixelRatio, 2, Math.sqrt(5.2e6 / (W * H))))
    canvas.width = Math.round(W * ratio)
    canvas.height = Math.round(H * ratio)
    c.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0)
    c.lineJoin = 'round'
    const f = (weight: number, size: number, family: string) => `${weight} ${(size * s).toFixed(1)}px ${family}`
    const sans = "Inter, 'Segoe UI', sans-serif"
    const mono = "'IBM Plex Mono', ui-monospace, monospace"
    F = {
      tiny: f(650, 10.5, sans),
      small: f(400, 12, mono),
      label: f(650, 12.5, sans),
      number: f(400, 15, mono),
      big: f(400, 20, mono),
      alarm: f(800, 34, sans),
    }
    dash = [7 * s, 5 * s]
    widths.clear()
    tapeFade = c.createLinearGradient(W / 2 - 230 * s, 0, W / 2 + 230 * s, 0)
    tapeFade.addColorStop(0, 'rgba(10,16,23,0)')
    tapeFade.addColorStop(0.2, 'rgba(10,16,23,.5)')
    tapeFade.addColorStop(0.8, 'rgba(10,16,23,.5)')
    tapeFade.addColorStop(1, 'rgba(10,16,23,0)')
    art = null
    wakeArt()
  }
  const watcher = new ResizeObserver(resize)
  watcher.observe(root)
  resize()
  // Canvas text needs its fonts loaded explicitly
  void Promise.all([document.fonts.load("14px 'IBM Plex Mono'"), document.fonts.load('650 14px Inter')]).then(
    () => widths.clear(),
    () => {},
  )
  still.addEventListener('change', wakeArt)

  // ---------- per frame ----------
  const age = (list: { el: HTMLElement; left: number }[], dt: number) => {
    for (const x of list) {
      if (x.left <= 0) continue
      x.left -= dt
      if (x.left <= 0) x.el.hidden = true
      else if (x.left < 0.4) x.el.style.opacity = String(Math.ceil(x.left * 10) / 4)
    }
  }
  let shade = -1
  const begin = (dt: number) => {
    clock += dt
    boxCount = 0
    c.clearRect(0, 0, W, H)
    age(toasts, dt)
    age(kills, dt)
    if (effects.caption > 0 && (effects.caption -= dt) <= 0) caption.hidden = true
    effects.hit = Math.max(0, effects.hit - dt)
    effects.hurt = Math.max(0, effects.hurt - dt * 0.9)
    const v = Math.round(effects.hurt * 40) / 40
    if (v !== shade) vignette.style.opacity = String((shade = v))
  }
  const weapons = (list: Weapon[], active: number) => {
    for (let i = 0; i < weaponRows.length; i++) {
      const row = weaponRows[i]
      const w = list[i]
      visible(row.el, !!w)
      if (!w) continue
      row.name.set(w.name)
      row.ammo.set(w.ammo)
      row.bar.set(w.ready)
      state(row.el, (i === active ? 'active' : '') + (w.ammo <= 0 ? ' empty' : ''))
    }
  }
  const progress = (step: number) => {
    visible(chain, step >= 0)
    for (let i = 0; i < 6; i++) state(steps[i], i < step ? 'done' : i === step ? 'active' : '')
  }
  const lockState = (value: number) => {
    lockBar.set(value)
    lockText.set(value >= 1 ? 'Locked' : value > 0 ? 'Locking' : 'No lock')
    state(lockBar.el, value >= 1 ? 'good' : '')
  }
  let groups: Controls[] = []
  const controlGroup = (g: Controls) =>
    h(
      'section',
      '',
      h('h3', '', g.group),
      h('dl', '', ...g.items.map(([k, t]) => h('div', '', h('dt', '', keycaps(k)), h('dd', '', t)))),
    )
  let hintKey = ''
  let resultFrame = 0
  /** Reuses the row that is closest to disappearing. */
  const oldest = <X extends { left: number }>(list: X[]) => list.reduce((a, b) => (b.left < a.left ? b : a))

  const hud: Hud = {
    settings,
    on: {},
    get backdrop() {
      return backdrop
    },
    set backdrop(v) {
      backdrop = v
      root.classList.toggle('clear', v === 'clear')
      c.clearRect(0, 0, W, H)
      wakeArt()
    },
    show(next) {
      screen = next
      root.dataset.screen = next
      title.hidden = next !== 'title'
      loadScreen.hidden = next !== 'loading'
      flight.hidden = next !== 'drone' && next !== 'jet'
      pauseScreen.hidden = resultScreen.hidden = true
      cancelAnimationFrame(resultFrame)
      vignette.style.opacity = '0'
      shade = 0
      effects.hurt = effects.hit = 0
      c.clearRect(0, 0, W, H)
      if (next === 'title') {
        guard()
        startButton.focus({ preventScroll: true })
      }
      // Nothing from the previous flight may linger
      else hud.caption(null)
      for (const x of [...toasts, ...kills]) {
        x.left = 0
        x.el.hidden = true
      }
      wakeArt()
    },
    controls(list) {
      groups = list
      allControls.replaceChildren(...list.map(controlGroup))
    },
    loading(done, name, note) {
      if (screen !== 'loading') hud.show('loading')
      if (name !== undefined && name !== loadPlace) {
        loadPlace = name
        loadTitle.set(name)
        wakeArt()
      }
      if (note !== undefined) loadNote.set(note)
      visible(loadLine, done >= 0)
      visible(loadExit, done < 0)
      loadBar.set(done)
      loadValue.set(Math.round(clamp(done) * 100) + '%')
    },
    pause(on) {
      pauseScreen.hidden = !on
      if (!on) return
      guard()
      // Only the keys for the aircraft in the air
      const other = screen === 'jet' ? /^drone/i : /^jet/i
      pauseControls.replaceChildren(...groups.filter((g) => !other.test(g.group)).map(controlGroup))
      resumeButton.focus({ preventScroll: true })
    },
    best(list) {
      for (const [id, el] of ratings) {
        el.hidden = !list[id]
        el.textContent = list[id] ? `Best ${list[id]}` : ''
      }
    },
    result(data) {
      cancelAnimationFrame(resultFrame)
      resultScreen.hidden = !data
      if (!data) return
      guard()
      const total = new Label('value')
      const rows = data.rows.map((r) =>
        h(
          'tr',
          r.points < 0 ? 'minus' : r.points ? '' : 'zero',
          h('th', '', r.label),
          h('td', '', (r.points > 0 ? '+' : r.points < 0 ? '−' : '') + spaced(Math.abs(r.points))),
        ),
      )
      const { civilianDead: dead, civilianHurt: hurt } = data
      const harm = dead + hurt
      const story = stories[settings.story]
      const outcome = !data.won ? 'failure' : data.rating === 'C' || dead ? 'partial' : 'success'
      const time = `${Math.floor(data.seconds / 60)}:${String(Math.floor(data.seconds % 60)).padStart(2, '0')}`
      const first = data.next
        ? button(data.next, 'next', 'skip-forward', 'primary')
        : button('Fly again', 'retry', 'rotate-ccw', 'primary')
      const reading = (picture: IconName, name: string, value: HTMLElement) =>
        h('div', '', h('span', 'name', icon(picture), name), value)
      const section = (picture: IconName, name: string, ...children: Child[]) =>
        h('section', 'card', h('h3', '', icon(picture), name), ...children)
      resultBox.dataset.outcome = outcome
      resultBox.replaceChildren(
        h(
          'div',
          'report',
          h('p', 'meta', flag(), 'Republic of Asteria', h('i', '', '/'), 'After-action report'),
          h('h2', 'headline', data.title ?? (outcome === 'failure' ? 'Operation stopped' : story.ending.title)),
          h(
            'p',
            'meta',
            h(
              'b',
              'outcome',
              { success: 'Mission complete', partial: 'Partly complete', failure: 'Mission failed' }[outcome],
            ),
            h('i', '', '·'),
            pauseName.el.textContent || story.name,
          ),
          h(
            'div',
            'readings card',
            reading('star', 'Rating', h('b', 'rating', data.rating)),
            reading('target', 'Score', total.el),
            reading('timer', 'Time', h('b', 'value', time)),
            reading('crosshair', 'Accuracy', h('b', 'value', Math.round(data.accuracy * 100) + '%')),
          ),
          h(
            'div',
            'columns',
            h(
              'div',
              '',
              section(
                'file-text',
                'Summary',
                h(
                  'p',
                  '',
                  data.summary ??
                    REASONS[data.reason] ??
                    (outcome === 'success' ? story.ending.text : ENDINGS[outcome]),
                ),
              ),
              section(
                'users',
                'Civilians',
                h(
                  'div',
                  `harm ${harm ? 'bad' : ''}`,
                  h('b', 'value', String(harm)),
                  h(
                    'div',
                    '',
                    h(
                      'b',
                      '',
                      harm === 1 ? 'Civilian harmed' : harm ? 'Civilians harmed' : 'No civilians harmed',
                    ),
                    h('span', '', harm ? `${dead} killed, ${hurt} injured` : 'Every bystander got home.'),
                  ),
                ),
              ),
            ),
            section('list-checks', 'Points', h('table', '', h('tbody', '', ...rows))),
          ),
        ),
        h(
          'div',
          'panel-foot',
          button('Quit to title', 'quit', 'log-out'),
          ...(data.next ? [button('Fly again', 'retry', 'rotate-ccw')] : []),
          first,
        ),
      )
      first.focus({ preventScroll: true })
      const began = performance.now()
      const count = (now: number) => {
        const t = still.matches ? 1 : clamp((now - began) / 900)
        total.set(spaced(Math.max(0, data.score) * (1 - (1 - t) ** 3)))
        if (t < 1) resultFrame = requestAnimationFrame(count)
      }
      count(began)
    },
    drone(v, dt) {
      if (screen !== 'drone' || !W) return
      begin(dt)
      for (const [k, el] of sensorTabs) state(el, k === v.sensor ? 'active' : '')
      zoom.value.set(v.zoom.toFixed(1))
      altitude.value.set(spaced(v.altitude))
      speed.value.set(int(v.speed * 3.6))
      laser.value.set(v.range > 0 ? spaced(v.range) : '----')
      weapons(v.weapons, v.weapon)
      lockState(v.lock)
      visible(evidencePanel, v.evidence.length > 0)
      let found = 0
      for (let i = 0; i < 3; i++) {
        const row = evidenceRows[i]
        const e = v.evidence[i]
        visible(row.el, !!e)
        if (!e) continue
        if (e.progress >= 1) found++
        row.name.set(e.name)
        row.detail.set(e.detail)
        row.bar.set(e.progress)
        state(row.el, e.progress >= 1 ? 'done' : e.progress > 0 ? 'active' : '')
      }
      evidenceCount.set(found === 3 ? 'Complete' : `${found} of 3`)
      progress(v.chain)
      visible(risk, v.civilians >= 0)
      if (v.civilians >= 0) {
        state(risk, v.risk)
        riskWord.set(RISK[v.risk])
        riskCount.set(
          v.civilians === 0 ? 'No civilians' : v.civilians === 1 ? '1 civilian' : v.civilians + ' civilians',
        )
        riskRadius.set(`within ${Math.round(v.blastRadius)} m`)
      }
      drawDrone(v)
    },
    jet(v, dt) {
      if (screen !== 'jet' || !W) return
      begin(dt)
      weapons(v.weapons, v.weapon)
      lockState(v.target ? v.target.lock : 0)
      progress(v.chain)
      fuelBar.set(v.fuel)
      fuelText.set(Math.round(v.fuel * 100) + '%')
      state(fuelRow, v.fuel < v.bingo ? (v.fuel < v.bingo / 2 ? 'bad' : 'warn') : '')
      hullBar.set(1 - v.damage)
      hullText.set(Math.round((1 - v.damage) * 100) + '%')
      state(hullRow, v.damage > 0.65 ? 'bad' : v.damage > 0.3 ? 'warn' : '')
      jamBar.set(v.jammer.charge)
      jamText.set(v.jammer.hot ? 'Hot' : v.jammer.on ? 'On' : 'Ready')
      state(jamRow, v.jammer.hot ? 'bad' : v.jammer.on ? 'on' : '')
      flareText.set(v.flares)
      state(flareRow, v.flares === 0 ? 'bad' : v.flares < 3 ? 'warn' : '')
      visible(wayPanel, !!v.waypoint)
      if (v.waypoint) {
        wayName.set(v.waypoint.name)
        wayDistance.set((v.waypoint.distance / 1000).toFixed(1) + ' km')
        const turn = Math.round(angle(v.waypoint.bearing - v.heading) * DEG)
        wayTurn.set(Math.abs(turn) < 3 ? 'Ahead' : `${Math.abs(turn)}° ${turn < 0 ? 'left' : 'right'}`)
      }
      drawJet(v)
    },
    mission(name, sign) {
      missionName.set(name)
      callsign.set(sign)
      pauseName.set(`${name}, ${sign}`)
    },
    objectives(list) {
      for (let i = 0; i < goalRows.length; i++) {
        const row = goalRows[i]
        const o = list[i]
        visible(row.el, !!o)
        if (!o) continue
        row.name.set(o.text)
        row.bar.set(o.progress)
        visible(row.bar.el, !o.done && o.progress > 0)
        state(row.el, o.done ? 'done' : 'active')
      }
    },
    caption(l, seconds) {
      caption.hidden = !l
      effects.caption = 0
      if (!l) return
      effects.caption = seconds ?? 1.6 + l.text.length * 0.06
      capWho.set(l.who)
      capWho.el.style.color = WHO[l.who]
      capText.set(l.text)
    },
    toast(message, tone = 'info', seconds = 3) {
      const t = oldest(toasts)
      t.left = seconds
      t.el.textContent = message
      t.el.dataset.state = tone
      t.el.style.opacity = '1'
      t.el.hidden = false
      toastList.append(t.el)
    },
    hit(kind) {
      effects.hit = 0.45
      effects.kind = kind
    },
    damage(amount, bearing) {
      effects.hurt = clamp(Math.max(effects.hurt, amount))
      effects.from = bearing ?? NaN
    },
    kill(message, side) {
      const k = oldest(kills)
      k.left = 6
      k.el.textContent = message
      k.el.style.setProperty('--side', SIDE[side])
      k.el.style.opacity = '1'
      k.el.hidden = false
      killList.append(k.el)
    },
    hints(list) {
      const key = list.join('|')
      if (key === hintKey) return
      hintKey = key
      hintBar.hidden = !list.length
      hintBar.replaceChildren(...list.map(([k, t]) => h('span', '', keycaps(k), t)))
    },
    dispose() {
      keys.abort()
      watcher.disconnect()
      still.removeEventListener('change', wakeArt)
      cancelAnimationFrame(frame)
      cancelAnimationFrame(resultFrame)
      screen = 'none'
      root.remove()
    },
  }
  hud.controls(defaultControls)
  return hud
}
