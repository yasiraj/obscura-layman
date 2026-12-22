// Real key presses on the dialogs, held keys included: node work/strike-lab/hud-keys.mjs
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
const lock = 'work/strike-lab/.gpu-lock'
for (let n = 0; ; n++) { try { mkdirSync(lock); writeFileSync(lock + '/pid', String(process.pid)); break } catch {} await new Promise((r) => setTimeout(r, 500)); if (n > 180) throw new Error('GPU queue is busy; try again') }
process.on('exit', () => rmSync(lock, { recursive: true, force: true }))
const server = await createServer({ configFile: false, root: process.cwd(), server: { port: 0, hmr: false, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const b = await chromium.launch({ channel: 'chromium' })
let bad = 0
try {
  const p = await b.newPage({ viewport: { width: 1280, height: 720 } })
  await p.goto(`http://127.0.0.1:${server.httpServer.address().port}/work/strike-lab/hud.html`)
  await p.waitForFunction('window.ready')
  await p.evaluate(() => { window.game = []; addEventListener('keydown', (e) => game.push(e.code)) })
  const check = async (name, want) => { const got = await p.evaluate(() => { const g = [...log, ...game]; log.length = game.length = 0; return g.join() }); if (got !== want) bad++; console.log(got === want ? 'ok  ' : 'FAIL', name, got === want ? '' : `got "${got}", wanted "${want}"`) }
  const k = p.keyboard
  const fly = () => p.evaluate(() => { hud.result(null); hud.pause(false); hud.show('jet'); document.activeElement?.blur(); log.length = game.length = 0 })
  for (const [name, open] of [['pause', () => hud.pause(true)], ['result', () => hud.result(win)], ['title', () => hud.show('title')]]) {
    const fires = { pause: 'resume', result: 'retry', title: 'start mission day' }[name]
    for (const key of ['Space', 'Enter']) {
      await fly(); await k.down(key); await p.evaluate(() => (game.length = 0)); await p.evaluate(open)
      await k.down(key); await k.down(key); await k.up(key); await check(`${name}: held ${key} does nothing`, '')
      await k.press(key); await check(`${name}: a new ${key} works`, fires)
    }
    await fly(); await k.down('w'); await p.evaluate(open); await p.evaluate(() => (game.length = 0))
    await k.press('Enter'); await check(`${name}: Enter waits while W is held`, ''); await k.up('w'); await k.press('Enter'); await check(`${name}: Enter works after W is released`, fires)
  }
  await fly(); await p.evaluate(() => hud.pause(true)); await k.press('p'); await check('pause: P reaches the game', 'KeyP')
  await k.press('Escape'); await check('pause: Escape reaches the game', 'Escape'); await k.press('w'); await check('pause: W does not', '')
  await p.locator('.pause input[type=range]').first().focus(); await k.press('p'); await check('pause: P works from a slider', 'KeyP')
  await k.down('p'); await k.down('p'); await k.down('p'); await k.up('p'); await check('holding P counts once', 'KeyP')
  // The mission list and the free play places, by arrow keys
  await p.evaluate(() => { hud.pause(false); hud.show('title') }); await p.locator('input[value=harbour]').focus()
  const plan = async (name, want) => { const got = await p.evaluate(() => [hud.settings.story, hud.settings.map, document.querySelector('.setup .fields').innerText.replace(/\s*\n+\s*/g, ' ')].join('|')); if (got !== want) bad++; console.log(got === want ? 'ok  ' : 'FAIL', name, got === want ? '' : got) }
  await plan('first mission', 'harbour|korvane|Place Port Amara, then Korvane Aircraft Warden 3, then Tern 21 Weather Day, then storm')
  await k.press('ArrowDown'); await plan('second mission', 'lantern|korvane|Place Sable Strait Aircraft Tern 21 Weather Night')
  await k.press('ArrowDown'); await plan('third mission', 'shadow|korvane|Place Tarn Valley Aircraft Tern 21 Weather Dusk')
  await p.locator('[role=tab][value=free]').click(); const maps = p.locator('.segments'); if (await maps.isVisible()) bad++, console.log('FAIL places shown for the drone')
  await p.locator('input[value=drone]').focus(); await k.press('ArrowDown'); await k.press('Tab'); await k.press('ArrowRight'); await plan('jet over the strait', 'shadow|strait|Place Sable Strait Aircraft Tern 21 Weather Day')
} finally { await b.close(); await server.close() }
process.exitCode = bad ? 1 : 0
