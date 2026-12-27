// RAID=dock Q=high SPOTS=... Plays a ground mission with the test operator and takes pictures on the way.
const id = process.env.RAID ?? 'dock', q = process.env.Q ?? 'high', every = +(process.env.EVERY ?? 6), limit = +(process.env.LIMIT ?? 60)
await p.evaluate(async ([id, q]) => {
  hud.settings.mode = 'ground'; hud.settings.raid = id; hud.settings.quality = q; hud.settings.difficulty = 'easy'
  window.t0 = performance.now(); begin(hud.settings)
}, [id, q])
await p.waitForFunction('window.bench&&over()==="play"', null, { timeout: 120000 })
log('loaded', await p.evaluate('Math.round(performance.now()-t0)'))
await p.addScriptTag({ type: 'module', content: `import {operator} from '/work/strike-lab/raid-driver.mjs';window.operator=operator` })
await p.waitForFunction('window.operator')
await p.evaluate(() => { const f = bench.flight; window.g = f.debug.game; const think = operator(g); f.drive = () => window.idle ? {} : think(); window.go = (n) => { for (let i = 0; i < n && over() === 'play'; i++) bench.step(1 / 30) } })
const shot = async (n) => { await p.evaluate('window.idle=true;bench.step(1/60);bench.step(1/60)'); await snap(n); await p.evaluate('window.idle=false') }
await shot('00')
const info = () => p.evaluate(() => { const i = bench.renderer.info; const v = g.player; return JSON.stringify({ t: +g.state.time.toFixed(1), obj: g.state.objective, hp: v.health, alarm: g.state.alarm, at: [+v.x.toFixed(1), +v.z.toFixed(1)], calls: i.render.calls, tri: i.render.triangles, tex: i.memory.textures, geo: i.memory.geometries, prog: i.programs.length, exp: +bench.flight.debug.frame.exposure.toFixed(2) }) })
log(await info())
for (let n = 1; n * every <= limit; n++) {
  // One rendered step in several: the rest of the time only the simulation runs.
  await p.evaluate((s) => go(s), Math.round(every * 30))
  if (await p.evaluate('over()') !== 'play') { log('ended', await p.evaluate('JSON.stringify(g.result())')); await snap('end'); break }
  await shot(String(n).padStart(2, '0')); log(n, await info())
}
