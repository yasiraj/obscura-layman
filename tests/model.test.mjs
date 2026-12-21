import test from 'node:test'
import assert from 'node:assert/strict'
import { entities, events, links, byId, mainId, searchEntities, related } from '../src/data.ts'
import {
  width,
  height,
  km,
  clock,
  home,
  duration,
  initialTime,
  position,
  adjusted,
  geoToScreen,
  screenToGeo,
  heading,
  area,
  distance,
  length,
  tail,
} from '../src/geo.ts'
import { buildBins, sortEvents, filterEvents } from '../src/analysis/timeline.ts'
import { bfsDepths } from '../src/graph/layout.ts'

test('every reference and alert resolves without duplicate records or edges', () => {
  assert.equal(entities.length, byId.size)
  assert.equal(new Set(events.map((e) => e.id)).size, events.length)
  assert.equal(new Set(links.map((e) => JSON.stringify(e))).size, links.length)
  for (const e of events) {
    assert.ok(byId.get(e.entityId))
    assert.ok(0 <= e.at && e.at <= duration)
  }
  for (const l of links) {
    assert.ok(byId.has(l.source) && byId.has(l.target) && l.source !== l.target)
  }
  const adj = new Map(entities.map((e) => [e.id, new Set(related(e.id).map((l) => l.entity.id))]))
  assert.equal(bfsDepths([...byId.keys()], adj, mainId).size, entities.length)
})
test('search handles property terms, case, name and vessel registry', () => {
  assert.equal(searchEntities('MV merIDian')[0].id, mainId)
  assert.equal(searchEntities('901284517')[0].id, mainId)
  assert.equal(searchEntities('AS312K')[0].id, mainId)
  assert.equal(searchEntities('port selene container ship')[0].id, mainId)
  assert.equal(searchEntities('no-match-exercise-0').length, 0)
})
test('moving objects have continuous positions, calibrated speed and initial coordinates', () => {
  for (const e of entities.filter((e) => e.track)) {
    assert.ok(distance(position(e, initialTime).point, e.point) < 0.001, e.id)
    const expected = (length(e.track) * km) / ((e.end - e.start) / 3600) / 1.852
    assert.ok(Math.abs(expected - e.speed) < 0.001)
    for (let t = 0; t <= duration; t += 15) {
      const p = position(e, t)
      assert.ok(
        p.point[0] >= 0 && p.point[1] >= 0 && p.point[0] <= width && p.point[1] <= height,
        e.id + ' at ' + t,
      )
      assert.ok(p.course >= 0 && p.course < 360)
      const after = position(e, t + 1)
      assert.ok(distance(after.point, p.point) <= (e.speed * 1.852) / (3600 * km) + 0.001)
    }
  }
})
test('projection roundtrips and bounded image extents at all screen sizes', () => {
  for (const [w, h] of [
    [320, 680],
    [1440, 900],
    [1280, 640],
    [3840, 1970],
    [282, 1010],
  ])
    for (const z of [0.01, 0.9, 2, 8, 100]) {
      const cam = adjusted({ ...home, x: 2004, y: 35, z }, w, h)
      const upper = screenToGeo([0, 0], cam, w, h),
        lower = screenToGeo([w, h], cam, w, h)
      assert.ok(Math.min(...upper) > -0.001 && lower[0] <= width + 0.001 && lower[1] <= height + 0.001)
      const screen = [w * 0.33, h * 0.78]
      assert.ok(distance(geoToScreen(screenToGeo(screen, cam, w, h), cam, w, h), screen) < 0.001)
    }
})
test('track geometry, area, UTC and event ordering', () => {
  assert.equal(clock(0), '08:00:00')
  assert.equal(clock(duration), '14:00:00')
  assert.equal(clock(initialTime), '12:42:16')
  assert.equal(heading([9, 8], [9, 6]), 0)
  assert.equal(heading([0, 0], [1, 0]), 90)
  assert.equal(heading([0, 0], [-1, 0]), 270)
  assert.equal(
    area([
      [0, 0],
      [10, 0],
      [10, 10],
      [0, 10],
    ]),
    100 * km * km,
  )
  assert.equal(
    length(
      tail(
        [
          [1, 1],
          [5, 1],
          [5, 10],
        ],
        11,
      ),
    ),
    11,
  )
  assert.equal(sortEvents(events)[0].at, 0)
  assert.ok(events.every((e, i) => !i || events[i - 1].at >= e.at))
})
