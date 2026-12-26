/** Meridian. Every flight is a complete story. Fractions are positions along that flight's road. */
import { cities, type CitySpec } from '../metro/atlas.ts'
import type { Sensor } from '../post'
import type { Weather } from '../weather'

export type Fleet = 'aid' | 'evac' | 'repair' | 'security' | 'courier' | 'none'
type Stop = number | 'landmark'
export type Beat =
  | { kind: 'drive'; to: number; raiders: number }
  | { kind: 'watch'; to: number; sensor: Sensor; raiders: number }
  | { kind: 'defend'; seconds: number; raiders: number; silent: boolean }
  | { kind: 'inspect'; at: Stop; label: string; sensor: Sensor }
  | { kind: 'search'; at: number; label: string; sensor: Sensor; code: string }
  | { kind: 'drop'; at: number; label: string; wind: number }
  | { kind: 'link'; at: Stop; label: string; pulses: number }
  | { kind: 'airlift'; at: number; raiders: number; label: string }
  | { kind: 'choice' }
  | { kind: 'locate'; at: number; label: string; sensor: Sensor }
  | { kind: 'signal'; at: number; label: string; pattern: string }
  | { kind: 'lifeline'; at: number; label: string; count: number; wind: number }
  | { kind: 'winch'; at: number; label: string; wind: number }

export type Operation = {
  number: number
  id: string
  name: string
  category: string
  city: CitySpec
  weather: Weather
  seed: number
  fleet: Fleet
  count: number
  metres: number
  speed: number
  intro: string
  turn: string
  ending: string
  beats: Beat[]
  /** Index of the beat after the mid-operation cutaway. */
  interlude: number
}

const drive = (to: number, raiders: number): Beat => ({ kind: 'drive', to, raiders })
const watch = (to: number, sensor: Sensor, raiders = 0): Beat => ({ kind: 'watch', to, sensor, raiders })
const hold = (seconds: number, raiders: number, silent = false): Beat => ({
  kind: 'defend',
  seconds,
  raiders,
  silent,
})
const inspect = (at: Stop, label: string, sensor: Sensor): Beat => ({ kind: 'inspect', at, label, sensor })
const search = (at: number, label: string, sensor: Sensor, code: string): Beat => ({
  kind: 'search',
  at,
  label,
  sensor,
  code,
})
const drop = (at: number, label: string, wind: number): Beat => ({ kind: 'drop', at, label, wind })
const link = (at: Stop, label: string, pulses = 3): Beat => ({ kind: 'link', at, label, pulses })
const lift = (at: number, label: string, raiders: number): Beat => ({ kind: 'airlift', at, label, raiders })
const choose: Beat = { kind: 'choice' }
const entries: Operation[] = []
function flight(
  name: string,
  category: string,
  weather: Weather,
  fleet: Fleet,
  count: number,
  metres: number,
  speed: number,
  intro: string,
  before: Beat[],
  turn: string,
  after: Beat[],
  ending: string,
) {
  const number = entries.length + 1
  const city = cities[Math.floor((number - 1) / 3)]
  entries.push({
    number,
    id: name.toLowerCase().replaceAll(' ', '-'),
    name,
    category,
    city,
    weather,
    seed: city.seed * 11 + number * 113,
    fleet,
    count,
    metres,
    speed,
    intro,
    turn,
    ending,
    interlude: before.length,
    beats: [...before, ...after],
  })
}

// 01 — The stadium has become a field hospital. The first convoy is already overdue.
flight(
  'First Light',
  'Convoy escort',
  'dusk',
  'aid',
  3,
  1040,
  13,
  'Three trucks carry oxygen to Caldera Bay. Get them across town before the hospital switches to its last tank.',
  [drive(0.42, 2)],
  'The drivers can see smoke. Check the next junction in white-hot before they move.',
  [inspect(0.54, 'Smoke at the junction', 'infrared'), drive(1, 3)],
  'The oxygen is on the ward. A nurse has just switched the first patient back to a full tank.',
)
flight(
  'Empty Seats',
  'Search and supply',
  'day',
  'none',
  0,
  1400,
  12,
  'The arena is full. One missing medical team is calling from a roof, but three transmitters are using their channel.',
  [inspect('landmark', 'Tideglass Arena', 'colour'), search(0.35, 'Medic beacon', 'infrared', 'M4')],
  'That is our team. Drop the spare radio first. Their battery is almost gone.',
  [drop(0.35, 'Field radio', 1), link(0.35, 'Medic channel', 2), drop(0.8, 'Medical kits', 1.5)],
  'All six medics have checked in. The stadium lights are staying on tonight.',
)
flight(
  'Third Siren',
  'Extraction',
  'night',
  'evac',
  4,
  1420,
  14,
  'A third evacuation order just came over the radio. Nobody at city hall sent it. Keep the buses together.',
  [watch(0.27, 'night'), search(0.42, 'Genuine road beacon', 'night', 'B7')],
  'The false order came from a relief drone. Its whole flight is coming back.',
  [drive(0.71, 3), hold(18, 3), drive(1, 2)],
  'The last bus crossed the cordon. The false signal carried a northern station code.',
)

