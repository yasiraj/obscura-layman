/**
 * Shared interfaces for Obscura Layman: Strike, an original fictional game.
 * Units: metres, seconds, radians. +Y up, sea level y = 0, north = -Z, east = +X.
 * Headings: 0 faces -Z (north) and grows clockwise seen from above, so
 * forward = (sin h, 0, -cos h). Models are built with the nose toward -Z.
 * Modules never import each other. Only `game.ts` wires them together.
 */
import type * as T from 'three'
import type { Assets } from './assets'
import type { Sky } from './weather'

export type Kind = 'building' | 'ship' | 'aircraft' | 'vehicle' | 'drone' | 'infrastructure'
export type Side = 'civilian' | 'friendly' | 'network' | 'rival'

/** Something that can be watched and hit. Position is live, in world space. */
export interface Target {
  id: string
  name: string
  kind: Kind
  side: Side
  position: T.Vector3
  /** Bounding half extents before `heading` is applied, for hit tests and brackets */
  half: T.Vector3
  heading: number
  hp: number
  maxHp: number
  /** Show damage from 0 (intact) to 1 (destroyed). Idempotent; must animate its own collapse in update(). */
  setDamage(amount: number, hit?: T.Vector3): void
}

export type Context = { renderer: T.WebGLRenderer; assets: Assets; sky: Sky }

export interface Scenery {
  root: T.Group
  targets: Target[]
  /** eye = camera world position. Called once per frame; no allocation. */
  update(dt: number, seconds: number, eye: T.Vector3): void
  dispose(): void
}

export type Footing = 'pavement' | 'zebra' | 'lane' | 'ground'
/** Walkable or drivable polyline network. */
export interface Paths {
  nodes: { x: number; z: number }[]
  /** node index -> neighbours */
  links: number[][]
  /**
   * Walking links that cross a road on a zebra, as `from>to` in both directions. Their ends stand 1.9 m back
   * from the kerb. Where this is absent, people may walk every link without looking.
   */
  crossings?: Set<string>
  /** Actual surface under a foot, independent of the coarser terrain grid used by vehicles. */
  footing?(x: number, z: number): Footing
  footHeight?(x: number, z: number, surface?: Footing): number
  /** For a driver entering node i from links[i][j], metres to the near edge of the zebra. */
  stopLines?: number[][]
}
export interface City extends Scenery {
  /** Ground height at a point; below 0 is water. */
  height(x: number, z: number): number
  /** True inside a building footprint. */
  blocked(x: number, z: number): boolean
  /** Top of the building over a point, or far below ground where there is none. */
  roof(x: number, z: number): number
  /** Ordinary buildings within reach of a hit become targets here; each is returned once. */
  wake(at: T.Vector3, reach: number): Target[]
  /** 0 = land/shallows .. 1 = deep water, over `extent` metres centred on the origin, for makeSea(). */
  shore: T.Texture
  extent: number
  walks: Paths
  roads: Paths
  /** Cars standing at the kerb: half width and half length */
  parked: { x: number; z: number; heading: number; wide: number; long: number }[]
  /** Named story places. */
  places: Record<'square' | 'market' | 'workshop' | 'safehouse' | 'pier' | 'terminal' | 'base', T.Vector3>
}

/** A ship, lorry or train that follows a path. The flight creates and moves it; the world only describes it. */
export interface Mover {
  id: string
  name: string
  craft: CraftName
  variant?: number
  kind: Kind
  side: Side
  hp: number
  /** Metres per second along `path`, x and z. Height comes from the world. */
  speed: number
  path: [x: number, z: number][]
  /** Start this far along the path, 0..1 */
  start?: number
  /** Turn round at the end, or stop there */
  back?: boolean
}
/** A battlefield for the jet. The strike area is near the origin; the jet arrives from +Z, 14 km out, and leaves the same way. */
export interface Site extends Scenery {
  height(x: number, z: number): number
  shore: T.Texture
  extent: number
  /** Suggested low-level route, first point far out. */
  approach: T.Vector3[]
  /** Thin round obstacles: foot position, radius, height of the top. */
  masts: { x: number; z: number; r: number; top: number }[]
  defences: Record<'launchers' | 'radars' | 'guns', T.Vector3[]>
  movers?: Mover[]
}

