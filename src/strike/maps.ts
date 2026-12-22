/** Battlefields the jet can fly over. */
import type { Context, Site } from './contract'
import { makeSite } from './site'
import { makeStrait } from './strait'
import type { Story } from './stories'
import { makeValley } from './valley'

export const maps: Record<Story['jet']['map'], (ctx: Context) => Site> = {
  korvane: makeSite,
  strait: makeStrait,
  valley: makeValley,
}
export const places: Record<Story['jet']['map'], string> = {
  korvane: 'Korvane',
  strait: 'Sable Strait',
  valley: 'Tarn Valley',
}
