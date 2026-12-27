// Q=high RAID=dock  What each part of the picture costs, alternating on and off at the same place.
const id = process.env.RAID ?? 'dock', q = process.env.Q ?? 'medium', w = +(process.env.W ?? 1440), h = +(process.env.H ?? 900)
await p.setViewportSize({ width: w, height: h })
await p.evaluate(([id, q]) => { Object.assign(hud.settings, { mode: 'ground', raid: id, quality: q, difficulty: 'easy' }); delete hud.settings.gear; window.bench = null; begin(hud.settings) }, [id, q])
await p.waitForFunction('window.bench&&over()==="play"', null, { timeout: 120000 })
log(id, q, await p.evaluate(() => {
  const f = bench.flight, d = f.debug, g = d.game, r = bench.renderer, c = r.getContext(), px = new Uint8Array(4); f.drive = () => ({})
  const time = (n) => { const T = []; for (let k = 0; k < n; k++) { const t = performance.now(); bench.step(1 / 60); c.readPixels(0, 0, 1, 1, c.RGBA, c.UNSIGNED_BYTE, px); T.push(performance.now() - t) } T.sort((a, b) => a - b); return T[n >> 1] }
  const roots = { air: d.air.root, surround: d.surround.root, walls: d.walls.root, fittings: d.fittings.root, dressing: f.stage.scene.children.find((o) => /dress|props/i.test(o.name)), hands: d.camera.children[0] }
  const sun = d.sky.state.sun, spot = f.stage.scene.children.find((o) => o.isSpotLight), burst = f.stage.scene.children.find((o) => o.isPointLight)
  const off = {}
  for (const [k, o] of Object.entries(roots)) if (o) off[k] = [() => o.visible = false, () => o.visible = true]
  off.people = [() => d.cast.forEach((b) => b.figure.root.scale.setScalar(.0001)), () => d.cast.forEach((b) => b.figure.root.scale.setScalar(1))]
  off.shadows = [() => r.shadowMap.autoUpdate = false, () => r.shadowMap.autoUpdate = true]
  const refl = d.walls.reflect; off.mirror = [() => d.walls.reflect = () => {}, () => d.walls.reflect = refl]
  off.scene = [() => d.scene.traverse((o) => { if (o.isMesh) { o.userData.v = o.layers.mask; o.layers.mask = 0 } }), () => d.scene.traverse((o) => { if (o.isMesh) o.layers.mask = o.userData.v })]
  time(20); const size = [bench.renderer.domElement.width, bench.renderer.domElement.height]
  const out = { size, scale: bench.tools.scale, quality: bench.tools.post.quality, base: +time(24).toFixed(1) }
  for (const [k, [a, b]] of Object.entries(off)) { let gain = 0; for (let i = 0; i < 2; i++) { const x = time(14); a(); const y = time(14); b(); gain += (x - y) / 2 } out[k] = +gain.toFixed(1) }
  return JSON.stringify(out)
}))