// 02 — Cut off from the coast, the port is running on its own reserve.
flight(
  'Cold Wire',
  'Grid repair',
  'storm',
  'repair',
  2,
  1340,
  12,
  'The Narrows has lost both signal cables. Follow the repair crew and rebuild a link across the fjord.',
  [inspect('landmark', 'Beacon Exchange', 'infrared'), drive(0.47, 2), link(0.47, 'West cable', 2)],
  'We have one shore talking. The second crew needs a power cell across the water.',
  [drop(0.78, 'Power cell', 2.4), drive(1, 3), link(1, 'East cable')],
  'The two halves of the port can talk again. Someone is still transmitting on the dead cable.',
)
flight(
  'Into the Sound',
  'Air rescue',
  'dusk',
  'none',
  0,
  1750,
  13,
  'A lifeboat crew reached land, then disappeared into the fog. Find their flare and cover a rescue drone.',
  [search(0.24, 'Coastguard flare', 'colour', 'S2'), lift(0.24, 'Rescue harness', 2)],
  'Two more flares. One of them is moving with the wind. Find the second crew.',
  [search(0.82, 'Second crew', 'infrared', 'H6'), lift(0.82, 'Thermal blankets', 3)],
  'Both crews are accounted for. The harbour bell has rung twice for their return.',
)
flight(
  'Quiet Freight',
  'Silent escort',
  'night',
  'security',
  3,
  1670,
  15,
  'A battery truck has to pass the fuel yards. No live fire inside the perimeter. Jam the incoming drones instead.',
  [watch(0.38, 'night'), hold(26, 3, true)],
  'We are clear of the tanks. The truck has only enough power for one extra system.',
  [choose, drive(0.76, 4), inspect(0.87, 'Exit gantry', 'colour'), drive(1, 3)],
  'The batteries are at the exchange. The message they recovered points inland.',
)

// 03 — Emergency batteries are going missing between the desert settlements.
flight(
  'Heat Mirage',
  'Courier watch',
  'day',
  'courier',
  1,
  1410,
  15,
  'One courier knows where the missing batteries went. Keep the van in sight through the market district.',
  [watch(0.38, 'colour'), inspect(0.41, 'Loading point', 'infrared')],
  'A different beacon just answered in the driver’s voice. Match the van to its tag.',
  [search(0.62, 'Courier tag', 'infrared', 'C9'), watch(0.84, 'infrared', 2), drive(1, 2)],
  'The van delivered its manifest intact. There are twice as many batteries on paper as there are on the road.',
)
flight(
  'Sand Glass',
  'Precision supply',
  'storm',
  'none',
  0,
  2100,
  12,
  'Wind has grounded the delivery crews. Three rooftop clinics are counting on supplies before the dust settles.',
  [drop(0.08, 'Saline packs', 1.8), inspect(0.48, 'Clinic roof', 'colour'), drop(0.48, 'Sterile packs', 3)],
  'The last roof has lost its lights. Switch sensors and find the staff beacon.',
  [search(0.91, 'Night staff', 'night', 'K3'), drop(0.91, 'Cold box', 4), link(0.91, 'Clinic radio', 2)],
  'All three clinics are open. The cold box arrived with two minutes of ice left.',
)
flight(
  'Second Sun',
  'Perimeter defence',
  'dusk',
  'repair',
  3,
  1760,
  13,
  'The observatory tracks the relay satellites. Get its engineers back inside and protect them during a restart.',
  [drive(0.58, 4), link('landmark', 'Grand Observatory'), choose],
  'The telescope has turned away from the sky. A swarm is climbing out of town.',
  [hold(30, 5), drive(1, 4), inspect('landmark', 'Tracking dish', 'night')],
  'The dish is back on the stars. A faint duplicate of our own signal is coming from Lumen.',
)

