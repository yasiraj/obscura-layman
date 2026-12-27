/** One first-person mission: turns the simulation into a picture, a sound and a display. */
import * as T from 'three'
import { lines } from '../script'
import type { Flight, Stage, Tools } from '../stage'
import { clamp, lerp } from '../util'
import { makeWeather } from '../weather'
import { makeAir } from './air'
import type { BodyPose, Equipment, HandPose } from './art'
import { arsenal, raidFor } from './campaign'
import { makeDressing } from './dressing'
import { makeFigure, strideLength, warmFigures } from './figures'
import { makeFittings } from './fittings'
import { makeHands } from './hands'
import { bearing, distance, type Point } from './layout'
import { makeLens, type LensFrame } from './lens'
import type { RaidView } from './overlay'
import { captive, chest, knee, type Person } from './people'
import { makeProbes } from './probes'
import { makeSimulation, type Intent, type RaidEvent } from './simulation'
import { makeSurround } from './surround'
import { makeWalls } from './walls'

/** The storm sky is a daytime one. These missions happen after dark or before dawn: strength of the sky, and its fog. */
const gloom: Record<string, [number, string]> = {
  pier: [0.075, '#131b22'],
  pumps: [0.11, '#18222a'],
  cold: [0.3, '#2c363e'],
}
const haze: Record<string, number> = { day: 0.0035, dusk: 0.006, night: 0.007, storm: 0.012 }
/** Lines that answer what the player just did. They cannot wait in a queue. */
const instant = new Set(['rook-drop', 'rook-surrender', 'rook-stop', 'rook-head', 'rook-reload'])
const yes = (v: boolean) => (v ? 1 : 0)

