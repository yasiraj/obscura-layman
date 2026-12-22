// How evenly does the live game show its frames? node work/strike-lab/pacing.mjs <drone|jet> [quality]
import { chromium } from 'playwright'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
const [part = 'drone', quality = 'medium'] = process.argv.slice(2), lock = 'work/strike-lab/.gpu-lock'
for (;;) { try { mkdirSync(lock); writeFileSync(lock + '/pid', String(process.pid)); break } catch { await new Promise((r) => setTimeout(r, 300)) } }
process.on('exit', () => rmSync(lock, { recursive: true, force: true }))
const b = await chromium.launch({ headless: true, channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] })
try {
  const p = await (await b.newContext({ viewport: { width: 1440, height: 780 }, deviceScaleFactor: 2 })).newPage()
  await p.goto(`file://${process.cwd()}/dist/strike.html`); await p.waitForSelector('.strike-hud')
  await p.evaluate((q) => document.querySelector(`.strike-hud input[value=${q}]`).click(), quality)
  await p.evaluate(() => (document.querySelector('.strike-hud input[value=free]') ?? [...document.querySelectorAll('.strike-hud [role=tab]')].find((e) => /Free/.test(e.textContent))).click())
  await p.waitForTimeout(100); await p.evaluate((v) => document.querySelector(`.strike-hud input[value=${v}]`)?.click(), part)
  await p.getByRole('button', { name: 'Start free play', exact: true }).first().click()
  await p.waitForFunction((c) => document.querySelector('.strike-hud').dataset.screen === c, part, { timeout: 60000 })
  for (let k = 0; k < 4; k++) console.log(part, await p.evaluate(() => new Promise((r) => { const T = []; let a = 0; const s = performance.now(), f = (t) => { if (a) T.push(Math.round(t - a)); a = t; if (t - s < 4000) return requestAnimationFrame(f); const c = {}; for (const x of T) { const n = Math.round(x / 16.67); c[n] = (c[n] ?? 0) + 1 } const v = document.querySelector('.strike-view'); r(`${v.width}x${v.height} frames by length in 1/60 s: ${JSON.stringify(c)}  ${T.slice(30, 60).join(' ')}`) }; requestAnimationFrame(f) })))
} finally { await b.close() }