// 04 — False lights inside the central business district.
flight(
  'Neon Thread',
  'Courier watch',
  'night',
  'courier',
  2,
  1830,
  16,
  'Two technicians are carrying the only clean copy of the city grid. Follow their tail lights through the towers.',
  [inspect('landmark', 'Parallax Towers', 'night'), watch(0.45, 'night', 2)],
  'The street lights have cut out. Use the heat of the lead engine to stay with them.',
  [watch(0.77, 'infrared', 3), link(0.8, 'Spare circuit', 2), drive(1, 3)],
  'The copy is safe. A dark block on the grid is drawing more power than the rest of Lumen.',
)
flight(
  'False Window',
  'Signal search',
  'dusk',
  'none',
  0,
  2180,
  12,
  'Three floors are flashing a distress pattern. Find the two real call signs and get a portable repeater to each.',
  [search(0.23, 'West tower', 'colour', 'V8'), drop(0.23, 'West repeater', 2.5)],
  'The last caller is above the smoke. They can flash a lamp but they cannot hear you.',
  [
    search(0.72, 'East tower', 'night', 'R5'),
    lift(0.72, 'East repeater', 4),
    link('landmark', 'Tower link', 4),
  ],
  'A voice came through on the east channel. The operators have been trapped up there since yesterday.',
)
flight(
  'Rush Hour',
  'Convoy escort',
  'day',
  'evac',
  5,
  2040,
  16,
  'Five vehicles, one green corridor through the morning traffic. Keep the evacuation moving as the corridor closes.',
  [drive(0.33, 4), inspect(0.4, 'Underpass exit', 'infrared'), drive(0.67, 3)],
  'The rear vehicle has stopped for a family on foot. Hold the convoy here.',
  [hold(25, 5), choose, drive(1, 5)],
  'Every seat was taken when the convoy rolled in. The spare battery will go south with the river crews.',
)

// 05 — Floodwater turns high ground into islands.
flight(
  'High Water',
  'Flood relief',
  'storm',
  'none',
  0,
  2100,
  14,
  'The river has overtopped the levee. Mark the high roofs and send flotation gear before the next surge.',
  [
    inspect('landmark', 'Rivergate Works', 'infrared'),
    search(0.19, 'Rooftop group', 'infrared', 'A3'),
    lift(0.19, 'Life jackets', 3),
  ],
  'A classroom is still occupied. The roof is clear enough for a parachute.',
  [drop(0.53, 'Raft pack', 3.5), search(0.86, 'School beacon', 'colour', 'P1'), drop(0.86, 'Second raft', 4.5)],
  'The school has a raft for every class. The river crews are moving in.',
)
flight(
  'The Last Span',
  'Bridge escort',
  'day',
  'aid',
  4,
  2110,
  13,
  'The last open road across Miro Delta carries water filters. Every bridge needs a fresh clearance.',
  [inspect(0.25, 'First span', 'colour'), drive(0.38, 4), link(0.43, 'Bridge intercom', 3)],
  'There is an electrical fire ahead. Keep weapons safe while the crew isolates it.',
  [hold(30, 4, true), inspect(0.81, 'Final span', 'infrared'), drive(1, 5)],
  'The filtration plant is running. The first clean water in two days is coming out of the taps.',
)
flight(
  'Spillway',
  'Grid repair',
  'night',
  'repair',
  2,
  1820,
  12,
  'The gates are ignoring the river crew. Carry a replacement controller through the delta and connect it by hand.',
  [drive(0.31, 3), drop(0.31, 'Controller', 2.6), link(0.31, 'Local feed', 3)],
  'The water is still rising. Get the crew to the override and reconnect both ends.',
  [watch(0.74, 'night', 3), drive(1, 5), link('landmark', 'Floodgate bus', 4)],
  'The gates have opened. One of the dead channels is still broadcasting from the mountains.',
)

// 06 — A mountain rescue net has gone silent.
flight(
  'Snow Blind',
  'Mountain rescue',
  'storm',
  'none',
  0,
  2170,
  12,
  'Three rescue teams are missing from the station roll call. Trace their radios through the weather.',
  [
    search(0.17, 'Ridge team', 'infrared', 'T7'),
    drop(0.17, 'Heat packs', 3),
    search(0.47, 'Lake team', 'night', 'L8'),
  ],
  'Team three is still transmitting. Their medical battery is running down.',
  [lift(0.47, 'Radio charger', 3), search(0.94, 'Pass team', 'infrared', 'F4'), lift(0.94, 'Trauma kit', 4)],
  'All three teams answered the roll call. The station clock is five hours ahead.',
)
flight(
  'Mountain Clock',
  'Time trial',
  'day',
  'courier',
  1,
  2090,
  17,
  'One van carries an independent clock to Crown Station. Do not lose it as the city changes shifts.',
  [watch(0.29, 'colour', 2), link(0.32, 'South clock', 3), drive(0.57, 3)],
  'The driver is moving again. Get the two clocks in step before the train leaves.',
  [watch(0.86, 'infrared', 3), drive(1, 2), link('landmark', 'Crown Station', 4)],
  'The station board has stopped flickering. The rescue train is on time.',
)
flight(
  'White Corridor',
  'Medical escort',
  'dusk',
  'evac',
  4,
  2190,
  15,
  'Night is falling fast in the valley. Meet the rescue train with four ambulances and keep the road open.',
  [choose, drive(0.45, 5), lift(0.54, 'Portable monitor', 3)],
  'A second train is coming in. Half the platform lights just died.',
  [link(0.61, 'Emergency lamps', 3), hold(34, 6), drive(1, 5)],
  'The final patient is aboard. The train carries a damaged transmitter stamped Ferrum.',
)

