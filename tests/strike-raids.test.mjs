import test from 'node:test'
import assert from 'node:assert/strict'
import { raids } from '../src/strike/raids/campaign.ts'
import { makeLayout, coords, distance } from '../src/strike/raids/layout.ts'
import { createNavigation } from '../src/strike/raids/navigation.ts'
import { surfaces } from '../src/strike/raids/surfaces.ts'
for (const raid of raids)
  test(raid.id + ' has a continuous, walkable route for the team', () => {
    const p = makeLayout(raid),
      nav = createNavigation(p)
    let from = p.start
    const problems = []
    for (const goal of [...p.items, p.exit]) {
      const route = nav.route(from, goal)
      if (!route.length || distance(goal, route.at(-1)) > 1.55) problems.push(goal.label || 'exit')
      for (const point of route) {
        if (!nav.clear(from, point, 0.29, true)) problems.push('clearance ' + JSON.stringify([from, point]))
        from = point
      }
      if (goal.kind === 'power' || goal.kind === 'stop') nav.unlock()
    }
    const all = new Set([
      raid.start,
      raid.exit,
      ...(raid.guards + ' ' + raid.reserve + ' ' + raid.bystanders).match(/[A-Z]\d/g),
    ])
    for (const k of all) {
      const c = coords(k)
      if (!nav.clear(c, c, 0.32)) problems.push('spawn ' + k)
    }
    for (const r of p.cells) if (!nav.route(p.start, r).length) problems.push('unreachable ' + r.at)
    assert.deepEqual(problems, [])
    assert.ok(surfaces(p).density >= 6)
  })
test('closed doors and unbroken panes separate movement, visibility and shot collision', () => {
  const p = makeLayout(raids[0]),
    nav = createNavigation(p)
  const ends = (b) =>
    [-1, 1].map((d) => ({ x: b.x + (b.w < b.d ? d : 0), z: b.z + (b.d < b.w ? d : 0), y: 1.55 }))
  const door = p.doors[0],
    wall = ends(door.panel)
  assert.equal(nav.visible(...wall), false)
  assert.equal(nav.clear(...wall), false)
  assert.equal(nav.clear(...wall, 0.3, true), true)
  door.open = 1
  assert.equal(nav.visible(...wall), true)
  assert.equal(nav.clear(...wall), true)
  const pane = p.solid.find((b) => b.finish === 'glass')
  assert.ok(pane)
  const [a, b] = ends(pane)
  assert.equal(nav.visible(a, b), true)
  assert.equal(nav.cast(a, b).block, pane)
  nav.panes.add(pane)
  assert.equal(nav.cast(a, b).block, null)
  assert.equal(nav.clear(a, b), false)
})
