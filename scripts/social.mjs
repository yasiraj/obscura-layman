// Render the link preview image from the vector lockup. Run: node --import tsx scripts/social.mjs
import { chromium } from 'playwright'
import { emblem, obscura, layman } from '../src/branding/paths.ts'

const browser = await chromium.launch()
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } })
await page.setContent(
  `<body style="margin:0;background:#f1f1ed;display:grid;place-items:center;height:100vh">
  <svg width="780" viewBox="318 265 707 239" fill-rule="evenodd"><path d="${emblem}"/><path d="${obscura}"/><path d="${layman}"/></svg>`,
)
await page.screenshot({ path: 'src/branding/social.png' })
await browser.close()
