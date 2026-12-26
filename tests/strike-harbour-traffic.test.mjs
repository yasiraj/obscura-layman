/** Harbour traffic: small craft that keep to real water, clear of land, bridges, jetties, each other and
 * any rescue, at a cost a school laptop can carry. */
import test from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three'
import { cities } from '../src/strike/metro/atlas.ts'
import { findHarbour, hasHarbour } from '../src/strike/operations/lifeline.ts'
import { makeMetroPlan } from '../src/strike/metro/plan.ts'
import { makeCraftModel, PAINTS } from '../src/strike/metro/harbourCraft.ts'
import { CRAFT, KEEP_RADIUS, toBar } from '../src/strike/metro/harbourNav.ts'
import { makeWaterTraffic, readWaters } from '../src/strike/metro/waterTraffic.ts'

// The wave picture is read through a canvas, which Node has not got: a few crossed swells stand in.
globalThis.document = {
  createElement: () => {
    const canvas = {
      getContext: () => ({
        drawImage() {},
        getImageData: (x, y, w, h) => {
          const data = new Uint8ClampedArray(w * h * 4)
          for (let j = 0; j < h; j++)
            for (let i = 0; i < w; i++)
              data[(j * w + i) * 4 + 2] =
                127 + 60 * Math.sin((i / w) * Math.PI * 6) * Math.cos((j / h) * Math.PI * 4)
          return { data }
        },
      }),
    }
    return canvas
  },
}
const context = (lamps = 0) => ({
  renderer: {},
  sky: { state: { preset: { wind: 1 }, lamps: { value: lamps } } },
  assets: { spectrum: { image: { naturalWidth: 64, naturalHeight: 64 } } },
})
const far = new T.Vector3(0, 9000, 0)
const plans = new Map(cities.map((c) => [c.id, makeMetroPlan(c)]))
const dry = ['saffron']
const wet = cities.map((c) => c.id).filter((id) => !dry.includes(id))

/** Bow, stern, beams and middle of a boat. */
function hullPoints(b) {
  const { length, beam } = CRAFT[b.kind],
    fx = Math.sin(b.heading),
    fz = -Math.cos(b.heading),
    l = length / 2,
    w = beam / 2
  return [
    [0, 0],
    [l, 0],
    [-l, 0],
    [0, w],
    [0, -w],
    [l * 0.6, w * 0.8],
    [l * 0.6, -w * 0.8],
    [-l * 0.8, w * 0.8],
    [-l * 0.8, -w * 0.8],
  ].map(([a, s]) => ({ x: b.x + fx * a - fz * s, z: b.z + fz * a + fx * s }))
}
/** Nearest the two hulls come, each taken as a line with a beam. */
function between(a, b) {
  const line = (o) => {
    const l = CRAFT[o.kind].length / 2 - CRAFT[o.kind].beam / 2,
      fx = Math.sin(o.heading) * l,
      fz = -Math.cos(o.heading) * l
    return { ax: o.x - fx, az: o.z - fz, bx: o.x + fx, bz: o.z + fz }
  }
  const p = line(a),
    q = line(b)
  return (
    Math.min(toBar(p.ax, p.az, q), toBar(p.bx, p.bz, q), toBar(q.ax, q.az, p), toBar(q.bx, q.bz, p)) -
    (CRAFT[a.kind].beam + CRAFT[b.kind].beam) / 2
  )
}
/** Drive a city's traffic for a while, checking every boat as it goes. */
function sail(plan, traffic, seconds, check, rescue, eye = far) {
  const dt = 1 / 10
  for (let i = 0; i < seconds / dt; i++) {
    traffic.update(dt, i * dt, eye, false, rescue)
    check?.(i * dt, dt)
  }
}

test('a dry city has no boats and does no work', () => {
  for (const id of dry) {
    const traffic = makeWaterTraffic(context(), plans.get(id))
    assert.equal(traffic.boats.length, 0)
    assert.equal(traffic.root.children.length, 0)
    traffic.update(0.1, 1, far)
    traffic.dispose()
  }
})

