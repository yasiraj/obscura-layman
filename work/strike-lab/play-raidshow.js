// Pictures from real play: takes one when a guard is close, one while aiming, one while firing, one late.
await p.addScriptTag({ type: 'module', content: `import {operator} from '/work/strike-lab/raid-driver.mjs';window.operator=operator` })
await p.waitForFunction('window.operator')
for (const id of (process.env.RAIDS ?? 'dock,surgery,cold,rail,ridge,refuge,estate,archive,pumps,departures,pier,glass').split(',')) {
  await p.evaluate(([id, q]) => { Object.assign(hud.settings, { mode: 'ground', raid: id, quality: q, difficulty: 'easy' }); delete hud.settings.gear; window.bench = null; begin(hud.settings) }, [id, process.env.Q ?? 'high'])
  await p.waitForFunction('window.bench&&over()==="play"', null, { timeout: 120000 })
  const until = (test, max) => p.evaluate(([test, max]) => { const g = window.g = bench.flight.debug.game; window.think ??= null; if (window.for_ !== g) { window.for_ = g; const op = operator(g); bench.flight.drive = () => { const i = op(); if (Math.abs(i.yaw ?? 0) > .01 && g.actors.some((a) => a.role === 'guard' && a.active && a.status !== 'down' && a.status !== 'bound' && Math.hypot(a.x - g.player.x, a.z - g.player.z) < 14)) i.aim = true; return i } } const ok = new Function('g', 'return ' + test); let n = 0; while (n++ < max && over() === 'play' && !ok(g)) bench.step(1 / 30); return g.state.time.toFixed(1) }, [test, max])
  const near = 'g.actors.some(a=>a.active&&a.role==="guard"&&Math.hypot(a.x-g.player.x,a.z-g.player.z)<9&&g.nav.visible(g.eye,{x:a.x,y:1.3,z:a.z})&&Math.abs(Math.atan2(Math.sin(Math.atan2(a.x-g.player.x,g.player.z-a.z)-g.player.yaw),Math.cos(Math.atan2(a.x-g.player.x,g.player.z-a.z)-g.player.yaw)))<.35'
  const t = []
  t.push(await until(near + ')', 1300)); await snap(id + '-a')
  t.push(await until('g.player.flash>.4&&' + near + ')', 900)); await snap(id + '-b')
  t.push(await until('g.state.objective>=1&&g.player.aim<.1&&g.partner.active&&Math.hypot(g.partner.x-g.player.x,g.partner.z-g.player.z)<6', 1500)); await until('false', 25); await snap(id + '-c')
  log(id, t.join(' '))
}