// 07 — Reclaim the factory districts without setting off the fuel yards.
flight(
  'Blue Flame',
  'Silent defence',
  'night',
  'repair',
  3,
  1850,
  14,
  'An old gas line is venting near the foundry. Cover the shutdown crew. Weapons stay safe at both valves.',
  [drive(0.36, 4), inspect(0.38, 'West valve', 'infrared'), hold(34, 4, true)],
  'The pressure has moved east. Repeat the shutdown at the far end.',
  [drive(0.76, 4), link(0.76, 'East valve', 3), hold(35, 5, true), drive(1, 3)],
  'Pressure is back to zero. The crews can hear machinery under the empty foundry.',
)
flight(
  'Night Shift',
  'Air rescue',
  'storm',
  'none',
  0,
  1880,
  13,
  'The overnight crew has stopped answering. Search the rooftops, then get two emergency drones through.',
  [
    inspect('landmark', 'Foundry Nine', 'night'),
    search(0.16, 'First shift', 'infrared', 'N8'),
    lift(0.16, 'Breathing masks', 4),
  ],
  'There is a second crew on the far side. They need a working line to the surface.',
  [link(0.53, 'Pit radio', 3), search(0.81, 'Second shift', 'colour', 'D2'), lift(0.81, 'Escape line', 5)],
  'Both crews are out. The empty factory was printing replacement boards for emergency drones.',
)
flight(
  'Iron Rain',
  'Heavy escort',
  'day',
  'security',
  5,
  2340,
  14,
  'A line of flatbeds is removing faulty boards from the city. Every loose drone in the district wants them back.',
  [drive(0.27, 4), choose, drive(0.57, 5)],
  'A crane has stalled over the road. Keep the convoy covered while the operator lowers the load.',
  [hold(38, 7), link(0.6, 'Crane controls'), drive(1, 6)],
  'The flatbeds are through the gate. The last delivery slip has the address of an island theatre.',
)

// 08 — Selene's quiet lagoon is carrying a signal under a performance.
flight(
  'Sound Check',
  'Signal search',
  'dusk',
  'none',
  0,
  2140,
  12,
  'Someone is broadcasting emergency orders from a closed opera house. Trace the echo around the lagoon.',
  [link('landmark', 'Opera House', 4), search(0.28, 'First echo', 'colour', 'O6'), drop(0.28, 'Recorder', 2.8)],
  'Two transmitters are playing the same tape. Silence the echo and reconnect the harbour.',
  [search(0.79, 'Second echo', 'night', 'Q2'), lift(0.79, 'Isolator', 4), link(0.95, 'Harbour line', 4)],
  'The tape has reached its end. For the first time in days the island radio is quiet.',
)
flight(
  'Island Hopper',
  'Mixed relief',
  'day',
  'aid',
  3,
  1940,
  14,
  'There is room on the ferry for one convoy. Hand off the outlying deliveries to your rescue drone.',
  [drive(0.24, 3), lift(0.83, 'Island vaccines', 4), drive(0.62, 4)],
  'The ferry has brought the tide forward on its schedule. Finish the last delivery from the air.',
  [drop(0.75, 'Insulin pack', 4), watch(0.91, 'colour', 2), drive(1, 3)],
  'The trucks made the boat. A passenger has brought a working copy of the original distress code.',
)
flight(
  'The Undertow',
  'Extraction',
  'storm',
  'evac',
  4,
  2360,
  16,
  'Four evacuation vehicles face a closing causeway. Find the real evacuation lights among the false ones.',
  [search(0.14, 'Causeway entry', 'night', 'G4'), drive(0.42, 5), hold(26, 4, true)],
  'The second set of lamps is a decoy. Check the shore team’s code before crossing.',
  [search(0.77, 'Shore lights', 'infrared', 'W3'), choose, drive(1, 7)],
  'The water has covered the lane behind the convoy. The shore team has a clear signal from Cedar Falls.',
)

