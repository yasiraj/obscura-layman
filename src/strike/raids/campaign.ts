/** False Passage. The letters on each plan are contiguous rooms, not prefab buildings.
 * North is at the top. Edges in passages are doors by default, + is an open arch,
 * = a freight opening and ! a powered shutter. Sealed outer edges can have windows.
 * Each square measures eight metres. Dots are outdoor spaces. */
import type { Weather } from '../weather'
import type { Equipment } from './art'
export type Site =
  | 'dock'
  | 'surgery'
  | 'cold'
  | 'rail'
  | 'ridge'
  | 'refuge'
  | 'estate'
  | 'archive'
  | 'pumps'
  | 'departures'
  | 'pier'
  | 'glass'
export type GoalKind = 'rescue' | 'arrest' | 'collect' | 'upload' | 'power' | 'stop' | 'call' | 'guard'
export type Order = { kind: GoalKind; at: string; task: string; detail: string; hold?: number }
export type Raid = {
  id: Site
  name: string
  day: number
  time: string
  place: string
  weather: Weather
  note: string
  finding: string
  link: string
  layout: string[]
  names: Record<string, string>
  passages: string
  start: string
  exit: string
  guards: string
  bystanders: string
  reserve: string
  orders: Order[]
  extra: { at: string; label: string; finding: string }
  set: string
  gear: Equipment
  seed: number
  outdoors: string
  accent: string
  window: number
}
export const chapters = ['The missing shift', 'Paper trail', 'The last train']
export const actOf = (i: number) => Math.floor(i / 4)
export const arsenal = {
  carbine: {
    label: 'Kestrel C4',
    name: 'Carbine',
    description: 'Steady at range. Slower to bring up in close quarters.',
    capacity: 30,
    cycle: 0.105,
    damage: 65,
    reload: 2.15,
    noise: 26,
    raise: 5.4,
    length: 0.85,
  },
  compact: {
    label: 'Sable 9',
    name: 'Suppressed SMG',
    description: 'Quiet, quick to aim. Shorter reach and more rounds per second.',
    capacity: 25,
    cycle: 0.078,
    damage: 43,
    reload: 1.8,
    noise: 8,
    raise: 7.1,
    length: 0.6,
  },
  sidearm: {
    label: 'Talon P9',
    name: 'Sidearm',
    description: 'One shot per press. Quick draw for tight spaces.',
    capacity: 15,
    cycle: 0.19,
    damage: 54,
    reload: 1.52,
    noise: 17,
    raise: 8,
    length: 0.42,
  },
}
const rescue = (at: string, name: string, detail: string): Order => ({
  kind: 'rescue',
  at,
  task: 'Free ' + name,
  detail,
})
const arrest = (at: string, name: string, detail: string): Order => ({
  kind: 'arrest',
  at,
  task: 'Arrest ' + name + ' alive',
  detail,
})
const collect = (at: string, task: string, detail: string): Order => ({ kind: 'collect', at, task, detail })
const power = (at: string, task: string, detail: string): Order => ({ kind: 'power', at, task, detail })
const upload = (at: string, task: string, detail: string, hold: number): Order => ({
  kind: 'upload',
  at,
  task,
  detail,
  hold,
})
const stop = (at: string, task: string, detail: string): Order => ({ kind: 'stop', at, task, detail })
const guard = (at: string, task: string, detail: string, hold: number): Order => ({
  kind: 'guard',
  at,
  task,
  detail,
  hold,
})
const call = (at: string, task: string, detail: string): Order => ({ kind: 'call', at, task, detail })

