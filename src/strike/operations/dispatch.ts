/** Dispatch runs beside Meridian. Every case, daily shift and shareable flight is playable offline. */
import { cities, type CityId } from '../metro/atlas.ts'
import type { Sensor } from '../post'
import { random } from '../util.ts'
import type { Weather } from '../weather'
import { hasHarbour } from './lifeline.ts'
import { cityFor, operationFor, type Beat, type Fleet, type Operation } from './briefs.ts'

const locate = (at: number, label: string, sensor: Sensor = 'infrared'): Beat => ({
  kind: 'locate',
  at,
  label,
  sensor,
})
const lamp = (at: number, label: string, pattern: string): Beat => ({ kind: 'signal', at, label, pattern })
const rescueAtSea = (at: number, label: string, count: number, wind: number): Beat => ({
  kind: 'lifeline',
  at,
  label,
  count,
  wind,
})
const lower = (at: number, label: string, wind: number): Beat => ({ kind: 'winch', at, label, wind })
const send = (to: number, raiders: number): Beat => ({ kind: 'drive', to, raiders })
const follow = (to: number, sensor: Sensor, raiders: number): Beat => ({ kind: 'watch', to, sensor, raiders })
const cover = (seconds: number, raiders: number, silent = false): Beat => ({
  kind: 'defend',
  seconds,
  raiders,
  silent,
})
const link = (at: number | 'landmark', label: string, pulses = 3): Beat => ({ kind: 'link', at, label, pulses })
const lift = (at: number, label: string, raiders: number): Beat => ({ kind: 'airlift', at, label, raiders })
const drop = (at: number, label: string, wind: number): Beat => ({ kind: 'drop', at, label, wind })
const power: Beat = { kind: 'choice' }
const cases: Operation[] = []
function call(
  city: CityId,
  name: string,
  category: string,
  weather: Weather,
  fleet: Fleet,
  count: number,
  metres: number,
  intro: string,
  before: Beat[],
  turn: string,
  after: Beat[],
  ending: string,
) {
  const number = cases.length + 1
  const place = cityFor(city)
  cases.push({
    id: 'dispatch-' + city,
    number,
    name,
    category,
    city: place,
    weather,
    fleet,
    count,
    metres,
    speed: fleet === 'courier' ? 16 : fleet === 'repair' ? 13 : 14,
    seed: place.seed * 17 + number * 79,
    intro,
    turn,
    ending,
    beats: [...before, ...after],
    interlude: before.length,
  })
}

call(
  'caldera',
  'Borrowed Light',
  'Rooftop rescue',
  'dusk',
  'none',
  0,
  1100,
  'The tide has cut off a block of flats. A nurse is flashing her bicycle lamp from the roof. Two short flashes, then one long.',
  [lamp(0.45, 'The nurse’s lamp', '..-')],
  'She has six patients. Lower the medical pack onto the yellow circle. Two of the boat crew are in the water. Take the lifter out to them.',
  [lower(0.45, 'Medical pack', 1.2), rescueAtSea(0.75, 'Boat crew', 2, 2.2)],
  'Both swimmers have a float. Six people are wrapped in foil blankets. The rescue boat can see the nurse’s bicycle light from the bay.',
)

call(
  'narrows',
  'Open Channel',
  'Signal search',
  'storm',
  'none',
  0,
  1450,
  'A launch went under at the north quay. Her crew made it ashore with one working radio. Follow the bearing and find a warm roof.',
  [locate(0.8, 'Harbour crew'), lower(0.8, 'Dry suits', 2.6)],
  'There was a second call under the first. Find the weaker signal and send a flare kit. Three deckhands are still adrift in the fjord.',
  [locate(0.13, 'Second radio', 'night'), drop(0.13, 'Flare kit', 2.2), rescueAtSea(0.16, 'Deckhands', 3, 4.6)],
  'Two red flares rise out of the rain. The harbourmaster counts eleven people aboard the rescue boat. That is everyone.',
)

call(
  'saffron',
  'Glass Highway',
  'Medical escort',
  'day',
  'aid',
  4,
  1720,
  'The clinic is nearly out of power. Get the battery trucks through the old quarter while the solar array comes back online.',
  [send(0.41, 3), lamp(0.49, 'Clinic roof', '-..')],
  'The freight lift is stuck. Lower a starter cell so the clinic can bring the new batteries upstairs.',
  [lower(0.49, 'Starter cell', 3.1), send(1, 5), link(0.49, 'Clinic power', 2)],
  'The ward comes off emergency power just as the last battery clears the lift. The clinic is taking patients again.',
)

