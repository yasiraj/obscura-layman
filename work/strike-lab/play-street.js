// People and cars close up over a few seconds: pictures.
await p.evaluate(() => { window.bench = null; Object.assign(hud.settings, { mode: 'free', difficulty: 'normal', craft: 'drone', quality: 'medium', weather: 'day' }); begin(hud.settings) })
await p.waitForFunction('!!window.bench', null, { timeout: 90000 })
await p.evaluate(() => { const d = bench.flight.debug, s = d.stage.state; window.go = (n) => { s.quiet = true; for (let i = 0; i < n * 60; i++) bench.step(1 / 60); s.quiet = false; bench.step(1 / 60); bench.step(1 / 60) }
  const w = d.folk.people.filter((q) => q.duty === 'stroll' && q.side === 'civilian'), near = (q) => w.filter((o) => Math.hypot(o.x - q.x, o.z - q.z) < 14).length; window.who = w.sort((a, b) => near(b) - near(a))[0]; go(5); d.set({ zoom: 34, track: who }); go(2) })
await snap('people-a'); await p.evaluate(() => go(.25)); await snap('people-b'); await p.evaluate(() => go(3)); await snap('people-c')
await p.evaluate(() => { const d = bench.flight.debug, c = d.cars.find((c) => c.speed > 4); d.set({ zoom: 26, track: c.unit.target }); go(1.5) }); await snap('car-a'); await p.evaluate(() => go(3)); await snap('car-b'); await p.evaluate(() => go(3)); await snap('car-c')