for (const id of wet)
  test(`${id}: fifteen minutes under way without touching anything`, (t) => {
    const plan = plans.get(id),
      traffic = makeWaterTraffic(context(), plan),
      boats = traffic.boats
    assert.ok(boats.length >= 3 && boats.length <= 12, `boats ${boats.length}`)
    const travelled = boats.map(() => 0),
      turned = boats.map(() => 0),
      was = boats.map((b) => ({ x: b.x, z: b.z, h: b.heading, v: b.speed })),
      seen = boats.map(() => ({ slow: 1e9, fast: 0 }))
    let worstShore = -1e9,
      worstBridge = 1e9,
      worstPair = 1e9
    sail(plan, traffic, 900, (time, dt) => {
      if (Math.round(time * 10) % 5) {
        boats.forEach((b, i) => (was[i].v = b.speed))
        return
      }
      for (let i = 0; i < boats.length; i++) {
        const b = boats[i],
          spec = CRAFT[b.kind],
          moved = Math.hypot(b.x - was[i].x, b.z - was[i].z),
          turn = Math.abs(Math.atan2(Math.sin(b.heading - was[i].h), Math.cos(b.heading - was[i].h)))
        travelled[i] += moved
        turned[i] += turn
        assert.ok(b.speed >= 0 && b.speed <= spec.cruise + 1e-6, `${b.kind} speed ${b.speed}`)
        // Gathers way gently; loses it no faster than its brake, bar the last few centimetres at a stop.
        if (time > 1 && b.speed > 0.4) {
          const rate = (b.speed - was[i].v) / dt
          assert.ok(rate < spec.accel * 1.05 && rate > -spec.brake * 1.6, `${b.kind} rate ${rate}`)
        }
        // never more than a brisk turn in half a second, and never sideways
        if (time > 1) assert.ok(turn < 0.42, `${b.kind} turned ${turn} in half a second`)
        seen[i].slow = Math.min(seen[i].slow, b.speed)
        seen[i].fast = Math.max(seen[i].fast, b.speed)
        for (const p of hullPoints(b)) {
          worstShore = Math.max(worstShore, plan.water(p.x, p.z))
          for (const o of plan.bridges) worstBridge = Math.min(worstBridge, toBar(p.x, p.z, o) - o.half)
        }
        for (let j = i + 1; j < boats.length; j++) worstPair = Math.min(worstPair, between(b, boats[j]))
        was[i] = { x: b.x, z: b.z, h: b.heading, v: b.speed }
      }
    })
    t.diagnostic(
      `${boats.length} boats (${boats.map((b) => b.kind).join(' ')}); nearest shore ${(-worstShore).toFixed(1)} m, ` +
        `bridge ${worstBridge === 1e9 ? 'none' : worstBridge.toFixed(1) + ' m'}, other boat ${worstPair.toFixed(1)} m; ` +
        `travelled ${Math.round(Math.min(...travelled))}-${Math.round(Math.max(...travelled))} m`,
    )
    assert.ok(worstShore < -6, `came within ${-worstShore} m of the shore`)
    assert.ok(worstBridge > 2, `came within ${worstBridge} m of a bridge deck`)
    assert.ok(worstPair > 12, `two hulls ${worstPair} m apart`)
    boats.forEach((b, i) => {
      assert.ok(travelled[i] > 300, `${b.kind} only ${travelled[i]} m`)
      assert.ok(turned[i] > 2, `${b.kind} hardly turned`)
      assert.ok(seen[i].fast - seen[i].slow > 0.3, `${b.kind} never changed speed`)
    })
    traffic.dispose()
  })

/** Jetties as long as the streets ever build them, all along every shore, with boats alongside. */
function jettyWorks(plan) {
  const half = plan.extent / 2,
    spots = []
  for (let x = -half + 100; x < half - 100; x += 28)
    for (let z = -half + 100; z < half - 100; z += 28) {
      const d = plan.water(x, z)
      if (d < 0 || d > 30) continue
      const gx = plan.water(x + 6, z) - plan.water(x - 6, z),
        gz = plan.water(x, z + 6) - plan.water(x, z - 6),
        g = Math.hypot(gx, gz)
      if (g < 4) continue
      const ux = -gx / g,
        uz = -gz / g,
        sx = x + ux * d,
        sz = z + uz * d
      if (plan.water(sx + ux * 34, sz + uz * 34) > -20) continue
      if (spots.some((o) => Math.hypot(o.x - sx, o.z - sz) < 55)) continue
      spots.push({ x: sx, z: sz, ux, uz })
    }
  const mesh = new T.InstancedMesh(new T.BoxGeometry(), new T.MeshBasicMaterial(), spots.length)
  mesh.name = 'jetties'
  spots.forEach((s, i) =>
    mesh.setMatrixAt(
      i,
      new T.Matrix4().compose(
        new T.Vector3(s.x + s.ux * 16, 0, s.z + s.uz * 16),
        new T.Quaternion().setFromAxisAngle(new T.Vector3(0, 1, 0), -Math.atan2(s.ux, -s.uz)),
        new T.Vector3(1, 1, 32),
      ),
    ),
  )
  const scenery = new T.Group()
  scenery.add(mesh)
  return { scenery, spots }
}

