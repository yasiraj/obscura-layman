// The three jet maps at 2560x1600 from fixed viewpoints: GPU-finished frame times and pictures.
// VIEWS=korvane-storm,valley picks views; NOSHOT=1 times only; SCALE=.1 draws a tiny picture, which leaves only the cost of the geometry; NOTIME=1 pictures only; SPLIT=1 shows what costs what; HOGS=1 times the picture without each kind of material; OUT=folder for pictures
await p.setViewportSize({ width: 2560, height: 1600 })
await p.addStyleTag({ content: '.strike-view~*{visibility:hidden!important}' })
const views = {
  korvane: { low: [-420, 60, 900, 60, 20, -100], high: [-900, 620, 1500, 0, 0, 0], far: [300, 180, 3600, 0, 60, 0] },
  strait: { low: [-300, 45, 500, -520, 25, -468], high: [600, 700, 2600, -300, 0, -300], far: [200, 160, 6800, 0, 60, 3000] },
  valley: { low: [-250, 90, 900, 0, 60, -300], high: [600, 900, 2200, -200, 150, -200], far: [0, 420, 7600, 100, 250, 3000] },
}
const want = process.env.VIEWS?.split(',')
for (const [map, weathers] of [['korvane', ['storm', 'day']], ['strait', ['night', 'day']], ['valley', ['dusk', 'day']]])
  for (const weather of weathers) {
    const list = Object.entries({ ...(weather === 'day' ? { jet: null } : {}), ...views[map] }).filter(([n]) => !want || want.some((x) => `${map}-${weather}-${n}`.startsWith(x)))
    if (!list.length) continue
    await p.evaluate(([map, weather]) => { window.bench = null; Object.assign(hud.settings, { mode: 'free', craft: 'jet', map, weather, difficulty: 'easy', quality: 'medium' }); hud.on.settings?.(hud.settings); begin(hud.settings) }, [map, weather])
    await p.waitForFunction('!!window.bench', null, { timeout: 90000 })
    await p.evaluate((k) => { const { renderer, tools } = bench; renderer.setSize(2560 * k, 1600 * k, false); tools.post.resize(2560 * k, 1600 * k, 'medium'); window.real ??= tools.post.render; tools.post.render = window.real; for (let i = 0; i < 6; i++) bench.step(1 / 30) }, +(process.env.SCALE ?? 1))
    for (const [name, at] of list) {
      const r = await p.evaluate(([at, time, split, hogs]) => {
        const { flight, tools, renderer } = bench, { stage } = flight, { jet } = flight.debug, post = tools.post
        const gl = renderer.getContext(), px = new Uint8Array(4), wait = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
        // The game places its own camera; put ours in just before the picture is drawn, without the player's jet.
        if (at) {
          post.overlay = null
          post.render = (scene, camera, look) => {
            camera.position.set(at[0], at[1], at[2]); camera.up.set(0, 1, 0); camera.fov = 62; camera.near = 2.5; camera.lookAt(at[3], at[4], at[5]); camera.updateProjectionMatrix(); camera.updateMatrixWorld()
            real(scene, camera, look)
          }
        }
        const hold = () => at && jet.position.set(at[0], Math.max(at[1], 150), at[2])
        const once = (n) => { wait(); const t = []; for (let i = 0; i < n; i++) { hold(); const a = performance.now(); bench.step(1e-4); wait(); t.push(performance.now() - a) } t.sort((a, b) => a - b); return t[n >> 2] }
        once(6)
        let out = time ? once(28).toFixed(1) + ' ms' : ''
        if (split) {
          const kinds = { land: [], sky: [], sea: [], rest: [] }
          stage.scene.traverse((o) => { if (!o.isMesh && !o.isPoints && !o.isSprite) return; if (o.material?.uniforms?.storm) kinds.sky.push(o); else if (o.name !== 'x' && o.material?.isMeshStandardMaterial && (o.renderOrder === -10 || o.renderOrder === 900)) kinds.sea.push(o); else if (/land|stacks|ground|terrain|water/.test(o.name) || o.renderOrder === 2) kinds.land.push(o); else kinds.rest.push(o) })
          const all = Object.values(kinds).flat(), was = all.map((o) => o.layers.mask); all.forEach((o) => (o.layers.mask = 0)); out += `, empty ${once(12).toFixed(1)}`
          for (const [k, list] of Object.entries(kinds)) { list.forEach((o) => (o.layers.mask = was[all.indexOf(o)])); out += `, +${k} ${once(12).toFixed(1)}` }
        }
        if (hogs) {
          const by = new Map(); stage.scene.traverse((o) => { if (!(o.isMesh || o.isPoints) || !o.visible || !o.layers.mask) return; const m = o.material, k = (o.name || o.parent?.name || o.type) + '/' + (Array.isArray(m) ? 'many' : m.customProgramCacheKey?.().slice(0, 18).replace(/\s+/g, ' ') || m.type); (by.get(k) ?? by.set(k, []).get(k)).push(o) })
          const base = once(16), rows = [], info = renderer.info.render
          const suns = []; stage.scene.traverse((o) => o.isDirectionalLight && o.castShadow && suns.push(o)); const full = `${info.calls} calls ${(info.triangles / 1e6).toFixed(2)}M`; suns.forEach((o) => (o.castShadow = false)); out += `, ${full}; no shadows ${once(16).toFixed(1)}, ${info.calls} calls ${(info.triangles / 1e6).toFixed(2)}M`; suns.forEach((o) => (o.castShadow = true))
          for (const [k, l] of by) { const was = l.map((o) => o.layers.mask), sh = l.map((o) => o.castShadow); l.forEach((o) => ((o.layers.mask = 0))); const ms = base - once(9); rows.push([ms, k, l.length + ' ' + (info.triangles / 1e6).toFixed(2) + 'M left']); l.forEach((o, i) => (o.layers.mask = was[i])) }
          out += '\n   ' + rows.sort((a, b) => b[0] - a[0]).slice(0, 10).map((r) => `${r[0].toFixed(1)} ${r[1]} x${r[2]}`).join('\n   ')
        }
        hold(); bench.step(1e-4)
        return out
      }, [at, !process.env.NOTIME, !!process.env.SPLIT, !!process.env.HOGS])
      log(`${map}-${weather}-${name}`, r)
      if (!process.env.NOSHOT) await p.screenshot({ path: `${process.env.OUT ?? 'shots'}/${map}-${weather}-${name}.jpg`, type: 'jpeg', quality: 93 })
    }
  }
