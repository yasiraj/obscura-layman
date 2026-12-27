/** Two shared materials: one for every solid part, one for labels, screens, stains and glass. */
import * as T from 'three'
import { tiles } from './sheet'

const files = {
  col: new URL('./surfaces-col.webp', import.meta.url).href,
  nor: new URL('./surfaces-nor.webp', import.meta.url).href,
  signs: new URL('./signs.webp', import.meta.url).href,
}
const S = 512
const N = tiles.length
/** Metres one tile covers when masks are laid over it; matches the sizes in kit.ts closely enough. */
const scale = [0.6, 0.45, 0.8, 0.7, 0.75, 1.1, 0.16, 0.22, 0.28, 0.4, 0.9, 0.5, 1, 0.1]

const stack = (data: Uint8Array, size: number, colour: boolean) => {
  const t = new T.DataArrayTexture(data as Uint8Array<ArrayBuffer>, size, size, N)
  t.format = T.RGBAFormat
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.magFilter = T.LinearFilter
  t.minFilter = size > 1 ? T.LinearMipmapLinearFilter : T.LinearFilter
  t.generateMipmaps = size > 1
  t.anisotropy = 4
  t.colorSpace = colour ? T.SRGBColorSpace : T.NoColorSpace
  t.needsUpdate = true
  return t
}
/** Neutral stand-ins, so the first frames already have the right tones. */
const plain = (rgb: number[], colour: boolean) =>
  stack(
    Uint8Array.from({ length: N * 4 }, (_, i) => (i % 4 === 3 ? 255 : rgb[i % 4])),
    1,
    colour,
  )
const picture = async (url: string) => {
  const img = new Image()
  img.src = url
  await img.decode()
  return img
}
const pixels = async (url: string) => {
  const img = await picture(url)
  const c = document.createElement('canvas')
  c.width = S
  c.height = S * N
  const g = c.getContext('2d', { willReadFrequently: true })!
  g.drawImage(img, 0, 0)
  const d = g.getImageData(0, 0, S, S * N).data
  c.width = c.height = 0
  return new Uint8Array(d.buffer)
}

const vertexHead = /* glsl */ `
attribute vec4 aTint; attribute vec4 aData; attribute vec2 aUv;
varying vec4 vTint; varying vec4 vData; varying vec2 vAt; varying vec3 vSpot; varying vec3 vFace;
#include <common>`
const vertexBody = /* glsl */ `#include <begin_vertex>
vTint = vec4(pow(aTint.rgb, vec3(2.2)), aTint.a); vData = aData; vAt = aUv; vSpot = position; vFace = normal;`

function solidMaterial(maps: { col: { value: T.Texture }; nor: { value: T.Texture } }) {
  const m = new T.MeshStandardMaterial({ roughness: 1, metalness: 1 })
  m.name = 'dressing'
  m.onBeforeCompile = (s) => {
    s.uniforms.uCol = maps.col
    s.uniforms.uNor = maps.nor
    s.vertexShader = s.vertexShader
      .replace('#include <common>', vertexHead)
      .replace('#include <begin_vertex>', vertexBody)
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray uCol; uniform sampler2DArray uNor;
varying vec4 vTint; varying vec4 vData; varying vec2 vAt; varying vec3 vSpot; varying vec3 vFace;
const float sizes[${N}] = float[${N}](${scale.map((v) => v.toFixed(3)).join(',')});
#include <common>`,
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
float tile = floor(vData.x * 255. + .5);
float lit = step(63.5, tile);
tile -= 64. * lit;
vec3 grain = texture(uCol, vec3(vAt, tile)).rgb * 2.;
vec3 relief = texture(uNor, vec3(vAt, tile)).rgb;
vec3 mask = texture(uNor, vec3(vAt * sizes[int(tile)] * 1.15 + vSpot.y * .013, ${N - 1}.)).rgb;
float wear = vData.w, shut = vTint.a;
float pixel = length(fwidth(vSpot));
// Rounded edges are where the surface turns quickly: that is where paint goes first.
float turn = length(fwidth(vFace)) / max(pixel, 1e-6);
float edge = smoothstep(45., 170., turn) * (1. - smoothstep(.004, .014, pixel));
float isPaint = 1. - step(.5, tile), isSteel = 1. - step(1.5, tile);
vec3 paint = vTint.rgb * grain;
float loose = mask.b * .75 + mask.r * .35;
float chip = edge * smoothstep(.72 - wear * .62, .95 - wear * .5, loose) * step(.001, wear);
chip = max(chip, mask.g * wear * .55 * (1. - smoothstep(.003, .02, pixel)));
float rust = isSteel * wear * smoothstep(.95 - wear * .5, 1.2 - wear * .5, mask.r * (.75 + edge * .6 + (1. - shut) * .5));
vec3 under = mix(paint * 1.55 + .018, mix(vec3(.30, .30, .29), vec3(.13, .06, .03), mask.r), isPaint);
paint = mix(paint, under, chip);
paint = mix(paint, vec3(.155, .062, .024) * (.45 + mask.b * 1.2), rust);
// Dust settles on top, dirt gathers in corners.
float dust = smoothstep(.6, .98, normalize(vFace).y) * smoothstep(.1, 1., mask.b) * .34 * (1. - .6 * step(6.5, tile) * step(tile, 8.5)) * (1. - lit) * mix(.35, 1., smoothstep(.2, .5, vData.y));
paint = mix(paint, vec3(.19, .17, .14), dust);
float dirt = (1. - shut) * (.35 + mask.b * .75);
paint *= mix(vec3(1.), vec3(.36, .33, .29), clamp(dirt, 0., 1.));
diffuseColor.rgb = paint * (1. - lit);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `float roughnessFactor = clamp(vData.y * relief.b * 1.7 + rust * .4 + dust * .5 + chip * .1 * isPaint, .06, 1.);`,
      )
      .replace(
        '#include <metalnessmap_fragment>',
        `float metalnessFactor = mix(vData.z, .55, chip * isPaint) * (1. - rust) * (1. - dust);`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `{
  vec3 dx = dFdx(-vViewPosition), dy = dFdy(-vViewPosition);
  vec2 ux = dFdx(vAt), uy = dFdy(vAt);
  vec3 px = cross(dy, normal), py = cross(normal, dx);
  vec3 tu = px * ux.x + py * uy.x, tv = px * ux.y + py * uy.y;
  float big = max(dot(tu, tu), dot(tv, tv));
  // Glossy coachwork is smooth; matt industrial paint keeps its texture.
  float flat_ = mix(.1, 1., max(1. - isPaint, .42 * smoothstep(.28, .5, vData.y)));
  vec2 slope = (relief.xy * 2. - 1.) * (1. - lit) * faceDirection * flat_;
  if (big > 0.) normal = normalize((tu * slope.x + tv * slope.y) * inversesqrt(big) + normal);
}`,
      )
      .replace('#include <emissivemap_fragment>', `totalEmissiveRadiance += vTint.rgb * lit * 2.6;`)
      .replace(
        '#include <aomap_fragment>',
        /* glsl */ `
reflectedLight.indirectDiffuse *= shut * shut;
reflectedLight.indirectSpecular *= shut * shut;
reflectedLight.directSpecular *= smoothstep(0., .6, shut);`,
      )
  }
  m.customProgramCacheKey = () => 'raid-dressing-solid'
  return m
}

