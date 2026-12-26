/**
 * Parked cars: five silhouettes, glossy paint and glass, lamp light at night and a soft shadow underneath. Each
 * car is drawn as simply as its size in the picture allows: the few that are largest get rounded wheels,
 * mirrors and door gaps, and those only a few pixels long get the simplest body. On Low the far cars are left
 * exactly as the streets made them.
 */
import * as T from 'three'
import { contactShadow } from '../craft/surface'
import { lamplight } from './ground'
import { makeCarShape, type CarShape, type Detail } from './parked-shape'

/** Cars drawn in full at once, and on Low */
const MOST = 32,
  FEW = 24
/** Share of the picture's height a car must cover to be drawn in full, and below which the simplest will do */
const FULL = 0.07,
  TINY = 0.03
const LONG = 4.4

const styleGLSL = /* glsl */ `
attribute float kind;
uniform highp sampler2D shapes;
float carHash(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
int carStyle(){float h=carHash(instanceMatrix[3].xz*.137);return h<.3?0:h<.55?1:h<.68?2:h<.89?3:4;}
`
/** The car's own silhouette; wheels stay round however the car is stretched. */
const shapeGLSL = /* glsl */ `
vec3 transformed=texelFetch(shapes,ivec2(gl_VertexID,carStyle()*2),0).xyz;
if(kind>.5&&abs(transformed.x)>.69&&transformed.y<.7&&(abs(transformed.z+1.36)<.34||abs(transformed.z-1.34)<.34))
  transformed.y*=length(instanceMatrix[2].xyz)/max(length(instanceMatrix[1].xyz),1e-4);
`

function paintwork(shape: CarShape, fine: boolean, coat: boolean, recolour: { value: number }) {
  const material = coat
    ? new T.MeshPhysicalMaterial({ vertexColors: true, clearcoat: 1, clearcoatRoughness: 0.06 })
    : new T.MeshStandardMaterial({ vertexColors: true })
  material.shadowSide = T.DoubleSide
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, lamplight, { shapes: { value: shape.shapes }, recolour })
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>\n${styleGLSL}uniform float recolour;varying float vKind,vSeed;varying vec3 vCar,vWorld;`,
      )
      .replace(
        '#include <color_vertex>',
        `#include <color_vertex>
