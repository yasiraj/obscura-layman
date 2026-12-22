// node work/strike-lab/city-drive.mjs: play.mjs, but with BEFORE=<dir> city.ts, city/ and crowd.ts come from that copy.
// node work/strike-lab/play.mjs <out dir> <drone|jet> [script.js]   Steps the real game and takes pictures.
import { chromium } from 'playwright'
import { resolve } from 'node:path'
const old = process.env.BEFORE && resolve(process.env.BEFORE)
const swap = { name: 'swap', enforce: 'pre', load(id) { const m = /src\/strike\/((?:city\/)?\w+\.ts)$/.exec(id); if (old && m && /^(city|crowd)/.test(m[1])) return readFileSync(`${old}/${m[1]}`, 'utf8') } }
import { createServer } from 'vite'
import { mkdirSync, rmSync, writeFileSync, readFileSync, statSync } from 'node:fs'
const [out, craft = 'drone', file = `work/strike-lab/play-${craft}.js`, built] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
const lock = 'work/strike-lab/.gpu-lock'
const alive = () => { try { process.kill(+readFileSync(lock + '/pid', 'utf8'), 0); return true } catch { try { return Date.now() - statSync(lock).mtimeMs < 4000 } catch { return true } } }
for (let n = 0; ; n++) {
  try { mkdirSync(lock); writeFileSync(lock + '/pid', String(process.pid)); break } catch {}
  await new Promise((r) => setTimeout(r, 120))
  if (n > 8 && !alive()) rmSync(lock, { recursive: true, force: true })
  if (n > 5000) throw new Error('GPU queue is busy; try again')
}
process.on('exit', () => rmSync(lock, { recursive: true, force: true }))
const server = built ? null : await createServer({ configFile: false, plugins: [swap], root: process.cwd(), assetsInclude: ['**/*.bin', '**/*.hdr'], server: { port: 0, hmr: false, host: '127.0.0.1' }, logLevel: 'error' })
await server?.listen()
const b = await chromium.launch({ headless: true, channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required', '--mute-audio'] })
try {
  const p = await b.newPage({ viewport: { width: 1600, height: 900 }, bypassCSP: true })
  const seen = new Map()
  p.on('console', (m) => { if (!['error', 'warning'].includes(m.type())) return; const t = m.text().slice(0, 700); seen.set(t, (seen.get(t) ?? 0) + 1); if (seen.get(t) === 1) console.log(m.type(), t) })
  const broken = new Promise((_, no) => p.on('pageerror', (e) => no(new Error('page error: ' + e.message + '\n' + e.stack?.slice(0, 900)))))
  broken.catch(() => {})
  const t0 = Date.now()
  await p.goto(built ? (/^http/.test(built) ? built : `file://${process.cwd()}/${built}`) + "?lab" : `http://127.0.0.1:${server.httpServer.address().port}/strike.html?lab`)
  await Promise.race([p.waitForFunction('window.ready', null, { timeout: 30000 }), broken])
  const snap = async (n) => { await p.screenshot({ path: `${out}/${n}.jpg`, type: 'jpeg', quality: 88 }) }
  const run = new Function('p', 'snap', 'log', 'craft', 'process', `return (async()=>{${readFileSync(file, 'utf8')}})()`)
  await Promise.race([run(p, snap, (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1) + 's', ...a), craft, process), broken])
} finally { await b.close(); await server?.close() }
