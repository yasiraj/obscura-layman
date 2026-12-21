import { chromium } from 'playwright'
import { build } from 'esbuild'
import fs from 'node:fs/promises'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
export async function run(action, entry = 'work/video/shot.ts') {
  const {
    outputFiles: [bundle],
  } = await build({
    entryPoints: [entry],
    bundle: true,
    format: 'iife',
    target: 'es2022',
    write: false,
    loader: { '.webp': 'dataurl', '.png': 'dataurl', '.jpg': 'dataurl', '.woff2': 'dataurl' },
    logLevel: 'silent',
  })
  const path = 'work/video/frame-' + process.pid + '.html'
  await fs.writeFile(
    path,
    '<!doctype html><meta charset="utf-8"><body><script>' +
      bundle.text.replaceAll('</script', '<\\/script') +
      '</script>',
  )
  const b = await chromium.launch({
    channel: process.env.CHANNEL || 'chrome',
    headless: true,
    args: ['--enable-gpu', ...(process.platform === 'darwin' ? ['--use-angle=metal'] : [])],
  })
  try {
    const p = await b.newPage({ viewport: { width: 1536, height: 864 }, offline: true })
    const errors = []
    p.on('pageerror', (e) => {
      errors.push(e.message)
      console.error(e)
    })
    p.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(msg.text())
      console.log(msg.type(), msg.text().slice(0, 1600))
    })
    await p.goto(pathToFileURL(resolve(path)).href)
    await p.waitForFunction(() => window.draw || window.failed)
    const reason = await p.evaluate(() => window.failed)
    if (reason) throw Error(reason)
    await action(async (num, time, w, h, opts) => {
      const ret = await p.evaluate((v) => window.draw(...v), [num, time, w, h, opts])
      if (errors.length) throw Error(errors[0])
      return { metrics: ret.metrics, bytes: Buffer.from(ret.image.split(',')[1], 'base64') }
    })
  } finally {
    await b.close()
    await fs.unlink(path)
  }
}
