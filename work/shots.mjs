import { chromium, webkit, firefox } from 'playwright'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
const engine = process.env.ENGINE || 'chromium'
const b = await { chromium, webkit, firefox }[engine].launch({
  headless: true,
  executablePath: process.env.BROWSER_BIN,
  channel: process.env.CHANNEL,
})
const screens = process.argv.slice(2)
try {
  await Promise.all(
    screens.map(async (arg) => {
      const [sz, view = 'map', id = 'VES-001'] = arg.split(':')
      const [width, height] = sz.split('x').map(Number)
      const p = await b.newPage({
        viewport: { width, height },
        deviceScaleFactor: 1,
        hasTouch: width < 900,
        offline: true,
      })
      p.on('pageerror', (err) => console.log('error', sz, err))
      p.on('console', (msg) => {
        if (msg.type() === 'error') console.log(msg.text().slice(0, 300))
      })
      await p.goto(pathToFileURL(resolve('dist/index.html')).href + '#' + view + '/' + id)
      await p.evaluate(() => document.fonts.ready)
      if (view === 'imagery')
        await p.waitForFunction(
          () => document.querySelector('.im-stage') && !document.querySelector('.im-spinner'),
          {},
          { timeout: 30000 },
        )
      if (view === 'range')
        await p.waitForFunction(
          () => document.querySelector('.rg-display[data-renderer]:not([data-renderer="loading"])'),
          {},
          { timeout: 30000 },
        )
      await p.waitForTimeout(520)
      const file = 'output/playwright/' + engine + '-' + sz + '-' + view + '.png'
      await p.screenshot({ path: file })
      console.log(
        file,
        await p.evaluate(() => [
          document.body.innerText.length,
          ...[...document.querySelectorAll('.tree-scroll,.inspector-content')].map((e) => [
            e.clientHeight,
            e.scrollHeight,
          ]),
        ]),
      )
      await p.close()
    }),
  )
} finally {
  await b.close()
}
