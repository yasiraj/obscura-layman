/** Downloads. The offline page carries its files as data URLs, and fetch() is blocked there, so those are decoded by hand. */
export async function bytes(url: string): Promise<ArrayBuffer> {
  if (url.startsWith('data:')) {
    const raw = atob(url.slice(url.indexOf(',') + 1))
    const out = new Uint8Array(raw.length)
    for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i)
    return out.buffer
  }
  return again(async () => {
    const r = await fetch(url)
    if (!r.ok) throw new Error(`${r.status} for ${url}`)
    return r.arrayBuffer()
  })
}

/** Busy networks drop a file now and then, so each one gets three tries. */
export async function again<X>(get: () => Promise<X>): Promise<X> {
  for (let wait = 600; ; wait *= 3) {
    try {
      return await get()
    } catch (e) {
      if (wait > 2000) throw new Offline(String(e))
      await new Promise((r) => setTimeout(r, wait))
    }
  }
}
export class Offline extends Error {}

/** Fetch files quietly into the browser cache, two at a time, so a later start is quick. */
export async function warm(urls: string[], on: () => boolean) {
  const queue = urls.filter((u) => !u.startsWith('data:'))
  const one = async () => {
    for (let u = queue.shift(); u && on(); u = queue.shift())
      await fetch(u, { priority: 'low' })
        .then((r) => r.arrayBuffer())
        .catch(() => null)
  }
  await Promise.all([one(), one()])
}