call(
  'lumen',
  'Black Glass',
  'Blackout patrol',
  'night',
  'repair',
  3,
  1780,
  'A fire at the substation has taken out the tower lights. Find the emergency transmitter before the repair crews drive into the dark.',
  [locate(0.32, 'Emergency transmitter', 'night'), follow(0.52, 'night', 3)],
  'The crew is inside the switch room. Keep the air clear without firing near the coolant tanks.',
  [cover(29, 5, true), lamp(0.89, 'East tower', '.-.'), send(1, 4), link('landmark', 'Tower lights')],
  'The first lights to come on are the red ones at the tops of the towers. Then the entire waterfront follows.',
)

call(
  'delta',
  'High Water',
  'Flood relief',
  'storm',
  'evac',
  5,
  2030,
  'The west bank siren has gone silent. Find the family signalling from the flats and send them a rescue line.',
  [lamp(0.19, 'West bank flats', '--.'), lower(0.19, 'Throw line', 4.3), send(0.48, 3)],
  'The road behind the buses is underwater. Find a working flood gauge ahead and take the column through.',
  [locate(0.78, 'Flood gauge', 'colour'), follow(1, 'infrared', 4)],
  'The last bus reaches the school gates. From here you can see volunteers carrying dry shoes into the hall.',
)

call(
  'vesta',
  'Thin Air',
  'Mountain relay',
  'day',
  'none',
  0,
  2130,
  'Crown Station has lost two repeaters. A crew on a maintenance roof still has a handheld set. Find them and restore the first link.',
  [locate(0.1, 'Handheld set'), link(0.1, 'Valley repeater', 3), lift(0.8, 'Portable relay', 4)],
  'The valley can hear us now. The upper station is flashing a different code. Put a power cable on the right roof.',
  [lamp(0.8, 'Upper station', '.-..'), lower(0.8, 'Power cable', 4.9), link(0.8, 'Summit relay', 4)],
  'A child on the valley frequency asks if the train is running. For the first time all morning, the station can answer.',
)

call(
  'ferrum',
  'Closed Circuit',
  'Industrial escort',
  'dusk',
  'repair',
  4,
  2230,
  'Four maintenance trucks are carrying coolant through the freight district. The plant needs them at the gate before the pressure rises.',
  [power, send(0.33, 4), cover(24, 4, true)],
  'The plant operator is signalling from the turbine hall. Lower a valve key, then keep the convoy in sight through the yard.',
  [lamp(0.48, 'Turbine hall', '..--'), lower(0.48, 'Valve key', 3.8), follow(0.79, 'infrared', 4), send(1, 5)],
  'The boiler room has stopped shaking. A line of steam drifts out over the estuary as the night shift clocks in.',
)

call(
  'selene',
  'House Lights',
  'Island rescue',
  'night',
  'none',
  0,
  2120,
  'A theatre company is stranded on two roofs after the footbridge failed. The stage crew still have a cue light. Find it.',
  [
    lamp(0.86, 'Stage crew', '-.-'),
    lower(0.86, 'Radio handset', 3.2),
    locate(0.18, 'Costume workshop', 'night'),
  ],
  'The costume crew are accounted for. A medic needs a flight case across the channel. Guard it all the way in.',
  [lift(0.18, 'Medical case', 6), lamp(0.54, 'Rescue pier', '.---'), drop(0.54, 'Guide lights', 3.6)],
  'The first ferry pulls away. Someone starts a slow round of applause and the whole boat joins in.',
)

call(
  'cedar',
  'Last Mile',
  'Courier run',
  'dusk',
  'courier',
  3,
  2410,
  'The gorge is filling with smoke. A courier column is carrying the only paper copy of the evacuation register. Keep the lead in view.',
  [follow(0.34, 'colour', 4), locate(0.48, 'Ranger post'), drop(0.48, 'Breathing masks', 3.8)],
  'The rangers found another shelter. Lower a radio to the roof and hold the road while they call in the names.',
  [lower(0.48, 'Shelter radio', 4.8), cover(33, 6), send(1, 6), link('landmark', 'Evacuation register', 4)],
  'Every name has a tick against it. The ranger folds the register into his coat and steps onto the bus.',
)

call(
  'axis',
  'All Stations',
  'Joint response',
  'storm',
  'evac',
  5,
  2550,
  'The river has breached the lower embankment. Put a radio at the command post and get the buses away from the water.',
  [locate(0.16, 'Command post', 'night'), lower(0.16, 'Field radio', 4.5), power, send(0.38, 5)],
  'A school on the far bank is signalling. Deliver an emergency pump, then bring the column and the last airlift home.',
  [
    lamp(0.56, 'School roof', '--.-'),
    lower(0.56, 'Emergency pump', 5.6),
    lift(0.76, 'Rescue harnesses', 6),
    follow(0.81, 'infrared', 4),
    send(1, 6),
    cover(28, 5, true),
    link('landmark', 'All stations', 4),
  ],
  'The last bus is through. Ten city dispatchers sign off in turn. For a few seconds there is only rain on the radio.',
)

