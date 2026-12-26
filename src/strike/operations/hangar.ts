/** Strike's main menu. Chapter art comes from the same cities the flight will load. */
import './hangar.css'
import type { Settings } from '../hud'
import { logo, icon } from '../icons'
import { cities, type CitySpec } from '../metro/atlas'
import { order, stories, type StoryId } from '../stories'
import { operations, operationFor, type Operation } from './briefs'
import { campaignBook } from './logbook'
import { brief } from './rules'

const images = import.meta.glob<string>('../assets/meridian/*.webp', { eager: true, import: 'default' })
const art = (id: string) => images['../assets/meridian/' + id + '.webp']
export const cityPicture = (id?: string) => (id ? art(id) : undefined)
const views = {
  campaign: 'Campaign',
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
    if (tab === 'campaign' || tab === 'mission' || tab === 'free') settings.mode = tab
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
  function free() {
    settings.city ??= 'caldera'
    const preview = div('mr-preview')
    const place = div('mr-field')
    function refresh() {
      const jet = settings.craft === 'jet'
      const city = cities.find((c) => c.id === settings.city)
      const name = jet ? maps[settings.map] : (city?.name ?? 'Port Amara')
      const line = jet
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
            !jet && city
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
              [...cities.map((c) => [c.id, c.name] as const), ['amara', 'Port Amara'] as const],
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
        ['jet', 'Tern 21 · Jet'],
      ] as const,
      settings.craft,
      (v) => {
        settings.craft = v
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
          div('mr-choices', heading('Free play'), preview),
          div('mr-dispatch', craft, place, weather, launch('Start free play')),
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
    } else if (view === 'free') free()
    else if (view === 'mission') original()
    else if (view === 'controls') content.append(div('mr-page', heading('Controls'), controls))
    else settingsView()
  }
  title.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && (view !== 'campaign' || detail)) {
      if (detail) back()
      else show(view === 'controls' || view === 'settings' ? settings.mode : 'campaign')
      tabs.get(view)?.focus()
      e.preventDefault()
    }
  })
  return {
    title,
    best(list: typeof grades) {
      grades = list
    },
    refresh() {
      settings.operation = campaignBook.data.focus
      view = settings.mode
      detail = false
      render()
    },
  }
}
