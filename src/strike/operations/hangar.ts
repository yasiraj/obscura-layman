/** Strike's main menu. Chapter art comes from the same cities the flight will load. */
import './hangar.css'
import './dispatch.css'
import type { Settings } from '../hud'
import { logo, icon } from '../icons'
import { cities, type CitySpec } from '../metro/atlas'
import { order, stories, type StoryId } from '../stories'
import { operations, operationFor, type Operation } from './briefs'
import { countFrames, roll, dataUrl, discard, exportFrame, temporary, rollSize } from './album'
import { campaignBook, dispatchBook } from './logbook'
import { clockTime, medal, trials } from './courses'
import { bestOf } from './trialLog'
import {
  conditions,
  dailyId,
  dailyShift,
  dispatches,
  dispatchFor,
  profiles,
  readShift,
  shiftId,
  isDaily,
  type Shift,
} from './dispatch'
import { brief, beatName } from './rules'

import { actOf, arsenal, chapters, raidFor, raids } from '../raids/campaign'
import { passage } from '../raids/record'
import type { Equipment } from '../raids/art'

const stills = import.meta.glob<string>('../assets/passage/*.webp', { eager: true, import: 'default' })
export const raidPicture = (id?: string) => stills['../assets/passage/' + raidFor(id).id + '.webp']
const images = import.meta.glob<string>('../assets/meridian/*.webp', { eager: true, import: 'default' })
const art = (id: string) => images['../assets/meridian/' + id + '.webp']
export const cityPicture = (id?: string) => (id ? art(id) : undefined)
const views = {
  campaign: 'Campaign',
  ground: 'False Passage',
  dispatch: 'Dispatch',
  mission: 'Original missions',
  free: 'Free play',
  controls: 'Controls',
  settings: 'Settings',
}
type View = keyof typeof views
type NodeContent = Node | string
function el<K extends keyof HTMLElementTagNameMap>(tag: K, css: string, ...items: NodeContent[]) {
  const element = document.createElement(tag)
  element.className = css
  element.append(...items)
  return element
}
const div = (cls: string, ...items: NodeContent[]) => el('div', cls, ...items)
const span = (cls: string, ...items: NodeContent[]) => el('span', cls, ...items)
const text = (...items: NodeContent[]) => el('p', 'mr-text', ...items)
const label = (name: string) => span('mr-label', name)
const number = (n: number) => n.toString().padStart(2, '0')
const cap = (v: string) => v[0].toUpperCase() + v.slice(1)
const chapter = (city: CitySpec) => operations.filter((op) => op.city === city)
const done = (op: Operation) => campaignBook.data.best[op.id]
const index = (city: CitySpec) => cities.indexOf(city)
const heroArt = (id: string) => {
  const img = el('img', 'mr-photo')
  img.alt = ''
  img.draggable = false
  img.src = art(id)
  return img
}
const stripe = () => span('mr-stripe')
const chevron = (right: boolean) => span('mr-chevron' + (right ? ' forward' : ''))
function setSelected(btn: HTMLElement, selected: boolean) {
  btn.setAttribute('aria-pressed', String(selected))
}
function select<K extends string>(
  name: string,
  items: readonly (readonly [K, string])[],
  value: K,
  pick: (key: K) => void,
) {
  const dropdown = el('select', 'mr-select')
  dropdown.setAttribute('aria-label', name)
  for (const [k, t] of items) dropdown.add(new Option(t, k, false, k === value))
  dropdown.onchange = () => pick(dropdown.value as K)
  return el('label', 'mr-field', label(name), dropdown)
}
interface Setup {
  settings: Settings
  maps: Record<Settings['map'], string>
  start: HTMLButtonElement
  workspace: HTMLAnchorElement
  fullscreen: HTMLButtonElement
  controls: HTMLElement
  mixer: HTMLElement
  changed: () => void
  press: () => void
}
export function makeHangar({
  settings,
  maps,
  start,
  workspace,
  fullscreen,
  controls,
  mixer,
  changed,
  press,
}: Setup) {
  const title = el('section', 'screen mr-home')
  const top = el('header', 'mr-top')
  const content = el('main', 'mr-content')
  const location = div('mr-backdrop', heroArt('warden'))
  const nav = el('nav', 'mr-nav')
  nav.setAttribute('aria-label', 'Main menu')
  const wordmark = div('mr-brand', logo(), span('mr-brand-rule'), span('mr-brand-title', 'Strike'))
  const tools = div('mr-tools', fullscreen, workspace)
  for (const btn of [workspace, fullscreen]) {
    const accessible = btn.textContent!
    btn.title = accessible
    if (btn === workspace) btn.setAttribute('aria-label', accessible)
  }
  top.append(wordmark, nav, tools)
  title.append(location, top, content)
  const tabs = new Map<View, HTMLButtonElement>()
  const heading = (s: string) => el('h1', 'mr-heading', s)
  let grades: Partial<Record<StoryId, string>> = {}
  let view: View = settings.mode
  let detail = false
  const action = (cls: string, run: () => void, ...items: NodeContent[]) => {
    const btn = el('button', cls, ...items)
    btn.type = 'button'
    btn.onclick = () => {
      press()
      run()
    }
    return btn
  }
  const arrow = (right: boolean, name: string, run: () => void) => {
    const btn = action('mr-arrow', run, chevron(right))
    btn.setAttribute('aria-label', name)
    btn.title = name
    return btn
  }
  const launch = (name: string) => {
    start.classList.add('mr-start')
    start.lastChild!.textContent = name
    return start
  }
  const pick = (op: Operation) => {
    settings.operation = op.id
    campaignBook.select(op.id)
  }
  const moveChapter = (city: CitySpec) => {
    const flights = chapter(city)
    const current = operationFor(settings.operation)
    if (current.city !== city) pick(flights.find((op) => !done(op)) ?? flights[0])
    detail = true
    render()
    content.querySelector<HTMLButtonElement>('.mr-mission[aria-pressed=true]')?.focus({ preventScroll: true })
  }
  const back = () => {
    detail = false
    render()
    start.focus({ preventScroll: true })
  }
  function show(tab: View) {
    view = tab
    if (tab === 'campaign' || tab === 'dispatch' || tab === 'mission' || tab === 'free' || tab === 'ground')
      settings.mode = tab
    detail = false
    render()
  }
  for (const tab of Object.keys(views) as View[]) {
    const btn = action('mr-tab', () => show(tab), views[tab])
    tabs.set(tab, btn)
    nav.append(btn)
  }
  function options<V extends string>(
    name: string,
    choices: readonly (readonly [V, string])[],
    selected: V,
    set: (v: V) => void,
  ) {
    const row = div('mr-options')
    row.setAttribute('role', 'group')
    row.setAttribute('aria-label', name)
    for (const [id, word] of choices) {
      const btn = action(
        'mr-option',
        () => {
          for (const b of row.children) setSelected(b as HTMLElement, b === btn)
          set(id)
          changed()
        },
        word,
      )
      setSelected(btn, id === selected)
      row.append(btn)
    }
    return div('mr-field', label(name), row)
  }
  const difficulty = () =>
    options(
      'Difficulty',
      [
        ['easy', 'Easy'],
        ['normal', 'Normal'],
        ['hard', 'Hard'],
      ] as const,
      settings.difficulty,
      (v) => (settings.difficulty = v),
    )
  function overview(op: Operation) {
    const intro = div('mr-hero')
    const rail = div('mr-rail')
    rail.setAttribute('aria-label', 'Choose a chapter')
    const cards: HTMLButtonElement[] = []
    const active = index(op.city)
    const victory = operations.filter(done).length
    const meta = div('mr-overline', stripe(), 'Drone campaign')
    const h = el('h1', 'mr-display', 'Meridian')
    const flight = div(
      'mr-flight',
      span('mr-number', number(op.number)),
      span('mr-mission-name', op.name),
      span('mr-flight-rule'),
      span('mr-type', op.category),
    )
    const more = action('mr-secondary', () => moveChapter(op.city), icon('list-checks'), 'Mission select')
    intro.append(meta, h, flight, text(op.intro), div('mr-actions', launch('Launch mission'), more))
    const cardsFor = (city: CitySpec, i: number) => {
      const list = chapter(city),
        count = list.filter(done).length
      const ticks = div('mr-ticks', ...list.map((f) => span(done(f) ? 'filled' : '')))
      const card = action(
        'mr-chapter',
        () => moveChapter(city),
        heroArt(city.id),
        span('mr-place-number', number(i + 1)),
        div('mr-card-text', span('mr-place', city.name), ticks),
      )
      card.setAttribute('aria-label', city.name + ' · ' + count + ' of ' + list.length + ' missions complete')
      if (i === active) card.setAttribute('aria-current', 'true')
      card.onkeydown = (e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
        e.preventDefault()
        cards[i + (e.key === 'ArrowLeft' ? -1 : 1)]?.focus()
      }
      cards.push(card)
      rail.append(card)
    }
    cities.forEach(cardsFor)
    const scroll = (toRight: boolean) =>
      rail.scrollBy({
        left: rail.clientWidth * (toRight ? 0.91 : -0.91),
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
      })
    const prev = arrow(false, 'Previous chapters', () => scroll(false)),
      next = arrow(true, 'More chapters', () => scroll(true))
    const refresh = () => {
      prev.disabled = rail.scrollLeft < 3
      next.disabled = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 3
    }
    rail.onscroll = refresh
    rail.onwheel = (e) => {
      if (
        Math.abs(e.deltaY) > Math.abs(e.deltaX) &&
        e.deltaY &&
        (e.deltaY > 0 ? !next.disabled : !prev.disabled)
      ) {
        rail.scrollLeft += e.deltaY * (e.deltaMode === 1 ? 22 : 1)
        e.preventDefault()
      }
    }
    const progress = span('mr-counter', span('', number(victory)), ' / ' + operations.length + ' complete')
    const header = div(
      'mr-rail-header',
      el('h2', 'mr-label', 'Chapters'),
      span('mr-line'),
      progress,
      prev,
      next,
    )
    content.append(intro, div('mr-chapters', header, rail))
    requestAnimationFrame(() => {
      if (!rail.isConnected) return
      if (active > 0)
        rail.scrollLeft = Math.max(
          0,
          cards[active].offsetLeft - (rail.clientWidth - cards[active].clientWidth) / 2,
        )
      refresh()
    })
  }
  function detailView(op: Operation) {
    const city = op.city
    const seq = index(city)
    const picks = div('mr-picks')
    const panel = div('mr-dispatch')
    const image = heroArt(city.id)
    const info = div(
      'mr-chapter-data',
      label('Chapter ' + number(seq + 1) + '  /  ' + city.region),
      heading(city.name),
      text(city.terrain),
    )
    const toCity = (delta: number) => moveChapter(cities[(seq + delta + cities.length) % cities.length])
    const chapterHead = div(
      'mr-page-line',
      action('mr-back', back, chevron(false), 'All chapters'),
      span('mr-line'),
      arrow(false, 'Previous city', () => toCity(-1)),
      arrow(true, 'Next city', () => toCity(1)),
    )
    const rows = new Map<Operation, HTMLButtonElement>()
    const describe = (selected: Operation) => {
      for (const [flight, btn] of rows) setSelected(btn, flight === selected)
      const record = done(selected)
      const status = record
        ? 'Best ' + record.rating + '  /  ' + record.score.toLocaleString('en-US') + ' pts'
        : 'Mission ' + number(selected.number) + ' of ' + operations.length
      const startHint = brief(selected.beats[0])
      panel.replaceChildren(
        div('mr-brief-meta', stripe(), status),
        el('h2', 'mr-subhead', selected.name),
        text(selected.intro),
        div(
          'mr-statrow',
          span('', icon('drone'), 'Warden 3'),
          span('', cap(selected.weather)),
          span('', selected.beats.length + ' objectives'),
        ),
        div('mr-orders', label('First objective'), text(startHint)),
        difficulty(),
        launch('Launch mission'),
      )
    }
    for (const f of chapter(city)) {
      const btn = action(
        'mr-mission',
        () => {
          pick(f)
          describe(f)
        },
        span('mr-number', number(f.number)),
        div('mr-op-text', span('', f.name), span('mr-sm', f.category)),
        done(f) ? span('mr-rating', done(f).rating) : chevron(true),
      )
      rows.set(f, btn)
      picks.append(btn)
    }
    describe(op)
    content.append(
      div(
        'mr-page',
        chapterHead,
        div('mr-two', div('mr-choices', div('mr-panorama', image, info), picks), panel),
      ),
    )
  }
  /** False Passage: twelve linked missions on foot. */
  function ground() {
    const panel = div('mr-dispatch ds-brief')
    const list = div('ds-list gp-list')
    list.setAttribute('aria-label', 'False Passage missions')
    const rows = new Map<string, HTMLButtonElement>()
    const describe = (id: string) => {
      const raid = raidFor(id)
      const n = raids.indexOf(raid)
      if (settings.raid !== raid.id) delete settings.gear
      settings.raid = raid.id
      settings.gear ??= raid.gear
      for (const [key, row] of rows) setSelected(row, key === raid.id)
      const record = passage.data.best[raid.id]
      const image = el('img', 'mr-photo')
      image.alt = ''
      image.draggable = false
      const still = raidPicture(raid.id)
      if (still) image.src = still
      const words = text(arsenal[settings.gear].description)
      const stats = div(
        'mr-statrow',
        span('', 'Day ' + raid.day + '  ·  ' + raid.time),
        span('', cap(raid.weather)),
        span('', raid.orders.length + ' objectives'),
      )
      if (record)
        stats.append(span('ds-best', 'Best  ' + record.rating + '  ·  ' + record.score.toLocaleString('en-GB')))
      panel.replaceChildren(
        div(
          'mr-panorama ds-picture',
          image,
          div('mr-chapter-data', label(raid.place), el('h2', 'mr-subhead', raid.name)),
        ),
        div(
          'ds-body',
          stats,
          // What the last mission turned up explains why the team is here.
          ...(n ? [el('p', 'mr-text gp-link', raids[n - 1].link)] : []),
          text(raid.note),
          div('mr-orders', label('Orders'), ...raid.orders.map((o) => text(o.task + '.  ' + o.detail))),
          options(
            'Main weapon',
            (['carbine', 'compact'] as const).map((k) => [k, arsenal[k].name] as const),
            settings.gear as Exclude<Equipment, 'sidearm'>,
            (v) => {
              settings.gear = v
              words.textContent = arsenal[v].description
            },
          ),
          words,
          difficulty(),
          launch('Start mission'),
        ),
      )
    }
    raids.forEach((raid, i) => {
      if (i % 4 === 0) list.append(div('gp-act', label('Part ' + (actOf(i) + 1)), span('', chapters[actOf(i)])))
      const record = passage.data.best[raid.id]
      const row = action(
        'ds-row',
        () => {
          passage.select(raid.id)
          describe(raid.id)
        },
        span('mr-number', number(i + 1)),
        span('ds-name', raid.name),
        span('ds-city', raid.place),
        record ? span('mr-rating', record.rating) : chevron(true),
      )
      row.onkeydown = (e) => {
        if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
        e.preventDefault()
        const next = raids[(i + (e.key === 'ArrowDown' ? 1 : -1) + raids.length) % raids.length]
        rows.get(next.id)?.focus()
        rows.get(next.id)?.click()
      }
      rows.set(raid.id, row)
      list.append(row)
    })
    const count = raids.filter((r) => passage.data.best[r.id]).length
    const side = div(
      'mr-choices ds-choices gp-choices',
      div('ds-top', heading('False Passage'), span('mr-counter', count + ' / ' + raids.length + ' complete')),
      text(
        'You are Rook, first through the door. Mace covers you and Watch talks you in. A missing harbour shift leads to a train full of people nobody has reported gone.',
      ),
      list,
    )
    describe(raidFor(settings.raid ?? passage.data.focus).id)
    content.append(div('mr-page ds-page', div('mr-two ds-grid', side, panel)))
    const active = rows.get(settings.raid!)
    if (active && active.offsetTop + active.offsetHeight > list.clientHeight)
      list.scrollTop = active.offsetTop - list.clientHeight / 2
  }
  let shift: Shift = readShift(settings.dispatch) ?? {
    city: 'caldera',
    profile: 'escort',
    weather: 'dusk',
    route: 1,
  }
  function dispatch() {
    settings.dispatch ??= dispatchBook.data.focus
    const mode = readShift(settings.dispatch) ? 'build' : isDaily(settings.dispatch) ? 'day' : 'cases'
    if (mode === 'day') settings.dispatch = dailyId()
    const panel = div('mr-dispatch ds-brief')
    const pickers = div('ds-list')
    pickers.setAttribute('aria-label', 'Dispatch missions')
    const preview = div('mr-panorama ds-picture')
    const rows = new Map<string, HTMLButtonElement>()
    const nav = div('ds-tabs')
    const section = (word: string, id: string, choose: () => string) => {
      const btn = action(
        'mr-option',
        () => {
          settings.dispatch = choose()
          render()
          content
            .querySelector<HTMLButtonElement>('.ds-tabs [aria-pressed=true]')
            ?.focus({ preventScroll: true })
        },
        word,
      )
      setSelected(btn, mode === id)
      nav.append(btn)
    }
    section('Missions', 'cases', () => dispatchBook.data.focus)
    section('Daily flight', 'day', () => dailyId())
    section('Build a flight', 'build', () => shiftId(shift))
    const count = dispatches.filter((op) => dispatchBook.data.best[op.id]).length
    const side = div(
      'mr-choices ds-choices',
      div('ds-top', heading('Dispatch'), span('mr-counter', count + ' / ' + dispatches.length + ' complete')),
      nav,
    )
    function describe(id: string) {
      const op = dispatchFor(id)
      const record = dispatchBook.data.best[id]
      settings.dispatch = id
      for (const [key, row] of rows) setSelected(row, key === id)
      const place = op.city.name + '   /   ' + cap(op.weather)
      preview.replaceChildren(
        heroArt(op.city.id),
        div('mr-chapter-data', label(place), el('h2', 'mr-subhead', op.name)),
      )
      const stats = div(
        'mr-statrow',
        span('', icon('radio'), op.category),
        span('', op.beats.length + ' objectives'),
      )
      if (record)
        stats.append(span('ds-best', 'Best  ' + record.rating + '  ·  ' + record.score.toLocaleString('en-GB')))
      const body = div(
        'ds-body',
        stats,
        text(op.intro),
        div('mr-orders', label('First objective'), text(brief(op.beats[0]))),
        difficulty(),
        launch(mode === 'day' ? 'Fly today’s route' : mode === 'build' ? 'Launch flight' : 'Launch dispatch'),
      )
      panel.replaceChildren(preview, body)
    }
    if (mode === 'cases') {
      for (const op of dispatches) {
        const n = dispatchBook.data.best[op.id]
        const button = action(
          'ds-row',
          () => {
            dispatchBook.select(op.id)
            describe(op.id)
          },
          span('mr-number', number(op.number)),
          span('ds-name', op.name),
          span('ds-city', op.city.name),
          n ? span('mr-rating', n.rating) : chevron(true),
        )
        button.onkeydown = (e) => {
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
          e.preventDefault()
          const step = e.key === 'ArrowDown' ? 1 : -1
          const next = dispatches[(op.number - 1 + step + dispatches.length) % dispatches.length]
          rows.get(next.id)?.focus()
          rows.get(next.id)?.click()
        }
        rows.set(op.id, button)
        pickers.append(button)
      }
      side.append(pickers)
    } else if (mode === 'day') {
      const op = dispatchFor(settings.dispatch)
      const card = div(
        'ds-day',
        div(
          'mr-overline',
          stripe(),
          new Date().toLocaleDateString('en-GB', { weekday: 'long', month: 'long', day: 'numeric' }),
        ),
        el('h2', 'mr-subhead', op.city.name),
        text(
          'One route for everyone today. Try it again to improve your score. The route changes at local midnight.',
        ),
      )
      const steps = el('ol', 'ds-stops')
      op.beats.forEach((b, i) => steps.append(el('li', '', span('mr-number', number(i + 1)), beatName(b))))
      card.append(
        steps,
        action(
          'mr-secondary',
          () => {
            shift = dailyShift(op.id)
            settings.dispatch = shiftId(shift)
            render()
          },
          'Customise this flight',
          chevron(true),
        ),
      )
      side.append(card)
    } else {
      const update = () => describe(shiftId(shift))
      const route = el('input', 'mr-select ds-route')
      route.type = 'number'
      route.min = '1'
      route.max = '9999'
      route.step = '1'
      route.value = String(shift.route)
      route.setAttribute('aria-label', 'Route number')
      route.oninput = () => {
        if (route.valueAsNumber >= 1 && route.valueAsNumber <= 9999 && Number.isInteger(route.valueAsNumber)) {
          shift.route = route.valueAsNumber
          update()
        }
      }
      route.onchange = () => (route.value = String(shift.route))
      const roll = action(
        'mr-secondary',
        () => {
          shift.route = 1 + Math.floor(Math.random() * 9999)
          route.value = String(shift.route)
          update()
        },
        icon('rotate-ccw'),
        'Random route',
      )
      side.append(
        div(
          'ds-builder',
          select('Assignment', Object.entries(profiles) as [Shift['profile'], string][], shift.profile, (v) => {
            shift.profile = v
            update()
          }),
          select(
            'City',
            cities.map((c) => [c.id, c.name] as const),
            shift.city,
            (v) => {
              shift.city = v
              update()
            },
          ),
          options(
            'Conditions',
            conditions.map((w) => [w, cap(w)] as const),
            shift.weather,
            (v) => {
              shift.weather = v
              update()
            },
          ),
          div('mr-field', label('Route number'), div('ds-roll', route, roll)),
          text('Use the same assignment, city, conditions and number to fly this route again.'),
        ),
      )
    }
    describe(settings.dispatch)
    content.append(div('mr-page ds-page', div('mr-two ds-grid', side, panel)))
    if (mode === 'cases') {
      const active = rows.get(settings.dispatch)
      if (active && active.offsetTop + active.offsetHeight > pickers.clientHeight)
        pickers.scrollTop = active.offsetTop - pickers.clientHeight + active.offsetHeight
    }
  }
  function original() {
    const picks = div('mr-picks')
    const panel = div('mr-dispatch')
    const rows = new Map<StoryId, HTMLButtonElement>()
    const describe = (id: StoryId) => {
      for (const [key, btn] of rows) setSelected(btn, id === key)
      const story = stories[id]
      panel.replaceChildren(
        div('mr-brief-meta', stripe(), story.place),
        el('h2', 'mr-subhead', story.name.replace('Operation ', '')),
        text(story.situation.join(' ')),
        div('mr-orders', label('Flight plan'), ...story.flights.map((f) => text(f.name + ' · ' + f.text))),
        el('ul', 'mr-rules', ...story.rules.map((rule) => el('li', '', rule))),
        difficulty(),
        launch('Start mission'),
      )
    }
    order.forEach((id, i) => {
      const story = stories[id]
      const btn = action(
        'mr-mission',
        () => {
          settings.story = id
          describe(id)
        },
        span('mr-number', number(i + 1)),
        div('mr-op-text', span('', story.name.replace('Operation ', '')), span('mr-sm', story.tagline)),
        grades[id] ? span('mr-rating', grades[id]!) : chevron(true),
      )
      rows.set(id, btn)
      picks.append(btn)
    })
    describe(settings.story)
    content.append(
      div(
        'mr-page',
        div(
          'mr-two',
          div(
            'mr-choices',
            div('mr-overline', stripe(), 'Asteria'),
            heading('Original missions'),
            text(
              'In every jet mission, your pilot flies. You work the sensors, weapons and countermeasures from the back seat.',
            ),
            picks,
          ),
          panel,
        ),
      ),
    )
  }
  let albumOpen = false
  let releaseAlbum: (() => void) | undefined
  function gallery() {
    const page = div('mr-page fp-album')
    const close = () => {
      albumOpen = false
      render()
      content.querySelector<HTMLButtonElement>('.fp-menu button')?.focus()
    }
    const back = action('mr-secondary', close, chevron(false), 'Free play')
    const stats = div('fp-roll')
    const preview = div('fp-preview', div('fp-empty', 'Opening album…'))
    const details = div('fp-tools')
    const strip = div('fp-previews')
    const feedback = span('fp-alert')
    feedback.setAttribute('role', 'status')
    const title = div('fp-track', div('fp-roll', back, heading('Flight album')), stats)
    page.append(title, preview, details, strip, feedback)
    content.append(page)
    back.focus({ preventScroll: true })
    const urls: string[] = []
    let full = '',
      selected = 0,
      active = true
    releaseAlbum = () => {
      active = false
      for (const url of urls) URL.revokeObjectURL(url)
      if (full) URL.revokeObjectURL(full)
    }
    void roll().then((photos) => {
      if (!active) return
      const taken = new Set(photos.filter((f) => f.landmark).map((f) => f.city))
      const bars = div('fp-badges')
      for (const city of cities) {
        const tick = el('i', taken.has(city.id) ? 'taken' : '')
        tick.title = city.landmark
        bars.append(tick)
      }
      stats.append(
        label(photos.length + ' / ' + rollSize + ' shots'),
        bars,
        label(taken.size + ' / 10 landmarks'),
      )
      if (!photos.length) {
        details.hidden = strip.hidden = true
        preview.replaceChildren(
          heroArt('warden'),
          div(
            'fp-empty',
            'Fly a drone over a Meridian city. Press O for photo mode, then Enter to save your first shot. Each of the ten cities has a landmark to collect.',
          ),
        )
        return
      }
      const thumbs = photos.map((photo, i) => {
        const thumb = el('img', '')
        thumb.src = dataUrl(photo.thumb)
        urls.push(thumb.src)
        thumb.alt = ''
        const pick = action('fp-pic', () => display(i), thumb)
        pick.setAttribute('aria-label', 'View ' + photo.name + '  ·  Photo ' + (i + 1))
        strip.append(pick)
        return pick
      })
      function display(index: number) {
        selected = (index + photos.length) % photos.length
        const photo = photos[selected]
        thumbs.forEach((btn, i) => setSelected(btn, selected === i))
        thumbs[selected].scrollIntoView({ block: 'nearest', inline: 'nearest' })
        if (full) URL.revokeObjectURL(full)
        const image = el('img', 'fp-image')
        image.src = full = dataUrl(photo.jpg)
        image.alt = photo.name + ' in ' + photo.weather
        preview.replaceChildren(image)
        const city = cities.find((c) => c.id === photo.city)!
        const saved = temporary(photo.id)
        feedback.textContent = saved ? 'Session copy  ·  Export before you quit.' : ''
        const info = div(
          'fp-info',
          el('h2', 'mr-subhead', photo.name),
          label(
            [
              city.name,
              photo.weather,
              photo.sensor,
              photo.width + ' × ' + photo.height,
              new Date(photo.id).toLocaleDateString(),
            ].join('  /  '),
          ),
        )
        const actions = div('fp-controls')
        const remove = action(
          'mr-secondary',
          () => {
            const confirm = action(
              'mr-secondary',
              () => {
                confirm.disabled = true
                void discard(photo.id)
                  .then(() => {
                    if (active) render()
                  })
                  .catch(() => {
                    feedback.textContent = 'Could not remove this photo.'
                    confirm.disabled = false
                  })
              },
              'Remove photo',
            )
            const cancel = action(
              'mr-secondary',
              () => {
                restore()
                remove.focus()
              },
              'Cancel',
            )
            actions.replaceChildren(cancel, confirm)
            cancel.focus()
          },
          'Remove',
        )
        const save = action(
          'mr-secondary fp-save',
          () => {
            save.disabled = true
            void exportFrame(photo)
              .then((ok) => {
                if (active && selected === index)
                  feedback.textContent = ok ? 'Photo exported.' : 'Export cancelled.'
              })
              .catch(() => {
                if (active) feedback.textContent = 'Could not export. Try again.'
              })
              .finally(() => {
                save.disabled = false
              })
          },
          'Export JPEG',
        )
        const visit = action(
          'mr-secondary',
          () => {
            const { jpg, thumb, ...frame } = photo
            delete settings.kite
            Object.assign(settings, {
              craft: 'drone',
              city: photo.city,
              weather: photo.weather,
              revisit: frame,
            })
            albumOpen = false
            render()
            start.click()
          },
          'Fly here',
          chevron(true),
        )
        const restore = () => actions.replaceChildren(remove, save, visit)
        restore()
        details.replaceChildren(info, actions)
      }
      page.onkeydown = (e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
        e.preventDefault()
        display(selected + (e.key === 'ArrowLeft' ? -1 : 1))
        thumbs[selected].focus({ preventScroll: true })
      }
      display(0)
    })
  }
  function free() {
    settings.city ??= 'caldera'
    const preview = div('mr-preview')
    const album = action(
      'mr-secondary',
      () => {
        albumOpen = true
        render()
      },
      'Flight album',
    )
    void countFrames().then((n) => {
      if (n && album.isConnected) album.textContent = 'Flight album  ·  ' + n
    })
    const tip = div('fp-tip')
    const place = div('mr-field')
    let flight = settings.kite ?? 'trial'
    const choice = options(
      'Flight',
      [
        ['trial', 'Flight trials'],
        ['roam', 'Open flight'],
      ] as const,
      flight,
      (v) => {
        settings.kite = flight = v
        refresh()
      },
    )
    const launchFree = launch('Start free play')
    function refresh() {
      const jet = settings.craft === 'jet'
      const city = cities.find((c) => c.id === settings.city)
      const trial = !jet && city && settings.kite === 'trial' ? trials[city.id] : undefined
      const record = trial && city ? bestOf(city.id) : undefined
      tip.hidden = jet || !city
      choice.hidden = !settings.kite
      launchFree.lastChild!.textContent = trial
        ? 'Stage time trial'
        : settings.kite
          ? 'Fly Kite 6'
          : 'Start free play'
      if (trial && city)
        tip.replaceChildren(
          el('kbd', '', 'Gold'),
          clockTime(trial.gold),
          el('kbd', '', 'Best'),
          record ? clockTime(record.time) + '  /  ' + medal(city.id, record.time) : 'No time yet',
        )
      else if (settings.kite)
        tip.replaceChildren(
          el('kbd', '', 'W A S D'),
          'Fly',
          el('kbd', '', 'C'),
          'Camera',
          el('kbd', '', 'Enter'),
          'Time trial',
          el('kbd', '', 'Y'),
          'Patrol',
        )
      else
        tip.replaceChildren(
          el('kbd', '', 'I'),
          'Take a call',
          el('kbd', '', 'Y'),
          'Pilot',
          el('kbd', '', 'N'),
          'Weather',
          el('kbd', '', 'O'),
          'Photo mode',
        )
      const name = trial ? trial.name : jet ? maps[settings.map] : (city?.name ?? 'Port Amara')
      const line =
        trial && city
          ? city.name + '  /  ' + (trial.marks.length - 1) + ' gates'
          : jet
            ? 'Tern 21  /  Manual flight'
            : city
              ? city.region + '  /  ' + (city.extent / 1000).toFixed(1) + ' km across'
              : 'Warden 3  /  Original city'
      preview.replaceChildren(
        heroArt(!jet && city ? city.id : 'warden'),
        div(
          'mr-chapter-data',
          label(line),
          el('h2', 'mr-subhead', name),
          text(
            trial
              ? trial.briefing
              : settings.kite
                ? 'Pilot the six-rotor rescue drone. Fly through the city in chase or first-person view.'
                : !jet && city
                  ? city.terrain
                  : jet
                    ? 'Take the controls of the jet in free flight.'
                    : 'Explore the original port and its old town.',
          ),
        ),
      )
      place.replaceChildren(
        jet
          ? select('Flight area', Object.entries(maps) as [Settings['map'], string][], settings.map, (v) => {
              settings.map = v
              refresh()
              changed()
            })
          : select(
              'City',
              [
                ...cities.map((c) => [c.id, c.name] as const),
                ...(settings.kite ? [] : [['amara', 'Port Amara'] as const]),
              ],
              settings.city ?? 'caldera',
              (v) => {
                settings.city = v
                refresh()
                changed()
              },
            ),
      )
    }
    const craft = options(
      'Aircraft',
      [
        ['drone', 'Warden 3 · Drone'],
        ['kite', 'Kite 6 · Lifter'],
        ['jet', 'Tern 21 · Jet'],
      ] as const,
      settings.kite ? 'kite' : settings.craft,
      (v) => {
        if (v === 'kite') {
          settings.craft = 'drone'
          settings.kite = flight
          if (settings.city === 'amara') settings.city = 'caldera'
        } else {
          delete settings.kite
          settings.craft = v
        }
        refresh()
      },
    )
    const weather = options(
      'Conditions',
      [
        ['day', 'Day'],
        ['dusk', 'Dusk'],
        ['night', 'Night'],
        ['storm', 'Storm'],
      ] as const,
      settings.weather,
      (v) => (settings.weather = v),
    )
    refresh()
    content.append(
      div(
        'mr-page',
        div(
          'mr-two',
          div('mr-choices', div('fp-menu', heading('Free play'), album), preview, tip),
          div('mr-dispatch kt-options', craft, choice, place, weather, launchFree),
        ),
      ),
    )
  }
  function settingsView() {
    const graphics = options(
      'Graphics quality',
      [
        ['low', 'Low'],
        ['medium', 'Medium'],
        ['high', 'High'],
      ] as const,
      settings.quality,
      (v) => (settings.quality = v),
    )
    content.append(
      div(
        'mr-page',
        heading('Settings'),
        div(
          'mr-two',
          div(
            'mr-dispatch',
            difficulty(),
            text(
              'Hard adds incoming drones and shortens the rescue window. Easy gives you more time to scan and defend.',
            ),
            graphics,
            text('Higher quality increases resolution and shadow detail.'),
          ),
          div(
            'mr-dispatch',
            label('Sound'),
            mixer,
            text('Difficulty, graphics and audio levels are saved on this device.'),
            action('mr-secondary', () => show(settings.mode), chevron(false), 'Back to flight menu'),
          ),
        ),
      ),
    )
  }
  function render() {
    releaseAlbum?.()
    releaseAlbum = undefined
    if (view !== 'free') albumOpen = false
    title.dataset.page = detail ? 'chapter' : view
    for (const [v, btn] of tabs) {
      if (v === view) btn.setAttribute('aria-current', 'page')
      else btn.removeAttribute('aria-current')
    }
    content.replaceChildren()
    content.scrollTop = 0
    if (view === 'campaign') {
      const op = operationFor(settings.operation)
      if (detail) detailView(op)
      else overview(op)
    } else if (view === 'dispatch') dispatch()
    else if (view === 'ground') ground()
    else if (view === 'free') albumOpen ? gallery() : free()
    else if (view === 'mission') original()
    else if (view === 'controls') content.append(div('mr-page', heading('Controls'), controls))
    else settingsView()
  }
  title.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && (view !== 'campaign' || detail)) {
      if (albumOpen) {
        albumOpen = false
        render()
        content.querySelector<HTMLButtonElement>('.fp-menu button')?.focus()
        e.preventDefault()
        return
      }
      if (detail) back()
      else show(view === 'controls' || view === 'settings' ? settings.mode : 'campaign')
      tabs.get(view)?.focus()
      e.preventDefault()
    }
  })
  return {
    title,
    dispose() {
      releaseAlbum?.()
    },
    best(list: typeof grades) {
      grades = list
    },
    refresh() {
      settings.operation = campaignBook.data.focus
      if (settings.raid !== passage.data.focus) delete settings.gear
      settings.raid = passage.data.focus
      if (!settings.dispatch || settings.dispatch.startsWith('dispatch-'))
        settings.dispatch = dispatchBook.data.focus
      view = settings.mode
      detail = false
      render()
    },
  }
}
