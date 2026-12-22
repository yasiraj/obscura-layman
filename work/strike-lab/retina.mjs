// How sharp is the live picture? node work/strike-lab/retina.mjs <out dir> <name> <url> [drone|jet]
// env: DPR=2 CAP=30 (battery saver) SECONDS=20 QUALITY=medium W H
import { chromium } from 'playwright'
import { mkdirSync, rmSync, writeFileSync, readFileSync, statSync } from 'node:fs'
const [out, name, url, part = 'drone'] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const lock = 'work/strike-lab/.gpu-lock'
const alive = () => { try { process.kill(+readFileSync(lock + '/pid', 'utf8'), 0); return true } catch { try { return Date.now() - statSync(lock).mtimeMs < 4000 } catch { return true } } }
for (let n = 0; ; n++) { try { mkdirSync(lock); writeFileSync(lock + '/pid', String(process.pid)); break } catch {} await new Promise((r) => setTimeout(r, 120)); if (n > 8 && !alive()) rmSync(lock, { recursive: true, force: true }); if (n > 5000) throw new Error('GPU queue is busy') }
process.on('exit', () => rmSync(lock, { recursive: true, force: true }))
const b = await chromium.launch({ headless: true, channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] })
try {
  const c = await b.newContext({ viewport: { width: +(process.env.W ?? 1440), height: +(process.env.H ?? 780) }, deviceScaleFactor: +(process.env.DPR ?? 2) })
  const p = await c.newPage()
  p.on('pageerror', (e) => console.log('PAGE ERROR', e.message))
  if (process.env.CAP) await p.addInitScript((every) => {
    const raw = requestAnimationFrame.bind(window); let n = 0, list = []
    const tick = (t) => { raw(tick); if (++n % every) return; const now = list; list = []; for (const f of now) f(t) }
    raw(tick); window.requestAnimationFrame = (f) => list.push(f)
  }, Math.round(60 / +process.env.CAP))
  await p.goto(url)
  await p.waitForSelector('.strike-hud')
  if (process.env.QUALITY) await p.evaluate((q) => document.querySelector(`.strike-hud input[value=${q}]`).click(), process.env.QUALITY)
  await p.evaluate(() => (document.querySelector('.strike-hud input[value=free]') ?? [...document.querySelectorAll('.strike-hud [role=tab]')].find((e) => /Free/.test(e.textContent))).click())
  await p.waitForTimeout(100)
  await p.evaluate((v) => document.querySelector(`.strike-hud input[value=${v}]`)?.click(), part)
  await p.getByRole('button', { name: 'Start free play', exact: true }).first().click()
  await p.waitForFunction((c) => document.querySelector('.strike-hud').dataset.screen === c, part, { timeout: 90000 })
  const seconds = +(process.env.SECONDS ?? 20), log = []
  for (let s = 0; s < seconds; s += 2) log.push(await p.evaluate(() => new Promise((r) => { const T = []; let a = performance.now(); const end = a + 2000, f = (t) => { T.push(t - a); a = t; const v = document.querySelector('.strike-view'); if (t < end) return requestAnimationFrame(f); T.sort((x, y) => x - y); r(`${v.width}x${v.height} ${T[T.length >> 1].toFixed(0)}ms`) }; requestAnimationFrame(f) })))
  console.log(name, log.join(' | '))
  await p.screenshot({ path: `${out}/${name}.png` })
} finally { await b.close() }