export const dispatches: readonly Operation[] = cases
export type Profile = 'rescue' | 'escort' | 'mixed' | 'blackout'
export const profiles: Record<Profile, string> = {
  rescue: 'Search & rescue',
  escort: 'Convoy escort',
  mixed: 'Joint response',
  blackout: 'Silent watch',
}
export type Shift = { city: CityId; weather: Weather; profile: Profile; route: number }
export const conditions: Weather[] = ['day', 'dusk', 'night', 'storm']
export const shiftId = (s: Shift) =>
  ['shift', s.city, s.weather, s.profile, Math.max(1, Math.min(9999, Math.round(s.route)))].join('-')
export function readShift(id?: string): Shift | undefined {
  if (typeof id !== 'string') return
  const [tag, place, weather, profile, n, ...extra] = id.split('-')
  if (
    tag !== 'shift' ||
    extra.length ||
    !/^[1-9]\d{0,3}$/.test(n) ||
    !cities.some((c) => c.id === place) ||
    !conditions.includes(weather as Weather) ||
    !Object.hasOwn(profiles, profile)
  )
    return
  return { city: place as CityId, weather: weather as Weather, profile: profile as Profile, route: +n }
}
/** Freeze the date in the ticket so retrying at midnight never changes the flight. */
export function dailyId(date = new Date()) {
  return (
    'day-' +
    date.getFullYear() +
    String(date.getMonth() + 1).padStart(2, '0') +
    String(date.getDate()).padStart(2, '0')
  )
}
export function isDaily(id: string) {
  if (!/^day-\d{8}$/.test(id)) return false
  // Reject impossible dates, including days rolled over by the Date constructor.
  const year = Number(id.slice(4, 8)),
    month = Number(id.slice(8, 10)),
    day = Number(id.slice(10))
  return year >= 1000 && dailyId(new Date(year, month - 1, day, 12)) === id
}
const patterns = ['..-', '.-.', '-..', '--.', '-.-', '.--', '...-', '..-.', '.-..', '-...', '--.-', '.-.-']
export function signalFor(seed: number) {
  return patterns[Math.abs(Math.floor(seed)) % patterns.length]
}
export function dailyShift(day: string): Shift {
  const seed = Number(day.slice(4))
  const rnd = random(seed * 97 + 3221)
  return {
    city: cities[Math.floor(rnd() * cities.length)].id,
    weather: conditions[Math.floor(rnd() * 4)],
    profile: (['mixed', 'rescue', 'escort', 'blackout'] as const)[Math.floor(rnd() * 4)],
    route: 1 + Math.floor(rnd() * 9999),
  }
}
function generated(id: string, shift: Shift): Operation {
  const city = cityFor(shift.city)
  const { profile, route, weather } = shift
  const seed = city.seed * 29 + route * 157 + conditions.indexOf(weather) * 43
  const rnd = random(seed)
  const wind = +(1.4 + 3.8 * rnd()).toFixed(1)
  const code = signalFor(seed)
  const first = 0.19 + rnd() * 0.2,
    second = 0.66 + rnd() * 0.25
  const lens = weather === 'night' ? 'night' : weather === 'storm' ? 'infrared' : 'colour'
  const rescue = profile === 'rescue'
  const offshore = rescue && hasHarbour(city.id) && route % 2 === 0
  const group = (['aid', 'repair', 'evac', 'courier'] as const)[Math.floor(rnd() * 4)]
  const count = rescue ? 0 : 3 + Math.floor(rnd() * 3)
  const extra = Math.floor(rnd() * 3)
  const pair: Record<Profile, [Beat[], Beat[], string, string, string]> = {
    rescue: [
      [locate(first, 'Stranded crew', lens), lower(first, 'Emergency radio', wind)],
      [
        lamp(second, 'Second team', code),
        rnd() > 0.5 ? lower(second, 'Survival kit', wind + 0.4) : drop(second, 'Survival kit', wind),
        ...(offshore ? [rescueAtSea(second, 'Offshore crew', 2 + (route % 3), wind)] : []),
      ],
      'Two teams are waiting for help. Locate the first crew by radio and lower supplies to their roof.',
      'The other team can see you. Look for their light and send down a survival kit.' +
        (offshore ? ' Then get floats to the swimmers offshore.' : ''),
      'Both crews are safe. Their radios are back on the local rescue channel.',
    ],
    escort: [
      [send(first, 3 + extra), power, send(second, 4 + extra)],
      [cover(24 + extra * 3, 4 + extra), send(1, 5 + extra)],
      'Bring the convoy across town. Watch the air and decide how to use the spare power at the first stop.',
      'The column is waiting for the gate to open. Keep the vehicles intact for the last leg.',
      'The last vehicle is through the gate and the entire yard is clear.',
    ],
    mixed: [
      [send(first, 3 + extra), locate(second, 'Emergency crew'), lower(second, 'Trauma kit', wind)],
      [lift(first, 'Backup radio', 3 + extra), follow(1, lens, 3 + extra)],
      'Escort a response team, then find a second crew and get a trauma kit onto their roof.',
      'The road crew needs a new radio. Cover the delivery and stay with the vehicles.',
      'The response team is back on the radio. The night dispatcher has taken over.',
    ],
    blackout: [
      [follow(first, lens, 2 + extra), cover(26, 4 + extra, true)],
      [
        lamp(second, 'Relay cabin', code),
        link(second, 'Local channel', 3 + extra),
        send(1, 4 + extra),
        cover(21, 4, true),
      ],
      'Track the column through a communications blackout. Use the jammer during both stops.',
      'Search for the relay light, restore the channel and protect the convoy to the end.',
      'A clean signal is coming through. The drivers can hear one another again.',
    ],
  }
  const [a, b, intro, turn, ending] = pair[profile]
  return {
    id,
    number: (route % 30) + 1,
    name: isDaily(id) ? 'Daily flight' : 'Flight ' + String(route).padStart(4, '0'),
    city,
    weather,
    category: profiles[profile],
    seed,
    fleet: rescue ? 'none' : group,
    count,
    metres: 1500 + Math.round(rnd() * 8) * 100,
    speed: 14,
    beats: [...a, ...b],
    interlude: a.length,
    intro,
    turn,
    ending,
  }
}
export function dispatchFor(id?: string) {
  if (id && isDaily(id)) return generated(id, dailyShift(id))
  const shift = readShift(id)
  return shift && id ? generated(id, shift) : (dispatches.find((o) => o.id === id) ?? dispatches[0])
}
export function ticketFor(s: { mode: string; operation?: string; dispatch?: string }) {
  return s.mode === 'dispatch'
    ? dispatchFor(s.dispatch)
    : s.mode === 'campaign'
      ? operationFor(s.operation)
      : null
}

