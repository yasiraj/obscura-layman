/** Real-time, skippable Meridian cutscenes, played in the live city. */
import * as T from 'three'
import type { Craft, Target, RadioLine } from '../contract'
import type { MetroCity } from '../metro/atlas'
import type { Stage } from '../stage'
import timings from '../assets/voice/timings.json'
import { makeCinema } from './cinema'
import { makeShots, runtime, type Kind, type Shot } from './shots'

export type Info = {
  title: string
  number: number
  seed: number
  intro: string
  ending: string
  callsign: string
  series?: string
}

/** Presses in the first moments belong to whatever started the cutscene. */
const GRACE = 0.35
const FADE = 0.26

/** At most two captions, broken between sentences. */
export function pages(text: string): string[] {
  const said = text.match(/[^.!?]+[.!?]+["'”’]?|[^.!?]+$/g)?.map((t) => t.trim()) ?? []
  if (said.length < 2 || text.length < 90) return text ? [text.trim()] : []
  let cut = 1,
    best = Infinity
  for (let i = 1; i < said.length; i++) {
    const off = Math.abs(said.slice(0, i).join(' ').length - text.length / 2)
    if (off < best) ((best = off), (cut = i))
  }
  return [said.slice(0, cut).join(' '), said.slice(cut).join(' ')]
}

/** The initial title card is silent. Leave time for the radio gate and the last syllable. */
export function spokenRuntime(kind: Kind, text: string, firstShare: number, id?: string) {
  const duration = id ? (timings as Record<string, number>)[id] / 1000 : 0
  const first = kind === 'intro' ? firstShare : 0
  const airTime = duration ? (duration + 0.78) / Math.max(0.3, 1 - first) : 0
  return Math.max(runtime(kind, text), airTime)
}

export function makeDirector(stage: Stage<MetroCity>, info: Info) {
  const { camera } = stage
  const canvas = stage.tools.renderer.domElement
  const cinema = makeCinema(canvas.parentElement!)
  const eye = new T.Vector3(),
    look = new T.Vector3(),
    at = new T.Vector3()
  let playing: {
    kind: Kind
    shots: Shot[]
    total: number
    time: number
    speaker: string
    voice?: RadioLine
    text: string[]
    before: {
      position: T.Vector3
      quaternion: T.Quaternion
      up: T.Vector3
      fov: number
      near: number
      far: number
      shake: number
      rumble: number
    }
    warden: Craft | null
    still: boolean
  } | null = null

  function end() {
    if (!playing) return
    const { before, warden } = playing
    playing = null
    warden?.root.removeFromParent()
    warden?.dispose()
    camera.position.copy(before.position)
    camera.quaternion.copy(before.quaternion)
    camera.up.copy(before.up)
    camera.fov = before.fov
    camera.near = before.near
    camera.far = before.far
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    stage.state.shake = before.shake
    stage.state.rumble = before.rumble
    cinema.show(false)
  }

  function play(kind: Kind, focus: T.Vector3, subject?: Target, line?: string, voice?: RadioLine) {
    end()
    const said =
      line ??
      { intro: info.intro, turn: '', win: info.ending, loss: 'The operation was lost. Regroup and go again.' }[
        kind
      ]
    const shots = makeShots({
      world: stage.world,
      surface: stage.surface,
      focus,
      subject,
      number: info.number,
      seed: info.seed,
      kind,
    })
    if (voice) stage.tools.sound.prepare?.(voice)
    const length = shots.reduce((sum, s) => sum + s.seconds, 0)
    const total = spokenRuntime(kind, said, shots[0].seconds / length, voice?.id)
    const scale = total / length
    for (const s of shots) s.seconds *= scale
    let warden: Craft | null = null
    if (shots.some((s) => s.craft)) {
      warden = stage.make('warden')
      warden.root.name = 'cinematic-warden'
      warden.root.visible = false
      warden.root.rotation.order = 'YXZ'
      stage.scene.add(warden.root)
    }
    playing = {
      kind,
      shots,
      total,
      time: 0,
      speaker:
        voice?.who ?? (kind === 'intro' || kind === 'turn' ? info.callsign : (info.series ?? 'Meridian')),
      voice,
      text: kind === 'intro' ? pages(said) : said ? [said] : [],
      before: {
        position: camera.position.clone(),
        quaternion: camera.quaternion.clone(),
        up: camera.up.clone(),
        fov: camera.fov,
        near: camera.near,
        far: camera.far,
        shake: stage.state.shake,
        rumble: stage.state.rumble,
      },
      warden,
      still: typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches,
    }
    cinema.open(kind)
    cinema.caption('', '')
    cinema.frame(1, 0)
    if (kind === 'turn') stage.tools.sound.cue('evidence', 0.3)
    if (kind === 'win') stage.tools.sound.cue('win', 0.35)
    if (kind === 'loss') stage.tools.sound.cue('fail', 0.35)
  }

  function words(p: NonNullable<typeof playing>, index: number) {
    const city = stage.world.plan?.spec
    const number = `Operation ${String(info.number).padStart(2, '0')}`
    const first = p.shots[0].seconds
    const opening = p.kind === 'intro' && p.time < first
    const closing = (p.kind === 'win' || p.kind === 'loss') && index === p.shots.length - 1
    cinema.card(
      opening && p.time > 0.3
        ? {
            eyebrow: `${info.series ?? 'Meridian'} · ${number}`,
            title: info.title,
            meta: city ? `${city.name} · ${city.region}` : info.callsign,
          }
        : closing
          ? {
              eyebrow: `${info.series ?? 'Meridian'} · ${number}`,
              title: p.kind === 'win' ? 'Operation complete' : 'Operation lost',
              meta: info.title,
            }
          : null,
    )
    // The closing card sits high, so the last words stay up long enough to be read.
    if (opening || p.time < 0.14 || !p.text.length) return cinema.caption('', '')
    if (p.voice) {
      void stage.tools.sound.say(p.voice)
      p.voice = undefined
    }
    const from = p.kind === 'intro' ? first : 0.3
    const progress = (p.time - from) / (p.total - from)
    const page =
      p.text.length === 2 && progress > p.text[0].length / (p.text[0].length + p.text[1].length) ? 1 : 0
    cinema.caption(p.speaker, p.text[Math.max(0, Math.min(p.text.length - 1, page))])
  }

  /** True when it has drawn the frame; false once over, with the camera put back. */
  function update(dt: number, skip: boolean): boolean {
    const p = playing
    if (!p) return false
    const step = Math.max(0, Math.min(0.1, dt))
    p.time += step
    if ((skip && p.time > GRACE) || p.time >= p.total) {
      end()
      return false
    }
    let index = 0,
      start = 0
    while (index < p.shots.length - 1 && p.time >= start + p.shots[index].seconds)
      start += p.shots[index++].seconds
    const shot = p.shots[index]
    const into = p.time - start
    const u = p.still ? 0.5 : Math.min(1, into / shot.seconds)
    const fov = shot.pose(u, eye, look)
    if (p.warden) {
      p.warden.root.visible = !!shot.craft
      if (shot.craft) {
        const { heading, bank } = shot.craft(u, at)
        p.warden.root.position.copy(at)
        p.warden.root.rotation.set(0, -heading, bank)
        p.warden.update(step, { throttle: 0.72, damage: 0, lamps: 1 })
      }
    }
    camera.position.copy(eye)
    camera.up.set(0, 1, 0)
    camera.lookAt(look)
    camera.fov = fov
    camera.near = shot.near
    camera.far = 60000
    camera.updateProjectionMatrix()
    // A blast during the cutscene must not rattle a composed frame.
    stage.state.shake = stage.state.rumble = 0
    words(p, index)
    // Dip to black between shots, open from black, and leave the last frame clear.
    const tail = index < p.shots.length - 1 ? (shot.seconds - into) / FADE : 1
    cinema.frame(1 - Math.min(into / (index ? FADE : 0.6), tail, 1), p.time / p.total)
    stage.draw(step, look, shot.span)
    return true
  }

  return {
    play,
    update,
    get active() {
      return !!playing
    },
    /** Hides the glass while a pause or result screen is up, without losing the place. */
    show(on: boolean) {
      cinema.show(on && !!playing)
    },
    dispose() {
      end()
      cinema.dispose()
    },
  }
}
export type Director = ReturnType<typeof makeDirector>