export async function makeRaid(
  tools: Tools,
  progress: (f: number) => void,
): Promise<Flight & { debug: object }> {
  const { renderer, assets, hud, sound, input, settings } = tools
  const raid = raidFor(settings.raid)
  const scene = new T.Scene()
  const camera = new T.PerspectiveCamera(68, innerWidth / innerHeight, 0.035, 320)
  camera.rotation.order = 'YXZ'
  scene.add(camera)
  const still = matchMedia('(prefers-reduced-motion: reduce)')
  const breathe = () => new Promise<void>((r) => setTimeout(r, 0))

  const events: RaidEvent[] = []
  const game = makeSimulation(raid, settings.difficulty, settings.gear ?? raid.gear, (e) => void events.push(e))
  const { plan, nav, player, state, eye, actors, partner } = game
  const own: { dispose(): void }[] = []
  const keep = <X extends { dispose(): void }>(x: X) => (own.push(x), x)
  const discard = () => {
    for (const x of own.splice(0).reverse()) x.dispose()
  }
  try {
    const sky = keep(makeWeather(renderer, scene, assets))
    await sky.set(raid.weather)
    progress(0.12)
    const snow = raid.id === 'ridge'
    ;(scene.fog as T.FogExp2).density = snow ? 0.022 : haze[raid.weather]
    for (const o of scene.children) if (o instanceof T.HemisphereLight) o.intensity *= 0.25
    const sun = sky.state.sun
    if (raid.weather === 'storm') sun.intensity *= 0.35
    const dome = scene.children.find(
      (o): o is T.Mesh<T.BufferGeometry, T.ShaderMaterial> =>
        (o as T.Mesh).material instanceof T.ShaderMaterial,
    )
    if (raid.weather === 'night') {
      if (dome) dome.material.uniforms.power.value *= 0.5
      ;(scene.fog as T.FogExp2).color.multiplyScalar(0.45)
    }
    const dark = gloom[raid.id]
    if (dark) {
      const [power, fog] = dark
      if (dome) {
        dome.material.uniforms.power.value *= power
        dome.material.uniforms.fog.value.set(fog)
      }
      scene.fog!.color.set(fog)
      scene.environmentIntensity *= power
      sun.intensity *= power
      for (const o of scene.children) if (o instanceof T.HemisphereLight) o.intensity *= power
    }
    const box = sun.shadow.camera
    Object.assign(box, { left: -17, right: 17, top: 17, bottom: -17, near: 1, far: 130 })
    box.updateProjectionMatrix()
    sun.shadow.bias = -0.00025
    sun.shadow.normalBias = 0.022

    const lens = keep(makeLens(renderer))
    const walls = keep(await makeWalls(plan, assets))
    scene.add(walls.root)
    progress(0.35)
    await breathe()
    const air = keep(makeAir(game))
    scene.add(air.root)
    const field = air.root.userData.level as { field: T.Data3DTexture; mask: T.Texture }
    const probes = makeProbes(plan, field.field, field.mask)
    if (raid.weather === 'night') probes.open.setScalar(0.8)
    if (dark) probes.open.set(0.4 + dark[0], 0.43 + dark[0], 0.5 + dark[0])
    probes.all(walls.root, true)
    progress(0.45)
    await breathe()
    const surround = keep(makeSurround(plan, assets))
    scene.add(surround.root)
    progress(0.6)
    await breathe()
    const fittings = keep(makeFittings(plan, nav))
    scene.add(fittings.root)
    const dressing = keep(makeDressing(plan.props, raid.seed))
    await (dressing.root.userData.ready as Promise<unknown> | undefined)
    scene.add(dressing.root)
    progress(0.72)
    await breathe()
    warmFigures()
    progress(0.8)
    await breathe()

    type Body = {
      person: Person
      figure: ReturnType<typeof makeFigure>
      pose: BodyPose
      stepped: number
      casts: T.Object3D[]
      casting: boolean
    }
    const cast: Body[] = []
    for (const person of actors) {
      const figure = keep(makeFigure(person.role, person.variant))
      const casts: T.Object3D[] = []
      figure.root.traverse((o) => o.castShadow && casts.push(o))
      scene.add(figure.root)
      cast.push({
        person,
        figure,
        casts,
        casting: true,
        stepped: person.step,
        pose: {
          time: 0,
          stride: person.id * 1.7,
          pace: 0,
          aim: 0,
          pitch: 0,
          crouch: yes(knee(person)),
          surrender: person.status === 'panic' ? 0.72 : 0,
          bound: yes(person.status === 'captive'),
          down: 0,
          flinch: 0,
          flash: 0,
          talk: 0,
        },
      })
      await breathe()
    }
    progress(0.92)
    const hands = keep(makeHands())
    camera.add(hands.root)
    for (const root of [air.root, fittings.root, dressing.root, hands.root, ...cast.map((b) => b.figure.root)])
      probes.all(root)

    // ---- soft shade under feet, where no lamp casts a live shadow
    const shade = new T.InstancedMesh(
      new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
        vertexShader:
          'varying vec2 u;void main(){u=uv*2.-1.;gl_Position=projectionMatrix*viewMatrix*modelMatrix*instanceMatrix*vec4(position,1.);}',
        fragmentShader:
          'varying vec2 u;void main(){float r=dot(u,u);gl_FragColor=vec4(0.,0.,0.,.56*pow(max(0.,1.-r),1.7));}',
      }),
      cast.length,
    )
    shade.frustumCulled = false
    shade.renderOrder = 3
    scene.add(shade)
    own.push({
      dispose: () => (shade.geometry.dispose(), (shade.material as T.Material).dispose(), shade.dispose()),
    })

    // ---- the area to hold
    const ring = new T.Mesh(
      new T.RingGeometry(5.28, 5.4, 96).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ color: '#f3c56c', transparent: true, opacity: 0.55, depthWrite: false }),
    )
    ring.position.y = 0.02
    ring.visible = false
    scene.add(ring)
    own.push({ dispose: () => (ring.geometry.dispose(), ring.material.dispose()) })

    // ---- light the player carries, and light that guns make
    const torch = keep(new T.SpotLight('#eaf3ff', 0, 34, 0.43, 0.75, 2))
    torch.castShadow = settings.quality !== 'low'
    torch.shadow.mapSize.setScalar(512)
    torch.shadow.camera.near = 0.45
    torch.shadow.bias = -0.0006
    torch.shadow.normalBias = 0.02
    torch.shadow.autoUpdate = false
    torch.shadow.needsUpdate = true
    const burst = keep(new T.PointLight('#ffc27a', 0, 13, 2))
    scene.add(torch, torch.target, burst)
    const lampAt = hands.root.getObjectByName('torch')
    const muzzle = hands.root.getObjectByName('muzzle')

    hud.mission(raid.name, 'Rook')
    hud.toast(`${raid.place}  ·  ${raid.time}`, 'info', 5)
    sound.engine('none', 0, 0)
    sound.ambience('none')
    sound.music('watch')
    sound.place(raid.weather, snow)
    input.state.ground = true

    // ---- sound in the world
    const inside = () =>
      !!plan.byCell.get(String.fromCharCode(65 + Math.floor(eye.x / 8)) + (Math.floor(eye.z / 8) + 1))?.inside
    let indoors = yes(inside())
    const floorAt = (p: Point) => {
      const r = plan.byCell.get(String.fromCharCode(65 + Math.floor(p.x / 8)) + (Math.floor(p.z / 8) + 1))
      return r?.floor === 'oak'
        ? 'wood'
        : r?.floor === 'snow' || r?.floor === 'soil'
          ? 'soft'
          : raid.weather === 'storm' && !r?.inside
            ? 'wet'
            : 'hard'
    }
    const where = (p: Point, reach = 7, amount = 1) => {
      const d = distance(p, eye)
      const near = d < 0.7
      const turn = bearing(eye, p) - player.yaw
      const open = near || nav.visible(eye, { x: p.x, y: 1.4, z: p.z })
      return {
        volume: (amount / (1 + (d / reach) ** 1.5)) * (open ? 1 : 0.62),
        pan: near ? 0 : Math.sin(turn) * 0.78,
        dull: clamp((open ? 0 : 0.42) + d * 0.007, 0, 0.8),
        inside: indoors > 0.5,
        floor: floorAt(p),
      } as const
    }
    function voice(id: string, from: number | undefined, urgent: boolean) {
      const line = lines[id]
      if (!line) return
      const radio = line.who === 'Watch'
      if (radio || (line.who === 'Rook' && !instant.has(id))) {
        // Small talk gives way to whoever is speaking.
        if (!urgent && sound.busy()) return
        void sound.say(line, !radio)
        return
      }
      const who = from === undefined ? null : actors[from]
      const w = who ? where(who, 11) : { volume: 0.9, pan: 0, dull: 0 }
      sound.near(line, {
        volume: Math.max(who?.role === 'partner' ? 0.5 : 0.14, w.volume),
        pan: w.pan * 0.8,
        dull: w.dull * 0.8,
      })
    }
    let kick = 0
    let glare = 0
    function hear(e: RaidEvent) {
      air.event(e)
      if (e.kind === 'voice') voice(e.id, e.from, e.urgent)
      else if (e.kind === 'done') sound.discardPending?.(...Object.keys(lines))
      else if (e.kind === 'note') hud.toast(e.text, e.tone, 2.8)
      else if (e.kind === 'burst') {
        burst.position.set(e.point.x, e.point.y + 0.5, e.point.z)
        burst.color.set('#fff3dd')
        glare = 1
        kick = Math.max(kick, clamp(1.4 - distance(e.point, eye) / 9))
      } else if (e.kind === 'sound') {
        sound.ground(e.cue, where(e.at, e.cue === 'stun' ? 14 : e.cue === 'alarm' ? 18 : 6, e.amount))
        if (e.cue === 'alarm') sound.music('strike')
      } else if (e.kind === 'fire') {
        const mine = e.source < 0
        const weapon = e.weapon === 'mace' ? 'compact' : e.weapon === 'guard' ? 'carbine' : e.weapon
        sound.ground('shot', { ...where(mine ? eye : e.from, 12), weapon })
        const glass = e.hit?.finish === 'glass'
        if (glass) sound.ground('glass', where(e.to, 9))
        else if (e.hit) sound.ground('impact', where(e.to, 5, 0.8))
        if (!mine && actors[e.source] !== partner)
          sound.ground('snap', { ...where(e.to, 4), pan: Math.sign(player.yaw) * 0.3 })
        if (!mine) {
          burst.position.set(e.from.x, e.from.y, e.from.z)
          burst.color.set('#ffb765')
          glare = Math.max(glare, 0.22)
        }
      }
    }

    const at = new T.Vector3()
    const look = new T.Vector3()
    const turn = new T.Matrix4()
    const aimed = new T.Vector3()
    const project = (p: Point, y: number) => {
      at.set(p.x, y, p.z).applyMatrix4(camera.matrixWorldInverse)
      const behind = at.z > -0.05
      at.applyMatrix4(camera.projectionMatrix)
      return { x: ((at.x + 1) / 2) * innerWidth, y: ((1 - at.y) / 2) * innerHeight, behind }
    }
    const handPose: HandPose = {
      weapon: game.equipment().kind as Equipment,
      time: 0,
      aim: 0,
      pace: 0,
      stride: 0,
      sprint: 0,
      recoil: 0,
      flash: 0,
      reload: -1,
      lower: 0,
      swayX: 0,
      swayY: 0,
      lean: 0,
      torch: false,
      night: false,
    }
    const frame: LensFrame = {
      time: 0,
      dt: 0,
      quality: 'medium',
      scale: 1,
      exposure: 1,
      night: false,
      rain: 0,
      injury: 0,
      flash: 0,
      aim: 0,
      sprint: 0,
      focus: 5,
      reduced: false,
    }
    /** Everything is drawn once while the loading screen is up: later nothing has to be uploaded in the middle of a step. */
    function drawAll() {
      const undo: (() => void)[] = []
      scene.traverse((o) => {
        if (o instanceof T.Light) return
        const { visible, frustumCulled } = o
        undo.push(() => Object.assign(o, { visible, frustumCulled }))
        o.visible = true
        o.frustumCulled = false
        if (o instanceof T.LOD) {
          o.autoUpdate = false
          undo.push(() => (o.autoUpdate = true))
        }
      })
      lens.render(scene, camera, frame)
      for (const f of undo) f()
    }
    let time = 0
    let count = 0
    let tucked = 0
    let eyes = 0
    let sway = { x: 0, y: 0 }
    let lit = raid.id === 'surgery' ? 0 : 1
    const powered = () => raid.orders.every((o, i) => o.kind !== 'power' || game.intel[i])
    const hasPower = raid.orders.some((o) => o.kind === 'power')
    const warm = new T.Vector3(1, 1, 1)

    /** The eye settles on the light in front of it, slowly toward dark and quickly toward bright. */
    function adapt(dt: number) {
      const s = game.sight(1)
      const dx = s.x - eye.x,
        dz = s.z - eye.z
      const reach = nav.cast(eye, { x: eye.x + dx * 14, y: eye.y, z: eye.z + dz * 14 }).t * 14
      let sum = 0
      for (const f of [0, 0.35, 0.7, 0.95])
        sum += Math.log(probes.level(eye.x + dx * reach * f, 1.5, eye.z + dz * reach * f) + 0.004)
      const light = Math.exp(sum / 4) + (player.torch ? 0.05 : 0)
      const want = clamp(
        1.18 * (0.55 / light) ** 0.72,
        0.6,
        indoors < 0.5 && (dark || raid.weather === 'night') ? 1.9 : 3.1,
      )
      eyes = eyes ? lerp(eyes, want, 1 - Math.exp(-dt * (want < eyes ? 3.4 : 1.5))) : want
      return eyes * (player.night ? 2.4 : 1)
    }

    function read(dt: number): Partial<Intent> {
      const o = input.look(dt)
      const sens = 0.0021 * lerp(1, camera.fov / 82, player.aim)
      const yaw = o.x * sens
      const pitch = -o.y * sens
      const k = 1 - Math.exp(-dt * 14)
      const rate = dt > 0 ? 0.09 / dt : 0
      sway = { x: lerp(sway.x, clamp(yaw * rate, -1, 1), k), y: lerp(sway.y, clamp(pitch * rate, -1, 1), k) }
      const slot = input.hit('Digit1') ? 0 : input.hit('Digit2') ? 1 : player.slot
      return {
        yaw,
        pitch,
        forward: input.axis(['KeyS', 'ArrowDown'], ['KeyW', 'ArrowUp']),
        right: input.axis(['KeyA', 'ArrowLeft'], ['KeyD', 'ArrowRight']),
        lean: input.axis(['KeyQ'], ['KeyE']),
        aim: input.state.aim || input.held('AltLeft'),
        sprint: input.held('ShiftLeft', 'ShiftRight'),
        fire: input.state.fire,
        tap: input.hit('Fire'),
        use: input.held('KeyF'),
        crouch: input.hit('KeyC'),
        torch: input.hit('KeyT'),
        night: input.hit('KeyN'),
        switch: slot !== player.slot || Math.abs(input.state.wheel) > 0.4,
        reload: input.hit('KeyR'),
        shout: input.hit('KeyV'),
        stun: input.hit('KeyG'),
        heal: input.hit('KeyH'),
        partner: input.hit('KeyB'),
        map: input.hit('KeyM'),
      }
    }

    function people(dt: number) {
      const k = 1 - Math.exp(-dt * 9)
      for (const [i, b] of cast.entries()) {
        const a = b.person
        b.figure.root.visible = a.active
        turn.makeScale(0, 0, 0)
        if (a.active) {
          const o = b.pose
          const down = a.status === 'down'
          const pace = clamp(a.speed / 4.25)
          o.time = time + a.id * 3.1
          o.stride += ((a.step - b.stepped) / strideLength(pace)) * Math.PI * 2
          b.stepped = a.step
          o.pace = lerp(o.pace, pace, k)
          o.aim = a.aim
          const goal = a === partner ? null : eye
          o.pitch = goal && a.aim > 0.3 ? clamp(Math.atan2(goal.y - 1.45, distance(a, goal)), -0.6, 0.6) : 0
          const kneel = knee(a) || (a === partner && player.crouched && a.speed < 0.4)
          o.crouch = lerp(o.crouch, down ? 0 : kneel ? 1 : a.status === 'stunned' ? 0.42 : 0, k * 0.6)
          o.surrender = lerp(o.surrender, a.status === 'yield' ? 1 : a.status === 'panic' ? 0.72 : 0, k * 0.8)
          o.bound = lerp(o.bound, a.status === 'bound' || a.status === 'captive' ? 1 : 0, k * 0.7)
          o.down = lerp(o.down, yes(down), 1 - Math.exp(-dt * 5.2))
          o.flinch = a.status === 'stunned' ? 0.55 + 0.3 * Math.sin(time * 5 + a.id) : a.flinch
          o.flash = a.flash
          o.talk = clamp(a.talk)
          const r = b.figure.root
          r.position.set(a.x, 0, a.z)
          r.rotation.y = -a.facing
          b.figure.update(o, dt)
          const near = distance(a, eye) < 15
          if (near !== b.casting) for (const m of b.casts) m.castShadow = near
          b.casting = near
          const wide = lerp(0.95, 1.5, Math.max(o.down, o.crouch * 0.4))
          turn
            .makeScale(wide, 1, lerp(wide, 2.1, o.down))
            .premultiply(new T.Matrix4().makeRotationY(-a.facing))
            .setPosition(a.x, 0.012, a.z)
        }
        shade.setMatrixAt(i, turn)
      }
      shade.instanceMatrix.needsUpdate = true
    }

    const view: RaidView = {
      game,
      goal: null,
      mate: null,
      spread: 4,
      weapon: '',
      capacity: 30,
      still: still.matches,
    }
    const flight = {
      done: null as Flight['done'],
      stage: { camera, scene, world: { root: walls.root } } as unknown as Stage,
      update(dt: number) {
        time += dt
        count++
        game.advance(flight.drive ? flight.drive(dt) : read(dt), dt)
        for (const e of events.splice(0)) hear(e)
        const reduced = still.matches
        const quality = tools.post.quality as LensFrame['quality']

        // ---- the eye
        const bob = reduced ? 0 : player.pace * (1 - player.aim * 0.82)
        kick = Math.max(0, kick - dt * 1.8)
        const quake = reduced ? 0 : kick * kick * 0.02
        camera.position.set(eye.x, eye.y + Math.abs(Math.sin(player.stride)) * 0.024 * bob - 0.012 * bob, eye.z)
        camera.rotation.set(
          player.pitch + player.lift + Math.sin(time * 61) * quake,
          -player.yaw + Math.cos(time * 47) * quake,
          -player.lean * 0.085 + Math.sin(player.stride) * 0.0032 * bob + player.pain * 0.016,
        )
        const fov = lerp(68, 49, player.aim) + (reduced ? 0 : player.sprint * 3.5)
        if (Math.abs(fov - camera.fov) > 0.01) {
          camera.fov = fov
          camera.updateProjectionMatrix()
        }
        camera.updateMatrixWorld()
        // Beside a wall the weapon is held in, but stays in sight.
        const busy = state.map || player.swap > 0.08 || player.healing > 0 || state.work > 0
        tucked = lerp(tucked, yes(!busy), 1 - Math.exp(-dt * 14))
        Object.assign(handPose, {
          weapon: game.equipment().kind,
          time,
          aim: player.aim,
          pace: player.pace,
          stride: player.stride,
          sprint: player.sprint,
          recoil: player.recoil,
          flash: player.flash,
          reload: player.reload,
          lower: state.map ? 1 : player.lower * (1 - 0.55 * tucked),
          swayX: reduced ? 0 : sway.x,
          swayY: reduced ? 0 : sway.y,
          lean: player.lean,
          torch: player.torch,
          night: player.night,
        })
        hands.update(handPose, dt)
        people(dt)
        fittings.update({ objective: state.objective, bonus: state.bonus, time, done: game.intel }, game.evac())

        // ---- power
        lit = lerp(lit, yes(!hasPower || powered()), 1 - Math.exp(-dt * 1.4))
        if (hasPower) {
          const on = lit > 0.02 && lit < 0.6 && Math.sin(time * 47) > 0.2 ? lit * 0.5 : lit
          if (raid.id === 'surgery')
            probes.pure.set(lerp(0.95, 2, on), lerp(0.17, 2.25, on), lerp(0.11, 2.35, on), lerp(0.82, 1, on))
          else probes.gain.copy(warm.set(0.42, 0.44, 0.48)).lerp(at.set(1.08, 1.08, 1.08), on)
        }

        // ---- sun, torch and flashes
        const toSun = sky.state.direction
        const texel = 34 / sun.shadow.mapSize.x
        camera.getWorldDirection(look)
        aimed.set(eye.x + look.x * 9, 0, eye.z + look.z * 9)
        aimed.x = Math.round(aimed.x / texel / 8) * texel * 8
        aimed.z = Math.round(aimed.z / texel / 8) * texel * 8
        sun.target.position.copy(aimed)
        sun.position.copy(aimed).addScaledVector(toSun, 62)
        torch.intensity = player.torch ? 46 : 0
        torch.shadow.autoUpdate = player.torch
        ;(lampAt ?? camera).getWorldPosition(torch.position)
        const s = game.sight(12)
        torch.target.position.set(s.x, s.y - 0.12, s.z)
        glare = Math.max(0, glare - dt * (glare > 0.4 ? 5 : 8))
        if (player.flash > 0.05) {
          ;(muzzle ?? camera).getWorldPosition(burst.position)
          burst.position.addScaledVector(look, 0.25)
          burst.color.set('#ffbd74')
        }
        burst.intensity = Math.max(player.flash * (game.equipment().kind === 'compact' ? 1.1 : 2.8), glare * 46)
        ring.visible = state.station
        if (state.station) ring.position.set(game.active().x, 0.02, game.active().z)

        sky.update(dt)
        surround.update(dt, time, camera.position)
        air.update(dt, camera, toSun, quality, reduced)
        indoors = lerp(indoors, yes(inside()), 1 - Math.exp(-dt * 3.2))
        if (count % 12 === 0) sound.feel(indoors, 0.5 + 0.5 * Math.sin(time * 0.31) * Math.sin(time * 0.13 + 1))

        // ---- picture
        air.root.visible = false
        if (quality === 'high' || (quality === 'medium' && count % 2 === 0))
          walls.reflect(renderer, scene, camera, true)
        else if (quality === 'low') walls.reflect(renderer, scene, camera, false)
        air.root.visible = true
        Object.assign(frame, {
          time,
          dt,
          quality,
          scale: tools.scale ?? 1,
          exposure: adapt(dt),
          night: player.night,
          rain: raid.weather === 'storm' && !snow ? 1 - indoors : 0,
          injury: clamp(1 - player.health / 62) * 0.85 + player.pain * 0.15,
          flash: player.blind,
          aim: player.aim,
          sprint: player.sprint,
          focus: Math.max(0.6, nav.cast(eye, game.sight(60)).t * 60),
          reduced,
        })
        if (count === 1) drawAll()
        lens.render(scene, camera, frame)

        // ---- display
        const goal = game.target()
        const box = game.evac() ? null : game.active()
        const high = game.evac()
          ? 1.1
          : box!.person
            ? chest(actors.find((a) => a.order === state.objective)!).y + 0.62
            : box!.box.h + 0.34
        view.goal = state.finished ? null : { ...project(goal, high), distance: distance(eye, goal), text: '' }
        view.mate =
          distance(eye, partner) > 6 || partner.status === 'down'
            ? project(partner, partner.status === 'down' ? 0.7 : 2.02)
            : null
        view.weapon = arsenal[game.equipment().kind].name
        view.capacity = arsenal[game.equipment().kind].capacity
        view.spread =
          (4 + 15 * (0.17 + player.pace * 0.6) * (1 - player.aim) + player.recoil * 7) * (innerHeight / 900)
        hud.raid(view, dt)
        if (player.pain > 0.9) hud.damage(0.55)
        const rows = raid.orders.map((o, i) => ({
          text: o.task,
          done: game.intel[i],
          progress: state.station && i === state.objective ? state.stationProgress : 0,
        }))
        const extra = { text: 'Optional  /  ' + raid.extra.label, done: state.bonus, progress: 0 }
        hud.objectives(
          game.evac()
            ? [{ text: 'Reach the extraction point', done: false, progress: 0 }, extra]
            : [...rows.slice(Math.max(0, Math.min(state.objective, rows.length - 3))).slice(0, 3), extra],
        )
        hud.hints(
          state.map || time > 34
            ? []
            : time < 12
              ? [
                  ['W A S D', 'Move'],
                  ['Shift', 'Run'],
                  ['C', 'Crouch'],
                  ['Right click', 'Aim'],
                  ['F', 'Hold to act'],
                ]
              : time < 23
                ? [
                    ['V', 'Order hands up'],
                    ['G', 'Stun'],
                    ['B', 'Mace wait'],
                    ['Q E', 'Lean'],
                  ]
                : [
                    ['M', 'Floor plan'],
                    ['N', 'Night vision'],
                    ['T', 'Torch'],
                    ['H', 'Medkit'],
                  ],
        )
        if (state.finished && state.ending <= 0) flight.done = 'over'
      },
      /** The test driver plays through here with the same moves a person has. */
      drive: null as null | ((dt: number) => Partial<Intent>),
      debrief: () => game.result(),
      dispose() {
        input.state.ground = false
        sound.place(null)
        scene.environment = null
        discard()
      },
      debug: { game, scene, camera, probes, cast, frame, air, fittings, walls, surround, lens, sky, captive },
    }
    return flight
  } catch (e) {
    discard()
    throw e
  }
}
