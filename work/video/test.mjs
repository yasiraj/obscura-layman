import { run } from './runtime.mjs'
import fs from 'node:fs/promises'
await fs.mkdir('work/qa', { recursive: true })
await run(async (draw) => {
  const width = Number(process.env.WIDTH) || 1600,
    height = Number(process.env.HEIGHT) || 900
  for (const x of process.argv.slice(2)) {
    const [n = '1', t = '0', mode = 'drone', zoom = '1', sensor = 'color', orbit = '0'] = x.split(',')
    const now = performance.now()
    const { bytes, metrics } = await draw(+n, +t, width, height, {
      mode,
      zoom: +zoom,
      sensor,
      orbit: +orbit,
      program: !!process.env.PROGRAM,
    })
    const file = 'work/qa/' + x + '.jpg'
    await fs.writeFile(file, bytes)
    const { ship, droneScreen, bow, stern, hfov, depression } = metrics
    console.log(
      file,
      Math.round(performance.now() - now) + 'ms',
      JSON.stringify({ ship, droneScreen, bow, stern, hfov, depression }, (_, v) =>
        typeof v === 'number' ? +v.toFixed(3) : v,
      ),
    )
  }
})