export const raids: Raid[] = [
  {
    id: 'dock',
    name: 'Missed Check',
    day: 1,
    time: '18:32',
    place: 'Vela customs yard',
    weather: 'dusk',
    gear: 'carbine',
    seed: 103,
    note: 'At six every evening Inspector Lena Venn calls her son from the dock office. This time he heard glass break. The port says the whole shift went home at five.',
    finding:
      'Venn was checking a bus listed as empty. She counted forty people behind the painted windows. Her carbon copy gives us a clinic address.',
    link: 'The harbour log ties the missing shift to a clinic off the coast road.',
    layout: ['~AABB', '~AA.C', '...DC', '.EE..', '.....'],
    names: { A: 'Bonded store', B: 'Control room', C: 'Customs office', D: 'Records', E: 'Weigh station' },
    outdoors: 'Quayside',
    accent: '#de813d',
    window: 0.42,
    passages: 'B2B3= C2D2+ C1D1 D1D2 D2E2 D3E3 D3D2+ E3E4 B4B3 C4C5 B4A4',
    start: 'B5',
    exit: 'E5',
    guards: 'D2D3 C2B2 E3',
    bystanders: 'B4',
    reserve: 'C1',
    set: 'yard:A4,D5,D2 cargo:B2,C1 truck:C3 work:D1,E2,D3 seat:B4,E3 stack:B1,C2',
    orders: [
      collect('D3', 'Take the manifest', 'Look for the blue file in Records.'),
      rescue('E2', 'Inspector Venn', 'She is in the east office. Bring her to the van.'),
    ],
    extra: {
      at: 'B1',
      label: 'Photograph the second seal',
      finding: 'Two seals share one serial number. Customs freezes the next shipment.',
    },
  },
  {
    id: 'surgery',
    name: 'After Hours',
    day: 1,
    time: '21:05',
    place: 'San Orla clinic',
    weather: 'night',
    gear: 'compact',
    seed: 208,
    note: 'A nurse stayed after the evacuation to look after a patient who could not travel. Her last message says men in private security jackets took the paramedics. The power failed mid-call.',
    finding:
      'Both medics remember the same odd detail. The evacuation notices smelled of fresh ink. The address on the back belongs to a business closed for nine years.',
    link: 'Venn recognised the light blue ink. Her father used to run the South Quay press.',
    layout: ['.AABB.', '.CDEB.', '.CDFF.', '.GHHI.', '......'],
    names: {
      A: 'Recovery',
      B: 'Theatre',
      C: 'Triage',
      D: 'Central hall',
      E: 'Scrub room',
      F: 'Observation',
      G: 'Intake',
      H: 'Reception',
      I: 'Plant room',
    },
    outdoors: 'Ambulance bay',
    accent: '#3e908b',
    window: 0.52,
    passages:
      'A3B3 B3C3+ B3B4 B2B1 C1C2 C2D2+ D2E2 D2D3 E2F2 C3D3+ E3F3 C3C4+ B4C4+ C4C5+ D4D5 E4D4 E4E5 E4E3!',
    start: 'F5',
    exit: 'A4',
    guards: 'B3B2 C3C2 D2 E1 D4C4',
    bystanders: 'B4 C1',
    reserve: 'F1',
    set: 'ambulance:D5,A2 medical:B2,C1,E2,B1,E3,D3 lab:D2,E1 plant:E4 lobby:C4,B4 waiting:C2,D4,C3',
    orders: [
      power('E4', 'Restore emergency lighting', 'The isolation shutter runs on the backup circuit.'),
      rescue('E3', 'paramedic Sole', 'Observation ward. Keep her behind you.'),
      rescue('B1', 'paramedic Lane', 'Check the recovery beds at the far end.'),
    ],
    extra: {
      at: 'D2',
      label: 'Recover the nurse’s recorder',
      finding: 'The nurse caught a guard naming his employer. Her statement is now corroborated.',
    },
  },
  {
    id: 'cold',
    name: 'Carbon Paper',
    day: 2,
    time: '05:44',
    place: 'South Quay print works',
    weather: 'storm',
    gear: 'compact',
    seed: 375,
    note: 'The print works is drawing more electricity than the rest of the block. A night watchman sent a picture of a truck at the loading bay. His next message was a single full stop.',
    finding:
      'The plates carry a civil ministry watermark. The man paying the night shift used the name Vale. His car just passed a camera at the freight exchange.',
    link: 'The plates match Venn’s second seal down to a chip in the rim.',
    layout: ['AABB..', 'AA.BCD', 'EE.BCD', '.FF.GG', '......'],
    names: {
      A: 'Press hall',
      B: 'Sorting gallery',
      C: 'Plate room',
      D: 'Bindery',
      E: 'Inks',
      F: 'Dispatch',
      G: 'Gatehouse',
    },
    outdoors: 'Loading apron',
    accent: '#b86e3d',
    window: 0.29,
    passages: 'A2A3= B2C2= A3A4 B3C3+ B1C1 C1C2 D2C2 D1E1 D3E3! D3D4 C4C3+ B4B5 C4D4+ E2F2+ F1F2 F3F4 E4E5+',
    start: 'A5',
    exit: 'F1',
    guards: 'A3B3 B2A2 C2C3 D3D2 E2 F4E4',
    bystanders: 'A1',
    reserve: 'F5 B5',
    set: 'press:A2,B2,B1,D2,D3,F2,F3 cargo:B3,A3,E1,F5 truck:D4 work:F4,E2,B4 stack:A1,C1,C4,E3',
    orders: [
      stop('B1', 'Stop the presses', 'Use the cut-off panel beside line two.'),
      upload('D2', 'Trace the last print run', 'Keep the console connected while Watch reads the log.', 12),
      collect('E3', 'Recover the engraved plates', 'The plate room lock is linked to the press.'),
    ],
    extra: {
      at: 'F4',
      label: 'Find the watchman’s phone',
      finding: 'The missing watchman slipped out with the drivers. His phone contains a vehicle number.',
    },
  },
  {
    id: 'rail',
    name: 'Red Jacket',
    day: 2,
    time: '07:25',
    place: 'Marra freight exchange',
    weather: 'day',
    gear: 'carbine',
    seed: 493,
    note: 'The private guards call their supervisor Captain Vale. A freight clerk saw him enter the pay office wearing a red jacket over his armour. We need him to tell us where the buses go.',
    finding:
      'Vale gives up a collection point and a warning. No bus goes anywhere without clearance from a relay in the mountains. Someone has just cut the signal.',
    link: 'The vehicle number put Vale at the exchange an hour before his shift.',
    layout: ['..AA..', 'BBCCDD', '......', 'EE..FF', '......'],
    names: {
      A: 'Pay office',
      B: 'Parcel depot',
      C: 'Accounts',
      D: 'Signal cabin',
      E: 'Inspection bay',
      F: 'Freight office',
    },
    outdoors: 'Marshalling yard',
    accent: '#ba4936',
    window: 0.64,
    passages: 'A1A2 A2A3= B2C2 C2C1! D2D1 C2C3 D2E2+ E1E2 F2F3+ B4B3 A4A5 F4F5 E4D4+',
    start: 'B5',
    exit: 'F5',
    guards: 'A2B2 C2D2 F2 E3D3 A4 E4F4 A1B1',
    bystanders: 'D2 E4',
    reserve: 'A3 F1',
    set: 'rail:A3,C3,E3 yard:B1,E1,D5 cargo:A2,B2,A4,F4 truck:C4 work:C1,D1,F2,E4,C2,D2 console:E2 bench:B4,F5',
    orders: [
      collect('E4', 'Find Vale’s pay slip', 'The office copy has his photograph.'),
      arrest('D1', 'Captain Vale', 'Red jacket. Use a stun and call for hands. Do not shoot him.'),
      call('A2', 'Send the signed statement', 'Vale knows the destination. Use the depot handset.'),
    ],
    extra: {
      at: 'E2',
      label: 'Save the route board',
      finding: 'The clerk marked one unscheduled stop. A search team finds the missing conductor there.',
    },
  },
  {
    id: 'ridge',
    name: 'White Noise',
    day: 2,
    time: '15:12',
    place: 'Karsen relay station',
    weather: 'storm',
    gear: 'carbine',
    seed: 516,
    note: 'Every bus clearance is coming through a mountain repeater. Since the storm hit, the line has been carrying a loop of yesterday’s all-clear. A signal engineer is waiting for a live connection.',
    finding:
      'The repeater comes back just long enough to catch a voice on an open channel. A woman gives the name of a hunting lodge, then asks us to tell her daughter she is coming home.',
    link: 'The route board puts a driver from the missing convoy near the old lodge.',
    layout: ['##AAB.', '.CAAB.', '..DD..', 'EE..FF', '..##..'],
    names: {
      A: 'Relay hall',
      B: 'Control deck',
      C: 'Radio hut',
      D: 'Cable tunnel',
      E: 'Diesel house',
      F: 'Stores',
    },
    outdoors: 'Summit road',
    accent: '#f29938',
    window: 0.3,
    passages: 'B2B3 B2C2 C2C3+ D2E2! E2F2 E1F1 D3D4= A4A3 B4B5 B4C4 E4D4+ F4F5',
    start: 'A5',
    exit: 'F5',
    guards: 'B4 A3B3 C2D2 C3D3 E1 F3F2 E4',
    bystanders: 'B2',
    reserve: 'F1 A2',
    set: 'plant:A4,B4,D2,D3 console:C1,C2,D1,E2,B2 cargo:F4,E4,A3 yard:B3,F2,F5 mast:C4,E3',
    orders: [
      power('A4', 'Start the backup generator', 'The diesel house feeds both buildings.'),
      stop('B2', 'Disconnect the recorded loop', 'Switch the hut back to local control.'),
      guard('E1', 'Keep the relay on air', 'Stay near the console until the emergency frequency clears.', 22),
    ],
    extra: {
      at: 'D3',
      label: 'Copy the call list',
      finding: 'Seven numbers belong to drivers still on the road. Six answer the phone.',
    },
  },
  {
    id: 'refuge',
    name: 'Pine Hollow',
    day: 2,
    time: '17:16',
    place: 'Istren hunting lodge',
    weather: 'dusk',
    gear: 'compact',
    seed: 642,
    note: 'The caller is Mara Ives, a coach driver. She says a second group is being held in a lodge at the forest line. The owners left in October. There is smoke coming from both chimneys.',
    finding:
      'Mara was ordered to drive past the public shelter and follow a ministry car. The woman who refused to get in was the minister’s own aide.',
    link: 'The last number on that call list belongs to a room at the minister’s villa.',
    layout: ['..AA.', '.BBC.', '.B.DD', 'EE.DD', '...FF', '.....'],
    names: {
      A: 'Guest rooms',
      B: 'Great room',
      C: 'Kitchen',
      D: 'East lodge',
      E: 'Wood store',
      F: 'Gate cabin',
    },
    outdoors: 'Forest path',
    accent: '#986544',
    window: 0.8,
    passages: 'B1B2 C1C2 D1D2+ E2D2 C2D2 B3C3= D2D3 D3C3+ E4E5 A4A3 B4C4+ D5D6 E5E6',
    start: 'B6',
    exit: 'A1',
    guards: 'E3 A3B3 D5 D4E4 B2C2 D2 C1',
    bystanders: 'D4 B1',
    reserve: 'E1 A5',
    set: 'lodge:B2,C2,B3,D3,D4,E4,E5 cabin:C1,D1,E3 work:D2,D5 timber:A4,B4 tree:A2,A5,E2,C5,D6,B1',
    orders: [
      rescue('E4', 'the caretaker', 'He saw where they took the woman.'),
      collect('D2', 'Retrieve the cab keys', 'Look by the kitchen window.'),
      rescue('C1', 'Mara Ives', 'The caretaker saw her in the guest wing.'),
    ],
    extra: {
      at: 'D5',
      label: 'Keep Mara’s voicemail',
      finding: 'Her daughter hears for herself that her mother kept her promise.',
    },
  },
  {
    id: 'estate',
    name: 'The Signature',
    day: 3,
    time: '06:08',
    place: 'Bel Orris villa',
    weather: 'day',
    gear: 'compact',
    seed: 792,
    note: 'The orders bear Minister Edda’s real signature. Her aide was on the line when Edda signed. If the aide can identify who else was in the room, we may be able to have the orders revoked.',
    finding:
      'The aide names Commissioner Orin. He made Edda sign a blank page while his men stood outside her daughter’s school. The original is still in the municipal archive.',
    link: 'The call from the kitchen gives us the time of the signature to the minute.',
    layout: ['AABCC.', 'AA.DE.', '.F.GG.', '.FHHI.', '......'],
    names: {
      A: 'Library',
      B: 'Gallery',
      C: 'Study',
      D: 'Reception',
      E: 'Guest suite',
      F: 'Winter garden',
      G: 'Dining room',
      H: 'Entrance hall',
      I: 'Security',
    },
    outdoors: 'Cypress court',
    accent: '#82795d',
    window: 0.86,
    passages: 'A2A3 B2B3= B2C2 B1C1+ C1D1+ C1C2 D1D2 D2E2+ E2F2 D2D3+ D3C3= D3D4 B4C4+ C4C5= D4E4 E4E5',
    start: 'F5',
    exit: 'A5',
    guards: 'E4 D4C4 B3B4 B1A1 E2 D3E3 C1',
    bystanders: 'A2 D2',
    reserve: 'F1 A4',
    set: 'villa:A1,A2,D1,D2,E2,B1,D3,E3,C4,D4 garden:B3,B4,C3,A3,D5,F2 work:E4,E1,B2 car:B5,F4',
    orders: [
      rescue('E2', 'the minister’s aide', 'The aide is being held in the guest suite.'),
      collect('A1', 'Find the original pen', 'She hid a recording in its case.'),
      upload('E4', 'Send the recording to the court', 'Keep the connection open for a signed receipt.', 15),
    ],
    extra: {
      at: 'C1',
      label: 'Scan the visitor book',
      finding: 'The dates clear the minister’s staff. The judge grants them protection.',
    },
  },
  {
    id: 'archive',
    name: 'In Triplicate',
    day: 3,
    time: '12:20',
    place: 'Civic archive · lower level',
    weather: 'night',
    gear: 'compact',
    seed: 801,
    note: 'A clerk slipped out ahead of an unscheduled fire inspection. He says men are removing whole sections of the city register, starting with residents who boarded the buses.',
    finding:
      'The register shows that Orin has been signing deeds for empty homes. Hundreds of original owners have been listed as dead, some of them before they left the station.',
    link: 'Names from the visitor book turn up again on the deeds as witnesses.',
    layout: ['AABBCC', 'DDEFFC', 'DGHHIJ', 'KGLMIJ', 'KLLMNN'],
    names: {
      A: 'Deeds',
      B: 'Microfilm',
      C: 'Old stacks',
      D: 'Reading room',
      E: 'Copy room',
      F: 'Vault',
      G: 'West corridor',
      H: 'Catalogue',
      I: 'East corridor',
      J: 'Paper store',
      K: 'Mail room',
      L: 'Staff lobby',
      M: 'Desk',
      N: 'Lift room',
    },
    outdoors: 'Service hall',
    accent: '#7c986f',
    window: 0,
    passages:
      'A1A2+ B1C1 D1E1 C1C2+ B2B3 B2C2 C2D2! E2E3 E2F2 D2D3 A3B3+ A3A4 B3C3+ D3E3+ C3C4 B4C4 E3F3 E4E5+ C4D4 D4E4 A5B5 D5E5 C5D5+',
    start: 'B5',
    exit: 'F5',
    guards: 'B3B4 D4 C3D3 A2B2 D1C1 E3E4 F2 F4F3',
    bystanders: 'C2 B1',
    reserve: 'A5 E1',
    set: 'archive:A1,B1,C1,D1,E1,F1,F2,E2,D2,A4,F3,F4 work:A2,B2,A3,C3,D3,C2,D4,D5 plant:E5,F5 waiting:B5,C5,C4,B3,E3,E4',
    orders: [
      power('A2', 'Restore power to the vault', 'A breaker is tripped in the reading room.'),
      collect('E1', 'Take the master index', 'The blue index lists the unaltered volumes.'),
      upload('D2', 'Copy the register', 'Hold the vault while the copy reaches the courthouse.', 23),
      rescue('F4', 'the duty archivist', 'The clerk left his colleague in the paper store.'),
    ],
    extra: {
      at: 'A1',
      label: 'Secure the first forged deed',
      finding: 'Deed number one names Orin’s family company. The court freezes the account.',
    },
  },
  {
    id: 'pumps',
    name: 'High Water',
    day: 3,
    time: '19:48',
    place: 'Lower inlet floodworks',
    weather: 'storm',
    gear: 'carbine',
    seed: 939,
    note: 'The tide turns in an hour. A maintenance team has been ordered home and both pump banks have fallen off the grid. If the inlet floods, the only road to the bus terminal goes under.',
    finding:
      'Water starts falling on the gauge. A service line carries voices from the terminal. Dispatchers are being forced to read out false destinations.',
    link: 'The same company that bought the first deed holds the maintenance contract here.',
    layout: ['~AABB~', '~C..D~', '~CEED~', '~.FF.~', '......', '.GGHH.'],
    names: {
      A: 'West pump',
      B: 'East pump',
      C: 'West channel',
      D: 'East channel',
      E: 'Switch room',
      F: 'Pump control',
      G: 'Workshop',
      H: 'Guard hut',
    },
    outdoors: 'Spillway',
    accent: '#25838d',
    window: 0.47,
    passages: 'B1B2 C1D1! C1C2 D1D2 E1E2 B2C2 B3B4 E3E4 B3C3+ D3E3+ C3C4+ D4E4 D4D5= B6B5 C6D6 D6D5 E6F6',
    start: 'A6',
    exit: 'F5',
    guards: 'D6 E5F5 C4D4 B2B3 E3E2 B1C1 E1 C3',
    bystanders: 'E6',
    reserve: 'A5 F6',
    set: 'plant:B1,C1,D1,E1,B2,E2,B6,C6,C3,D3 console:C4,D4,E6,D6 pipe:B3,E3,C2,D2 crate:B4,E4,B5,E5',
    orders: [
      power('C3', 'Close the bypass', 'The panel is on the switch room floor.'),
      power('B1', 'Bring the west bank online', 'Watch the gauge by the west turbine.'),
      power('E1', 'Restart the east bank', 'Use the panel at the other end of the gallery.'),
      guard('D4', 'Hold the pump control room', 'Keep the pumps running until the water drops.', 20),
    ],
    extra: {
      at: 'C6',
      label: 'Recover the maintenance log',
      finding: 'The crew refused the order twice. Their foreman will stand as a witness.',
    },
  },
  {
    id: 'departures',
    name: 'All Change',
    day: 3,
    time: '21:15',
    place: 'Vara bus terminal',
    weather: 'night',
    gear: 'compact',
    seed: 1022,
    note: 'Two dispatchers have been reading the same departure notice for three hours. In the background of the last call we heard a child asking why the doors were tied shut.',
    finding:
      'Drivers hear the correction and open the doors. One empty bus is still on the move. Its transponder is heading for the pilot station at Nine Pier.',
    link: 'The pump foreman knows one of the dispatchers. We have a description and a photograph.',
    layout: ['..AA.BB', 'CCCDD.E', 'FF.GG.E', '.H.IJJ.', '.......'],
    names: {
      A: 'Public address',
      B: 'Staff lounge',
      C: 'West concourse',
      D: 'Tickets',
      E: 'Dispatch',
      F: 'Arrivals',
      G: 'Main hall',
      H: 'Baggage',
      I: 'Kiosk',
      J: 'Platform office',
    },
    outdoors: 'Coach stands',
    accent: '#d08633',
    window: 0.72,
    passages:
      'A2A1+ B2B3+ C2C3= C2D2+ C2C1 D1D2 E2F2 E2E3+ E1E2 F1F2 G1G2 G3F3 B3C3 B3B4 D3C3= E3F3= D3D4 D4E4+ E4E5 F4G4 B4B5',
    start: 'A5',
    exit: 'G5',
    guards: 'B3A3 C2B2 E2D2 E3D3 F4E4 G2G3 F1 B4',
    bystanders: 'A2 D3 C4 E4',
    reserve: 'A1 G4',
    set: 'terminal:B2,C2,A3,B3,D3,E3,F1,G1,E4,A2 bags:B4,C4,G4,C3 work:D2,E2,C1,D1,G2,G3,D4,F4 coach:B5,D5,F5',
    orders: [
      rescue('B2', 'the night dispatcher', 'He was last seen on the west concourse.'),
      rescue('G3', 'the shift supervisor', 'Look inside the dispatch booth.'),
      call('C1', 'Broadcast the correction', 'Let the dispatchers use the public address system.'),
      guard('D3', 'Protect departing families', 'Stay with the main hall until the last coach unlocks.', 17),
    ],
    extra: {
      at: 'B4',
      label: 'Collect an unclaimed bag',
      finding: 'A small boy gets his passport back. His father is waiting on the other side.',
    },
  },
  {
    id: 'pier',
    name: 'Empty Car',
    day: 3,
    time: '23:02',
    place: 'Nine Pier pilot station',
    weather: 'storm',
    gear: 'carbine',
    seed: 1193,
    note: 'Orin’s car is here with the engine running. There is no boat missing, but a harbour pilot has stopped answering his radio. His last call asked the tower for a rail timetable.',
    finding:
      'The pilot never took Orin offshore. He ferried him across the channel to a conservatory built over the old station. The last train is there, with the doors still locked.',
    link: 'A passenger’s photograph shows the pilot standing beside the empty bus.',
    layout: ['~AA~BB~', '~CC.DD~', '~.E.F.~', '..E.F..', 'GG...HH', '.......'],
    names: {
      A: 'Pilot house',
      B: 'Chart room',
      C: 'Marine office',
      D: 'Stores',
      E: 'West shed',
      F: 'East shed',
      G: 'Engine shop',
      H: 'Depot',
    },
    outdoors: 'Pilot pier',
    accent: '#9d5842',
    window: 0.66,
    passages:
      'B1B2 C1C2+ B2B3 C2D2 C2C3+ C3B3 C4D4 C4C5 E1E2+ F1F2 E2D2 F2F3 E2E3 F3E3 E4E5 E4D4+ B5B6 B5C5 F5F6 G5G4',
    start: 'A6',
    exit: 'G6',
    guards: 'C4C3 E4E3 F2E2 B1 C2B2 F5G5 D3D2 B5',
    bystanders: 'G5 B3',
    reserve: 'A4 G4',
    set: 'yard:C5,D2,B4,F3,F4 cargo:C3,C4,E3,E4,F2,F5 car:D5,G6 plant:A5,B5 work:C2,B2,B1,E1,F1,D3 cabin:C1,E2,G5',
    orders: [
      collect('D5', 'Check the empty car', 'Copy the navigation log.'),
      collect('F1', 'Find the pilot’s chart', 'The final crossing is marked in pencil.'),
      rescue('B1', 'the harbour pilot', 'Check the windows of the pilot house.'),
      call('G5', 'Alert the station', 'Get a line to the railway from the depot.'),
    ],
    extra: {
      at: 'E4',
      label: 'Recover the launch camera',
      finding: 'The camera records Orin boarding in the same red security jacket he wore at the villa.',
    },
  },
  {
    id: 'glass',
    name: 'Last Service',
    day: 4,
    time: '05:53',
    place: 'Oriel conservatory',
    weather: 'dusk',
    gear: 'carbine',
    seed: 1264,
    note: 'There are two hundred people on a train scheduled to disappear from the public register at first light. Orin can cancel the departure. The judge wants him in court, and the people on board need him alive.',
    finding:
      'The carriage doors open at sunrise. On the platform a customs inspector waits with a clipboard. This time every name is checked in, one by one.',
    link: 'The launch camera gives the court its last missing link. Orin can no longer deny being here.',
    layout: ['AAABCC', 'ADDDEC', 'FF..EE', 'GHHIIJ', 'GK..LJ', '..MM..', '......'],
    names: {
      A: 'North gallery',
      B: 'Signal office',
      C: 'Palm house',
      D: 'Orangery',
      E: 'East arcade',
      F: 'Reading room',
      G: 'Service wing',
      H: 'West atrium',
      I: 'East atrium',
      J: 'Security',
      K: 'Gardener',
      L: 'Ticket office',
      M: 'South gate',
    },
    outdoors: 'Station court',
    accent: '#63876e',
    window: 1,
    passages:
      'A2A3+ B1B2= C1D1! D1D2 E1D1 E1E2 F2E2+ B2B3 C2C3= D2E2 E3D3= B3C3 B3B4+ A3A4 A4B4 C4C3+ C4D4= D4D5+ E4F4 B4B5 B5C5 E5D5 E5F5 A5A6 F5F6 C5C6 D6E6 D6D7=',
    start: 'B7',
    exit: 'F7',
    guards: 'A4A5 B4C4 D4E4 F5F4 C2D2 E3F3 A1B1 E1F1 B3A3 C6D6',
    bystanders: 'B5 F2 D5 E6',
    reserve: 'A6 F6 B1',
    set: 'glass:A1,B1,C1,A2,B2,C2,D2,F1,E1,F2,E2,E3,F3,C4,B4,D4,E4 tree:C5,D5,C3,D3,C7 work:E5,F4,F5,D1,B5 plant:A5,A4 lodge:A3,B3 seat:C6,D6,F7',
    orders: [
      rescue('E5', 'the station master', 'He carries the emergency release.'),
      power('A5', 'Open the signal office', 'Use the override in the service wing.'),
      arrest('C1', 'Commissioner Orin', 'Keep him alive. Look for the red jacket in the gallery.'),
      stop('D1', 'Cancel the departure', 'Use the signal panel before the cars leave.'),
      guard('C2', 'Hold the orangery', 'Keep the station master safe while the doors cycle.', 22),
    ],
    extra: {
      at: 'F4',
      label: 'Rescue the last passenger list',
      finding:
        'There is a name in the margin, written in a child’s hand. Underneath it someone has added, “Here.”',
    },
  },
]
export const raidFor = (id?: string) => raids.find((r) => r.id === id) ?? raids[0]
