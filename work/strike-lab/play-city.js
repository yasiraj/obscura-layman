// The drone's city at full size: pictures and GPU-finished frame times. WEATHER=day VIEWS=wide,mid NOPIC=1 LIST=1 SENSOR=infrared. Use with city-drive.mjs.
const env = process.env, W = env.W ? +env.W : 2560, H = env.H ? +env.H : 1600, q = env.Q ?? 'medium'
await p.setViewportSize({ width: W, height: H })
const views = {
  wide: { zoom: 1.2, at: { x: 20, z: 60 } }, start: { zoom: 2.2, at: { x: -40, z: 60 } }, mid: { zoom: 5, at: { x: -60, z: 170 } }, yard: { zoom: 5, at: { x: 300, z: 350 } },
  near: { zoom: 12, at: { x: -60, z: 170 } }, homes: { zoom: 12, at: { x: 250, z: -60 } }, close: { zoom: 30, at: { x: -60, z: 170 } },
}
const weather = env.WEATHER ?? 'day'
await p.evaluate((o) => { window.bench = null; Object.assign(hud.settings, { mode: 'free', difficulty: 'normal', craft: 'drone', quality: 'medium' }, o); begin(hud.settings) }, { weather })
await p.waitForFunction('!!window.bench', null, { timeout: 60000 })
await p.addStyleTag({ content: 'body *:not(:has(canvas.strike-view)):not(canvas.strike-view){visibility:hidden!important}' })
await p.evaluate(([w, h, q, sensor]) => {
  const { renderer, tools, flight } = bench, d = flight.debug, gl = renderer.getContext(), px = new Uint8Array(4), root = d.stage.world.root
  renderer.setSize(w, h, false); tools.post.resize(w, h, q)
  const wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
  const run = (n) => { const t = []; for (let i = 0; i < n; i++) { const a = performance.now(); bench.step(1e-4); wait(); t.push(performance.now() - a) } return t }
  const mid = (t) => t.sort((a, b) => a - b)[t.length >> 1]
  window.lab = {
    go(v) { d.drone.angle = 0.6; d.drone.speed = 0; d.set({ ...v, track: null, sensor }); for (let i = 0; i < 3; i++) bench.step(1 / 60) },
    // Whole frame, and the city's share: the same frame with every city mesh moved off the camera's layers, turn about.
    cost() {
      const meshes = []; root.traverse((o) => o.isObject3D && meshes.push(o)); const on = [], off = []
      wait(); run(4)
      for (let k = 0; k < 4; k++) { meshes.forEach((o) => o.layers.set(0)); run(2); on.push(...run(9)); if (!k) lab.info = `${renderer.info.render.calls} calls ${(renderer.info.render.triangles / 1e6).toFixed(2)}M`; meshes.forEach((o) => o.layers.disableAll()); run(2); off.push(...run(6)) }
      meshes.forEach((o) => o.layers.set(0)); const a = mid(on), b = mid(off)
      return `frame ${a.toFixed(1)} city ${(a - b).toFixed(1)} ms ${lab.info}`
    },
    list() { const l = []; root.traverse((o) => { if (o.isMesh && o.visible) { const g = o.geometry, n = ((g.index ? g.index.count : g.attributes.position.count) / 3) * (o.isInstancedMesh ? o.count : g.instanceCount ?? 1); if (n > 8000 && isFinite(n)) l.push(`${o.name || '-'}${o.castShadow ? '*' : ''} ${(n / 1000) | 0}k`) } }); return l.join(', ') },
  }
}, [W, H, q, env.SENSOR ?? 'colour'])
for (const name of (env.VIEWS ?? 'wide,start,mid,homes,close').split(',')) {
  await p.evaluate((v) => lab.go(v), views[name])
  if (!env.NOTIME) log(weather, name, await p.evaluate(() => lab.cost()))
  if (env.LIST) log('  ', await p.evaluate(() => lab.list()))
  if (!env.NOPIC) { await p.evaluate((v) => lab.go(v), views[name]); await snap(`${weather}-${name}${env.SENSOR ? '-' + env.SENSOR : ''}`) }
}
