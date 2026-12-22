await p.evaluate(() => { hud.settings.mode = 'mission'; load('jet', structuredClone(hud.settings), null) })
await p.waitForFunction('!!window.bench', null, { timeout: 60000 })
log('loaded')
await p.addScriptTag({ path: 'work/strike-lab/play-lib.js' })
await p.evaluate(() => {
  // A simple test pilot: point at a place, keep a height.
  play.steer = (x, z, y) => { const { jet, aim } = play.d; const dx = x - jet.position.x, dz = z - jet.position.z; aim.yaw = Math.atan2(dx, -dz); aim.pitch = Math.max(-0.5, Math.min(0.6, Math.atan2(y - jet.position.y, Math.min(1400, Math.hypot(dx, dz))))) }
  play.say = () => { const { jet, mission: m } = play.d, i = play.d.info(); return [m.state.stage, 't' + m.state.time.toFixed(0), 'z' + jet.position.z.toFixed(0), 'y' + jet.position.y.toFixed(0), 'v' + jet.speed.toFixed(0), 'hull' + m.state.hull.toFixed(2), 'det' + m.state.detection.toFixed(2), JSON.stringify(i), [...m.down].join(',')].join(' ') }
})
const S = async (n, f) => { log(n, await p.evaluate(f), await p.evaluate(() => play.cost())); await snap(n) }
await S('j1-start', () => { play.go(2.5); return play.say() })
await S('j2-low', () => { const { d, go, steer } = play; go(9, () => void steer(250, d.jet.position.z - 2000, 45)); return play.say() })
await S('j3-cockpit', () => { play.d.set({ cockpit: true }); play.go(1.5, () => void play.steer(-150, play.d.jet.position.z - 2000, 50)); return play.say() })
await S('j4-farm', () => { const { d, go, steer } = play; d.set({ cockpit: false }); const R = d.site.approach; let i = 1; go(40, () => { while (i < R.length - 1 && R[i].z > d.jet.position.z - 700) i++; steer(R[i].x, R[i].z, 55); return d.jet.position.z < 7900 }); return play.say() })
await S('j5-stacks', () => { const { d, go, steer } = play; const R = d.site.approach; let i = 1; go(40, () => { while (i < R.length - 1 && R[i].z > d.jet.position.z - 700) i++; steer(R[i].x, R[i].z, 55); return d.jet.position.z < 3300 }); return play.say() })
await S('j6-popup', () => { const { d, go, steer } = play; d.set({ weapon: 2, target: 'dome' }); go(5, () => { steer(0, -110, 420); return d.jet.position.z < 1900 }); return play.say() })
await S('j7-run', () => { const { d, go, steer, tap } = play; go(12, () => { d.set({ target: 'dome' }); steer(0, -110, 300); if (d.info().lock > 0.75) { tap('Space'); return true } return d.jet.position.z < -100 }); return play.say() + ' ammo' + JSON.stringify(d.ammo) })
await S('j8-hit', () => { const { d, go, steer } = play; const t = d.site.targets[0]; go(12, () => { steer(300, -2500, 500); return t.hp <= 0 || !d.stage.combat.shots.some((s) => s.weapon === 'bomb') }); go(0.7, () => void steer(300, -2500, 500)); return play.say() + ' dome ' + t.hp })
