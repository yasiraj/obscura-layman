// node work/strike-lab/shoot.mjs <page> <out dir> <mode...>
import { chromium } from 'playwright'
import { createServer } from 'vite'
import { mkdirSync, rmSync, writeFileSync, readFileSync, statSync } from 'node:fs'
const [page, out, ...modes] = process.argv.slice(2)
mkdirSync(out, { recursive: true })
// One GPU browser at a time on this 8 GB Mac. A lock whose owner has exited is taken over.
const lock = 'work/strike-lab/.gpu-lock'
const alive = () => { try { process.kill(+readFileSync(lock + '/pid', 'utf8'), 0); return true } catch { try { return Date.now() - statSync(lock).mtimeMs < 4000 } catch { return true } } }
for (let n = 0; ; n++) {
  try { mkdirSync(lock); writeFileSync(lock + '/pid', String(process.pid)); break } catch {}
  await new Promise((r) => setTimeout(r, 500))
  if (n > 2 && !alive()) rmSync(lock, { recursive: true, force: true })
  if (n > 180) throw new Error('GPU queue is busy; try again')
}
process.on('exit', () => rmSync(lock, { recursive: true, force: true }))
const server = await createServer({ configFile: false, root: process.cwd(), assetsInclude: ['**/*.bin', '**/*.hdr'], server: { port: 0, hmr: false, host: '127.0.0.1' }, logLevel: 'error' })
await server.listen()
const b = await chromium.launch({ headless: true, channel: 'chromium', args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
try {
  const p = await b.newPage({ viewport: { width: 1600, height: 900 } })
  p.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(m.type(), m.text().slice(0, 900)))
  const broken = new Promise((_, no) => p.on('pageerror', (e) => no(new Error('page error: ' + e.message))))
  broken.catch(() => {})
  await p.goto(`http://127.0.0.1:${server.httpServer.address().port}/work/strike-lab/${page}.html`)
  await Promise.race([p.waitForFunction('window.ready', null, { timeout: 30000 }), broken])
  for (const m of modes) { console.log(m, JSON.stringify(await p.evaluate((x) => window.shot(x), m))); await p.screenshot({ path: `${out}/${page}-${m}.jpg`, type: 'jpeg', quality: 88 }) }
} finally { await b.close(); await server.close() }
