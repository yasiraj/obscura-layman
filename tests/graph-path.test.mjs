import test from 'node:test'
import assert from 'node:assert/strict'
import { entities, links, byId } from '../src/data.ts'
import { bfsDepths } from '../src/graph/layout.ts'
import { findPath, searchObjects } from '../src/graph/path.ts'

const edge = (source, target, label = 'Linked to') => ({
  key: `${source}|${target}|${label}`,
  source,
  target,
  label,
})
const registry = links.map((l) => edge(l.source, l.target, l.label))

test('walks associations either way and keeps their recorded direction and label', () => {
  const path = findPath([edge('a', 'b', 'Operated by'), edge('c', 'b', 'Managed by')], 'a', 'c')
  assert.equal(path.status, 'found')
  assert.deepEqual(path.ids, ['a', 'b', 'c'])
  assert.deepEqual(
    path.hops.map((h) => [h.from, h.to, h.links.map((l) => [l.label, l.forward])]),
    [
      ['a', 'b', [['Operated by', true]]],
      ['b', 'c', [['Managed by', false]]],
    ],
  )
  assert.deepEqual(findPath([edge('a', 'b')], 'b', 'a').hops[0].links[0].forward, false)
})

test('lists every association on a hop', () => {
  const path = findPath([edge('a', 'b', 'Owns'), edge('b', 'a', 'Reports to')], 'a', 'b')
  assert.deepEqual(
    path.hops[0].links.map((l) => [l.label, l.forward]),
    [
      ['Owns', true],
      ['Reports to', false],
    ],
  )
  assert.equal(path.routes, 1, 'parallel associations are one route')
})

test('counts equally short routes and picks one by link order', () => {
  const diamond = [edge('a', 'x'), edge('a', 'y'), edge('x', 'z'), edge('y', 'z'), edge('z', 'end')]
  const path = findPath(diamond, 'a', 'end')
  assert.deepEqual(path.ids, ['a', 'x', 'z', 'end'])
  assert.equal(path.routes, 2)
})

test('handles the same object, missing links, unknown ids, cycles and self links', () => {
  const cycle = [edge('a', 'a'), edge('a', 'b'), edge('b', 'c'), edge('c', 'a'), edge('x', 'y')]
  assert.deepEqual(findPath(cycle, 'a', 'a'), { status: 'same' })
  assert.deepEqual(findPath(cycle, 'a', 'y'), { status: 'none' })
  assert.deepEqual(findPath([], 'a', 'b'), { status: 'none' })
  assert.deepEqual(findPath(cycle, 'a', 'c').ids, ['a', 'c'])
})

test('registry paths are contiguous and as short as the graph allows', () => {
  const adj = new Map(entities.map((e) => [e.id, new Set()]))
  for (const l of links) {
    adj.get(l.source).add(l.target)
    adj.get(l.target).add(l.source)
  }
  const all = [...byId.keys()]
  for (const from of all) {
    const depth = bfsDepths(all, adj, from)
    for (const to of all) {
      if (from === to) continue
      const path = findPath(registry, from, to)
      assert.equal(path.hops.length, depth.get(to), `${from} to ${to}`)
      assert.equal(new Set(path.ids).size, path.ids.length)
      for (const h of path.hops) assert.ok(h.links.length && adj.get(h.from).has(h.to))
    }
  }
})

test('a user-created link shortens the path', () => {
  const [from, to] = ['VES-001', 'ORG-008']
  assert.ok(findPath(registry, from, to).hops.length > 1)
  const path = findPath([...registry, edge(to, from, 'Chartered')], from, to)
  assert.deepEqual(path.hops, [
    { from, to, links: [{ key: `${to}|${from}|Chartered`, label: 'Chartered', forward: false }] },
  ])
})

test('object search ranks names first, then ids, and respects the limit', () => {
  assert.equal(searchObjects(entities, 'westhaven port')[0].id, 'ORG-008')
  assert.equal(searchObjects(entities, 'org-008')[0].id, 'ORG-008')
  assert.equal(searchObjects(entities, 'e', 3).length, 3)
  assert.deepEqual(searchObjects(entities, '  '), [])
})
