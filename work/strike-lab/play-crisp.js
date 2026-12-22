// Sharpness: the same moment drawn at three scene scales on a 2560x1600 canvas, before (browser stretch) and after. CRISP=shots|time|all
const what = process.env.CRISP ?? 'all'
await p.setViewportSize({ width: 2560, height: 1600 })
const views = {
  infrared: { craft: 'drone', map: 'korvane', weather: 'day' },
  starlight: { craft: 'drone', map: 'korvane', weather: 'night' },
  drone: { craft: 'drone', map: 'korvane', weather: 'day' },
  jet: { craft: 'jet', map: 'korvane', weather: 'day' },
  night: { craft: 'drone', map: 'korvane', weather: 'night' },
}
for (const [name, o] of Object.entries(views)) {
  if (process.env.VIEW && !process.env.VIEW.split(',').includes(name)) continue
  await p.evaluate((o) => {
    window.bench = null
    Object.assign(hud.settings, { mode: 'free', difficulty: 'normal', quality: 'medium' }, o)
    begin(hud.settings)
  }, o)
  await p.waitForFunction('!!window.bench', null, { timeout: 60000 })
  await p.evaluate(async (name) => {
    const { flight, tools, renderer: r } = bench,
      post = tools.post,
      gl = r.getContext(),
      px = new Uint8Array(4)
    for (let i = 0; i < 90; i++) bench.step(1 / 30)
    const { makePost } = await import('/work/strike-lab/post-before.ts')
    window.old ??= makePost(r)
    const { scene, camera, look } = flight.stage
    if (name === 'infrared') look.sensor = 'infrared'
    if (name === 'starlight') look.sensor = 'night'
    window.setup = (kind, s, q, W = 2560, H = 1600) => {
      const w = Math.round(W * s),
        h = Math.round(H * s)
      r.domElement.style.cssText = 'position:fixed;inset:0;width:100vw;height:100vh'
      if (kind === 'before') {
        r.setSize(w, h, false)
        old.resize(w, h, q)
      } else {
        r.setSize(W, H, false)
        post.resize(w, h, q, W, H)
      }
      camera.aspect = W / H
      camera.updateProjectionMatrix()
      window.shoot = (n = 1) => {
        for (let i = 0; i < n; i++)
          (r.info.reset(), (kind === 'before' ? old : post).render(scene, camera, look))
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px)
      }
      r.shadowMap.autoUpdate = false
      shoot()
    }
    // Post alone: the scene is swapped for an empty one, and several frames are timed together.
    window.clock = (empty) => {
      const real = scene.children.slice(),
        bg = scene.background
      if (empty) {
        scene.children = []
        scene.background = null
      }
      shoot()
      shoot()
      // Several frames per wait, so the wait itself hardly counts.
      const n = empty ? 8 : 1,
        t = []
      for (let k = 0; k < 9; k++) {
        const a = performance.now()
        shoot(n)
        t.push((performance.now() - a) / n)
      }
      scene.children = real
      scene.background = bg
      return +t.sort((a, b) => a - b)[4].toFixed(2)
    }
  }, name)
  if (what !== 'time') {
    await p.addStyleTag({
      content:
        'body *:not(:has(canvas.strike-view)):not(canvas.strike-view){visibility:hidden!important}canvas.strike-view{visibility:visible!important}',
    })
    for (const q of (process.env.Q ?? 'low,medium').split(','))
      for (const s of [0.6, 0.8, 1])
        for (const kind of ['before', 'after']) {
          if (kind === 'before' && process.env.NOBEFORE) continue
          await p.evaluate(([k, s, q]) => setup(k, s, q), [kind, s, q])
          const data = await p.evaluate(() => {
            shoot()
            return bench.renderer.domElement.toDataURL('image/png')
          })
          const { writeFileSync } = await import('node:fs').catch(() => ({}))
          writeFileSync(
            `${process.argv[2]}/${name}-${q}-${s * 100}-${kind}.png`,
            Buffer.from(data.split(',')[1], 'base64'),
          )
        }
  }
  if (what !== 'shots')
    for (const q of ['low', 'medium', 'high'])
      for (const s of [0.6, 0.8, 1])
        log(
          name,
          q,
          s,
          JSON.stringify(
            await p.evaluate(
              ([s, q]) => {
                const o = {}
                for (const k of ['before', 'after']) {
                  setup(k, s, q)
                  o[k] = { post: clock(true), whole: clock(false) }
                }
                return o
              },
              [s, q],
            ),
          ),
        )
}
