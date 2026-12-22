const cdp = await p.context().newCDPSession(p)
for (const [craft, weather] of [['drone', 'day'], ['jet', 'storm'], ['drone', 'night'], ['jet', 'dusk'], ['drone', 'storm'], ['jet', 'day'], ['drone', 'day']]) {
  await p.evaluate(([craft, weather]) => { window.bench = window.play = null; Object.assign(hud.settings, { mode: 'free', craft, weather }); begin(hud.settings) }, [craft, weather])
  await p.waitForFunction('!!window.bench', null, { timeout: 60000 })
  await p.evaluate(() => { for (let i = 0; i < 40; i++) bench.step(1 / 30) })
  await cdp.send('HeapProfiler.collectGarbage')
  const { usedSize, backingStorageSize } = await cdp.send('Runtime.getHeapUsage')
  log(craft, weather, (usedSize / 1e6).toFixed(0) + ' MB, buffers ' + ((backingStorageSize ?? 0) / 1e6).toFixed(0), await p.evaluate(() => JSON.stringify(bench.renderer.info.memory)))
}
