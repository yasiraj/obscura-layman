import { writeFileSync, mkdirSync } from 'node:fs'
import { createServer } from 'vite'
import { chromium } from 'playwright'

const server = await createServer({
  configFile: 'vite.strike.config.ts',
  server: { port: 0, host: '127.0.0.1' },
  logLevel: 'error',
})
await server.listen()
const b = await chromium.launch({
  headless: true,
  channel: 'chromium',
  args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'],
})
const p = await b.newPage({ viewport: { width: 1440, height: 810 } })
p.on('pageerror', (e) => console.log('page error:', e.message))
p.on('console', (m) => m.type() === 'error' && console.log('console:', m.text()))
await p.goto(`http://127.0.0.1:${server.httpServer.address().port}/work/strike-lab/convoy.html`)
await p.waitForFunction(() => window.ready, null, { timeout: 90000 })
mkdirSync('work/strike-lab/convoy-shots', { recursive: true })
for (const [name, ...args] of [
  ['aid', 'aid', 'day', 14, [9, 9, 4]],
  ['security-night', 'security', 'night', 14, [11, -8, 4]],
  ['repair-chase', 'repair', 'dusk', 20, [-17, -2.4, 8]],
]) {
  const url = await p.evaluate((a) => window.shot(...a), args)
  writeFileSync(`work/strike-lab/convoy-shots/${name}.jpg`, Buffer.from(url.split(',')[1], 'base64'))
  console.log(name, 'saved')
}
await b.close()
await server.close()
