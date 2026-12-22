// The wingman beside the jet, and the cockpit: pictures of the first seconds.
await p.evaluate(() => { window.bench = null; Object.assign(hud.settings, { mode: 'free', difficulty: 'normal', craft: 'jet', quality: 'medium', weather: 'day', map: 'korvane' }); begin(hud.settings) })
await p.waitForFunction('!!window.bench', null, { timeout: 90000 })
for (const [n, s] of [['a', 3], ['b', 8], ['c', 18]]) { await p.evaluate((s) => { bench.flight.stage.state.quiet = true; for (let i = 0; i < s * 30; i++) bench.step(1 / 30); bench.flight.stage.state.quiet = false; bench.step(1 / 60); bench.step(1 / 60) }, s); await snap('wing-' + n) }
