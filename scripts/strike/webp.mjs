// node scripts/strike/webp.mjs <out dir> <quality 0-1> <max size> <images...>  Re-encode images as WebP with Chromium.
import { chromium } from 'playwright'
import { readFileSync, writeFileSync } from 'node:fs'
import { basename, extname } from 'node:path'
const [out, quality, max, ...files] = process.argv.slice(2)
const b = await chromium.launch({ headless: true })
try {
  const p = await b.newPage()
  let total = 0
  for (const f of files) {
    const type = extname(f) === '.png' ? 'png' : 'jpeg'
    const url = `data:image/${type};base64,${readFileSync(f).toString('base64')}`
    const data = await p.evaluate(
      async ([u, q, m]) => {
        const i = new Image()
        i.src = u
        await i.decode()
        const k = Math.min(1, m / Math.max(i.width, i.height))
        const c = document.createElement('canvas')
        c.width = Math.round(i.width * k)
        c.height = Math.round(i.height * k)
        const x = c.getContext('2d')
        x.imageSmoothingQuality = 'high'
        x.drawImage(i, 0, 0, c.width, c.height)
        return c.toDataURL('image/webp', q)
      },
      [url, +quality, +max],
    )
    if (!data.startsWith('data:image/webp')) throw new Error('WebP encoding failed for ' + f)
    const bytes = Buffer.from(data.split(',')[1], 'base64')
    total += bytes.length
    writeFileSync(`${out}/${basename(f, extname(f))}.webp`, bytes)
  }
  console.log(files.length, 'images', (total / 1e6).toFixed(2), 'MB')
} finally {
  await b.close()
}