test('routes keep off jetties and the boats moored to them', (t) => {
  for (const id of wet) {
    const plan = plans.get(id),
      { scenery, spots } = jettyWorks(plan)
    const bars = readWaters(plan, scenery).bars.slice(plan.bridges.length)
    assert.equal(bars.length, spots.length)
    for (let i = 0; i < spots.length; i++) {
      // the capsule read back from the mesh runs from the shore to 32 m out
      const s = spots[i],
        o = bars[i]
      for (const [x, z] of [
        [s.x, s.z],
        [s.x + s.ux * 32, s.z + s.uz * 32],
      ])
        assert.ok(Math.min(Math.hypot(o.ax - x, o.az - z), Math.hypot(o.bx - x, o.bz - z)) < 0.01)
    }
    const traffic = makeWaterTraffic(context(), plan, scenery)
    let closest = 1e9
    for (const b of traffic.boats)
      for (let i = 0; i < b.route.x.length; i++)
        for (const s of spots)
          closest = Math.min(
            closest,
            toBar(b.route.x[i], b.route.z[i], { ax: s.x, az: s.z, bx: s.x + s.ux * 32, bz: s.z + s.uz * 32 }) -
              CRAFT[b.kind].length / 2,
          )
    t.diagnostic(
      `${id}: ${spots.length} jetties, ${traffic.boats.length} boats, closest hull ${closest.toFixed(1)} m`,
    )
    // moored boats reach about 9 m from the jetty's middle line
    assert.ok(!traffic.boats.length || closest > 10, `${id} ${closest}`)
    traffic.dispose()
  }
})

test('a rescue keeps a clear circle', (t) => {
  let held = 0,
    stood = 0
  for (const id of wet) {
    const plan = plans.get(id),
      traffic = makeWaterTraffic(context(), plan),
      boats = traffic.boats
    const count = boats.length
    sail(plan, traffic, 20)
    // Call the rescue where it hurts: on the route of the first boat, ahead of the second.
    for (const [who, ahead] of [
      [0, 0],
      [1, 260],
    ]) {
      const r = boats[who].route,
        k = Math.floor((boats[who].s + ahead) / r.step) % r.x.length,
        rescue = { x: r.x[k], z: r.z[k] }
      let closest = 1e9
      const holding = new Set()
      sail(
        plan,
        traffic,
        240,
        () => {
          for (const b of boats) {
            if (b.away) continue
            if (b.holding) holding.add(b)
            for (const p of hullPoints(b))
              closest = Math.min(closest, Math.hypot(p.x - rescue.x, p.z - rescue.z))
          }
        },
        rescue,
      )
      held += holding.size
      stood += boats.filter((b) => b.away).length
      assert.ok(closest > KEEP_RADIUS, `${id}: a hull came ${closest} m from the rescue`)
      if (!who) assert.ok(boats[0].away, `${id}: the boat on the spot stayed`)
      // While the rescue lasts, or while someone is looking, nobody pops back.
      const near = new T.Vector3(rescue.x, 60, rescue.z)
      const gone = boats.filter((b) => b.away)
      traffic.update(0.1, 0, near, false, null)
      for (const b of gone)
        assert.equal(b.away, Math.hypot(b.x - near.x, 60, b.z - near.z) <= 650, `${id}: came back in view`)
      traffic.update(0.1, 0, far, false, null)
      assert.equal(boats.filter((b) => b.away).length, 0)
      // Those that held station move off again.
      sail(plan, traffic, 60)
      for (const b of holding)
        assert.ok(!b.holding && (b.speed > 0.2 || b.waiting > 0), `${id}: ${b.kind} stuck`)
    }
    // A wider circle can be asked for.
    const b = boats[0]
    traffic.update(0.1, 0, far, false, { x: b.x + 290, z: b.z, r: 300 })
    assert.ok(b.away)
    assert.equal(boats.length, count)
    traffic.dispose()
  }
  t.diagnostic(`boats that held short ${held}, stood down ${stood}`)
  assert.ok(held > 0 && stood > 0)
})

