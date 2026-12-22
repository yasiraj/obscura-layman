import * as T from 'three'
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js'
import pack from './assets/people.json'
import peopleURL from './assets/people.bin?url'
import spectrumURL from '../assets/spectrum.png'
import { again, bytes } from './bytes'
import { makeCrowd, type Pack } from './crowd'

const glob = (m: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(m).map(([k, v]) => [
      k
        .split('/')
        .pop()!
        .replace(/\.\w+$/, ''),
      v as string,
    ]),
  )
const people = glob(
  import.meta.glob('./assets/people/*.webp', { eager: true, query: '?url', import: 'default' }),
)
const mats = glob(import.meta.glob('./assets/mats/*.webp', { eager: true, query: '?url', import: 'default' }))
const skies = glob(import.meta.glob('./assets/sky/*.webp', { eager: true, query: '?url', import: 'default' }))
const lights = glob(import.meta.glob('./assets/sky/*.hdr', { eager: true, query: '?url', import: 'default' }))

/** Everything a flight needs, in the order it is needed. */
export const files = [
  peopleURL,
  spectrumURL,
  ...Object.values(mats),
  ...Object.values(people),
  ...Object.values(skies),
  ...Object.values(lights),
]

export async function loadAssets(progress: (done: number) => void) {
  const loader = new T.TextureLoader()
  const picture = (url: string) => again(() => loader.loadAsync(url))
  const names = Object.keys(mats)
  let done = 0
  const total = names.length + pack.people.length + 2
  const step = <X>(p: Promise<X>) => p.then((x) => (progress(++done / total), x))
  const [textures, atlases, body, spectrum] = await Promise.all([
    Promise.all(
      names.map((n) =>
        step(
          picture(mats[n]).then((t) => {
            t.wrapS = t.wrapT = T.RepeatWrapping
            t.anisotropy = 8
            if (n.endsWith('_col')) t.colorSpace = T.SRGBColorSpace
            return t
          }),
        ),
      ),
    ),
    Promise.all(pack.people.map((p) => step(picture(people[p.name])))),
    step(bytes(peopleURL)),
    step(picture(spectrumURL)),
  ])
  spectrum.wrapS = spectrum.wrapT = T.RepeatWrapping
  spectrum.anisotropy = 8
  const material = Object.fromEntries(names.map((n, i) => [n, textures[i]])) as Record<string, T.Texture>
  return {
    material,
    spectrum,
    crowd: (capacity?: number) => makeCrowd(pack as unknown as Pack, body, atlases, capacity),
    async sky(name: string) {
      const [view, data] = await Promise.all([picture(skies[name]), bytes(lights[name])])
      view.colorSpace = T.SRGBColorSpace
      // The picture holds only the half above the horizon.
      view.wrapS = T.RepeatWrapping
      view.generateMipmaps = false
      view.minFilter = T.LinearFilter
      const h = new HDRLoader().parse(data) as {
        data: Uint16Array
        width: number
        height: number
        type: T.TextureDataType
      }
      const light = new T.DataTexture(h.data, h.width, h.height, T.RGBAFormat, h.type)
      light.mapping = T.EquirectangularReflectionMapping
      light.minFilter = light.magFilter = T.LinearFilter
      light.flipY = true
      light.needsUpdate = true
      return { view, light }
    },
  }
}
export type Assets = Awaited<ReturnType<typeof loadAssets>>
