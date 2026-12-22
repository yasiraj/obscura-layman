// The game as a player meets it: real clock, real mouse and keys, no test hooks. node work/strike-lab/live.mjs <out dir> <drone|jet> [built html]
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync, rmSync, writeFileSync, readFileSync, statSync } from 'node:fs'
const [out, part = 'drone', built] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const lock = 'work/strike-lab/.gpu-lock'
const alive = () => { try { process.kill(+readFileSync(lock + '/pid', 'utf8'), 0); return true } catch { try { return Date.now() - statSync(lock).mtimeMs < 4000 } catch { return true } } }
for (let n = 0; ; n++) { try { mkdirSync(lock); writeFileSync(lock + '/pid', String(process.pid)); break } catch {} await new Promise((r) => setTimeout(r, 120)); if (n > 8 && !alive()) rmSync(lock, { recursive: true, force: true }); if (n > 5000) throw new Error('GPU queue is busy') }
process.on('exit', () => rmSync(lock, { recursive: true, force: true }))
const server = built ? null : await createServer({ configFile: false, root: process.cwd(), assetsInclude: ['**/*.bin', '**/*.hdr'], server: { port: 0, hmr: false, host: '127.0.0.1' }, logLevel: 'error' })
await server?.listen()
const b = await chromium.launch({ headless: true, channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] })
const t0 = Date.now(), log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', ...a)
try {
  const p = await b.newPage({ viewport: { width: +(process.env.W ?? 1440), height: +(process.env.H ?? 900) } })
  p.on('pageerror', (e) => log('PAGE ERROR', e.message)); p.on('console', (m) => m.type() === 'error' && !/404/.test(m.text()) && log('console', m.text().slice(0, 300)))
  await p.goto(built ? /^http/.test(built) ? built : `file://${process.cwd()}/${built}` : `http://127.0.0.1:${server.httpServer.address().port}/strike.html`)
  if (process.env.CPU) await (await p.context().newCDPSession(p)).send('Emulation.setCPUThrottlingRate', { rate: +process.env.CPU })
  log('menu shown', await p.evaluate(() => document.querySelector('.strike-hud')?.dataset.screen))
  if (process.env.QUALITY) await p.evaluate((q) => document.querySelector(`.strike-hud input[value=${q}]`).click(), process.env.QUALITY)
  const snap = (n) => p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 80 })
  const see = () => p.evaluate(() => ({ screen: document.querySelector('.strike-hud').dataset.screen, paused: [...document.querySelectorAll('[role=dialog]')].filter((e) => !e.hidden).map((e) => e.ariaLabel).join(), lock: !!document.pointerLockElement, view: (({ width, height }) => width + 'x' + height)(document.querySelector('.strike-view')), text: [...document.querySelectorAll('.goals li, .caption')].filter((e) => !e.hidden && e.offsetParent).map((e) => e.innerText.replace(/\n/g, ': ')).join(' / ').slice(0, 260) }))
  const pace = (ms) => p.evaluate((ms) => new Promise((r) => { const T = []; let a = performance.now(); const end = a + ms, f = (t) => { T.push(t - a); a = t; t < end ? requestAnimationFrame(f) : (T.shift(), T.sort((x, y) => x - y), r(`${(1000 / (T.reduce((x, y) => x + y) / T.length)).toFixed(0)} fps, worst ${T.at(-1).toFixed(0)} ms, over 25 ms: ${T.filter((x) => x > 25).length}/${T.length}`)) }; requestAnimationFrame(f) }), ms)
  const ready = (craft) => p.waitForFunction((c) => document.querySelector('.strike-hud').dataset.screen === c, craft, { timeout: 60000 })
  const press = async (name) => p.getByRole('button', { name, exact: true }).first().click()
  p.setDefaultTimeout(8000)
  const pick = (v) => p.evaluate((v) => document.querySelector(`.strike-hud input[value=${v}]`)?.click(), v)
  if (part === 'drone') {
  await press('Start mission'); await ready('drone'); log('drone', JSON.stringify(await see()))
  await p.waitForTimeout(1500); log('still', await pace(4000))
  await p.mouse.move(720, 450)
  for (let i = 0; i < 60; i++) { await p.mouse.move(720 + i * 6, 450 + i * 3); await p.waitForTimeout(16) }
  await p.mouse.wheel(0, -600); await p.keyboard.press('v'); log('moved', await pace(3000), JSON.stringify(await see())); await snap('l1-drone')
  await p.keyboard.press('v'); await p.keyboard.press('v')
  await p.keyboard.press('p'); await p.waitForTimeout(300); log('P', JSON.stringify(await see())); await snap('l2-pause')
  await press('Resume'); await p.waitForTimeout(500); log('resume', JSON.stringify(await see()))
  await p.keyboard.press('Escape'); await p.waitForTimeout(300); log('Escape', JSON.stringify(await see()))
  await press('Restart flight'); await p.waitForTimeout(200); await ready('drone'); await p.waitForTimeout(800); log('restart', JSON.stringify(await see()))
  await p.keyboard.press('p'); await press('Quit to title'); await p.waitForTimeout(500); log('quit', JSON.stringify(await see()))
  } else {
  await p.evaluate(() => (document.querySelector('.strike-hud input[value=free]') ?? [...document.querySelectorAll('.strike-hud [role=tab]')].find((e) => /Free/.test(e.textContent))).click()); await p.waitForTimeout(100); await pick('jet'); await pick('storm'); await snap('l4-menu')
  await press('Start free play'); await ready('jet'); await p.waitForTimeout(1000); log('jet', JSON.stringify(await see()), await pace(5000))
  await p.keyboard.down('ShiftLeft'); for (let i = 0; i < 40; i++) { await p.mouse.move(1080 - i * 4, 630 - i * 5); await p.waitForTimeout(16) } await p.keyboard.up('ShiftLeft')
  log('jet moved', await pace(4000)); await snap('l3-jet')
  }
} finally { await b.close(); await server?.close() }
