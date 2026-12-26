// The same views of every city, for judging the picture: wide, two drone views and one near the street.
// SIDE=1 looks from the other side, across the sun instead of along it.
// CITIES=caldera,lumen WEATHER=day node work/strike-lab/play.mjs <out> drone work/strike-lab/look.js
const own = { caldera: 'dusk', narrows: 'day', saffron: 'day', lumen: 'night', delta: 'day', vesta: 'day', ferrum: 'dusk', selene: 'day', cedar: 'storm', axis: 'dusk' }
const list = (process.env.CITIES ?? Object.keys(own).join(',')).split(',')
for (const city of list) {
  const weather = process.env.WEATHER ?? own[city]
  await p.evaluate(([city, weather, quality]) => { Object.assign(hud.settings, { mode: 'free', craft: 'drone', quality, city, weather }); begin(hud.settings) }, [city, weather, process.env.QUALITY ?? 'high'])
  await p.waitForFunction(() => over() === 'play', null, { timeout: 90000 })
  for (const view of (process.env.VIEWS ?? 'wide,drone,zoom,street').split(',')) {
    const r = await p.evaluate(([view, turn]) => {
      const s = bench.flight.debug.stage, pc = s.world.plan, cam = s.camera
      hud.show('none')
      const g = (x, z) => s.world.height(x, z)
      const spot = pc.places.market ?? pc.places.hospital ?? pc.plaza
      const at = view === 'wide' ? { x: pc.plaza.x, z: pc.plaza.z } : { x: spot.x, z: spot.z }
      const [dx, up, dz, fov, near] = { wide: [-330, 260, 430, 48, 520], drone: [-420, 640, 460, 17, 170], zoom: [-420, 640, 460, 6.5, 80], street: [-46, 16, 58, 52, 130] }[view].map((v, i) => (i === 0 ? v * turn : v))
      cam.position.set(at.x + dx, g(at.x, at.z) + up, at.z + dz)
      cam.up.set(0, 1, 0); cam.fov = fov; cam.near = 1; cam.updateProjectionMatrix()
      const aim = cam.position.clone().set(at.x, g(at.x, at.z) + (view === 'street' ? 9 : 4), at.z)
      cam.lookAt(aim)
      s.look.sensor = 'colour'
      for (let i = 0; i < 3; i++) { bench.renderer.info.reset(); s.draw(0.016, aim, near) }
      const gl = bench.renderer.getContext(), t = performance.now(), px = new Uint8Array(4)
      for (let i = 0; i < 8; i++) { s.draw(0.016, aim, near); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px) }
      const ms = (performance.now() - t) / 8
      bench.renderer.info.reset(); s.draw(0.016, aim, near)
      return [ms.toFixed(1) + 'ms', bench.renderer.info.render.calls, bench.renderer.info.render.triangles]
    }, [view, process.env.SIDE ? -1 : 1])
    log(city, weather, view, ...r)
    await snap(`${city}-${view}`)
  }
}
