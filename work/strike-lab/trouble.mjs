// What a school PC may do to the game: no 3D graphics, files blocked by a filter, a refused mouse capture.
import { chromium } from 'playwright'
const [url, out] = process.argv.slice(2)
const say = (p) => p.evaluate(() => ({ text: [...document.querySelectorAll('.strike-hud section:not([hidden]) .load-box, .strike-hud section:not([hidden]) .load-box *')].slice(0, 1).map((e) => e.innerText).join(), back: [...document.querySelectorAll('.strike-hud a[href="./index.html"]')].filter((a) => a.offsetParent).length }))
const b = await chromium.launch({ args: ['--disable-gpu', '--disable-3d-apis'] })
const p = await b.newPage({ viewport: { width: 1366, height: 768 } })
await p.goto(url); await p.waitForTimeout(800); console.log('no 3D graphics', await say(p)); await p.screenshot({ path: out + '/no3d.png' })
await b.close()
const c = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] })
const q = await c.newPage({ viewport: { width: 1366, height: 768 } })
await q.route(/\.(bin|webp)$/, (r) => r.abort())
await q.goto(url); await q.getByRole('button', { name: 'Start mission' }).click(); await q.waitForFunction(() => /stopped|could not/.test(document.body.innerText), null, { timeout: 30000 })
console.log('files blocked', await say(q)); await q.screenshot({ path: out + '/blocked.png' })
await c.close()
