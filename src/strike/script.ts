/** Every radio line in the game. All names, places, forces and events are invented.
 * Edited performances in dialogue.json take precedence over the scratch script. The file name is the id.
 * Ids that mission.ts announces are used here unchanged. */
import takes from './raids/dialogue.json' with { type: 'json' }
import { dispatches } from './operations/dispatch.ts'
import { operations } from './operations/briefs.ts'
import type { RadioLine } from './contract'

type Script = Record<string, [who: RadioLine['who'], text: string]>

const script: Script = {
  findLamp: ['Analyst', 'Watch the length of the flashes. Match them to the call, then hold E.'],
  findSource: ['Analyst', 'Follow the bearing with your camera. When the signal peaks, zoom in and scan.'],
  winchGuide: ['Lead', 'Steer over the pad. Hold E to lower the load.'],
  seaGuide: ['Overwatch', 'You have the lifter. Fly the diamond inside the ring. Press E to drop a float.'],
  seaMiss: ['Lead', 'They can’t reach that one. Try again.'],
  seaSafe: ['Lead', 'They’ve got it. Next swimmer.'],
  seaClear: ['Lead', 'Everyone has a float. Launch inbound.'],
  loadDown: ['Lead', 'Load down. Cable clear.'],
  signalLost: ['Analyst', 'Wrong pattern. Try another light.'],
  newCall: ['Overwatch', 'Warden, we have a call for you.'],
  returnPatrol: ['Lead', 'All clear. Returning to patrol.'],
  march: ['Lead', 'We have the road. Stay with us, Warden.'],
  halt: ['Lead', 'Holding. Give us the word.'],
  lostCar: ['Lead', 'We lost a vehicle. Keep the others moving.'],
  convoyHelp: ['Lead', 'Press C to get us rolling. Press it again if you need us to stop.'],
  droneInbound: ['Warning', 'Incoming drones. Check your scope.'],
  firstWave: ['Overwatch', 'Press T to track the red contact. Wait for a lock, then fire.'],
  clearAir: ['Wing', 'The air is clear.'],
  watchRoad: ['Overwatch', 'Follow the lead vehicle. Watch your sensor and keep it in frame.'],
  markBeacon: ['Analyst', 'Check the code on each beacon. We only need one.'],
  wrongBeacon: ['Analyst', 'That is a recording. Check the others.'],
  radioFixed: ['Lead', 'Loud and clear. Thank you, Warden.'],
  droneDrop: ['Lead', 'Wait until the drop indicator is in the ring, then release.'],
  droneHome: ['Lead', 'Delivery confirmed. We have the package.'],
  droneMiss: ['Analyst', 'The wind took it. You can try again.'],
  quietSector: ['Overwatch', 'Weapons safe. Track each drone and hold J to cut its signal.'],
  tapPulse: ['Analyst', 'Watch the signal. Tap E each time the marker crosses the band.'],
  liftAway: ['Lead', 'Rescue drone away. Keep it covered.'],
  sparePower: ['Lead', 'We have power to spare. The choice is yours.'],
  minuteLeft: ['Warning', 'One minute remaining.'],
  linkWeak: ['Warning', 'Losing the convoy signal.'],
  camHint: ['Analyst', 'Press T to find the marker. Switch sensors with V and hold E to scan.'],
  backseat: ['Wing', 'I have the aircraft. You have the sight and the weapons.'],

  // Drone, Warden 3. Announced by mission.ts
  arrive: [
    'Overwatch',
    'Warden 3, Overwatch. You are on station above Port Amara. Bring the camera to the harbour square.',
  ],
  evidenceBrief: [
    'Lead',
    'The Ashen Tide is hiding on this waterfront. I need three pieces of evidence before anyone fires.',
  ],
  courierFound: ['Analyst', 'Same three stops, same order. That is a courier run. Evidence logged.'],
  callFound: ['Analyst', 'Got it. The caller said the boat workshop is ready for tonight. Evidence logged.'],
  cratesFound: ['Analyst', 'Those crates are still warm, and far too heavy for engine parts. Evidence logged.'],
  identify: ['Overwatch', 'It all points to the boat workshop. Aim at it and confirm the identification.'],
  identifyWrong: ['Overwatch', 'Negative, that is not the place. Look for the boat workshop.'],
  identified: [
    'Lead',
    'Positive identification. The workshop belongs to the Ashen Tide. You are authorised, once the street is clear.',
  ],
  civiliansClose: [
    'Overwatch',
    'Civilians inside the danger area. Hold your fire, or call the harbour patrol to move them.',
  ],
  cordon: ['Overwatch', 'Harbour patrol is moving people back. Give them a moment.'],
  weaponsFree: ['Overwatch', 'The street is clear. You may engage.'],
  firedEarly: ['Lead', 'You fired before clearance. That goes in the report.'],
  runners: ['Analyst', 'A truck is leaving the back gate, and a skiff is casting off. Stop them both.'],
  truckDown: ['Overwatch', 'Truck stopped. No movement near the vehicle.'],
  skiffDown: ['Overwatch', 'Skiff disabled. The harbour patrol is on its way.'],
  runnerEscaped: ['Analyst', 'We have lost sight of one. Finding them again will take months.'],
  raiders: [
    'Overwatch',
    'Small drones, low over the water, heading for our base. Stop them before they reach it.',
  ],
  baseHit: ['Overwatch', 'We have taken a hit at the base. Stop the next one.'],
  civilianHarm: ['Overwatch', 'Civilians are hurt. Stop and look before you fire again.'],
  assess: ['Overwatch', 'The sky is clear. Go back to the workshop and hold the camera on the damage.'],
  // Drone, for the game to use when it helps
  brief: ['Lead', 'Nobody fires until we are certain. Being slow is better than being wrong.'],
  tutorialLook: ['Overwatch', 'Take a moment with the camera. Sweep the market, then come back to the square.'],
  tutorialZoom: ['Overwatch', 'Zoom in. Faces, bags, number plates. Small things matter today.'],
  tutorialSensor: ['Overwatch', 'Switch to infrared. Warm engines and warm bodies will stand out.'],
  tutorialMark: ['Overwatch', 'Hold the camera steady on a subject. The longer you watch, the more we learn.'],
  courierHint: [
    'Analyst',
    'Look for a green vest near the market. That is their second pass this hour. Stay with them.',
  ],
  callHint: [
    'Analyst',
    'A phone just went live near the square. Find the caller and hold steady while I listen.',
  ],
  cratesHint: ['Analyst', 'People are carrying crates to the boat workshop. Watch them in infrared.'],
  evidenceMissing: ['Lead', 'Not enough yet. A suspicion is not an identification. Keep looking.'],
  holdFire: ['Overwatch', 'Too many people down there. Do not release.'],
  weaponHint: ['Overwatch', 'Choose the smallest weapon that will do the job.'],
  release: ['Overwatch', 'Weapon away. Keep the laser on the target.'],
  workshopDown: ['Overwatch', 'Good impact. The workshop is destroyed. Checking the street now.'],
  miss: ['Overwatch', 'That one missed. Steady your aim and try again.'],
  enemyPanic: ['Analyst', 'Their radio net just lit up. They know we are here, and they are scattering.'],
  raiderDown: ['Overwatch', 'One drone down. Stay on the others.'],
  // Between the flights
  intel: [
    'Analyst',
    'The ground team has the documents, and they are Veskaran. The Directorate armed the Ashen Tide from the start.',
  ],
  reactorIntel: [
    'Analyst',
    'There is more. Fuel for the Korvane reactor arrives within days. Today the core is still empty.',
  ],
  handover: ['Lead', 'Then it has to be tonight, before the fuel arrives. Warden 3, hand over to Tern 21.'],
  // Jet, Tern 21. Announced by mission.ts
  jetBrief: [
    'Overwatch',
    'Tern 21, the pilot has the controls. Your sensor is live. Expect bad weather all the way to Korvane.',
  ],
  stayLow: ['Overwatch', 'We are going in low. Watch the search radars on the way in.'],
  radarWarning: ['Overwatch', 'A radar is sweeping you. Jammer available.'],
  radarDown: ['Overwatch', 'Radar off the air. That opens the coast.'],
  reactorInSight: ['Lead', 'Korvane in sight. Three targets: the dome, the turbine hall and the switchyard.'],
  domeDown: ['Overwatch', 'The dome is broken open. Radiation reads normal.'],
  turbineDown: ['Overwatch', 'Turbine hall destroyed.'],
  switchyardDown: ['Overwatch', 'Switchyard is dark. Korvane will not be making power.'],
  interceptors: ['Wing', 'Two interceptors behind you, high and fast. They are on your scope.'],
  interceptorDown: ['Wing', 'Interceptor going down. I can see a parachute.'],
  homeward: ['Wing', 'That was the last of them. We are turning for home.'],
  // Jet, for the game to use when it helps
  wingman: ['Wing', 'Tern 22 is on your left wing. I will watch the sky while you watch the water.'],
  tooHigh: ['Overwatch', 'You are too high. They can see you up there.'],
  seaStacks: ['Wing', 'Rock pillars ahead. We will take cover behind them.'],
  windFarm: ['Wing', 'Wind farm ahead. We are going between the towers.'],
  jammerOn: ['Overwatch', 'Jammer working. Their picture is full of snow.'],
  jammerHot: ['Overwatch', 'The jammer is running hot. Give it a moment to cool.'],
  launcherHint: ['Wing', 'Missile launcher on the ridge. Take it before it takes you.'],
  launcherDown: ['Wing', 'Launcher destroyed. The road in is open.'],
  samLaunch: ['Overwatch', 'Missile in the air. I need flares.'],
  samEvaded: ['Overwatch', 'It lost you. We are back on course.'],
  siteEmpty: [
    'Analyst',
    'The night shift has left the site, and there is no fuel in the core. You are clear to attack.',
  ],
  bombHint: ['Overwatch', 'Stand by for the release window. Keep your sight on the target.'],
  enemyReact: ['Analyst', 'Veskaran command is calling every fighter it has. Two are answering.'],
  damaged: ['Wing', 'You are trailing smoke, 21. Check the damage display.'],
  fuelLow: ['Overwatch', 'Fuel is low. The crew has a direct course home.'],
  // Operation Night Lantern
  lanternBrief: [
    'Overwatch',
    'Tern 21, this is Sable Strait. Lights off, and keep it quiet until you find the right ship.',
  ],
  lanternLow: ['Overwatch', 'We are dropping to the water. Their warships see a long way tonight.'],
  lanternScout: [
    'Analyst',
    'Three freighters ahead, all alike on radar. Check each ship in the sight for launchers.',
  ],
  cargoClean: ['Analyst', 'Ordinary cargo, ordinary crew. Leave them be.'],
  cargoFound: ['Analyst', 'Launchers under the tarpaulins. That is the one.'],
  cargoDown: ['Overwatch', 'The freighter is going down, and the launchers with it.'],
  lanternSight: [
    'Lead',
    'The strait is ahead. Your targets are the missile platform and the boat pens in the cliff.',
  ],
  corvetteWarn: ['Wing', 'Warships near the platform. Keep an eye on their radar.'],
  corvetteDown: ['Wing', 'That warship is out of the fight.'],
  platformDown: ['Overwatch', 'The platform is burning. No missiles will leave it tonight.'],
  pensDown: ['Overwatch', 'The boat pens are closed. Nothing is coming out of that cliff.'],
  lanternWin: ['Lead', 'The strait is open, and the honest ships are safe. Good flying, everyone. Come home.'],
  // Operation Long Shadow
  shadowBrief: ['Overwatch', 'Tern 21, Tarn Valley is ahead. The river canyon is your way in.'],
  shadowLow: ['Overwatch', 'Radar covers the peaks. Stay below the rim and they will not see you.'],
  shadowBends: ['Wing', 'Tight bends coming up. The pilot will take them one at a time.'],
  shadowSight: ['Lead', 'The valley opens here. Three targets: the factory, the rail bridge and the hangars.'],
  convoyHint: [
    'Analyst',
    'Supply lorries on the factory road. You do not have to stop them, but it would help.',
  ],
  factoryDown: ['Overwatch', 'The factory is finished. They will not build another drone there.'],
  bridgeDown: ['Overwatch', 'The bridge is in the river. No more trains.'],
  hangarsDown: ['Overwatch', 'Hangars destroyed. Nothing left there will fly.'],
  shadowWin: ['Lead', 'The valley is quiet, and our base can sleep tonight. Well flown. Come home.'],
  // Cockpit voice
  pullUp: ['Warning', 'Pull up. Pull up.'],
  missile: ['Warning', 'Missile. Missile.'],
  altitude: ['Warning', 'Altitude.'],
  // Endings, announced by mission.ts
  win: ['Lead', 'All targets are down and everyone is coming home. Careful work, thank you.'],
  winRough: ['Lead', 'The job is done, but it cost more than it should have. We will go through it together.'],
  loseCivilians: [
    'Lead',
    'Stop. Civilians have been killed. Weapons safe. This operation is over, and there will be an inquiry.',
  ],
  lose: ['Overwatch', 'We have lost the signal. The mission is over. Rescue is already on its way.'],
}
for (const op of [...operations, ...dispatches]) {
  script[op.id + '-intro'] = ['Overwatch', op.intro]
  script[op.id + '-turn'] = [op.number % 2 ? 'Lead' : 'Analyst', op.turn]
  script[op.id + '-win'] = ['Lead', op.ending]
}
Object.assign(script, takes)
export const lines: Record<string, RadioLine> = Object.fromEntries(
  Object.entries(script).map(([id, [who, text]]) => [id, { id, who, text }]),
)
