import { chromium } from 'playwright'
import { createServer } from 'vite'
const server = await createServer({ server: { port: 0, hmr: false, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const b = await chromium.launch()
const p = await b.newPage()
await p.goto(`http://127.0.0.1:${server.httpServer.address().port}/index.html`)
await p.locator('.top-nav').waitFor()
for (const w of [931, 986, 1024, 1101, 1200, 1239, 1280, 1366, 1367, 1440]) {
  await p.setViewportSize({ width: w, height: 768 })
  await p.waitForTimeout(150)
  console.log(w, await p.evaluate(() => { const r = (q) => document.querySelector(q).getBoundingClientRect(), n = r('.top-nav'), a = r('.top-actions'), z = r('.brand-zone'), g = r('.top-game'); return { brandGap: Math.round(n.left - z.right), gap: Math.round(a.left - n.right), right: Math.round(innerWidth - a.right), game: g.width, scroll: document.documentElement.scrollWidth - innerWidth, navClip: document.querySelector('.top-nav').scrollWidth - document.querySelector('.top-nav').clientWidth } }))
}
await p.setViewportSize({ width: 1280, height: 720 }); await p.screenshot({ path: process.argv[2] })
await b.close(); await server.close()
