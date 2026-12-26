// The convoy inside the real stage, city and vehicle models.
import * as T from 'three'
import { loadAssets } from '../../src/strike/assets'
import { makeCity } from '../../src/strike/city'
import { makeCrafts } from '../../src/strike/craft'
import { makeEffects } from '../../src/strike/effects'
import { makeConvoy, type Convoy, type ConvoyKind } from '../../src/strike/operations/convoy'
import { makeRoute } from '../../src/strike/operations/route'
import { makeStage } from '../../src/strike/stage'

const renderer = new T.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true })
renderer.setSize(1440, 810)
renderer.shadowMap.enabled = true
renderer.toneMapping = T.ACESFilmicToneMapping
document.body.append(renderer.domElement)
const assets = await loadAssets(() => {})
;(window as any).shot = async (
  kind: ConvoyKind,
  weather: any,
  seconds: number,
  view: [number, number, number],
) => {
  const tools: any = {
    renderer,
    assets,
    hud: {},
    sound: { cue() {}, say() {} },
    mission: { take: () => ({ orders: [], lines: [] }), harm() {}, destroyed() {} },
    post: { height: 810, render: (s: T.Scene, c: T.Camera) => renderer.render(s, c) },
  }
  const stage = await makeStage(tools, weather, makeCity, makeCrafts, makeEffects)
  const route = makeRoute(stage.world.roads, 3, 1200)
  const convoy: Convoy = makeConvoy(stage as any, route, { seed: 3, kind, speed: 11, count: 3 })
  stage.camera.near = 0.5
  stage.camera.fov = 42
  stage.camera.updateProjectionMatrix()
  let lead = convoy.units[0].target
  for (let i = 0; i < seconds * 30; i++) {
    stage.camera.position.copy(lead.position).y += 60
    convoy.update(1 / 30, true)
    stage.advance(1 / 30)
  }
  lead = convoy.units[1].target
  const h = lead.heading
  const [ahead, right, up] = view
  stage.camera.position.set(
    lead.position.x + Math.sin(h) * ahead + Math.cos(h) * right,
    lead.position.y + up,
    lead.position.z - Math.cos(h) * ahead + Math.sin(h) * right,
  )
  stage.camera.lookAt(lead.position)
  for (let i = 0; i < 3; i++) stage.draw(1 / 30, lead.position, 60)
  const url = renderer.domElement.toDataURL('image/jpeg', 0.88)
  stage.dispose()
  return url
}
;(window as any).ready = true