test('the same city sails the same way every time, at any frame rate', () => {
  const run = (dt) => {
    const traffic = makeWaterTraffic(context(), plans.get('lumen'))
    for (let i = 0; i < Math.round(60 / dt); i++) traffic.update(dt, i * dt, far)
    const out = traffic.boats.map((b) => [b.kind, b.x, b.z, b.heading, b.speed])
    traffic.dispose()
    return out
  }
  assert.deepEqual(run(1 / 30), run(1 / 30))
  const a = run(1 / 30),
    b = run(1 / 60)
  a.forEach((o, i) => assert.ok(Math.hypot(o[1] - b[i][1], o[2] - b[i][2]) < 1.5, `${o[0]} drifted`))
})

test('boats ride the swell, lean, light up after dark and leave wakes', () => {
  const plan = plans.get('narrows'),
    ctx = context(1),
    traffic = makeWaterTraffic(ctx, plan),
    b = traffic.boats[0]
  const eye = new T.Vector3(b.x, 120, b.z + 60)
  const meshes = () => traffic.root.children.filter((o) => o.isMesh && o.name !== 'harbour wakes')
  const ys = [],
    pitches = []
  for (let i = 0; i < 600; i++) {
    eye.set(b.x, 120, b.z + 60)
    traffic.update(1 / 30, i / 30, eye)
    const m = meshes()[0]
    ys.push(m.position.y)
    pitches.push(m.rotation.x)
  }
  assert.ok(Math.max(...ys) - Math.min(...ys) > 0.1, 'heaves')
  assert.ok(Math.max(...pitches) - Math.min(...pitches) > 0.01, 'pitches')
  const lights = traffic.root.getObjectByName('harbour lights'),
    wakes = traffic.root.getObjectByName('harbour wakes')
  assert.ok(lights.visible && lights.geometry.drawRange.count >= 4)
  assert.ok(wakes.visible && wakes.geometry.drawRange.count > 0)
  for (const v of wakes.geometry.attributes.position.array) assert.ok(Number.isFinite(v))
  // by day the lamps are off
  ctx.sky.state.lamps.value = 0
  traffic.update(1 / 30, 21, eye)
  assert.equal(lights.visible, false)
  // on a paused frame nothing moves along
  const x = b.x
  traffic.update(0, 21, eye)
  assert.equal(b.x, x)
  traffic.dispose()
})

test('a wake is already there when the camera arrives', () => {
  const traffic = makeWaterTraffic(context(0), plans.get('narrows')),
    b = traffic.boats[0],
    far = new T.Vector3(0, 9000, 0)
  for (let i = 0; i < 450; i++) traffic.update(1 / 30, i / 30, far)
  const wakes = traffic.root.getObjectByName('harbour wakes')
  assert.equal(wakes.visible, false)
  traffic.update(1 / 30, 15, new T.Vector3(b.x, 120, b.z + 60))
  const alpha = wakes.geometry.attributes.color.array
  // one spreading arm, six seconds astern, on whichever boats are moving
  const perBoat = alpha.length / 4 / traffic.boats.length
  assert.ok(
    traffic.boats.some((_, slot) => alpha[(slot * perBoat + 31) * 4 + 3] > 0.02),
    'no wake astern on arrival',
  )
  traffic.dispose()
})

