/** Prefabricated non-slip roof deck. Every contact shares the same deck mesh
 * and paint. A single live windsock belongs to the active hoist. */
import * as T from 'three'
import { Kit, box, rod } from '../craft/kit'
import { Sheet } from '../craft/sheet'
import { canvasTexture, clamp, random } from '../util'
import type { Winch } from './rescue'

function deckPaint() {
  return canvasTexture(512, 512, (c) => {
    const rnd = random(3576)
    c.fillStyle = '#22323a'
    c.fillRect(0, 0, 512, 512)
    for (let j = 0; j < 8; j++)
      for (let i = 0; i < 8; i++) {
        const x = i * 64,
          y = j * 64
        c.fillStyle = ['#535e5d', '#515a59', '#4b5656', '#515d5d'][Math.floor(4 * rnd())]
        c.fillRect(x + 1, y + 1, 63, 63)
        c.fillStyle = '#d1e5d839'
        c.fillRect(x + 1, y + 1, 63, 1)
        for (const sx of [7, 57])
          for (const sy of [7, 57]) {
            c.fillStyle = '#212525'
            c.beginPath()
            c.arc(x + sx, y + sy, 1.6, 0, Math.PI * 2)
            c.fill()
            c.fillStyle = '#c7d8d4'
            c.fillRect(x + sx - 0.6, y + sy - 1, 1.5, 1.5)
          }
        for (let a = 0; a < 8; a++)
          for (let b = 0; b < 8; b++) {
            c.save()
            c.translate(x + 4 + a * 8, y + 4 + b * 8)
            c.rotate((a + b) % 2 ? -0.76 : 0.76)
            c.fillStyle = '#cbd9c821'
            c.fillRect(-2, -1, 4, 1)
            c.fillStyle = '#131e2135'
            c.fillRect(-2, 0, 4, 1)
            c.restore()
          }
      }
    c.translate(256, 256)
    for (let i = 0; i < 4; i++) {
      c.rotate(Math.PI / 2)
      c.fillStyle = '#1e282b'
      c.fillRect(-228, 209, 456, 14)
      c.fillStyle = '#f5b437'
      for (let j = -226; j < 209; j += 24) {
        c.beginPath()
        c.moveTo(j, 223)
        c.lineTo(j + 12, 223)
        c.lineTo(j + 23, 209)
        c.lineTo(j + 11, 209)
        c.closePath()
        c.fill()
      }
      c.fillStyle = '#e8ebda'
      for (let j = -166; j <= 166; j += 32) c.fillRect(j, 232, 19, 3)
      c.fillRect(-5, 176, 10, 25)
      c.fillRect(-22, 175, 44, 5)
      for (const x of [-145, 145]) {
        c.strokeStyle = '#242a29'
        c.lineWidth = 6
        c.beginPath()
        c.arc(x, 178, 8, 0, Math.PI * 2)
        c.stroke()
        c.strokeStyle = '#b0bcc1'
        c.lineWidth = 2
        c.stroke()
      }
    }
    c.fillStyle = '#eceddbbf'
    c.fillRect(-32, -9, 64, 18)
    c.fillRect(-9, -32, 18, 64)
    c.font = 'bold 17px monospace'
    c.textAlign = 'center'
    c.fillText('KEEP CLEAR', 0, 138)
    c.strokeStyle = '#c8d3ca52'
    c.lineWidth = 2
    c.setLineDash([13, 8])
    c.beginPath()
    c.arc(0, 0, 100, 0, Math.PI * 2)
    c.stroke()
    for (let i = 0; i < 2100; i++) {
      c.fillStyle = i % 5 === 0 ? '#e2d6be21' : '#121d2040'
      c.fillRect(rnd() * 512 - 256, rnd() * 512 - 256, rnd() * 5, rnd() * 2)
    }
  })
}
function edgeRails() {
  const k = new Kit(new Sheet(4, 4, 1))
  for (let i = 0; i < 4; i++) {
    const d = (i * Math.PI) / 2
    const near = (x: number, z: number) => ({
      x: x * Math.cos(d) - z * Math.sin(d),
      z: x * Math.sin(d) + z * Math.cos(d),
    })
    for (const r of [-1, 1]) {
      for (const across of [2.5, 4.09]) {
        const p = near(across * r, 4.17)
        k.add(box(0.12, 0.065, 0.16), { c: '#8e928c' }, [p.x, 0.046, p.z], [0, -d, 0])
        k.add(rod([p.x, 0.035, p.z], [p.x, 0.63, p.z], 0.027, 7), { c: '#d69830' })
      }
      const a = near(2.5 * r, 4.17),
        b = near(4.09 * r, 4.17)
      for (const h of [0.31, 0.63])
        k.add(rod([a.x, h, a.z], [b.x, h, b.z], 0.026, 7), { c: h > 0.35 ? '#ffbd4a' : '#c8c6b7' })
    }
  }
  const front = 3.53
  k.add(rod([front, 0.02, front], [front, 2.16, front], 0.031, 8), { c: '#b9cad0' })
  k.add(box(0.27, 0.23, 0.27), { c: '#9a5421' }, [front, 0.14, front])
  return k.build()
}

