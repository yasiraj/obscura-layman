// The smallest picture the game will fall back to (Low, half scale, 1366x768 screen), with GPU-finished frame times and where the time goes.
await p.setViewportSize({ width: 683, height: 384 })
for (const [story, craft, map, weather] of [['harbour', 'drone', 'korvane', 'day'], ['harbour', 'drone', 'korvane', 'night'], ['harbour', 'jet', 'korvane', 'day'], ['harbour', 'jet', 'strait', 'night'], ['harbour', 'jet', 'valley', 'dusk']]) {
  for (const quality of ['low', 'medium']) {
    await p.evaluate((o) => { window.bench = null; Object.assign(hud.settings, { mode: 'free', difficulty: 'normal' }, o); hud.on.settings?.(hud.settings); begin(hud.settings) }, { craft, map, weather, quality })
    await p.waitForFunction('!!window.bench', null, { timeout: 60000 })
    log(craft, craft === 'jet' ? map : 'city', weather, quality, await p.evaluate(() => {
      const { renderer } = bench, gl = renderer.getContext(), px = new Uint8Array(4), wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
      for (let i = 0; i < 90; i++) bench.step(1 / 30)
      wait()
      const cpu = [], all = []
      for (let i = 0; i < 45; i++) { const a = performance.now(); bench.step(1 / 60); const b = performance.now(); wait(); cpu.push(b - a); all.push(performance.now() - a) }
      const mean = (x) => (x.reduce((a, b) => a + b) / x.length).toFixed(1)
      const tris = (k) => { let n = 0; for (let i = 0; i < 6; i++) { bench.step(1 / 60); n = k(n, renderer.info.render.triangles) } return (n / 1e6).toFixed(2) }
      return `${renderer.domElement.width}x${renderer.domElement.height} processor ${mean(cpu)} ms, whole frame ${mean(all)} ms, ${renderer.info.render.calls} calls, triangles ${tris((a, b) => (a ? Math.min(a, b) : b))} to ${tris(Math.max)}M`
    }))
  }
}
