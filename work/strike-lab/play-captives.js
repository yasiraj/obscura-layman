// RAIDS=... Stands the player in front of every person held at the start, and takes a picture.
for (const id of (process.env.RAIDS ?? 'dock,surgery').split(',')) {
  await p.evaluate((id) => { Object.assign(hud.settings, { mode: 'ground', raid: id, quality: "high", difficulty: 'easy' }); delete hud.settings.gear; window.bench = null; begin(hud.settings) }, id).catch(async () => p.evaluate((id) => { Object.assign(hud.settings, { mode: 'ground', raid: id, quality: 'high', difficulty: 'easy' }); delete hud.settings.gear; window.bench = null; begin(hud.settings) }, id))
  await p.waitForFunction('window.bench&&over()==="play"', null, { timeout: 120000 })
  const held = await p.evaluate(() => { const g = window.g = bench.flight.debug.game; bench.flight.drive = () => ({}); return g.actors.filter((a) => a.status === 'captive' || a.status === 'panic' || a.role === 'officer').map((a) => a.id) })
  for (const n of held) {
    log(id, n, await p.evaluate((n) => { const a = g.actors.find((x) => x.id === n), pl = g.player; let best = null
      for (let k = 0; k < 16; k++) { const w = a.facing + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * .39, x = a.x + Math.sin(w) * 1.9, z = a.z - Math.cos(w) * 1.9; if (g.nav.visible({ x, y: 1.4, z }, { x: a.x, y: 1, z: a.z }) && g.nav.open?.(x, z) !== false) { best = [x, z]; break } }
      if (!best) return 'no view'; pl.x = best[0]; pl.z = best[1]; for (const x of g.actors) x.active = x === a
      for (let i = 0; i < 40; i++) { pl.x = best[0]; pl.z = best[1]; pl.yaw = Math.atan2(a.x - pl.x, -(a.z - pl.z)); pl.pitch = -.3; bench.step(1 / 30) }
      const b = bench.flight.debug.cast.find((c) => c.person === a); return JSON.stringify({ role: a.role, status: a.status, crouch: +b.pose.crouch.toFixed(2), bound: +b.pose.bound.toFixed(2), speed: a.speed }) }, n))
    await snap('held-' + id + '-' + n)
  }
}
