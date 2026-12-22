await p.evaluate(() => { hud.settings.mode = 'mission'; load('jet', structuredClone(hud.settings), null) })
await p.waitForFunction('!!window.bench', null, { timeout: 60000 })
log('loaded')
await p.addScriptTag({ path: 'work/strike-lab/play-lib.js' })
await p.evaluate(() => {
  const { d, go, tap, hold } = play
  play.steer = (x, z, y) => { const { jet, aim } = d; const dx = x - jet.position.x, dz = z - jet.position.z; aim.yaw = Math.atan2(dx, -dz); aim.pitch = Math.max(-0.5, Math.min(0.6, Math.atan2(y - jet.position.y, Math.min(1400, Math.hypot(dx, dz))))) }
  play.say = () => { const { jet, mission: m } = d, i = d.info(); return [m.state.stage, 't' + m.state.time.toFixed(0), 'x' + jet.position.x.toFixed(0), 'z' + jet.position.z.toFixed(0), 'y' + jet.position.y.toFixed(0), 'v' + jet.speed.toFixed(0), 'hull' + m.state.hull.toFixed(2), 'fuel' + jet.fuel.toFixed(2), JSON.stringify(i), [...m.down].join(','), JSON.stringify(d.ammo)].join(' ') }
  // Bomb each target in turn: extend, turn in, release.
  let away = null, clock = 0
  play.bomber = () => {
    const { jet, site, mission } = d
    clock++
    const t = site.targets.find((x) => ['dome', 'turbine', 'switchyard'].includes(x.id) && x.hp > 0 && !d.stage.combat.shots.some((s) => s.weapon === 'bomb'))
    const near = d.stage.combat.shots.some((s) => s.from === 'rival' && s.weapon === 'missile' && !s.blind && s.position.distanceTo(jet.position) < 1900)
    if (near && clock % 15 === 0) tap('KeyF')
    if (d.info().jam > 0.95 && d.info().exposure > 0.5 && clock % 30 === 0) tap('KeyJ')
    if (!t) { play.steer(jet.position.x + jet.velocity.x * 9, jet.position.z + jet.velocity.z * 9, 420); return }
    const dist = Math.hypot(jet.position.x - t.position.x, jet.position.z - t.position.z)
    if (away) { play.steer(away[0], away[1], 380); if (dist > 3600) away = null; return }
    d.set({ weapon: 2, target: t.id })
    play.steer(t.position.x, t.position.z, 330)
    if (d.info().lock > 0.75 && dist > 300) tap('Space')
    else if (dist < 420) { const k = 6000 / jet.speed; away = [jet.position.x + jet.velocity.x * k, jet.position.z + jet.velocity.z * k] }
  }
  play.fighter = () => {
    const { jet, foes, aim } = d
    clock++
    const near = d.stage.combat.shots.some((s) => s.from === 'rival' && s.weapon === 'missile' && !s.blind && s.position.distanceTo(jet.position) < 1900)
    if (near && clock % 15 === 0) tap('KeyF')
    const f = foes.filter((x) => x.unit.target.hp > 0).sort((a, b) => a.air.position.distanceTo(jet.position) - b.air.position.distanceTo(jet.position))[0]
    if (!f) return
    d.set({ weapon: 1, target: f.unit.target.id })
    const v = f.air.position.clone().sub(jet.position)
    aim.yaw = Math.atan2(v.x, -v.z); aim.pitch = Math.max(-0.7, Math.min(0.8, Math.atan2(v.y, Math.hypot(v.x, v.z))))
    if (d.info().lock >= 1 && clock % 45 === 0) tap('Space')
  }
  const { jet, aim } = d; jet.position.set(0, 300, 5600); go(7, () => void play.steer(0, 0, 300))
})
const S = async (n, f) => { log(n, await p.evaluate(f), await p.evaluate(() => play.cost())); await snap(n) }
await S('k1-near', () => { play.go(6, () => { play.bomber(); return play.d.jet.position.z < 1500 }); return play.say() })
await S('k2-dome', () => { play.go(40, () => { play.bomber(); return play.m.down.has('dome') }); play.go(1.1); return play.say() })
await S('k3-behind', () => { play.go(2.5, () => { play.bomber() }); return play.say() })
await S('k4-turbine', () => { play.go(90, () => { play.bomber(); return play.m.down.has('turbine') }); play.go(2.6); return play.say() })
await S('k5-switch', () => { play.go(90, () => { play.bomber(); return play.m.down.has('switchyard') }); play.go(1); return play.say() })
await S('k6-foe', () => { play.go(14, play.fighter); return play.say() })
await S('k7-kill', () => { play.go(120, () => { play.fighter(); return play.d.foes.some((f) => f.unit.target.hp <= 0) }); play.go(0.5); return play.say() })
await S('k8-kill2', () => { play.go(120, () => { play.fighter(); return play.m.state.stage !== 'intercept' }); play.go(1); return play.say() })
await S('k9-home', () => { play.go(100, () => { play.steer(0, 14000, 250); return play.m.over() }); return play.say() })
await S('k10-result', () => { for (let i = 0; i < 170; i++) bench.step(1 / 30); return over() })
