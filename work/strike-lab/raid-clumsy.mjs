// A slower, less precise player: how dangerous are the missions? node --import tsx work/strike-lab/raid-clumsy.mjs
import { raids } from '../../src/strike/raids/campaign.ts'
import { makeSimulation } from '../../src/strike/raids/simulation.ts'
import { operator } from './raid-driver.mjs'
import { random } from '../../src/strike/util.ts'
for (const level of ['easy', 'normal', 'hard']) {
  const row = []
  for (const r of raids) {
    let win = 0, hits = 0, time = 0, why = {}
    for (let n = 0; n < 6; n++) {
      const s = makeSimulation(r, level, r.gear, () => {}), op = operator(s), rnd = random(n * 77 + 5)
      let seen = 0, wobble = 0
      for (let k = 0; k < 400 * 30 && !s.state.finished; k++) {
        const i = op(), hot = i.fire || i.tap || i.aim
        seen = hot ? seen + 1 : 0
        if (k % 9 === 0) wobble = (rnd() - .5) * .09
        // Six tenths of a second to react, a drifting aim and short bursts
        if (seen && seen < 18) i.fire = i.tap = false
        i.yaw = (i.yaw ?? 0) * (hot ? .3 : .6) + (hot ? wobble * .35 : 0); i.pitch = (i.pitch ?? 0) * .4
        if (k % 12 > 4) i.fire = false
        s.advance(i, 1 / 30)
      }
      win += s.state.win; hits += s.tally.playerHit; time += s.state.time; if (!s.state.win) why[s.state.reason || 'time'] = 1
    }
    row.push(`${r.id} ${win}/6 hit ${(hits / 6).toFixed(1)} ${(time / 6).toFixed(0)}s${Object.keys(why).length ? ' ' + Object.keys(why).join(';').slice(0, 60) : ''}`)
  }
  console.log(level + '\n  ' + row.join('\n  '))
}