export type Incident = { name: string; beats: Beat[]; end: string }
/** Short, optional calls. A new one is never forced on a pilot exploring in Free Play. */
export function incidentFor(seed: number, n: number, city?: CityId): Incident {
  const rnd = random(seed * 37 + n * 631),
    at = 0.08 + 0.84 * rnd()
  const wind = +(1.5 + rnd() * 3).toFixed(1)
  if (city && hasHarbour(city)) {
    const ticket = n % 7
    if (ticket === 1)
      return {
        name: 'Man overboard',
        beats: [rescueAtSea(at, 'Swimmers', 2 + (Math.floor(n / 7) % 3), wind)],
        end: 'The launch has eyes on every float.',
      }
    n = ticket > 1 ? ticket - 1 : ticket
  }
  switch (n % 6) {
    case 0:
      return {
        name: 'Roof call',
        beats: [lamp(at, 'Rescue light', signalFor(seed + n)), lower(at, 'First aid kit', wind)],
        end: 'The medic has the kit.',
      }
    case 1:
      return {
        name: 'Dead air',
        beats: [locate(at, 'Emergency transmitter'), link(at, 'Emergency band', 3)],
        end: 'Emergency calls are coming through.',
      }
    case 2:
      return {
        name: 'Fresh water',
        beats: [lower(at, 'Water filter', wind), drop(1 - at, 'Water drums', wind)],
        end: 'The shelter has drinking water.',
      }
    case 3:
      return {
        name: 'Field hospital',
        beats: [locate(at, 'Field hospital', 'colour'), lower(at, 'Oxygen pack', wind)],
        end: 'The ward is back on oxygen.',
      }
    case 4:
      return {
        name: 'Radio check',
        beats: [lamp(at, 'Radio crew', signalFor(seed + n)), link(at, 'Shortwave relay', 4)],
        end: 'The radio room is back on air.',
      }
    default:
      return {
        name: 'Isolated block',
        beats: [locate(at, 'Distress call', 'night'), drop(at, 'Emergency rations', wind)],
        end: 'Supplies reached the block.',
      }
  }
}
