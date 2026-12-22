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
log(await p.evaluate(() => { const { d, go } = play, out = [], live = new Map()
go(140, () => { play.bomber(); for (const x of d.stage.combat.shots) if (x.weapon === 'bomb' && !live.has(x)) { live.set(x, 1); out.push('rel ' + d.info().goal + ' lock' + d.info().lock.toFixed(2) + ' jet ' + d.jet.position.toArray().map((v) => v | 0) + ' vel ' + d.jet.velocity.toArray().map((v) => v | 0) + ' aim ' + x.aim.toArray().map((v) => v | 0)) }
for (const [x] of live) if (!x.alive) { live.delete(x); out.push('end ' + x.age.toFixed(1) + ' at ' + x.position.toArray().map((v) => v | 0) + ' hp ' + d.site.targets.slice(0, 5).map((t) => t.hp | 0)) } })
out.push(play.say()); return out.join('\n') }))
