import test from 'node:test'
import assert from 'node:assert/strict'
import { parseWorkspace, commitBackup, maxFileBytes } from '../src/workspace.ts'
import { restore } from '../src/storage.ts'
import { layerNames } from '../src/model.ts'
import { events, links } from '../src/data.ts'

function fixture() {
  const camera = { x: 1172, y: 842, z: 1.42 }
  const layers = Object.fromEntries(layerNames.map((key) => [key, key !== 'grid']))
  return {
    format: 'asteria.breakwater',
    version: 1,
    savedAt: '2026-12-21T20:05:04.000Z',
    time: 364.237,
    camera,
    selectedId: 'VES-001',
    hidden: ['PRT-002'],
    activeList: 'set1',
    data: {
      notes: [{ id: 'n1', entityId: null, at: 22.4, body: 'Report · 航路\nÅland' }],
      tasks: [{ id: 't1', entityId: 'VES-001', title: 'Check tide', owner: 'Port', done: false }],
      bookmarks: ['VES-001'],
      views: [{ name: 'Sound', camera, layers, baseMap: 'daylight', selectedId: null }],
      marks: [{ id: 'm1', type: 'pin', points: [[422, 863]], name: 'Pier', color: '#72aee2' }],
      links: [{ source: 'VES-001', target: 'ZON-004', label: 'Follow-up' }],
      objectSets: [{ id: 'set1', name: 'Session', ids: ['VES-001'], color: '#80bcf9' }],
      read: [events[0].id],
      basemap: 'satellite',
      layers,
      historyRange: 900,
      units: 'nmi',
      showTime: true,
      showActivity: false,
      coordinates: true,
      fullLabels: true,
    },
  }
}
const parse = (d) => parseWorkspace(JSON.stringify(d))

test('backup round-trips every workspace collection and fractional exercise time', () => {
  const original = fixture()
  assert.deepEqual(parse(original), original)
  assert.deepEqual(parse({ ...original, selectedId: null, activeList: null, time: 21600 }).time, 21600)
})
test('wrong document types, old versions, missing settings and invalid times are rejected', () => {
  assert.throws(() => parseWorkspace('}{'), /JSON/)
  assert.throws(() => parseWorkspace(' '.repeat(maxFileBytes + 1)), /8 MB/)
  for (const patch of [
    { format: 'briefing' },
    { version: 0 },
    { time: 21601 },
    { time: -1 },
    { savedAt: '' },
    { camera: { x: 2, y: 3, z: 0 } },
    { hidden: ['wrong'] },
    { selectedId: 'wrong' },
    { data: null },
  ]) {
    assert.throws(() => parse({ ...fixture(), ...patch }))
  }
  for (const patch of [
    { historyRange: 60 },
    { showActivity: 1 },
    { layers: {} },
    { units: 'ft' },
    { basemap: 'custom' },
  ]) {
    const w = fixture()
    assert.throws(() => parse({ ...w, data: { ...w.data, ...patch } }))
  }
})
test('broken references, duplicate records and malformed geometry fail before writes', () => {
  for (const change of [
    (w) => (w.activeList = 'nonexistent'),
    (w) => w.data.read.push('bad'),
    (w) => w.data.read.push(w.data.read[0]),
    (w) => w.data.links.push(links[0]),
    (w) => (w.data.tasks[0].unrecognizedField = 90),
    (w) => (w.data.layers.extra = true),
    (w) => (w.data.marks[0].type = ['pin']),
    (w) => (w.data.marks[0].color = '#12345'),
    (w) => w.data.notes.push(w.data.notes[0]),
    (w) => (w.data.tasks[0].entityId = 'bad'),
    (w) => w.data.bookmarks.push('VES-001'),
    (w) => (w.data.marks[0].points = []),
    (w) => (w.data.marks[0].type = 'polygon'),
    (w) => (w.data.marks[0].color = 'red'),
    (w) => w.data.objectSets[0].ids.push('VES-001'),
    (w) => w.data.views.push({ ...w.data.views[0], name: 'SOUND' }),
    (w) => w.data.links.push({ source: 'ZON-004', target: 'VES-001', label: 'Duplicate' }),
    (w) => (w.data.links[0].target = 'VES-001'),
    (w) => (w.data.links[0].source = 'bad'),
  ]) {
    const w = fixture()
    change(w)
    assert.throws(() => parse(w), String(change))
  }
})
test('invalid cached settings fall back independently and intact notes survive', () => {
  assert.equal(restore('historyRange', '10', 10800), 10800)
  assert.equal(restore('historyRange', '21600', 10800), 21600)
  assert.deepEqual(
    restore('notes', JSON.stringify([null, ...fixture().data.notes, { id: 'bad' }]), []),
    fixture().data.notes,
  )
  assert.deepEqual(restore('marks', 'null', []), [])
  assert.deepEqual(restore('layers', '{}', { default: true }), { default: true })
})
function memory(failAt = 0) {
  const records = new Map([
    ['asteria.v1.notes', 'x'.repeat(180)],
    ['asteria.range.v1.results', 'independent'],
    ['other', 'untouched'],
  ])
  let n = 0
  return {
    records,
    getItem: (k) => records.get(k) ?? null,
    removeItem: (k) => records.delete(k),
    setItem(k, v) {
      if (++n === failAt) throw Error('QuotaExceededError')
      records.set(k, v)
    },
  }
}
test('writes use the key allowlist and preserve independent app records', () => {
  const store = memory(),
    data = fixture().data
  commitBackup(store, { ...data, other: 'no', results: [] })
  for (const [k, v] of Object.entries(data)) assert.deepEqual(JSON.parse(store.getItem('asteria.v1.' + k)), v)
  assert.equal(store.getItem('asteria.v1.other'), null)
  assert.equal(store.getItem('other'), 'untouched')
  assert.equal(store.getItem('asteria.range.v1.results'), 'independent')
  assert.equal(store.records.size, Object.keys(data).length + 2)
})
test('a quota error at each write restores the original values and removes partial keys', () => {
  for (let fail = 1; fail <= Object.keys(fixture().data).length; fail++) {
    const store = memory(fail)
    const original = new Map(store.records)
    assert.throws(() => commitBackup(store, fixture().data), /storage/)
    assert.deepEqual(store.records, original)
  }
})
