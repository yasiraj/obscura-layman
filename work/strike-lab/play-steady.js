// How steady is the picture? node work/strike-lab/play.mjs <out> <drone|jet> work/strike-lab/play-steady.js [dist/strike.html]
// Prints the change of picture speed from frame to frame in pixels, on a 1560 line screen: 0 is perfectly smooth.
await p.evaluate((c) => { window.bench = null; Object.assign(hud.settings, { mode: 'free', difficulty: 'normal', craft: c, quality: 'low', weather: 'day', map: 'korvane' }); begin(hud.settings) }, craft)
await p.waitForFunction('!!window.bench', null, { timeout: 90000 })
const rows = await p.evaluate((craft) => {
  const { flight, input, step } = bench, d = flight.debug, cam = flight.stage.camera, st = flight.stage.state
  st.quiet = true
  const V = cam.position.constructor, Q = cam.quaternion.constructor
  const out = []
  let seed = 5; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const uneven = () => [1 / 60, 1 / 60, 1 / 30, 1 / 60, 1 / 20][Math.floor(rnd() * 5)]
  // `see` gives a world point whose place in the picture is followed too.
  const run = (name, seconds, before, dts = () => 1 / 60, see) => {
    let was = null, dir = null, seen = null, slide = null, n = 0, sum = 0, top = 0, sn = 0, ss = 0, sm = 0
    for (let t = 0; t < seconds; ) {
      const dt = dts(); t += dt; before?.(t, dt); step(dt); cam.updateMatrixWorld()
      const px = 780 / Math.tan((cam.fov * Math.PI) / 360), now = cam.quaternion.clone(), f = new V(0, 0, -1).applyQuaternion(now)
      if (was) { f.applyQuaternion(was.clone().invert()); const m = [(f.x / -f.z) * px / dt / 60, (f.y / -f.z) * px / dt / 60]; if (dir) { const a = Math.hypot(m[0] - dir[0], m[1] - dir[1]); n++; sum += a * a; top = Math.max(top, a) } dir = m }
      was = now
      const at = see?.(); if (at) { const s = at.clone().project(cam), q = [s.x * 780 * cam.aspect, s.y * 780]; if (seen) { const m = [(q[0] - seen[0]) / dt / 60, (q[1] - seen[1]) / dt / 60]; if (slide) { const a = Math.hypot(m[0] - slide[0], m[1] - slide[1]); sn++; ss += a * a; sm = Math.max(sm, a) } slide = m } seen = q }
    }
    out.push(`${name.padEnd(34)} view rms ${Math.sqrt(sum / n).toFixed(2)} max ${top.toFixed(1)}${sn ? `   subject rms ${Math.sqrt(ss / sn).toFixed(2)} max ${sm.toFixed(1)}` : ''}`)
  }
  // Mouse reports come 125 times a second, out of step with the frames.
  let owed = 0
  const mouse = (vx, vy) => (t, dt) => { owed += dt * 125; while (owed >= 1) { owed--; dispatchEvent(new MouseEvent('mousemove', { movementX: Math.round(vx / 125 + (rnd() - .5)), movementY: Math.round(vy / 125 + (rnd() - .5)) })) } }
  input.state.live = true; input.state.locked = true
  if (craft === 'drone') {
    for (let i = 0; i < 60; i++) step(1 / 30)
    run('watching', 6); run('mouse pan', 4, mouse(500, 90)); run('mouse pan, uneven frames', 4, mouse(-500, -90), uneven)
    d.set({ zoom: 6, at: { x: -60, z: 170 } }); run('mouse pan zoom 6', 4, mouse(400, 60))
    const walker = d.folk.people.find((q) => q.duty === 'stroll' && q.mood === 'calm'); d.set({ zoom: 30, track: walker })
    run('following a walker, zoom 30', 20, null, undefined, () => new V(walker.x, walker.y + 1, walker.z)); run('same, uneven frames', 20, null, uneven, () => new V(walker.x, walker.y + 1, walker.z))
    const car = d.cars.find((c) => c.speed > 4) ?? d.cars[0]; d.set({ zoom: 20, track: car.unit.target }); for (let i = 0; i < 120; i++) step(1 / 60)
    run('following a car, zoom 20', 20, null, undefined, () => car.unit.craft.root.position.clone()); run('same, uneven frames', 20, null, uneven, () => car.unit.craft.root.position.clone())
    d.set({ zoom: 6, track: null, at: { x: 250, z: 300 }, weapon: 0 }); input.state.fire = true; run('cannon', 3); input.state.fire = false
  } else {
    const nose = () => d.jet.position.clone(), tip = () => new V(4, 1, -4).applyQuaternion(d.jet.attitude).add(d.jet.position)
    const hold = (y, s) => () => { d.jet.position.y += (y - d.jet.position.y) * .02; d.jet.throttle = s; d.jet.position.z = Math.max(d.jet.position.z, 3000) }
    d.jet.position.set(0, 300, 12000)
    const w = flight.stage.units.find((u) => u.target.id === 'wing'); for (let i = 0; i < 200; i++) step(1 / 60)
    run('wingman, uneven frames', 4, null, uneven, () => w.craft.root.position.clone())
    run('level at 300 m', 6, hold(300, .7), undefined, tip); run('low and fast', 8, hold(45, 1), undefined, tip)
    d.jet.position.z = 13000; run('low and fast, uneven frames', 6, hold(45, 1), uneven, tip)
    d.jet.position.set(0, 400, 12000); run('mouse turn', 5, mouse(300, -40), undefined, tip)
    d.aim.yaw = 0; d.aim.pitch = 0; d.set({ cockpit: true }); d.jet.position.set(0, 300, 12000); for (let i = 0; i < 90; i++) step(1 / 60); run('cockpit', 6, hold(300, .9)); run('cockpit low, uneven frames', 6, hold(45, 1), uneven); run('cockpit turn', 4, mouse(200, -30)); d.set({ cockpit: false })
  }
  return out
}, craft)
for (const r of rows) log(r)
