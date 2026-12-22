// One sitting: drone mission, the real handover, the jet flight, then repeated loads to watch memory.
await p.evaluate(() => { hud.settings.mode = 'mission'; begin(hud.settings) })
await p.waitForFunction('!!window.bench', null, { timeout: 60000 })
await p.addScriptTag({ path: 'work/strike-lab/play-lib.js' })
log('drone', await p.evaluate(() => {
  const { d, go, tap, m } = play
  window.first = m
  const q = [], note = (x) => q.push(x + ':' + m.state.stage + '@' + m.state.time.toFixed(0))
  d.set({ at: d.stage.world.places.square, zoom: 4 }); go(12, () => m.state.stage !== 'arrive'); note('square')
  d.set({ track: d.lookout, zoom: 40 }); go(20, () => m.found.has('call')); note('call')
  d.set({ track: d.loaders[0], zoom: 24, sensor: 'infrared' }); go(40, () => m.found.has('crates')); note('crates')
  d.set({ track: d.courier, zoom: 20, sensor: 'colour' }); let last = 0, gaps = []
  go(150, (t) => { if (m.held.courier > last) last = m.held.courier; else gaps.push(t); return m.found.has('courier') }); note('courier held ' + m.held.courier.toFixed(1) + ' hidden ' + (gaps.length / 30).toFixed(0) + 's')
  return q.join(' | ')
}))
await snap('f1-courier')
log('strike', await p.evaluate(() => {
  const { d, go, tap, m } = play, out = []
  if (!m.found.has('courier')) { m.held.courier = 99; d.set({ track: d.courier }); m.found.add('courier'); out.push('COURIER FORCED') }
  go(3)
  d.set({ track: null, at: d.shop.position, zoom: 7 }); go(2); tap('KeyE'); go(1); tap('KeyC'); go(40, () => m.state.stage === 'strike'); out.push(m.state.stage)
  d.set({ at: d.shop.position, zoom: 7, weapon: 2 }); go(3); tap('Space'); go(20, () => d.shop.hp <= 0); go(2); out.push(m.state.stage)
  d.set({ track: d.truck.unit.target, zoom: 12, weapon: 1 }); go(4); tap('Space'); go(12, () => d.truck.unit.target.hp <= 0)
  if (d.truck.unit.target.hp > 0) { d.set({ weapon: 0 }); play.hold('Space', true); go(20, () => d.truck.unit.target.hp <= 0); play.hold('Space', false) }
  d.set({ track: d.skiff.target, zoom: 12, weapon: 1 }); go(3); tap('Space'); go(12, () => d.skiff.target.hp <= 0)
  if (d.skiff.target.hp > 0) { d.set({ weapon: 0 }); play.hold('Space', true); go(20, () => d.skiff.target.hp <= 0); play.hold('Space', false) }
  out.push('truck ' + d.truck.unit.target.hp + ' skiff ' + d.skiff.target.hp + ' ' + m.state.stage)
  go(120, () => { if (m.state.stage !== 'raiders' && m.state.stage !== 'runners') return true; const up = d.raiders.find((r) => r.unit.target.hp > 0 && r.unit.craft.root.visible); if (up) { d.set({ track: up.unit.target, weapon: 0 }); play.hold('Space', true) } else play.hold('Space', false) }); play.hold('Space', false)
  out.push(m.state.stage + ' down ' + m.state.raidersDown + ' leaked ' + m.state.leaked)
  d.set({ track: null, at: d.shop.position, zoom: 6 }); go(12, () => m.state.stage !== 'assess'); out.push(m.state.stage)
  for (let i = 0; i < 300 && bench.flight.done !== 'over' && over() === 'play'; i++) bench.step(1 / 30)
  out.push('flight.done ' + bench.flight.done + ' game ' + over())
  return out.join(' | ')
}))
await snap('f2-handover')
await p.waitForFunction("bench.craft === 'jet' && over() === 'play'", null, { timeout: 60000 })
await p.addScriptTag({ path: 'work/strike-lab/play-lib.js' })
log('jet', await p.evaluate(() => { const same = play.m === first; for (let i = 0; i < 90; i++) bench.step(1 / 30); return JSON.stringify({ same, stage: play.m.state.stage, down: [...play.m.down], rows: play.m.result().rows.length, time: play.m.state.time.toFixed(0) }) }), await p.evaluate(() => play.cost()))
await snap('f3-jet')
const cdp = await p.context().newCDPSession(p)
const mem = async (n) => { await cdp.send('HeapProfiler.collectGarbage'); const { usedSize } = await cdp.send('Runtime.getHeapUsage'); log(n, (usedSize / 1e6).toFixed(0) + ' MB', await p.evaluate(() => JSON.stringify(bench.renderer.info.memory) + ' programs ' + bench.renderer.info.programs.length + ' dom ' + document.querySelectorAll('*').length)) }
await mem('mem first jet')
for (const [craft, weather] of [['drone', 'night'], ['jet', 'dusk'], ['drone', 'storm'], ['jet', 'night'], ['drone', 'dusk'], ['jet', 'day']]) {
  await p.evaluate(([craft, weather]) => { window.bench = null; Object.assign(hud.settings, { mode: 'free', craft, weather }); begin(hud.settings) }, [craft, weather])
  await p.waitForFunction('!!window.bench', null, { timeout: 60000 })
  await p.addScriptTag({ path: 'work/strike-lab/play-lib.js' })
  await p.evaluate(() => { for (let i = 0; i < 60; i++) bench.step(1 / 30) })
  await mem(`free ${craft} ${weather}`)
  log(await p.evaluate(() => play.cost()))
  await snap(`f4-${craft}-${weather}`)
}