vKind=kind;vSeed=carHash(instanceMatrix[3].xz*.291+3.1);
// Only the white parts are painted.
if(kind>.5)vColor.rgb=color.rgb;
else if(recolour>.5){
  // Some of the many greys are sold as something a little livelier.
  vec3 c=vColor.rgb;float hi=max(c.r,max(c.g,c.b)),lo=min(c.r,min(c.g,c.b)),h=fract(vSeed*5.31);
  if(hi-lo<.08&&hi>.04&&hi<.55){
    if(h<.09)c=vec3(.018,.065,.17);else if(h<.15)c=vec3(.16,.014,.018);else if(h<.2)c=vec3(.016,.075,.055);
    else if(h<.3)c*=vec3(1.16,1.02,.8);else if(h<.42)c*=vec3(.82,.98,1.2);
    vColor.rgb=c;
  }
}`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        'vec3 objectNormal=texelFetch(shapes,ivec2(gl_VertexID,carStyle()*2+1),0).xyz;',
      )
      .replace(
        '#include <begin_vertex>',
        `${shapeGLSL}vCar=transformed;vWorld=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;`,
      )
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform sampler2D lampMap;uniform float lampPower,lampSize;varying float vKind,vSeed;varying vec3 vCar,vWorld;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
int made=int(vKind+.5);
float rough=.45,metal=0.,gloss=0.;
if(made==0){
  float lum=dot(diffuseColor.rgb,vec3(.3,.6,.1));
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(lum),.08)*min(1.,.64/max(lum,.001));
  // White is solid paint; silver and the dark colours carry metal flake.
  metal=lum>.5?.04:.36;rough=.36;gloss=1.;
  // Some have not been washed for a while, and all are shaded and grimed towards the sills.
  float dust=smoothstep(.6,.95,fract(vSeed*3.7)),low=1.-smoothstep(.26,.72,vCar.y);
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.11,.085),low*(.22+.3*dust)+dust*.08);
  diffuseColor.rgb*=1.-low*.3;rough+=dust*.16;
  ${fine ? '' : 'diffuseColor.rgb*=mix(.12,1.,smoothstep(.2,.44,vCar.y));'}
  ${
    fine
      ? `// Gaps round the doors and bonnet, faded out before they could shimmer
  float wz=max(fwidth(vCar.z),.004),thin=clamp(.022/wz,0.,1.),
    gap=max(max(1.-smoothstep(0.,wz*1.3,abs(vCar.z+.64)),1.-smoothstep(0.,wz*1.3,abs(vCar.z-.42))),1.-smoothstep(0.,wz*1.3,abs(vCar.z-1.36)));
  gap*=step(.77,abs(vCar.x))*step(.36,vCar.y)*step(vCar.y,1.12)*step(.45,distance(vCar.zy,vec2(1.34,.33)));
  float wx=max(fwidth(vCar.x),.004);
  gap=max(gap,(1.-smoothstep(0.,wx*1.3,abs(abs(vCar.x)-.52)))*step(.6,vCar.y)*step(vCar.z,-1.05)*step(-2.05,vCar.z));
  diffuseColor.rgb*=1.-gap*thin*.6;`
      : `// Wheel arches, painted on where the body has none cut into it.
  if(abs(vCar.x)>.6&&min(distance(vCar.zy,vec2(-1.36,.33)),distance(vCar.zy,vec2(1.34,.33)))<.41){
    diffuseColor.rgb=vec3(.008);rough=.8;metal=0.;gloss=0.;
  }`
  }
}else if(made==1){diffuseColor.rgb=vec3(.045,.07,.09);rough=.05;metal=.45;gloss=1.;}
else if(made==2){rough=.92;}
else if(made==3){rough=.3;metal=.82;gloss=.6;}
else if(made==4){rough=.62;}
else if(made==5){rough=.08;metal=.62;gloss=1.;}
else if(made==6){rough=.12;metal=.12;gloss=1.;}
else{rough=.45;}
${
  fine
    ? ''
    : `// The pillar between the doors and the wheel rims, painted where there is nothing built.
if(made==1&&abs(vCar.x)>.6&&abs(vCar.z-.37)<.055){diffuseColor.rgb=vec3(.008);rough=.5;metal=0.;gloss=.5;}
if(made==2&&min(distance(vCar.zy,vec2(-1.36,.33)),distance(vCar.zy,vec2(1.34,.33)))<.2){
  diffuseColor.rgb=vec3(.39,.41,.43);rough=.3;metal=.82;gloss=.6;
}`
}`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=metal;')
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
material.clearcoat*=gloss;
#endif`,
      )
      .replace(
        '#include <lights_fragment_maps>',
        `#include <lights_fragment_maps>
#if defined(USE_ENVMAP)
// The sky pictures have no ground. Lacquer and glass show the bright horizon above and the dark street below.
float up=inverseTransformDirection(reflect(-geometryViewDir,geometryNormal),viewMatrix).y,
  horizon=mix(.2,1.2,smoothstep(-.14,.1,up))*(1.-.25*smoothstep(.2,.9,up));
// The city's sky light is turned well down; glass and lacquer still mirror the sky.
radiance*=(made==1?2.6:1.6)*mix(1.,horizon,gloss);
#ifdef USE_CLEARCOAT
clearcoatRadiance*=2.2*horizon;
#endif
#endif`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
if(lampPower>.01){
  vec2 glow=textureLod(lampMap,vWorld.xz/lampSize+.5,0.).rg;
  vec3 n=inverseTransformDirection(normal,viewMatrix),to=inverseTransformDirection(normalize(vViewPosition),viewMatrix);
  reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(1.,.68,.37)*lampPower*(glow.g*.7+glow.r*.7)*(.35+.65*max(n.y,0.));
  // The lamps overhead show in whatever faces up at the right angle.
  reflectedLight.directSpecular+=vec3(1.,.72,.45)*lampPower*(glow.g*.3+glow.r*.9)*pow(max(reflect(-to,n).y,0.),14.)*gloss*.5;
}`,
      )
  }
  material.customProgramCacheKey = () => `parked-${coat ? 'coat' : 'plain'}-${fine ? 'fine' : 'far'}`
  return material
}

/** The same silhouette for the sun's shadow. */
function paintDepth(shape: CarShape) {
  const material = new T.MeshDepthMaterial()
  material.onBeforeCompile = (s) => {
    s.uniforms.shapes = { value: shape.shapes }
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\n${styleGLSL}`)
      .replace('#include <begin_vertex>', shapeGLSL)
  }
  material.customProgramCacheKey = () => 'parked-depth'
  return material
}

