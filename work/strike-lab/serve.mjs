// Serve the packaged site the way the host does: same headers, optional slow network (KBPS=1500).
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
const root = process.env.SITE ?? 'output/operation-breakwater'
const rules = JSON.parse(await readFile(join(root, 'vercel.json'), 'utf8')).headers
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png', '.m4a': 'audio/mp4', '.mp4': 'video/mp4' }
const kbps = +(process.env.KBPS ?? 0)
let free = 0
export const server = createServer(async (q, r) => {
  const path = normalize(decodeURIComponent(new URL(q.url, 'http://x').pathname))
  for (const rule of rules) if (new RegExp('^' + rule.source + '$').test(path)) for (const h of rule.headers) r.setHeader(h.key, h.value)
  try {
    const data = await readFile(join(root, path === '/' ? 'index.html' : path))
    r.setHeader('Content-Type', types[extname(path)] ?? 'application/octet-stream')
    if (kbps) {
      free = Math.max(free, Date.now()) + (data.length * 8) / kbps
      await new Promise((k) => setTimeout(k, free - Date.now()))
    }
    r.end(data)
  } catch {
    r.statusCode = 404
    r.end('missing')
  }
}).listen(+(process.env.PORT ?? 4555), '127.0.0.1')
