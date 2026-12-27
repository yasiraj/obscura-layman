// The real rhythm: one step per screen refresh, second by second, with the graphics card's own clock.
await p.setViewportSize({ width: 1440, height: 900 })
for (const [id, q] of (process.env.SET ?? 'glass-high,glass-medium,dock-high').split(',').map((s) => s.split('-'))) {
await p.evaluate(([id, q]) => { Object.assign(hud.settings, { mode: 'ground', raid: id, quality: q, difficulty: 'easy' }); delete hud.settings.gear; window.bench = null; begin(hud.settings) }, [id, q])
await p.waitForFunction('window.bench&&over()==="play"', null, { timeout: 120000 })
log(id, q, await p.evaluate(() => new Promise((done) => {
  const f = bench.flight, c = bench.renderer.getContext(), ext = c.getExtension('EXT_disjoint_timer_query_webgl2'); f.drive = () => ({})
  const out = []; let T = [], G = [], wait = [], a = performance.now(), sec = a
  const tick = (t) => {
    T.push(t - a); a = t
    const qy = ext && c.createQuery(); if (qy) c.beginQuery(ext.TIME_ELAPSED_EXT, qy)
    bench.step(1 / 60)
    if (qy) { c.endQuery(ext.TIME_ELAPSED_EXT); wait.push(qy) }
    wait = wait.filter((x) => { if (!c.getQueryParameter(x, c.QUERY_RESULT_AVAILABLE)) return true; G.push(c.getQueryParameter(x, c.QUERY_RESULT) / 1e6); c.deleteQuery(x) })
    if (t - sec > 1000) { sec = t; const m = (x) => x.length ? +(x.reduce((p, q) => p + q) / x.length).toFixed(0) : '-'; out.push(m(T) + '/' + m(G)); T = []; G = [] }
    out.length < 9 ? requestAnimationFrame(tick) : done('frame ms / gpu ms per second: ' + out.join('  '))
  }
  requestAnimationFrame(tick)
})))
}