test('costs little: few draws, small models, less on Low, nothing out of sight', (t) => {
  let worst = 0
  for (const id of wet) {
    const plan = plans.get(id),
      traffic = makeWaterTraffic(context(1), plan),
      boats = traffic.boats
    const drawn = () => traffic.root.children.filter((o) => o.visible)
    const tris = () =>
      drawn()
        .filter((o) => o.isMesh && o.name !== 'harbour wakes')
        .reduce((n, o) => n + o.geometry.attributes.position.count / 3, 0)
    const eye = new T.Vector3(boats[0].x, 150, boats[0].z)
    traffic.update(1 / 30, 0, eye)
    assert.ok(drawn().length <= boats.length + 2 && drawn().length <= 14)
    const high = tris(),
      shadows = drawn().filter((o) => o.castShadow).length
    traffic.update(1 / 30, 0.1, eye, true)
    const low = tris()
    assert.ok(drawn().filter((o) => o.isMesh && o.name !== 'harbour wakes').length <= 6)
    assert.equal(drawn().filter((o) => o.castShadow).length, 0)
    assert.ok(low <= high && low < 8000, `low ${low}`)
    traffic.update(1 / 30, 0.2, new T.Vector3(0, 30000, 0))
    assert.equal(drawn().length, 0)
    // the whole update, with every wake and lamp
    let time = 1
    for (let i = 0; i < 300; i++) traffic.update(1 / 60, (time += 1 / 60), eye)
    const start = performance.now()
    for (let i = 0; i < 600; i++) traffic.update(1 / 60, (time += 1 / 60), eye)
    const ms = (performance.now() - start) / 600
    worst = Math.max(worst, ms)
    t.diagnostic(
      `${id}: ${boats.length} boats, ${high} triangles near, ${low} on Low, ${shadows} casting shadows, ${ms.toFixed(3)} ms a frame`,
    )
    traffic.dispose()
  }
  assert.ok(worst < 3, `update ${worst} ms`)
})

test('every model is small, sits on the waterline and matches its navigation size', (t) => {
  for (const kind of Object.keys(CRAFT)) {
    const sizes = []
    for (const detail of [true, false]) {
      const { geometry, lamps } = makeCraftModel(kind, PAINTS[kind][0], detail),
        { min, max } = geometry.boundingBox,
        tris = geometry.attributes.position.count / 3
      sizes.push(tris)
      for (const key of ['position', 'normal', 'color', 'mark'])
        for (const v of geometry.attributes[key].array) assert.ok(Number.isFinite(v), `${kind} ${key}`)
      // the route planner's sizes cover the hull as built
      assert.ok(max.z - min.z <= CRAFT[kind].length * 1.12, `${kind} length ${max.z - min.z}`)
      assert.ok(max.x - min.x <= CRAFT[kind].beam * 1.45, `${kind} width ${max.x - min.x}`)
      assert.ok(min.y < -0.4 && min.y > -1.6 && max.y > 1.5, `${kind} height ${min.y} ${max.y}`)
      assert.equal(lamps.length, 4)
      assert.ok(tris < (detail ? 9000 : 2500), `${kind} ${tris}`)
      geometry.dispose()
    }
    t.diagnostic(`${kind}: ${sizes[0]} triangles near, ${sizes[1]} far`)
  }
})

test('disposal frees every shape and material once', () => {
  const plan = plans.get('selene'),
    traffic = makeWaterTraffic(context(1), plan),
    parent = new T.Group()
  parent.add(traffic.root)
  const b = traffic.boats[0]
  const made = new Map()
  const watch = () =>
    traffic.root.traverse((o) => {
      for (const r of [o.geometry, o.material])
        if (r && !made.has(r)) {
          made.set(r, 0)
          r.addEventListener('dispose', () => made.set(r, made.get(r) + 1))
        }
    })
  watch()
  // far, then near: both models get built
  traffic.update(0.1, 0, far)
  traffic.update(0.1, 0.1, new T.Vector3(b.x, 50, b.z))
  watch()
  assert.ok(made.size > traffic.boats.length / 2 + 3)
  traffic.dispose()
  traffic.dispose()
  traffic.update(0.1, 0.2, far)
  assert.equal(traffic.root.parent, null)
  assert.equal(traffic.root.children.length, 0)
  for (const [resource, times] of made) assert.equal(times, 1, resource.type)
})

test('calls near the fleet use open water without removing a visible boat', () => {
  for (const id of wet.filter(hasHarbour)) {
    const plan = plans.get(id)
    const traffic = makeWaterTraffic(context(), plan)
    try {
      for (const boat of traffic.boats) {
        assert.equal(traffic.rescueClear(boat.x, boat.z), false)
        const site = findHarbour(plan, boat, traffic.rescueClear)
        assert.equal(traffic.rescueClear(site.x, site.z), true, id + ' ' + boat.kind)
        const eye = new T.Vector3(boat.x, 52, boat.z)
        for (let i = 0; i < 60; i++) traffic.update(0.1, i / 10, eye, false, site)
        assert.equal(
          traffic.boats.some((b) => b.away),
          false,
          id + ' lost a visible boat',
        )
        traffic.update(0.05, 6, eye, false, null)
      }
    } finally {
      traffic.dispose()
    }
  }
})
