// Candidate pictures of each ground mission: no display, no hands, the partner in front of the lens.
const pick = process.env.PICK ? JSON.parse(process.env.PICK) : null
await p.setViewportSize(pick ? { width: 1600, height: 900 } : { width: 800, height: 450 })
for (const id of (process.env.RAIDS ?? 'dock,surgery,cold,rail,ridge,refuge,estate,archive,pumps,departures,pier,glass').split(',')) {
  await p.evaluate((id) => { Object.assign(hud.settings, { mode: 'ground', raid: id, quality: 'high', difficulty: 'easy' }); delete hud.settings.gear; window.bench = null; begin(hud.settings) }, id)
  await p.waitForFunction('window.bench&&over()==="play"', null, { timeout: 120000 })
  await p.addStyleTag({ content: '.strike-hud{visibility:hidden!important}' })
  const n = await p.evaluate((id) => {
    const f = bench.flight, d = f.debug, g = d.game; f.drive = () => ({})
    f.stage.scene.traverse((o) => { if (o.name === 'hands' ) o.visible = false })
    d.camera.children.forEach((o) => (o.visible = false))
    for (const o of g.raid?.orders ?? []) if (o.kind === 'power') g.intel[g.raid.orders.indexOf(o)] = id !== 'surgery'
    const all = []
    for (const c of g.plan.cells) for (let k = 0; k < 12; k++) {
      const yaw = k * Math.PI / 6 + .16, s = Math.sin(yaw), co = -Math.cos(yaw), x = c.x - s * 2.6, z = c.z - co * 2.6
      const e = { x, y: 1.5, z }, cast = (a, t) => g.nav.cast(e, { x: x + Math.sin(yaw + a) * t, y: 1.5, z: z - Math.cos(yaw + a) * t }).t * t
      const ahead = cast(0, 30), l = cast(-.5, 20), r = cast(.5, 20), m = cast(.17, 6)
      if (ahead < 7 || Math.min(l, r) < 3.4 || m < 4.5) continue
      const px = x + Math.sin(yaw + .2) * 3.4, pz = z - Math.cos(yaw + .2) * 3.4
      const light = d.probes.level(px, 1.4, pz)
      all.push({ x, z, yaw, px, pz, cell: c.at, inside: c.inside, score: Math.min(ahead, 18) + (l + r) * .3 + Math.log(light + .01) * 3 + (c.inside ? 2 : 0) })
    }
    all.sort((a, b) => b.score - a.score); const used = {}, out = []
    for (const a of all) { if (used[a.cell]) continue; used[a.cell] = 1; out.push(a) }
    window.spots = out.slice(0, 8); return window.spots.length
  }, id)
  for (let i = 0; i < n; i++) {
    if (pick && pick[id] !== i) continue
    await p.evaluate((i) => {
      const s = spots[i], d = bench.flight.debug, g = d.game, mate = g.partner
      const hold = (k, v) => Object.defineProperty(mate, k, { get: () => v, set() {}, configurable: true })
      hold('x', s.px); hold('z', s.pz); hold('facing', s.yaw - .75); hold('aim', 1); hold('speed', 0); hold('status', 'hold')
      for (let k = 0; k < 40; k++) {
        for (const a of g.actors) if (a !== mate) a.active = false
        Object.assign(g.player, { x: s.x, z: s.z, yaw: s.yaw, pitch: -.03, health: 100, pain: 0 })
        bench.step(1 / 30)
      }
    }, i)
    await snap(id + '-' + i)
  }
  log(id, n)
}
