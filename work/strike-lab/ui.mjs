// Pictures of the workspace and the game's menus, side by side: node work/strike-lab/ui.mjs <out dir>
import { chromium } from 'playwright'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
const out = process.argv[2]
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu'] }).catch(() => chromium.launch())
const p = await b.newPage({ viewport: { width: 1440, height: 900 } })
p.on('pageerror', (e) => console.log('error', e.message))
await p.goto(pathToFileURL(resolve('dist/index.html')).href)
await p.waitForTimeout(3500)
await p.screenshot({ path: `${out}/ui-app.png` })
await p.goto(pathToFileURL(resolve('dist/strike.html')).href)
await p.waitForTimeout(1500)
await p.screenshot({ path: `${out}/ui-title.png` })
await b.close()