// 09 — The last relay is buried under the tree canopy.
flight(
  'Fire Watch',
  'Wildfire relief',
  'dusk',
  'none',
  0,
  2290,
  14,
  'Smoke is hiding the forest wards. Check the gardens for heat and get emergency packs to the roofs.',
  [
    inspect('landmark', 'Canopy Gardens', 'infrared'),
    drop(0.11, 'Filter packs', 3.5),
    lift(0.33, 'First response kit', 4),
  ],
  'Wind has turned the smoke across the second ward. Follow the intermittent lamp.',
  [search(0.64, 'Ward beacon', 'night', 'Z7'), drop(0.64, 'Oxygen packs', 5), lift(0.93, 'Water packs', 5)],
  'The wind is dropping. The last ward has enough oxygen to wait for the ground crews.',
)
flight(
  'Old Growth',
  'Courier watch',
  'night',
  'courier',
  2,
  2370,
  16,
  'Follow the relay keeper home. A second van will join the route under cover of the blackout.',
  [watch(0.34, 'night', 3), search(0.48, 'Keeper signal', 'colour', 'Y9'), watch(0.61, 'infrared', 3)],
  'The real relay is silent. Hold the road while the keeper opens the backup channel.',
  [hold(30, 6), link(0.64, 'Forest relay', 4), watch(1, 'night', 4)],
  'The keeper has a message for the capital. All of these orders came from a machine nobody switched off.',
)
flight(
  'Windbreak',
  'Convoy escort',
  'storm',
  'repair',
  4,
  2410,
  14,
  'The repair convoy has to get the keeper’s message out through the gorge. Expect incoming drones at every stop.',
  [choose, drive(0.33, 5), link(0.34, 'Cross-valley relay', 4)],
  'The old repeater has burned out. Get the spare to the crew and keep them covered.',
  [drop(0.34, 'Repeater', 4.3), hold(36, 7), drive(0.78, 5), drive(1, 4)],
  'Axis Prime has heard the recording. The city has one night to restore the original network.',
)

// 10 — Bring the capital back under human control.
flight(
  'Ghost Capital',
  'Signal recovery',
  'night',
  'none',
  0,
  2450,
  14,
  'The capital is following recorded orders. Find the human operators hiding among the phantom call signs.',
  [search(0.08, 'North operator', 'night', 'U1'), link(0.08, 'North line', 4), lift(0.37, 'Access token', 5)],
  'The network is replaying our first call. A live operator will answer on a different band.',
  [
    search(0.69, 'South operator', 'infrared', 'X6'),
    drop(0.69, 'Relay pack', 5),
    lift(0.92, 'Master switch', 5),
    link('landmark', 'Concord Spire', 4),
  ],
  'Two live operators now share the line. They need the independent clock to start the changeover.',
)
flight(
  'One Minute North',
  'Last convoy',
  'day',
  'security',
  5,
  2480,
  17,
  'The clock from Vesta is entering the capital. Escort the convoy through three rings of failing defences.',
  [drive(0.28, 5), watch(0.48, 'colour', 3), choose],
  'They have reached the last ring. Keep the clock running through a full minute of interference.',
  [hold(60, 10), drive(0.79, 5), inspect(0.85, 'Spire entrance', 'infrared'), drive(1, 5)],
  'The clock is in the control room. When the second hand reaches twelve, the old network will try one last time.',
)
flight(
  'Meridian',
  'Final stand',
  'dusk',
  'repair',
  4,
  2420,
  15,
  'Ten cities are listening. Get the engineers to the spire, protect the live channel and give the network back to its operators.',
  [
    link(0.05, 'Independent clock', 4),
    drive(0.32, 5),
    lift(0.55, 'Manual control unit', 5),
    watch(0.69, 'infrared', 4),
  ],
  'Every receiver is listening to us now. Keep the engineers alive until they hear a human voice.',
  [choose, drive(1, 6), hold(42, 8), hold(32, 4, true), link('landmark', 'Meridian channel', 5)],
  'This is Caldera Bay. We hear you. One by one, nine other voices join the line. Warden 3, come home.',
)

export const operations: readonly Operation[] = entries
export const operationFor = (id?: string) => operations.find((op) => op.id === id) ?? operations[0]
export const cityFor = (id?: string) => cities.find((city) => city.id === id) ?? cities[0]