/** A soft patch under each car, drawn out away from the sun by `drop` metres. */
function shadeMaterial(map: T.Texture, drop: { value: T.Vector2 }) {
  const material = new T.MeshBasicMaterial({
    color: '#000000',
    alphaMap: map,
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  material.onBeforeCompile = (s) => {
    s.uniforms.drop = drop
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec2 drop;')
      .replace(
        '#include <project_vertex>',
        `vec4 mvPosition=instanceMatrix*vec4(transformed,1.);
mvPosition.xz+=drop*smoothstep(-.2,.2,dot(mvPosition.xz-instanceMatrix[3].xz,drop));
mvPosition=modelViewMatrix*mvPosition;gl_Position=projectionMatrix*mvPosition;`,
      )
  }
  material.customProgramCacheKey = () => 'parked-shade'
  return material
}

/** Draws the cars of `meshes` well, and the largest in the picture better still. */
export function makeNearCars(meshes: T.InstancedMesh[]) {
  const shapes: Record<Detail, CarShape> = {
    tiny: makeCarShape('tiny'),
    far: makeCarShape('far'),
    near: makeCarShape('near'),
  }
  const recolour = { value: 1 },
    asMade = { value: 0 }
  const looks = {
    tiny: paintwork(shapes.tiny, false, false, recolour),
    far: paintwork(shapes.far, false, false, recolour),
    near: paintwork(shapes.near, true, true, recolour),
    /** Low keeps the streets' colours, so nothing changes colour as it comes close. */
    low: paintwork(shapes.far, false, false, asMade),
  }
  const depths = { near: paintDepth(shapes.near), low: paintDepth(shapes.far) }

  const contact = contactShadow(),
    map = (contact.mesh.material as T.MeshBasicMaterial).alphaMap!,
    drop = { value: new T.Vector2() }
  const patch = new T.PlaneGeometry(2.36, 5.1).rotateX(-Math.PI / 2).translate(0, 0.04, 0.02)
  const shades = { far: shadeMaterial(map, drop), near: shadeMaterial(map, { value: new T.Vector2() }) }
  /** Shares the cars' own places, so a car that is moved takes its shadow with it. */
  const shadow = (of: T.InstancedMesh, material: T.Material) => {
    const under = new T.InstancedMesh(patch, material, of.instanceMatrix.count)
    under.instanceMatrix = of.instanceMatrix
    under.count = of.count
    under.name = 'parked contact'
    under.renderOrder = -10
    of.add(under)
    return under
  }

  const mesh = new T.InstancedMesh(shapes.near.geometry, looks.near, MOST)
  mesh.name = 'parked near'
  mesh.count = 0
  mesh.castShadow = mesh.receiveShadow = true
  mesh.customDepthMaterial = depths.near
  mesh.frustumCulled = false
  mesh.renderOrder = -12
  mesh.setColorAt(0, new T.Color())
  const under = shadow(mesh, shades.near)
  under.frustumCulled = false

  /**
   * The streets' own mesh of each tile draws its nearer cars, a child of it the distant ones. Cars move between
   * the two, and to the near mesh, by their place in the list.
   */
  const tone = new T.Color()
  const tiles = meshes.map((o) => {
    const total = o.count,
      all = (o.instanceMatrix.array as Float32Array).slice(),
      tones = new Float32Array(total * 3),
      box = new T.Box3(),
      p = new T.Vector3()
    for (let i = 0; i < total; i++) {
      box.expandByPoint(p.fromArray(all, i * 16 + 12))
      o.getColorAt(i, tone)
      tone.toArray(tones, i * 3)
    }
    if (!o.instanceColor) o.setColorAt(0, tone)
    // Measured while every car is still in it, for whoever asks later
    o.computeBoundingBox()
    const ball = (o.boundingSphere ?? box.getBoundingSphere(new T.Sphere())).clone()
    const rest = new T.InstancedMesh(shapes.tiny.geometry, looks.tiny, total)
    rest.name = 'parked distant'
    rest.setColorAt(0, tone)
    rest.count = 0
    rest.visible = false
    rest.receiveShadow = true
    rest.renderOrder = o.renderOrder
    rest.boundingSphere = ball
    o.add(rest)
    const soft = shadow(o, shades.far),
      softRest = shadow(rest, shades.far)
    soft.visible = false
    soft.boundingSphere = softRest.boundingSphere = ball.clone()
    soft.boundingSphere.radius += 3
    /** How each car is drawn now: 0 by the tile's own mesh, 1 as a distant car, 2 by the near mesh */
    const drawn = new Uint8Array(total)
    return { mesh: o, rest, soft, softRest, all, tones, drawn, box, geometry: o.geometry, material: o.material }
  })
  type Tile = (typeof tiles)[number]

  const from = new T.Vector3(1e9, 0, 0),
    looked = new T.Vector3(),
    m4 = new T.Matrix4(),
    frustum = new T.Frustum(),
    ball = new T.Sphere()
  /** Puts each car of a tile into the mesh that is to draw it, if any has changed. */
  function deal(t: Tile, eye: T.Vector3, reach: number, full: Set<number> | undefined) {
    const { all, drawn, mesh: o, rest } = t
    let changed = false
    for (let i = 0; i < drawn.length; i++) {
      let to = 0
      if (full?.has(i)) to = 2
      else if (reach < Infinity) {
        const d = Math.hypot(all[i * 16 + 12] - eye.x, all[i * 16 + 13] - eye.y, all[i * 16 + 14] - eye.z)
        // A little slack, so a car at the limit does not flicker between the two. Nor does one well off the
        // screen need more than the simple body.
        ball.center.set(all[i * 16 + 12], all[i * 16 + 13], all[i * 16 + 14])
        if (d > reach * (drawn[i] === 1 ? 0.95 : 1.05) || (lens && !frustum.intersectsSphere(ball))) to = 1
      }
      if (to !== drawn[i]) {
        drawn[i] = to
        changed = true
      }
    }
    if (!changed) return
    const into = [o, rest],
      counts = [0, 0]
    for (let i = 0; i < drawn.length; i++) {
      const to = drawn[i]
      if (to === 2) continue
      const at = counts[to]++
      ;(into[to].instanceMatrix.array as Float32Array).set(all.subarray(i * 16, i * 16 + 16), at * 16)
      ;(into[to].instanceColor!.array as Float32Array).set(t.tones.subarray(i * 3, i * 3 + 3), at * 3)
    }
    into.forEach((m, k) => {
      m.count = counts[k]
      m.instanceMatrix.needsUpdate = m.instanceColor!.needsUpdate = true
    })
    t.soft.count = counts[0]
    t.softRest.count = counts[1]
    rest.visible = counts[1] > 0
  }

  // ---- what the main camera saw last
  const seen = new T.Matrix4(),
    facing = new T.Vector3()
  let lens = 0,
    sun: T.DirectionalLight | undefined
  mesh.onBeforeRender = (_renderer, scene, camera) => {
    if (!(camera instanceof T.PerspectiveCamera)) return
    seen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    lens = camera.projectionMatrix.elements[5]
    camera.getWorldDirection(facing)
    sun ??= scene.children.find((o): o is T.DirectionalLight => o instanceof T.DirectionalLight && o.castShadow)
    if (!sun) return
    const d = way.subVectors(sun.position, sun.target.position).normalize()
    // Longer and fainter as the sun sinks, and next to nothing by moonlight
    drop.value
      .set(-d.x, -d.z)
      .multiplyScalar(0.75 / Math.max(0.3, d.y))
      .clampLength(0, 1.5)
      .multiplyScalar(Math.min(1, sun.intensity / 2.5))
  }
  const way = new T.Vector3()

  let lastLens = -1,
    lastLow = false,
    disposed = false
  const isLow = () => {
    for (let o: T.Object3D | null = mesh; o; o = o.parent)
      if (o.userData.lean !== undefined) return o.userData.lean === true
    return false
  }
  /** The tile's own mesh carries the better body, or on Low what the streets gave it. */
  function dress(low: boolean) {
    for (const t of tiles) {
      t.mesh.geometry = low ? t.geometry : shapes.far.geometry
      t.mesh.material = low ? t.material : looks.far
      t.soft.visible = !low
    }
  }
  return {
    mesh,
    update(eye: T.Vector3) {
      const low = isLow()
      dress(low)
      const focal = lens || 2.25
      if (
        low === lastLow &&
        from.distanceToSquared(eye) < 36 &&
        Math.abs(focal - lastLens) < lastLens * 0.12 &&
        // About eight degrees through an ordinary lens, and less as the lens gets longer
        looked.dot(facing) > (lens ? 1 - 0.01 * Math.min(1, (2.25 / lens) ** 2) : -2)
      )
        return
      from.copy(eye)
      looked.copy(facing)
      lastLens = focal
      lastLow = low
      const shape = low ? shapes.far : shapes.near
      mesh.geometry = shape.geometry
      mesh.material = low ? looks.low : looks.near
      mesh.customDepthMaterial = low ? depths.low : depths.near
      const reach = (LONG * focal) / (2 * FULL),
        found: { d: number; k: number; i: number }[] = []
      if (lens) frustum.setFromProjectionMatrix(seen)
      // Room for the camera to travel and turn before the next look
      ball.radius = 14
      tiles.forEach(({ all, box }, k) => {
        if (box.distanceToPoint(eye) > reach) return
        for (let i = 0; i < all.length; i += 16) {
          const d = Math.hypot(all[i + 12] - eye.x, all[i + 13] - eye.y, all[i + 14] - eye.z)
          if (d >= reach) continue
          ball.center.set(all[i + 12], all[i + 13], all[i + 14])
          if (!lens || frustum.intersectsSphere(ball)) found.push({ d, k, i: i / 16 })
        }
      })
      found.sort((a, b) => a.d - b.d).splice(low ? FEW : MOST)
      const full = new Map<number, Set<number>>()
      found.forEach(({ k, i }, n) => {
        mesh.setMatrixAt(n, m4.fromArray(tiles[k].all, i * 16))
        mesh.setColorAt(n, tone.fromArray(tiles[k].tones, i * 3))
        full.get(k)?.add(i) ?? full.set(k, new Set([i]))
      })
      mesh.count = under.count = found.length
      mesh.instanceMatrix.needsUpdate = mesh.instanceColor!.needsUpdate = true
      const distant = low ? Infinity : (LONG * focal) / (2 * TINY)
      // Generous, for the rear monitor, which looks a little wider than the main view
      ball.radius = 40
      tiles.forEach((t, k) => deal(t, eye, distant, full.get(k)))
    },
    dispose() {
      if (disposed) return
      disposed = true
      for (const t of tiles) {
        // Everything back into the streets' own mesh, in its first order
        deal(t, from, Infinity, undefined)
        t.soft.removeFromParent()
        t.soft.dispose()
        t.softRest.dispose()
        t.rest.removeFromParent()
        t.rest.dispose()
        t.mesh.geometry = t.geometry
        t.mesh.material = t.material
      }
      under.dispose()
      mesh.dispose()
      for (const s of Object.values(shapes)) {
        s.geometry.dispose()
        s.shapes.dispose()
      }
      for (const m of [...Object.values(looks), ...Object.values(depths), ...Object.values(shades)]) m.dispose()
      patch.dispose()
      contact.release()
    },
  }
}
