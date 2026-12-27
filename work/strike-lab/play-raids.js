// RAIDS=dock,cold Q=high AT=1,9,18,30  Visits each ground mission in one session and takes pictures on the way.
const ids = (process.env.RAIDS ?? 'dock,surgery,cold,rail,ridge,refuge,estate,archive,pumps,departures,pier,glass').split(','), q = process.env.Q ?? 'high', at = (process.env.AT ?? '1,9,19,31').split(',').map(Number)
await p.addScriptTag({ type: 'module', content: `import {operator} from '/work/strike-lab/raid-driver.mjs';window.operator=operator` })
await p.waitForFunction('window.operator')
for (const id of ids) {
  await p.evaluate(([id, q]) => { Object.assign(hud.settings, { mode: 'ground', raid: id, quality: q, difficulty: 'easy' }); delete hud.settings.gear; window.bench = null; window.t0 = performance.now(); begin(hud.settings) }, [id, q])
  await p.waitForFunction('window.bench&&over()==="play"', null, { timeout: 120000 })
  const ms = await p.evaluate('Math.round(performance.now()-t0)')
  await p.evaluate(() => { const f = bench.flight; window.g = f.debug.game; window.think = operator(g); f.drive = () => ({}); window.run = (t) => { while (g.state.time < t && !g.state.finished) g.advance(think(), 1 / 30) } })
  for (const [i, t] of at.entries()) {
    await p.evaluate((t) => { run(t); for (let i = 0; i < 24; i++) bench.step(1 / 24) }, t)
    await snap(id + '-' + i)
  }
  log(id, 'load', ms, await p.evaluate(() => { const i = bench.renderer.info; const c = bench.renderer.getContext(), px = new Uint8Array(4); let t = performance.now(); for (let k = 0; k < 20; k++) { bench.step(1 / 60); c.readPixels(0, 0, 1, 1, c.RGBA, c.UNSIGNED_BYTE, px) } t = (performance.now() - t) / 20; return JSON.stringify({ ms: +t.toFixed(1), calls: i.render.calls, tri: i.render.triangles, tex: i.memory.textures, geo: i.memory.geometries, prog: i.programs.length, exp: +bench.flight.debug.frame.exposure.toFixed(2), hp: g.player.health, obj: g.state.objective }) }))
}
