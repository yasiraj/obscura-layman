// The look-out view from the back seat, in a few directions.
const story = process.env.STORY ?? 'harbour'
await p.evaluate((story) => { Object.assign(hud.settings, { mode: 'mission', story, difficulty: 'normal' }); load('jet', structuredClone(hud.settings), null) }, story)
await p.waitForFunction('!!window.bench', null, { timeout: 90000 })
await p.addScriptTag({ path: 'work/strike-lab/play-lib.js' })
for (const [name, yaw, pitch] of [['ahead', 0, -0.04], ['left', -1.2, -0.25], ['down', 0.5, -0.6], ['back', 3.0, 0.05]]) {
  await p.evaluate(([yaw, pitch]) => { const s = play.d.station; play.d.set({ view: 'seat' }); play.go(1.2, () => void s.sight.look(yaw, pitch)) }, [yaw, pitch])
  await snap(`${story}-seat-${name}`)
}
