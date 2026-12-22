/** The three operations: what the player is told, what must fall, and which radio lines are used. All invented. */
import type { Weather } from './weather'

export type StoryId = 'harbour' | 'lantern' | 'shadow'
/** Moments that mission.ts announces; a story may swap the radio line. */
export type Moment =
  'jetBrief' | 'stayLow' | 'reactorInSight' | 'interceptors' | 'homeward' | 'win' | 'winRough'
export interface Story {
  id: StoryId
  name: string
  /** One line for the mission list */
  tagline: string
  place: string
  weather: string
  minutes: string
  situation: string[]
  /** Short numbered advice in the briefing */
  rules: string[]
  flights: { craft: 'drone' | 'jet'; name: string; text: string }[]
  jet: { map: 'korvane' | 'strait' | 'valley'; place: string; weather: Weather; loading: string }
  /** Targets that must fall. The radio line `<id>Down` follows each. */
  goals: { id: string; text: string }[]
  /** Ships that look alike until the jet passes close; one of them is the goal with this id. */
  search?: { goal: string; prefix: string; text: string }
  lines: Partial<Record<Moment, string>>
  ending: { title: string; text: string }
}

export const stories: Record<StoryId, Story> = {
  harbour: {
    id: 'harbour',
    name: 'Operation Glass Harbour',
    tagline: 'Find a hidden cell, then stop a reactor',
    place: 'Port Amara, then Korvane',
    weather: 'Day, then storm',
    minutes: '10 to 15 minutes',
    situation: [
      'A militant network, the Ashen Tide, is hiding among the crowds of Port Amara.',
      'What you find there leads across the water, through a storm, to a reactor that must not be fuelled.',
    ],
    rules: [
      'Find three pieces of evidence',
      'Be certain who you are looking at',
      'Wait until the street is clear',
    ],
    flights: [
      { craft: 'drone', name: 'Warden 3', text: 'Surveillance drone over Port Amara' },
      { craft: 'jet', name: 'Tern 21', text: 'Strike jet to the Korvane reactor' },
    ],
    jet: {
      map: 'korvane',
      place: 'Korvane',
      weather: 'storm',
      loading: 'Tern 21 is crossing the coast at low level',
    },
    goals: [
      { id: 'dome', text: 'Destroy the unfinished dome' },
      { id: 'turbine', text: 'Destroy the turbine hall' },
      { id: 'switchyard', text: 'Destroy the switchyard' },
    ],
    lines: {},
    ending: { title: 'Glass Harbour is over', text: 'Every aircraft is home and Korvane will stay cold.' },
  },
  lantern: {
    id: 'lantern',
    name: 'Operation Night Lantern',
    tagline: 'One armed freighter among honest ships',
    place: 'Sable Strait',
    weather: 'Night',
    minutes: '6 to 10 minutes',
    situation: [
      'The Veskaran Directorate has built a missile platform in Sable Strait, and closes the shipping lane tonight.',
      'Three freighters look the same on radar. One carries the launchers. The other two have ordinary crews.',
    ],
    rules: [
      'Check each freighter up close',
      'Never fire on an unchecked ship',
      'Stay low, the warships see far',
    ],
    flights: [{ craft: 'jet', name: 'Tern 21', text: 'Strike jet, low over the water at night' }],
    jet: {
      map: 'strait',
      place: 'Sable Strait',
      weather: 'night',
      loading: 'Tern 21 is over open water with its lights off',
    },
    goals: [
      { id: 'cargo', text: 'Sink the freighter with the launchers' },
      { id: 'platform', text: 'Destroy the missile platform' },
      { id: 'pens', text: 'Close the boat pens in the cliff' },
    ],
    search: { goal: 'cargo', prefix: 'freighter-', text: 'Fly past the freighters to find the armed one' },
    lines: {
      jetBrief: 'lanternBrief',
      stayLow: 'lanternLow',
      reactorInSight: 'lanternSight',
      win: 'lanternWin',
    },
    ending: {
      title: 'The strait is open',
      text: 'Merchant ships will sail in the morning, and none of their crews will know why.',
    },
  },
  shadow: {
    id: 'shadow',
    name: 'Operation Long Shadow',
    tagline: 'A canyon run to a hidden drone works',
    place: 'Tarn Valley',
    weather: 'Dusk',
    minutes: '6 to 10 minutes',
    situation: [
      'The attack drones that hit our base were built inside a mountain in Tarn Valley.',
      'Radars cover the sky above the peaks. The only way in is the river canyon, below the rim.',
    ],
    rules: [
      'Stay under the canyon rim',
      'Slow down for the tight bends',
      'Leave the village and its road alone',
    ],
    flights: [{ craft: 'jet', name: 'Tern 21', text: 'Strike jet through the canyon at dusk' }],
    jet: {
      map: 'valley',
      place: 'Tarn Valley',
      weather: 'dusk',
      loading: 'Tern 21 is dropping into the river canyon',
    },
    goals: [
      { id: 'factory', text: 'Destroy the drone factory' },
      { id: 'bridge', text: 'Drop the rail bridge' },
      { id: 'hangars', text: 'Destroy the airfield hangars' },
    ],
    lines: { jetBrief: 'shadowBrief', stayLow: 'shadowLow', reactorInSight: 'shadowSight', win: 'shadowWin' },
    ending: { title: 'Tarn Valley is quiet', text: 'No more drones will leave the mountain.' },
  },
}
export const order: StoryId[] = ['harbour', 'lantern', 'shadow']
