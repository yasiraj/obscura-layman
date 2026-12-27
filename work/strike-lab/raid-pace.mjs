// Real-clock frame times and picture scale from the first second of a raid. node work/strike-lab/raid-pace.mjs [raid] [quality] [seconds]
import { chromium } from 'playwright'
const [raid = 'dock', q = 'medium', secs = '20', extra = ''] = process.argv.slice(2)
const b = await chromium.launch({ headless: true, channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--mute-audio'] })
const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
p.on('pageerror', (e) => console.log('PAGE ERROR', e.message))
await p.goto(`file://${process.cwd()}/dist/strike.html?lab`)
await p.waitForFunction('window.begin')
await p.evaluate(([raid, q]) => { Object.assign(hud.settings, { mode: 'ground', raid, quality: q, difficulty: 'easy' }); delete hud.settings.gear; begin(hud.settings) }, [raid, q])
await p.waitForFunction('window.over()==="play"', null, { timeout: 120000 })
if (extra) await p.evaluate(extra)
console.log(raid, q, extra)
console.log(await p.evaluate((secs) => new Promise((done) => {
  const rows = []; let n = 0, from = performance.now(), begin_ = from, draws = 0
  const f = (t) => { n++; draws = Math.max(draws, bench.renderer.info.render.calls); if (t - from > 1000) { rows.push(`${((t - begin_) / 1000).toFixed(0)}s ${(n * 1000 / (t - from)).toFixed(0)}fps scale ${bench.tools.scale?.toFixed(2)} ${bench.tools.post.quality}`); n = 0; from = t } if (t - begin_ < secs * 1000) requestAnimationFrame(f); else done(rows.join('\n')) }
  requestAnimationFrame(f)
}), +secs))
await b.close()
