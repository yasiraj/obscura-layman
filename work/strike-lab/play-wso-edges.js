// Idle officer, clean disposal, and free flight staying hand flown.
const start = async (o) => {
  await p.evaluate((o) => { Object.assign(hud.settings, { mode: 'mission', story: 'harbour', difficulty: 'normal' }, o); load('jet', structuredClone(hud.settings), null) }, o)
  await p.waitForFunction('window.bench && over() === "play"', null, { timeout: 90000 })
  await p.addScriptTag({ path: 'work/strike-lab/play-lib.js' })
}
const overlays = () => p.evaluate(() => [document.querySelectorAll('.wso').length, !!document.querySelector('.wso-on')].join(' '))
for (const story of ['harbour', 'lantern', 'shadow']) {
  await start({ story })
  log('idle', story, await p.evaluate(() => {
    let low = 1e9
    const { jet, site } = play.d
    play.go(420, () => { low = Math.min(low, jet.position.y - Math.max(0, site.height(jet.position.x, jet.position.z))) })
    return `${play.m.state.stage} ${play.m.state.reason} t=${play.m.state.time.toFixed(0)} lowest=${low.toFixed(0)} overlays=${document.querySelectorAll('.wso').length}`
  }))
}
log('after reloads', await overlays())
await start({ mode: 'free', craft: 'jet', map: 'korvane' })
log('free', await overlays(), await p.evaluate(() => {
  const { jet } = play.d
  const h = () => Math.atan2(jet.velocity.x, -jet.velocity.z)
  const a = h()
  play.hold('KeyD', true); play.go(1.2); play.hold('KeyD', false)
  return `station=${!!play.d.station} turned=${(h() - a).toFixed(2)} rad`
}))
await snap('free')
// Keys a player would press: look out, sensor, zoom, then the idle view in each.
await start({ story: 'lantern' })
await p.evaluate(() => { const { d, go, tap } = play; go(8); tap('KeyR'); go(1); tap('KeyZ'); go(0.5); tap('KeyV'); go(1) })
log('ir', await p.evaluate(() => JSON.stringify(play.d.info())))
await snap('ir')
await p.evaluate(() => { play.tap('KeyV'); play.go(1) })
await snap('night')
await p.evaluate(() => { play.tap('KeyC'); play.go(1) })
await snap('seat-night')
for (const [w, h] of [[1024, 640], [2200, 1100]]) {
  await p.setViewportSize({ width: w, height: h })
  await p.evaluate(() => { play.tap('KeyC'); play.go(0.3); dispatchEvent(new Event('resize')); play.go(0.6) })
  await snap(`size-${w}`)
}
log('pause')
await p.evaluate(() => dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyP' })))
await snap('paused')
