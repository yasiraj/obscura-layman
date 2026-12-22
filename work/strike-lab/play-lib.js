window.play = (() => {
  const d = bench.flight.debug, m = d.mission
  const tap = (c) => { dispatchEvent(new KeyboardEvent('keydown', { code: c })); dispatchEvent(new KeyboardEvent('keyup', { code: c })) }
  const hold = (c, on) => dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code: c }))
  const go = (s, f, dt = 1 / 30) => { const q = bench.flight.stage.state; q.quiet = true; for (let t = 0; t < s && !m.over(); t += dt) { if (f?.(t)) break; bench.step(dt) } q.quiet = false; for (let i = 0; i < 4; i++) bench.step(1 / 60); return m.state.stage + ' t=' + m.state.time.toFixed(0) }
  const cost = () => { const gl = bench.renderer.getContext(), px = new Uint8Array(4), T = []; gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); for (let i = 0; i < 12; i++) { const a = performance.now(); bench.step(1 / 60); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); T.push(performance.now() - a) } T.sort((a, b) => a - b); const r = bench.renderer.info.render; return `${T[6].toFixed(1)}ms worst ${T[11].toFixed(1)} calls ${r.calls} tris ${(r.triangles / 1e6).toFixed(2)}M` }
  return { d, m, tap, hold, go, cost }
})()