function markMaterial(sheet: { value: T.Texture }) {
  const m = new T.MeshStandardMaterial({
    roughness: 1,
    metalness: 1,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -2,
  })
  m.name = 'dressing marks'
  m.onBeforeCompile = (s) => {
    s.uniforms.uSheet = sheet
    s.vertexShader = s.vertexShader
      .replace('#include <common>', vertexHead)
      .replace('#include <begin_vertex>', vertexBody)
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
uniform sampler2D uSheet;
varying vec4 vTint; varying vec4 vData; varying vec2 vAt; varying vec3 vSpot; varying vec3 vFace;
#include <common>`,
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
vec4 print = texture2D(uSheet, vAt);
diffuseColor = vec4(print.rgb * vTint.rgb * (1. - vData.w * .85), print.a * vTint.a);`,
      )
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor = max(vData.y, .05);`)
      .replace('#include <metalnessmap_fragment>', `float metalnessFactor = vData.z;`)
      .replace(
        '#include <emissivemap_fragment>',
        `totalEmissiveRadiance += print.rgb * vTint.rgb * vData.w * 1.5;`,
      )
  }
  m.customProgramCacheKey = () => 'raid-dressing-marks'
  return m
}

export type Looks = { solid: T.Material; marks: T.Material; ready: Promise<void>; release(): void }
let shared: (Looks & { users: number }) | null = null

/** Shared by every kit alive; the last `release` frees the pictures. */
export function takeLooks(): Looks {
  if (!shared) {
    const col = { value: plain([188, 188, 188, 255], true) as T.Texture }
    const nor = { value: plain([128, 128, 128, 255], false) as T.Texture }
    const clear = new T.DataTexture(new Uint8Array([0, 0, 0, 0]), 1, 1)
    clear.needsUpdate = true
    const signs = { value: clear as T.Texture }
    const maps = [col, nor, signs]
    const solid = solidMaterial({ col, nor }),
      marks = markMaterial(signs)
    let gone = false
    const swap = (slot: { value: T.Texture }, next: T.Texture) => {
      if (gone) return next.dispose()
      slot.value.dispose()
      slot.value = next
    }
    const load = async () => {
      if (typeof document === 'undefined') return
      await Promise.all([
        pixels(files.col).then((d) => swap(col, stack(d, S, true))),
        pixels(files.nor).then((d) => swap(nor, stack(d, S, false))),
        picture(files.signs).then((img) => {
          const t = new T.Texture(img)
          t.colorSpace = T.SRGBColorSpace
          t.flipY = false
          t.anisotropy = 8
          t.needsUpdate = true
          swap(signs, t)
        }),
      ])
    }
    const mine = (shared = {
      users: 0,
      solid,
      marks,
      ready: load().catch((e) => console.warn('Dressing pictures did not load', e)),
      release() {
        if (--mine.users) return
        gone = true
        for (const m of maps) m.value.dispose()
        solid.dispose()
        marks.dispose()
        if (shared === mine) shared = null
      },
    })
  }
  shared.users++
  return shared
}
