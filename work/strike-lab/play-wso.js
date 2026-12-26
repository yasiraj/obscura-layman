// STORY=harbour|handover|lantern|shadow [LEVEL=normal] [LAZY=1: never counter missiles] node work/strike-lab/play.mjs <out> jet work/strike-lab/play-wso.js
// A test weapons officer. It presses only the back seat's keys and never flies the jet.
const story = process.env.STORY ?? 'harbour'
const level = process.env.LEVEL ?? 'normal'
await p.evaluate(
  ([story, level]) => {
    const whole = story === 'handover'
    Object.assign(hud.settings, { mode: 'mission', story: whole ? 'harbour' : story, difficulty: level })
    // The handover needs the game's own start, which remembers the settings the jet half is loaded with.
    if (whole) begin(structuredClone(hud.settings))
    else load('jet', structuredClone(hud.settings), null)
  },
  [story, level],
)
await p.waitForFunction('!!window.bench', null, { timeout: 90000 })
if (story === 'handover') {
  // Finish the drone's half at its last step, and let the game hand over to the jet itself.
  await p.evaluate(() => {
    const m = bench.tools.mission
    Object.assign(m.state, { stage: 'assess', hold: 4, time: 300, since: 5 })
    for (let i = 0; i < 10 && over() === 'play'; i++) bench.step(1 / 30)
  })
  await p.waitForFunction('window.bench && bench.craft === "jet" && over() === "play"', null, { timeout: 90000 })
}
log('loaded', story, level)
await p.addScriptTag({ path: 'work/strike-lab/play-lib.js' })
await p.evaluate(([lazy, careful]) => {
  const { d, tap, m } = play
  play.careful = careful
  const targets = d.stage.targets
  let clock = 0,
    flare = 0,
    fired = 0
  const stats = (play.stats = { low: 1e9, hull: 1, flares: 0, bombs: 0, missiles: 0, pushed: new Set() })
  /** Press R until the sight holds the thing wanted */
  const hold_ = (id) => {
    for (let i = 0; i < 24 && d.info().tracked !== id; i++) {
      tap('KeyR')
      bench.step(1 / 60)
    }
    return d.info().tracked === id
  }
  play.officer = () => {
    clock++
    const i = d.info(),
      jet = d.jet
    const ground = Math.max(0, d.site.height(jet.position.x, jet.position.z))
    stats.low = Math.min(stats.low, jet.position.y - ground)
    if (m.state.hull < stats.hull - 0.001) {
      const guns = targets
        .filter((t) => t.id.startsWith('gun-') && t.hp > 0)
        .map((t) => Math.round(t.position.distanceTo(jet.position)))
      ;(stats.hurts ??= []).push(
        `${m.state.stage.slice(0, 4)}@${m.state.time.toFixed(0)} -${(stats.hull - m.state.hull).toFixed(2)} gun${Math.min(...guns)} jam${i.jamming ? 1 : 0}`,
      )
    }
    stats.hull = Math.min(stats.hull, m.state.hull)
    flare -= 1
    const near = d.stage.combat.shots.some(
      (s) => s.from === 'rival' && s.weapon === 'missile' && !s.blind && s.position.distanceTo(jet.position) < 2000,
    )
    if (near && flare <= 0 && !lazy) (tap('KeyF'), (flare = 40), stats.flares++)
    // Jam when painted by radar or inside gun range; rest the jammer otherwise.
    const flak = targets.some(
      (t) => /^(gun|corvette)-/.test(t.id) && t.hp > 0 && t.position.distanceTo(jet.position) < 2300,
    )
    const threatened = flak || m.state.detection > 0.55
    if (!lazy && clock % 20 === 0 && threatened !== i.jamming && (!threatened || i.jam > 0.35)) tap('KeyJ')
    if (clock % 6) return
    const bandit = d.foes
      .filter((f) => f.unit.target.hp > 0)
      .sort((a, b) => a.air.position.distanceTo(jet.position) - b.air.position.distanceTo(jet.position))[0]
    if (bandit) {
      if (i.weapon !== 1) tap('Digit2')
      if (!hold_(bandit.unit.target.id)) return
      if (i.lock >= 1 && clock % 48 === 0) (tap('Space'), stats.missiles++)
      return
    }
    const suspect = d.suspects
      .filter((x) => !x.known && x.unit.target.hp > 0)
      .sort(
        (a, b) =>
          a.unit.target.position.distanceTo(jet.position) - b.unit.target.position.distanceTo(jet.position),
      )[0]
    if (suspect && !m.state.revealed) {
      if (i.zoom !== 1) tap('KeyZ')
      hold_(suspect.unit.target.id)
      return
    }
    // A careful officer blinds the radars from range on the way in.
    const radar = targets.find(
      (t) => t.id.startsWith('radar') && t.hp > 0 && t.position.distanceTo(jet.position) < 7000,
    )
    if (play.careful && radar && d.ammo.missile > 6) {
      if (i.weapon !== 1) tap('Digit2')
      if (!hold_(radar.id)) return
      if (d.info().lock >= 1 && clock - fired > 90) (tap('Space'), (fired = clock), stats.missiles++)
      if (!d.info().cue.startsWith('MASKED')) return
    }
    const goals = m.story.goals.map((g) => targets.find((t) => t.id === g.id)).filter((t) => t && t.hp > 0)
    if (!goals.length) return
    // The one the pilot is running in on
    const goal = goals.find((t) => t.id === i.wanted) ?? goals.find((t) => t.id === d.station.pilot.state.target) ?? goals[0]
    // Between releases, a careful officer strafes the nearest flak with the slewed gun.
    const gun = targets
      .filter((t) => /^(gun|corvette)-/.test(t.id) && t.hp > 0 && t.position.distanceTo(jet.position) < 2700)
      .sort((a, b) => a.position.distanceTo(jet.position) - b.position.distanceTo(jet.position))[0]
    if (play.careful && gun && !i.falling && !i.basket) {
      if (i.weapon !== 0) tap('Digit1')
      const on = hold_(gun.id) && d.info().cue.startsWith('ON TARGET')
      play.hold('Space', on)
      if (on) return
    }
    play.hold('Space', false)
    if (i.weapon !== 2) tap('Digit3')
    if (!hold_(goal.id)) return
    const now = d.info()
    if (now.basket && !now.falling && clock - fired > 45) {
      tap('Space')
      fired = clock
      stats.bombs++
    }
  }
  play.say = () => {
    const i = d.info(),
      jet = d.jet
    return [
      m.state.stage,
      't' + m.state.time.toFixed(0),
      `at ${jet.position.x.toFixed(0)},${jet.position.y.toFixed(0)},${jet.position.z.toFixed(0)}`,
      'hull' + m.state.hull.toFixed(2),
      'det' + m.state.detection.toFixed(2),
      i.phase + '/' + i.passes,
      i.tracked,
      i.cue,
      [...m.down].join(','),
      JSON.stringify(d.ammo),
      JSON.stringify({ bombs: stats.bombs, missiles: stats.missiles, flares: stats.flares, low: Math.round(stats.low), hull: stats.hull.toFixed(2) }),
    ].join(' ')
  }
}, [!!process.env.LAZY, level === 'hard' || !!process.env.CAREFUL])
const S = async (n, f, arg) => {
  log(n, await p.evaluate(f, arg), await p.evaluate(() => play.cost()))
  await snap(`${story}-${level}${process.env.LAZY ? '-lazy' : ''}-${n}`)
}
const until = (test, seconds = 240) =>
  `(() => { play.go(${seconds}, () => { play.officer(); return ${test} }); return play.say() })()`