/** A movable vehicle. The caller sets root position/rotation. */
export interface Craft {
  root: T.Group
  half: T.Vector3
  /** throttle 0..1, damage 0..1, plus rolling wheels, rotors, control surfaces, gear, lamps. */
  update(
    dt: number,
    state: { throttle: number; damage: number; pitch?: number; roll?: number; lamps?: number },
  ): void
  dispose(): void
}
export type CraftName =
  | 'fighter' // the player's original twin-tail jet, named Tern
  | 'interceptor' // the rival jet, clearly different silhouette
  | 'warden' // the player's surveillance drone
  | 'quad' // small enemy quadcopter
  | 'raider' // enemy one-way attack drone
  | 'lifter' // civil rescue heavy-lift hexacopter with an underslung winch
  | 'car'
  | 'van'
  | 'pickup'
  | 'truck'
  | 'scooter'
  | 'launcher' // surface-to-air missile truck
  | 'radar' // rotating radar truck
  | 'gun' // emplaced twin-barrel anti-aircraft gun with a low sandbag ring
  | 'skiff' // small fast boat
  | 'ferry'
  | 'freighter'
  | 'corvette' // corvette = rival warship
export type MakeCraft = (name: CraftName, variant?: number) => Craft

export type Blast = 'cannon' | 'small' | 'bomb' | 'secondary' | 'fuel'
export interface Effects {
  root: T.Object3D
  explode(at: T.Vector3, type: Blast, surface: 'ground' | 'water' | 'air' | 'concrete'): void
  /** Lasting fire and smoke column. Returns a stop function. */
  burn(at: T.Vector3, size: number, seconds: number): () => void
  /** Glowing shell from a to b, taking `seconds`. */
  tracer(a: T.Vector3, b: T.Vector3, seconds: number, colour?: string): void
  /** Exhaust trail behind a missile. Call add() each frame, then end(). */
  trail(kind: 'missile' | 'sam' | 'damage'): { add(at: T.Vector3): void; end(): void }
  flare(at: T.Vector3, velocity: T.Vector3): void
  /** Blood spray and a ground stain, scaled by size 0..1. */
  wound(at: T.Vector3, direction: T.Vector3, size: number): void
  /** 0 none .. 1 heavy, falling around the eye, streaked by its velocity. */
  rain(amount: number, eyeVelocity: T.Vector3): void
  /** lines = height of the drawn scene in pixels, so thin streaks keep their width */
  update(dt: number, camera: T.Camera, lines?: number): void
  clear(): void
  dispose(): void
}

export type RadioLine = {
  id: string
  who:
    | 'Overwatch'
    | 'Analyst'
    | 'Lead'
    | 'Wing'
    | 'Warning'
    | 'Watch'
    | 'Rook'
    | 'Mace'
    | 'Guard'
    | 'Witness'
    | 'Vale'
    | 'Orin'
  text: string
}
export type Cue =
  | 'click'
  | 'lock'
  | 'locked'
  | 'launch'
  | 'cannon'
  | 'blast'
  | 'blastFar'
  | 'jam'
  | 'flare'
  | 'evidence'
  | 'fail'
  | 'win'
  | 'samWarning'
  | 'bombAway'
/** What a low camera can hear of the street. World metres. */
export interface Nearby {
  /** The listening camera; only its world matrix is read */
  camera: { matrixWorld: { elements: ArrayLike<number> } }
  /** Surface height; below 0 is water */
  height(x: number, z: number): number
  /**
   * Vehicles about; the closest few that are moving are heard. Pass the same object for the same vehicle
   * each time: a voice follows its vehicle by that.
   */
  cars?: readonly { x: number; y?: number; z: number; speed: number; dead?: boolean }[]
  /** 1 at night, 0 by day */
  night?: number
  /** 1 for the main view, less for the small rear monitor */
  level?: number
}
export interface Sound {
  /** Must be called from a click. */
  start(): void
  cue(name: Cue, volume?: number, pan?: number): void
  /** Queues radio speech with squelch; resolves when it ends. Always also shown as a caption by the HUD. */
  say(line: RadioLine): Promise<void>
  /** `onboard` only matters to Kite 6: its own camera rather than the chase camera */
  engine(kind: 'drone' | 'jet' | 'kite' | 'none', throttle: number, speed: number, onboard?: boolean): void
  /** Call every frame while a low camera is up. It fades away by itself when the calls stop. */
  nearby?(scene: Nearby | null): void
  ambience(kind: 'city' | 'sea' | 'storm' | 'none'): void
  music(mood: 'watch' | 'hunt' | 'strike' | 'calm' | 'none'): void
  volume(kind: 'master' | 'voice' | 'music' | 'effects', value: number): void
  dispose(): void
}
