// node src/strike/raids/dressing/bake/bake.mjs <folder of scans> <scratch folder>
// Rebuilds surfaces-*.webp, signs.webp and sheet.ts. Needs cwebp. Scans are Poly Haven CC0, 1k jpg:
// rust_coarse_01, rough_wood, plywood, concrete_floor_worn_02, denim_fabric_04, leather_white, wood_table_worn,
// farm_soil and rusty_metal_02, saved as <name>_diff.jpg, <name>_nor_gl.jpg and <name>_rough.jpg.
import { execFileSync } from 'node:child_process'
import { createServer } from 'node:http'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { chromium } from 'playwright'

const [scans, scratch] = process.argv.slice(2)
const here = import.meta.dirname
const server = createServer((q, a) => {
  const name = basename(q.url)
  const file = [join(here, name), join(scans, name)].find(existsSync)
  a.setHeader('content-type', name.endsWith('.js') ? 'text/javascript' : name ? 'image/jpeg' : 'text/html')
  if (file && name) a.end(readFileSync(file))
  else a.end('')
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const home = `http://127.0.0.1:${server.address().port}/`
const b = await chromium.launch({ headless: true, channel: 'chromium', args: ['--disable-gpu'] })
try {
  const p = await b.newPage()
  p.on('pageerror', (e) => console.log(e.stack))
  await p.goto(home)
  const s = await p.evaluate(async (u) => (await import(u + 'surfaces.js')).surfaces(u), home)
  const g = await p.evaluate(async (u) => (await import(u + 'signs.js')).signs(), home)
  const save = (name, data, ...how) => {
    const png = join(scratch, name + '.png')
    writeFileSync(png, Buffer.from(data, 'base64'))
    execFileSync('cwebp', [
      '-quiet',
      '-m',
      '6',
      '-sharp_yuv',
      ...how,
      png,
      '-o',
      join(here, '..', name + '.webp'),
    ])
  }
  save('surfaces-col', s.col, '-q', '74')
  save('surfaces-nor', s.aux, '-q', '80')
  save('signs', g.png, '-q', '80', '-alpha_q', '70')
  writeFileSync(
    join(here, '..', 'sheet.ts'),
    `/** Written by bake/bake.mjs: which tile is which, and where each label sits on the 2048 x 1536 sheet. */
export const tiles = ${JSON.stringify(s.names)} as const
export const spots = ${JSON.stringify(g.spots)} as const
`,
  )
  console.log(s.names.join(' '), 'sheet used to', g.used)
} finally {
  await b.close()
  server.close()
}