await S('1-start', `(() => { play.go(2); return play.say() })()`)
await S('2-ingress', `(() => { play.go(12, () => play.officer()); return play.say() })()`)
if (story === 'lantern') {
  await S('3-identify', until('play.d.info().identified.some((x) => x.startsWith("freighter"))', 60))
  await S('3b-ship', until('play.m.state.revealed', 120))
}
await S('4-run', until('play.d.info().basket', 160))
await S('5-release', until('play.d.info().falling > 0', 60))
await S('5b-falling', `(() => { play.go(2.5, () => play.officer()); return play.say() })()`)
await S('6-first-hit', until('play.m.story.goals.some((g) => play.m.down.has(g.id))', 200))
await p.evaluate(() => play.d.set({ view: 'seat' }))
await S('6b-seat', `(() => { play.go(2, () => play.officer()); return play.say() })()`)
await p.evaluate(() => play.d.set({ view: 'pod' }))
await S('7-all-down', until('play.m.state.stage === "intercept" || play.m.over()', 400))
await S('8-fight', `(() => { play.go(9, () => play.officer()); return play.say() })()`)
await S('9-homeward', until('play.m.state.stage === "egress" || play.m.over()', 300))
await S('10-won', until('play.m.over()', 200))
await S('11-result', `(() => { for (let i = 0; i < 170; i++) bench.step(1 / 30); return over() + ' ' + JSON.stringify(play.m.result()) })()`)
if (process.env.WHY) log('HURT', await p.evaluate(() => play.stats.hurts))
log('END', story, level, await p.evaluate(() => play.m.state.stage))
