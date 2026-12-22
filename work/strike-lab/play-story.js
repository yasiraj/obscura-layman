// Flies Mission 2 or 3 from launch to landing: STORY=lantern|shadow. The pilot follows the map's own route in, as a player would.
const id = process.env.STORY ?? 'lantern'
await p.evaluate((id) => { Object.assign(hud.settings, { mode: 'mission', story: id }); begin(hud.settings) }, id)
await p.waitForFunction('!!window.bench', null, { timeout: 60000 }); log('loaded ' + id)
await p.addScriptTag({ path: 'work/strike-lab/play-lib.js' })
await p.evaluate(() => {
  const { d, m, tap } = play, { jet, aim, site } = d, goals = m.story.goals.map((g) => g.id)
  let leg = 0, clock = 0, away = null
  play.steer = (x, z, y) => { const dx = x - jet.position.x, dz = z - jet.position.z; aim.yaw = Math.atan2(dx, -dz); aim.pitch = Math.max(-0.5, Math.min(0.6, Math.atan2(y - jet.position.y, Math.min(1400, Math.hypot(dx, dz))))) }
  play.say = () => { const i = d.info(); return [m.state.stage, 't' + m.state.time.toFixed(0), 'x' + jet.position.x.toFixed(0), 'z' + jet.position.z.toFixed(0), 'y' + jet.position.y.toFixed(0), 'v' + jet.speed.toFixed(0), 'hull' + m.state.hull.toFixed(2), 'exp' + i.exposure.toFixed(2), 'dead' + i.dead.toFixed(1), 'known' + d.suspects.filter((s) => s.known).length, [...m.down].join(','), JSON.stringify(d.ammo), 'harm' + m.state.civilianDead].join(' ') }
  const defend = () => { clock++; const near = d.stage.combat.shots.some((s) => s.from === 'rival' && s.weapon === 'missile' && !s.blind && s.position.distanceTo(jet.position) < 1900); if (near && clock % 15 === 0) tap('KeyF'); if (d.info().jam > 0.95 && d.info().exposure > 0.5 && clock % 30 === 0) tap('KeyJ') }
  play.route = () => { defend(); const r = site.approach; while (leg < r.length - 1 && (r[leg].z > jet.position.z - 420)) leg++; play.steer(r[leg].x, r[leg].z, r[leg].y) }
  play.scout = () => { defend(); const s = d.suspects.filter((x) => !x.known && x.unit.target.hp > 0).sort((a, b) => a.unit.target.position.distanceTo(jet.position) - b.unit.target.position.distanceTo(jet.position))[0]; if (!s) return; const q = s.unit.target.position; play.steer(q.x + 160, q.z, 110) }
  play.bomber = () => {
    defend()
    const t = d.stage.targets.find((x) => goals.includes(x.id) && x.hp > 0 && !d.stage.combat.shots.some((s) => s.weapon === 'bomb'))
    if (!t) return play.steer(jet.position.x + jet.velocity.x * 9, jet.position.z + jet.velocity.z * 9, 460)
    const dist = Math.hypot(jet.position.x - t.position.x, jet.position.z - t.position.z)
    if (away) { play.steer(away[0], away[1], 520); if (dist > 3400) away = null; return }
    d.set({ weapon: 2, target: t.id }); play.steer(t.position.x, t.position.z, t.position.y + 320)
    if (d.info().lock > 0.75 && dist > 300) tap('Space')
    else if (dist < 420) { const k = 5000 / jet.speed; away = [jet.position.x + jet.velocity.x * k, jet.position.z + jet.velocity.z * k] }
  }
  play.fighter = () => {
    defend(); const f = d.foes.filter((x) => x.unit.target.hp > 0).sort((a, b) => a.air.position.distanceTo(jet.position) - b.air.position.distanceTo(jet.position))[0]
    if (!f) return
    d.set({ weapon: 1, target: f.unit.target.id }); const v = f.air.position.clone().sub(jet.position)
    aim.yaw = Math.atan2(v.x, -v.z); aim.pitch = Math.max(-0.5, Math.min(0.8, Math.atan2(v.y, Math.hypot(v.x, v.z)))); if (d.info().lock >= 1 && clock % 45 === 0) tap('Space')
  }
})
const S = async (n, f) => { log(n, await p.evaluate(f), await p.evaluate(() => play.cost())); await snap(`${id}-${n}`) }
await S('1-start', () => { play.go(5, play.route); return play.say() })
await S('2-route', () => { play.go(14, play.route); return play.say() })
await S('3-route', () => { play.go(12, play.route); return play.say() })
if (id === 'lantern') await S('4-scout', () => { play.go(150, () => { play.scout(); return play.m.state.revealed }); return play.say() })
else await S('4-route', () => { play.go(60, () => { play.route(); return play.d.jet.position.z < 1900 }); return play.say() })
for (const k of [0, 1, 2]) {
  await p.evaluate((k) => { play.go(100, () => { play.bomber(); return play.m.story.goals.filter((g) => play.m.down.has(g.id)).length > k }) }, k)
  await S(`${5 + k}-goal`, () => { play.go(1.4); return play.say() })
}
await S('8-foes', () => { play.go(150, () => { play.fighter(); return play.m.state.stage !== 'intercept' }); return play.say() })
await S('9-home', () => { play.go(110, () => { play.steer(0, 14500, 500); return play.m.over() }); return play.say() })
await S('10-result', () => { for (let i = 0; i < 170; i++) bench.step(1 / 30); return over() + ' ' + JSON.stringify(play.m.result().rows.map((r) => r.points)) + play.m.result().rating })
