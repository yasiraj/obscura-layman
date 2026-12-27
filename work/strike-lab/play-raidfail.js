// Loses a mission by standing next to an armed guard, and looks at the failure screen.
await p.setViewportSize({ width: 1366, height: 768 })
await p.evaluate(() => { Object.assign(hud.settings, { mode: 'ground', raid: 'dock', quality: 'low', difficulty: 'hard' }); delete hud.settings.gear; window.bench = null; begin(hud.settings) })
await p.waitForFunction('window.bench&&over()==="play"', null, { timeout: 120000 })
await p.evaluate(() => { const f = bench.flight, g = f.debug.game, a = g.actors.find((x) => x.role === 'guard'); f.drive = () => ({}); const to = g.nav.route(a, g.player)[0], d = Math.hypot(to.x - a.x, to.z - a.z); g.player.x = a.x + ((to.x - a.x) / d) * Math.min(d, 3); g.player.z = a.z + ((to.z - a.z) / d) * Math.min(d, 3); g.partner.active = false; g.player.yaw = Math.atan2(a.x - g.player.x, g.player.z - a.z); let n = 0; while (over() === 'play' && n++ < 1500) bench.step(1 / 30) })
await p.waitForTimeout(900); log('after', await p.evaluate('over()')); await snap('fail')
log(await p.evaluate(() => JSON.stringify([...document.querySelectorAll('.strike-hud button')].filter((b) => b.offsetParent).map((b) => b.innerText))))
await p.evaluate(() => (window.bench = null)); await p.locator('button', { hasText: /^Try again/ }).first().click()
await p.waitForFunction('window.bench&&over()==="play"', null, { timeout: 120000 }); log('restarted, health', await p.evaluate('bench.flight.debug.game.player.health'))
