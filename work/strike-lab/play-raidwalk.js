// Where the time goes while walking: script and graphics card apart.
const id = process.env.RAID ?? 'dock', q = process.env.Q ?? 'medium'
await p.setViewportSize({ width: 1440, height: 900 })
await p.evaluate(([id, q]) => { Object.assign(hud.settings, { mode: 'ground', raid: id, quality: q, difficulty: 'easy' }); delete hud.settings.gear; window.bench = null; begin(hud.settings) }, [id, q])
await p.waitForFunction('window.bench&&over()==="play"', null, { timeout: 120000 })
for (const [name, act] of [['stand', {}], ['walk', { forward: 1 }], ['turn', { yaw: .03 }], ['wall', {}], ['aim', { aim: true }]])
  log(name, await p.evaluate(([act]) => {
    const f = bench.flight, r = bench.renderer, c = r.getContext(), px = new Uint8Array(4); f.drive = () => ({ ...act })
    const S = [], G = []
    for (let k = 0; k < 60; k++) { let t = performance.now(); bench.step(1 / 60); S.push(performance.now() - t); t = performance.now(); c.readPixels(0, 0, 1, 1, c.RGBA, c.UNSIGNED_BYTE, px); G.push(performance.now() - t) }
    const mid = (a) => +a.sort((x, y) => x - y)[30].toFixed(1), top = (a) => +a.at(-1).toFixed(0)
    return JSON.stringify({ script: mid(S), worst: top(S), gpu: mid(G), gpuWorst: top(G), at: [f.debug.game.player.x | 0, f.debug.game.player.z | 0], calls: r.info.render.calls })
  }, [act]))
