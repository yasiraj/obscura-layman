// Plays a mission to its end, looks at the result, goes on to the next, then checks that repeats free their memory.
await p.setViewportSize({ width: 1366, height: 768 })
await p.addScriptTag({ type: 'module', content: `import {operator} from '/work/strike-lab/raid-driver.mjs';window.operator=operator` })
await p.waitForFunction('window.operator')
const open = (id, q = 'low') => p.evaluate(([id, q]) => { Object.assign(hud.settings, { mode: 'ground', raid: id, quality: q, difficulty: 'normal' }); delete hud.settings.gear; window.bench = null; begin(hud.settings) }, [id, q])
const ready = () => p.waitForFunction('window.bench&&over()==="play"', null, { timeout: 120000 })
const play = () => p.evaluate(() => { const f = bench.flight, g = f.debug.game, think = operator(g); f.drive = () => think(); let n = 0; while (over() === 'play' && n++ < 7000) { if (n % 15) g.state.finished || g.advance(think(), 1 / 30); else bench.step(1 / 30) } return JSON.stringify(g.result()) })
await open('dock'); await ready(); await p.evaluate(() => { for (let i = 0; i < 20; i++) bench.step(1 / 30) }); await snap('low-0')
log(await play()); await p.waitForTimeout(900); await snap('end-win')
log(await p.evaluate(() => JSON.stringify([...document.querySelectorAll('.strike-hud button')].filter((b) => b.offsetParent).map((b) => b.innerText))))
await p.evaluate(() => (window.bench = null)); await p.locator('button', { hasText: /^Next/ }).first().click(); await ready()
log('next is', await p.evaluate(() => hud.settings.raid + ' / ' + localStorage.getItem('obscura-layman:passage:v1')))
await p.evaluate(() => { const f = bench.flight; f.drive = () => ({}); for (let i = 0; i < 20; i++) bench.step(1 / 30) }); await snap('low-1')
// A failure
await p.evaluate(() => { const g = bench.flight.debug.game; g.player.health = 1; for (const a of g.actors) if (a.role === 'guard') { a.status = 'fight'; a.suspicion = 1 }; let n = 0; g.damage?.(200, g.player); while (over() === 'play' && n++ < 3000) bench.step(1 / 30) })
await p.waitForTimeout(500); log('after waiting', await p.evaluate('over()')); await snap('end-fail')
const mem = () => p.evaluate(() => { const i = bench.renderer.info; return [i.memory.textures, i.memory.geometries, i.programs.length, performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1e6) : 0].join(' ') })
for (const id of ['dock', 'glass', 'dock', 'glass', 'dock', 'glass', 'dock']) { await open(id); await ready(); await p.evaluate(() => { bench.flight.drive = () => ({}); for (let i = 0; i < 12; i++) bench.step(1 / 30) }); log(id, 'textures geometries programs MB', await mem()) }
