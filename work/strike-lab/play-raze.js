// Fires at ordinary buildings all over the city: each one must fall, and its neighbours must stay.
await p.evaluate(() => { window.bench = null; Object.assign(hud.settings, { mode: 'free', craft: 'drone', weather: 'day', difficulty: 'normal' }); begin(hud.settings) })
await p.waitForFunction('!!window.bench', null, { timeout: 60000 })
const px = `const px = new Uint8Array(4), gl = bench.renderer.getContext(), wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);`
await p.evaluate(() => {
  const s = bench.flight.stage, V = s.camera.position.constructor
  window.look = (x, y, z, dx, dy, dz, fov = 50) => { const c = s.camera; c.position.set(x + dx, y + dy, z + dz); c.up.set(0, 1, 0); c.lookAt(x, y, z); c.fov = fov; c.updateProjectionMatrix(); c.updateMatrixWorld(); s.draw(0.0001, new V(x, y, z), 260) }
  window.fly = (sec) => { for (let i = 0; i < sec * 30; i++) { s.state.quiet = true; s.advance(1 / 30); s.draw(1 / 30, s.camera.position, 260) } s.state.quiet = false }
  window.shoot = (w, x, y, z, side = 0) => s.combat.fire(w, 'friendly', side ? new V(x + 160, y + 60, z) : new V(x, y + 200, z + 40), side ? new V(-160, -60, 0) : new V(0, w === 'bomb' ? -20 : -200, -40), null, new V(x, y, z))
})
log(JSON.stringify(await p.evaluate(() => {
  const s = bench.flight.stage, V = s.camera.position.constructor, w = s.world, out = { missile1: 0, missile2: 0, missile3: 0, more: 0, bomb: 0, side: 0, tried: 0, bombs: 0, sides: 0, spread: 0 }
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const known = new Set(s.targets.map((t) => t.id)), done = []
  while (done.length < 36) {
    const x = rnd() * 1500 - 750, z = rnd() * 1500 - 750
    if (w.roof(x, z) < -50 || w.height(x, z) < 0.5) continue
    if (done.some((d) => Math.hypot(d.x - x, d.z - z) < 60)) continue
    const id = () => s.targets.find((t) => t.kind === 'building' && t.id.startsWith('block-') && Math.abs(t.position.x - x) < 60 && inside(t, x, z))
    const inside = (t, x, z) => { const c = Math.cos(t.heading), n = Math.sin(t.heading), dx = x - t.position.x, dz = z - t.position.z; return Math.abs(dx * c + dz * n) <= t.half.x && Math.abs(dz * c - dx * n) <= t.half.z }
    const n = done.length, kind = n % 3
    done.push({ x, z, y: w.roof(x, z) })
    let shots = 0
    for (; shots < 6; shots++) { shoot(kind === 1 ? 'bomb' : 'missile', x, kind === 2 ? w.height(x, z) + (w.roof(x, z) - w.height(x, z)) * 0.6 : w.roof(x, z), z, kind === 2 ? 1 : 0); fly(kind === 1 ? 7 : 2); const t = id(); if (t && t.hp <= 0) { shots++; break } }
    const t = id(), ok = t && t.hp <= 0
    if (!ok && kind < 2) (out.missed ??= []).push(s.targets.filter((t) => Math.hypot(t.position.x - x, t.position.z - z) < 45 && (inside(t, x, z) || t.hp <= 0)).map((t) => `${t.id} ${t.hp.toFixed(0)}/${t.maxHp} inside ${inside(t, x, z)} top ${(t.position.y + t.half.y).toFixed(0)}`).join(', ') + ` | roof was ${done.at(-1).y.toFixed(0)} now ${w.roof(x, z).toFixed(0)}`)
    if (kind === 0) { out.tried++; if (ok) out[shots === 1 ? 'missile1' : shots === 2 ? 'missile2' : shots === 3 ? 'missile3' : 'more']++ }
    if (kind === 1) { out.bombs++; if (ok && shots === 1) out.bomb++ }
    if (kind === 2) { out.sides++; if (s.targets.some((t) => t.id.startsWith('block-') && t.hp <= 0 && Math.hypot(t.position.x - x, t.position.z - z) < 45)) out.side++ }
  }
  const dead = s.targets.filter((t) => t.id.startsWith('block-') && t.hp <= 0)
  out.dead = dead.length; out.scarred = s.targets.filter((t) => t.id.startsWith('block-') && t.hp > 0).length
  out.stage = bench.tools.mission.state.stage; out.done = bench.flight.done
  window.spots = done; return out
})))
if (process.env.QUICK) return
const at = (i) => p.evaluate((i) => { const d = spots[i], g = bench.flight.stage.world.height(d.x, d.z); look(d.x, g + 4, d.z, 45, 60, 55) }, i)
for (const i of [0, 1, 2, 33, 34, 35]) { await at(i); await snap('raze-' + i) }
// One more, watched as it falls
await p.evaluate(() => { const s = bench.flight.stage, w = s.world; for (let x = -200; x < 200; x += 7) for (let z = -200; z < 200; z += 7) if (w.roof(x, z) > 14 && w.roof(x, z) < 26 && !spots.some((d) => Math.hypot(d.x - x, d.z - z) < 70)) { window.last = { x, z, y: w.roof(x, z) }; return } })
for (const [n, sec] of [['a', 0], ['b', 0.9], ['c', 0.7], ['d', 1.2], ['e', 9]]) {
  await p.evaluate(([n, sec]) => { const d = last; if (n === 'b') shoot('bomb', d.x, d.y, d.z), fly(4.7); fly(sec); look(d.x, 8, d.z, 60, 55, 70) }, [n, sec]); await snap('fall-' + n)
}
await p.evaluate(() => { const d = last; look(d.x, 10, d.z, 200, 420, 260, 50) }); await snap('wide')
log(await p.evaluate((px) => { eval('window.wait=(()=>{' + px + 'return wait})()'); look(last.x, 10, last.z, 200, 420, 260); wait(); const t = performance.now(); for (let i = 0; i < 15; i++) { bench.flight.stage.draw(1 / 60, bench.flight.stage.camera.position, 260); wait() } return ((performance.now() - t) / 15).toFixed(1) + ' ms a frame' }, px))
