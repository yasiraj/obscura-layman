// Free play on every map in every weather: loads, flies for ten seconds, takes a picture. PLACES=korvane,strait,valley
for (const map of (process.env.PLACES ?? 'korvane,strait,valley').split(','))
  for (const weather of ['day', 'dusk', 'night', 'storm']) {
    await p.evaluate(([map, weather]) => { window.bench = null; Object.assign(hud.settings, { mode: 'free', craft: 'jet', map, weather, difficulty: 'normal' }); begin(hud.settings) }, [map, weather])
    await p.waitForFunction('!!window.bench', null, { timeout: 60000 })
    log(map, weather, await p.evaluate(() => {
      const { flight, tools, renderer } = bench, { jet, aim, site } = flight.debug
      const r = site.approach
      jet.position.set(r[Math.floor(r.length * 0.7)].x, 420, r[Math.floor(r.length * 0.7)].z)
      for (let i = 0; i < 150; i++) { aim.yaw = Math.atan2(-jet.position.x, jet.position.z); aim.pitch = -0.05; bench.step(1 / 30) }
      const px = new Uint8Array(4), gl = renderer.getContext(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const t0 = performance.now()
      for (let i = 0; i < 12; i++) { bench.step(1 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px) }
      return `${((performance.now() - t0) / 12).toFixed(1)} ms, hull ${tools.mission.state.hull.toFixed(2)}, y ${jet.position.y.toFixed(0)}, textures ${renderer.info.memory.textures}, geometries ${renderer.info.memory.geometries}`
    }))
    await snap(`${map}-${weather}`)
  }
