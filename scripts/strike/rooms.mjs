/** Writes compact Cycles job descriptions from the actual, playable rooms. */
import { mkdirSync, writeFileSync } from 'node:fs'
import { raids } from '../../src/strike/raids/campaign.ts'
import { makeLayout } from '../../src/strike/raids/layout.ts'
import { fixture, resolution, surfaces } from '../../src/strike/raids/surfaces.ts'
import { presets } from '../../src/strike/weather.ts'
const out = process.argv[2] || 'work/qa/rooms'
mkdirSync(out, { recursive: true })
for (const raid of raids) {
  const p = makeLayout(raid)
  const { density, faces } = surfaces(p)
  const lights = p.cells.map((c) => fixture(c, p)).filter((l) => l.power > 0)
  const stuff = p.solid.filter((b) => b.finish === 'prop' || b.finish === 'terminal' || b.finish === 'file')
  // The game draws the sun itself. What it throws back off floors and walls belongs in the bake.
  const { sun, colour, power } = presets[raid.weather]
  const day = raid.weather === 'day' || raid.weather === 'dusk'
  const data = {
    id: raid.id,
    sun: day ? { bearing: sun[0], up: sun[1], colour, power } : null,
    weather: raid.weather,
    resolution,
    lights,
    stuff,
    faces: faces.map((f) => ({ p: f.points, uv: f.uv, m: f.block.finish })),
  }
  writeFileSync(out + '/' + raid.id + '.json', JSON.stringify(data))
  console.log(raid.id, density, faces.length, lights.length)
}