function windsock() {
  const g = new T.BufferGeometry()
  const size = 10,
    seams = 10
  const xyz = new T.BufferAttribute(new Float32Array((size + 1) * seams * 3), 3)
  const indices: number[] = []
  for (let i = 0; i < size; i++) {
    const first = indices.length
    for (let j = 0; j < seams; j++) {
      const a = i * seams + j,
        b = i * seams + ((j + 1) % seams)
      indices.push(a, a + seams, b, b, a + seams, b + seams)
    }
    g.addGroup(first, indices.length - first, Math.floor(i / 2) % 2)
  }
  const stripe = [0xfe500b, 0xfdf8dd].map(
    (color) => new T.MeshStandardMaterial({ color, side: T.DoubleSide, roughness: 0.87 }),
  )
  g.setAttribute('position', xyz)
  g.setIndex(indices)
  const mesh = new T.Mesh(g, stripe)
  mesh.frustumCulled = false
  mesh.position.set(3.53, 2.13, 3.53)
  function move(t: number, u: number, v: number) {
    const force = Math.hypot(u, v)
    // As the wind picks up the fabric inflates, then the heavier hem lifts.
    mesh.rotation.y = -Math.atan2(v, u)
    const lift = clamp(force / 4.3)
    for (let i = 0; i <= size; i++) {
      const f = i / size
      const r = 0.195 - 0.132 * f,
        phi = 12 * f - 7 * t
      const drop = -f * (0.74 - 0.71 * lift) * (0.25 + f)
      for (let j = 0; j < seams; j++) {
        const a = (j / seams) * Math.PI * 2
        xyz.setXYZ(
          i * seams + j,
          f * (0.76 + 0.64 * lift),
          drop + r * Math.sin(a) + 0.039 * Math.cos(phi) * f,
          r * Math.cos(a) + 0.075 * Math.sin(phi * 0.84) * f,
        )
      }
    }
    xyz.needsUpdate = true
    g.computeVertexNormals()
  }
  return {
    mesh,
    move,
    dispose() {
      g.dispose()
      stripe.forEach((s) => s.dispose())
    },
  }
}

export function makeDeck() {
  const map = deckPaint()
  const plane = new T.PlaneGeometry(8.55, 8.55).rotateX(-Math.PI / 2)
  const rail = edgeRails()
  const finish = new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.76 })
  const surface = new T.MeshStandardMaterial({
    map,
    roughness: 0.86,
    metalness: 0.06,
    emissiveMap: map,
    emissive: 0x686260,
  })
  const cargo = { value: new T.Vector3(0, 0, 100) }
  surface.onBeforeCompile = (shader) => {
    shader.uniforms.cargo = cargo
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 cargo;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        vec2 spot=vec2(vMapUv.x-.5,.5-vMapUv.y)*8.55-cargo.xy;
        float near_=1.-smoothstep(0.,9.,cargo.z);
        vec2 dist_=abs(spot)-vec2(.60,.485);
        float shade=1.-smoothstep(-.09,.16+.14*cargo.z,length(max(dist_,vec2(0.))));
        diffuseColor.rgb*=1.-near_*shade*.72;`,
      )
  }
  const cone = windsock()
  function attach(group: T.Group, winch: boolean) {
    const top = new T.Mesh(plane, surface)
    const rails = new T.Mesh(rail, finish)
    top.position.y = 0.028
    rails.castShadow = top.receiveShadow = true
    group.add(top, rails)
    if (winch) group.add(cone.mesh)
    else cargo.value.z = 100
  }
  function update(s: Winch['state']) {
    cargo.value.set(s.x, s.z, s.height)
    cone.move(s.time, s.windX, s.windZ)
  }
  function dispose() {
    cone.dispose()
    for (const o of [plane, map, surface, rail, finish]) o.dispose()
  }
  return { attach, update, dispose }
}
