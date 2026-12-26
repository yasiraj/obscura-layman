/** Only rendered game pixels go into the roll. No user media, network or platform photo library. */
import type { CityId } from '../metro/atlas'
import type { Weather } from '../weather'
import type { Sensor } from '../post'

export interface Frame {
  id: number
  city: CityId
  name: string
  landmark: boolean
  weather: Weather
  sensor: Sensor
  width: number
  height: number
  x: number
  y: number
  z: number
  yaw: number
  pitch: number
  radius: number
  lens: number
}
export type Photograph = Frame & { jpg: ArrayBuffer; thumb: ArrayBuffer }
export const rollSize = 36
const memory = new Map<number, Photograph>()
let opening: Promise<IDBDatabase> | undefined
const db = () => {
  if (!opening)
    opening = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('obscura-layman:flight-photos', 1)
      request.onupgradeneeded = () => request.result.createObjectStore('frames', { keyPath: 'id' })
      request.onsuccess = () => {
        const handle = request.result
        handle.onversionchange = () => {
          handle.close()
          opening = undefined
        }
        resolve(handle)
      }
      request.onerror = () => reject(request.error)
      request.onblocked = () => reject(Error('Album is in use'))
    })
  return opening
}
// Resolve on commit so a quota failure cannot be reported as a successful save.
async function transact<T>(
  mode: IDBTransactionMode,
  body: (store: IDBObjectStore, done: (value: T) => void) => void,
): Promise<T> {
  const handle = await db()
  return new Promise<T>((resolve, reject) => {
    let result: T
    const tx = handle.transaction('frames', mode)
    tx.oncomplete = () => resolve(result)
    tx.onabort = tx.onerror = () => reject(tx.error)
    body(tx.objectStore('frames'), (v) => {
      result = v
    })
  })
}
export async function roll() {
  const kept = await transact<Photograph[]>('readonly', (store, done) => {
    const request = store.getAll(undefined, rollSize)
    request.onsuccess = () => done(request.result)
  }).catch(() => [])
  return [...kept, ...memory.values()].sort((a, b) => b.id - a.id)
}
export async function countFrames() {
  return (
    memory.size +
    (await transact<number>('readonly', (store, done) => {
      const request = store.count()
      request.onsuccess = () => done(request.result)
    }).catch(() => 0))
  )
}
export async function keepFrame(photo: Photograph) {
  try {
    return await transact<'saved' | 'full'>('readwrite', (store, done) => {
      const request = store.count()
      request.onsuccess = () => {
        if (request.result + memory.size >= rollSize) return done('full')
        store.add(photo)
        done('saved')
      }
    })
  } catch {
    // WKWebView or a private window can disallow storage. The shot is still available for export.
    if ((await countFrames()) >= rollSize) return 'full' as const
    memory.set(photo.id, photo)
    return 'session' as const
  }
}
export const temporary = (id: number) => memory.has(id)
export async function discard(id: number) {
  if (memory.delete(id)) return
  await transact<void>('readwrite', (store, done) => {
    store.delete(id)
    done()
  })
}
function jpeg(canvas: HTMLCanvasElement, quality: number) {
  return new Promise<ArrayBuffer>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob.arrayBuffer()) : reject(Error('Empty image'))),
      'image/jpeg',
      quality,
    )
  })
}
export async function capture(canvas: HTMLCanvasElement, frame: Omit<Frame, 'id' | 'width' | 'height'>) {
  // Both reads must start in the frame that drew the canvas. WebGL discards it after presenting.
  const { width, height } = canvas
  const small = document.createElement('canvas')
  small.width = 200
  small.height = Math.max(1, Math.round((small.width * height) / width))
  const c = small.getContext('2d')!
  c.imageSmoothingQuality = 'high'
  c.drawImage(canvas, 0, 0, small.width, small.height)
  const id = Date.now()
  const [jpg, thumb] = await Promise.all([jpeg(canvas, 0.95), jpeg(small, 0.78)])
  return keepFrame({ ...frame, id, width, height, jpg, thumb })
}
export const dataUrl = (bytes: ArrayBuffer) => URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' }))
export async function exportFrame(photo: Photograph) {
  const name =
    'Strike-' + photo.city + '-' + new Date(photo.id).toISOString().slice(0, 19).replace(/[T:]/g, '-') + '.jpg'
  type Bridge = { postMessage(data: Record<string, string>): Promise<boolean> }
  const bridge = (window as Window & { webkit?: { messageHandlers?: { breakwater?: Bridge } } }).webkit
    ?.messageHandlers?.breakwater
  if (bridge) {
    const reader = new FileReader()
    const base64 = await new Promise<string>((resolve, reject) => {
      reader.onload = () => resolve((reader.result as string).split(',')[1])
      reader.onerror = reject
      reader.readAsDataURL(new Blob([photo.jpg], { type: 'image/jpeg' }))
    })
    return bridge.postMessage({ action: 'strikePhoto', name, jpeg: base64 })
  }
  const link = document.createElement('a')
  link.href = dataUrl(photo.jpg)
  link.download = name
  document.body.append(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(link.href), 30000)
  return true
}
