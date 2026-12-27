// Does a frame get dearer while nothing happens? Waits for the graphics card after every step.
await p.setViewportSize({ width: 1440, height: 900 })
for (const [id, q] of (process.env.SET ?? 'dock-high').split(',').map((s) => s.split('-'))) {
await p.evaluate(([id, q]) => { Object.assign(hud.settings, { ...(id === 'jet' ? { mode: 'free', craft: 'jet' } : id === 'drone' ? { mode: 'campaign' } : { mode: 'ground', raid: id }), quality: q, difficulty: 'easy' }); delete hud.settings.gear; window.bench = null; begin(hud.settings) }, [id, q])
await p.waitForFunction('window.bench&&over()==="play"', null, { timeout: 120000 })
for (const gap of [0]) log(id, q, gap ? 'one per refresh' : 'back to back', await p.evaluate((gap) => new Promise(async (done) => {
  const f = bench.flight, c = bench.renderer.getContext(), px = new Uint8Array(4); if ('drive' in f) f.drive = () => ({})
  const out = []
  for (let s = 0; s < 9; s++) { const T = [], end = performance.now() + 1000
    while (performance.now() < end) { if (gap) await new Promise(requestAnimationFrame); const t = performance.now(); bench.step(1 / 60); c.readPixels(0, 0, 1, 1, c.RGBA, c.UNSIGNED_BYTE, px); T.push(performance.now() - t) }
    T.sort((a, b) => a - b); out.push(T[T.length >> 1].toFixed(0)) }
  const i = bench.renderer.info; done(out.join(' ') + '  calls ' + i.render.calls + ' tri ' + i.render.triangles)
}), gap))
}
