import { makeDrone } from '../../src/imagery/aircraft'
import { createEngine } from '../../src/imagery/engine'
import { byId } from '../../src/data'
import { defaults } from '../../src/imagery/simulation'
import { initialTime } from '../../src/geo'
import { sequence } from '../../src/imagery/sequence'
import { drawHud } from '../../src/imagery/hud'
import fontURL from '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2'
const c = document.createElement('canvas'),
  composite = document.createElement('canvas')
const out = composite.getContext('2d', { alpha: false })!
document.body.append(c)
async function start() {
  document.fonts.add(await new FontFace('IBM Plex Mono', 'url(' + fontURL + ')').load())
  const renderer = await createEngine(c, makeDrone, true)
  Object.assign(window, {
    draw: (num: number, seconds: number, width: number, height: number, options: any) => {
      if (options.program) options = { ...options, ...sequence(options.mode, seconds) }
      const entity = byId.get('VES-' + String(num).padStart(3, '0'))!
      const value = renderer.render(entity, seconds + initialTime, { ...defaults, ...options }, width, height)
      if (composite.width !== width || composite.height !== height) {
        composite.width = width
        composite.height = height
      }
      out.drawImage(c, 0, 0)
      drawHud(out, entity, value, { ...defaults, ...options }, options.hud !== false)
      return { image: composite.toDataURL('image/jpeg', options.quality ?? 0.975), metrics: value }
    },
  })
}
start().catch((e) => {
  console.error(e)
  ;(window as any).failed = e.message
})
