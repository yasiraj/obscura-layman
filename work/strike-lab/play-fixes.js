await p.evaluate(() => { hud.settings.mode = 'mission'; begin(hud.settings) })
await p.waitForFunction('!!window.bench', null, { timeout: 60000 }); await p.addScriptTag({ path: 'work/strike-lab/play-lib.js' })
log('safe', await p.evaluate(() => { const { d, go, tap, m } = play; d.set({ at: d.shop.position, zoom: 7, weapon: 2 }); go(4); tap('Space'); go(6); return JSON.stringify({ stage: m.state.stage, shots: m.state.shots, hp: d.shop.hp, toast: document.querySelector('.toasts').innerText }) }))
await p.evaluate(() => { window.bench = null; load('jet', hud.settings, null) })
await p.waitForFunction('!!window.bench', null, { timeout: 60000 }); await p.addScriptTag({ path: 'work/strike-lab/play-lib.js' })
log('cut', await p.evaluate(() => {
  const { d, m, go } = play, out = []
  d.jet.position.set(0, 420, 2300); d.jet.attitude.identity(); d.jet.velocity.set(0, 0, -270); d.set({ target: 'dome', weapon: 2 })
  let low = 1e9, bombs = 0, seen = false
  play.hold('KeyD', false)
  go(30, () => { const i = d.info(); if (!seen) { d.aim.yaw = Math.atan2(-d.jet.position.x, d.jet.position.z); d.aim.pitch = -0.12; play.tap('Space'); }
    if (i.cut && !seen) { seen = true; bombs = d.ammo.bomb; play.hold('KeyD', true); play.hold('ArrowUp', true) }
    if (seen && i.cut) low = Math.min(low, d.jet.position.y)
    if (seen && !i.cut) return true })
  play.hold('KeyD', false); play.hold('ArrowUp', false)
  return JSON.stringify({ seen, low: low.toFixed(0), dead: d.info().dead, bombs, after: d.ammo.bomb, stage: m.state.stage, down: [...m.down] })
}))
