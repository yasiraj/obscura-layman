// A beginner flies the route: slow to react, aims at the marker, wobbles, never climbs on purpose. Counts crashes.
const id = process.env.STORY ?? 'shadow'
for (const difficulty of ['easy', 'normal'])
  for (const seed of (process.env.SEEDS ?? '1,2').split(',').map(Number)) {
    await p.evaluate(([id, difficulty]) => { window.bench = null; Object.assign(hud.settings, { mode: 'mission', story: id, difficulty }); begin(hud.settings) }, [id, difficulty])
    await p.waitForFunction('!!window.bench', null, { timeout: 60000 })
    log(difficulty, seed, await p.evaluate((seed) => {
      const { flight, tools } = bench, { jet, aim, site } = flight.debug
      const path = []; let peak = 0, seen = 0, n = 0
      const wish = []
      for (let i = 0; i < 30 * 60 && !tools.mission.over(); i++) {
        const next = site.approach.find((q) => q.z < jet.position.z - 700) ?? { x: 0, y: 90, z: 0 }
        const t = i / 30
        wish.push([Math.atan2(next.x - jet.position.x, jet.position.z - next.z) + Math.sin(t * 0.9 + seed) * 0.13, Math.atan2(105 - jet.position.y, 1300) + Math.sin(t * 0.5 + seed * 2) * 0.05])
        const w = wish[Math.max(0, wish.length - 12)] // 0.4 s behind
        aim.yaw = w[0]; aim.pitch = w[1]
        bench.step(1 / 30)
        if (jet.position.z < 1900) break
        if (i % 60 === 0) path.push(jet.position.z.toFixed(0) + ':' + jet.position.y.toFixed(0))
        if (jet.position.z < 12000) (peak = Math.max(peak, jet.position.y)), n++, (seen += flight.debug.info().exposure)
      }
      const m = tools.mission.state
      return `${m.stage} ${m.reason ?? ''} t${m.time.toFixed(0)} z${jet.position.z.toFixed(0)} y${jet.position.y.toFixed(0)} hull ${m.hull.toFixed(2)} peak ${peak.toFixed(0)} exposure ${(seen / n).toFixed(2)} | ${path.join(' ')}`
    }, seed))
  }
