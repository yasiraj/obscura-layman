// Records the real mix while the test operator plays in real time.
await p.setViewportSize({ width: 960, height: 540 })
await p.addScriptTag({ type: 'module', content: `import {operator} from '/work/strike-lab/raid-driver.mjs';window.operator=operator` })
await p.waitForFunction('window.operator')
await p.evaluate(() => {
  const plug = AudioNode.prototype.connect; window.said = []
  AudioNode.prototype.connect = function (to, ...a) {
    if (to instanceof AudioDestinationNode && !window.rec) { const out = this.context.createMediaStreamDestination(); plug.call(this, out); window.rec = new MediaRecorder(out.stream, { audioBitsPerSecond: 256000 }); window.bits = []; rec.ondataavailable = (e) => bits.push(e.data); rec.start() }
    return plug.call(this, to, ...a)
  }
})
const id = process.env.RAID ?? 'refuge'
await p.evaluate((id) => { Object.assign(hud.settings, { mode: 'ground', raid: id, quality: 'low', difficulty: 'normal' }); delete hud.settings.gear; window.bench = null; begin(hud.settings) }, id)
await p.waitForFunction('window.bench&&over()==="play"', null, { timeout: 120000 })
log(await p.evaluate((sec) => new Promise((done) => {
  const f = bench.flight, g = f.debug.game, think = operator(g), cap = bench.hud.caption.bind(bench.hud), t0 = performance.now(); f.drive = () => think()
  const s = bench.tools.sound, near = s.near, say = s.say, ground = s.ground, count = {}
  s.near = (l, w) => { said.push([((performance.now() - t0) / 1000).toFixed(1), l.who, l.text, w.volume.toFixed(2)]); return near.call(s, l, w) }
  s.say = (l, d) => { said.push([((performance.now() - t0) / 1000).toFixed(1), l.who, l.text]); return say.call(s, l, d) }
  s.ground = (c, w) => { count[c] = (count[c] ?? 0) + 1; return ground.call(s, c, w) }
  let a = t0
  const tick = (t) => { const dt = Math.min(.05, Math.max(.001, (t - a) / 1000)); a = t; bench.step(dt); t - t0 < sec * 1000 && over() === 'play' ? requestAnimationFrame(tick) : done(JSON.stringify(count) + '\n' + said.map((x) => x.join(' | ')).join('\n')) }
  requestAnimationFrame(tick)
}), +(process.env.SEC ?? 45)))
const b64 = await p.evaluate(() => new Promise((r) => { rec.onstop = () => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.readAsDataURL(new Blob(bits)) }; rec.stop() }))
await p.evaluate(() => 0); globalThis.__audio = b64
const { writeFileSync } = await import('node:fs').catch(() => ({})); writeFileSync?.('work/qa/raids/mix-' + id + '.webm', Buffer.from(b64, 'base64'))
