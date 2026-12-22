// What costs what on Low: triangles per mesh, and frame time with each big mesh hidden.
await p.setViewportSize({ width: 683, height: 384 })
for (const [craft, map, weather] of [['drone', 'korvane', 'day'], ['jet', 'korvane', 'day'], ['jet', 'valley', 'dusk']]) {
  await p.evaluate((o) => { window.bench = null; Object.assign(hud.settings, { mode: 'free', difficulty: 'normal', quality: 'low' }, o); hud.on.settings?.(hud.settings); begin(hud.settings) }, { craft, map, weather })
  await p.waitForFunction('!!window.bench', null, { timeout: 60000 })
  log(craft, map, await p.evaluate(() => {
    const { renderer, flight } = bench, gl = renderer.getContext(), px = new Uint8Array(4), wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
    for (let i = 0; i < 90; i++) bench.step(1 / 30)
    const time = () => { wait(); const a = performance.now(); for (let i = 0; i < 18; i++) bench.step(1e-4), wait(); return (performance.now() - a) / 18 }
    const base = time(), rows = []
    flight.stage.scene.traverse((o) => { if (!o.isMesh && !o.isPoints) return; let v = true; for (let q = o; q; q = q.parent) v &&= q.visible; if (!v) return; const g = o.geometry, n = ((g.index ? Math.min(g.index.count, g.drawRange.count) : Math.min(g.attributes.position?.count ?? 0, g.drawRange.count)) / 3) * (o.isInstancedMesh ? o.count : g.isInstancedBufferGeometry ? g.instanceCount : 1); rows.push([o, n]) })
    rows.sort((a, b) => b[1] - a[1])
    const sun = []; flight.stage.scene.traverse((o) => o.isDirectionalLight && sun.push(o))
    const out = [`base ${base.toFixed(1)}`]
    renderer.shadowMap.enabled = true; sun.forEach((s) => (s.castShadow = false)); out.push(`no shadows ${time().toFixed(1)}`); sun.forEach((s) => (s.castShadow = true))
    for (const [o, n] of rows.slice(0, 9)) { const was = o.layers.mask; o.layers.mask = 0; out.push(`${o.name || o.parent?.name || o.type} ${(n / 1000).toFixed(0)}k ${o.castShadow ? 'shadow' : ''} -> ${time().toFixed(1)}`); o.layers.mask = was }
    return '\n   ' + out.join('\n   ')
  }))
}
