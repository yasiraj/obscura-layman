/** Instanced, GPU-animated people. One draw call per person model and detail level. */
import * as T from 'three'
import { makeView, type Visible } from './city/view'

export type ClipName = 'walk' | 'run' | 'idle' | 'talk' | 'phone' | 'crouch' | 'limp' | 'fallBack' | 'fallFront'
type Clip = { from: number; steps: number; seconds: number; metres: number; heading: number }
type Person = {
  name: string
  role: 'civilian' | 'worker' | 'soldier'
  vertices: number
  frames: number
  clips: Record<ClipName, Clip>
  position: number
  normal: number
  uv: number
  joints: number
  weight: number
  near: number
  nearCount: number
  far: number
  farCount: number
  motion: number
}
export type Pack = { atlas: [number, number]; bones: string[]; people: Person[] }

export type Actor = {
  model: number
  x: number
  y: number
  z: number
  heading: number
  clip: ClipName
  /** Seconds into the clip. Falls hold their last frame. */
  phase: number
  scale: number
  /** 0 clean, 1 heavily wounded */
  wound: number
  /** Body heat for the infrared camera */
  heat: number
  hidden?: boolean
  /** The clip on screen and its time. It follows `clip` once an earlier fade has ended. */
  shown?: ClipName
  at?: number
  /** The clip being faded out, its time, and how much of it is left (1 to 0) */
  old?: ClipName
  oldAt?: number
  mix?: number
  /** Drawn with the detailed model in the last frame */
  close?: boolean
}

/** Lamp light on the ground: picture (red), strength, and the width in metres it covers. */
export type Street = { map: { value: T.Texture }; power: { value: number }; size: { value: number } }

const head = `
uniform sampler2D motion;
attribute vec4 place;
attribute vec4 act;
attribute vec4 look;
attribute vec2 joints;
attribute float weight;
varying vec2 vLook;
varying vec3 vBody;
varying vec4 vStreet;
mat4 boneAt(float joint, float row){
  int x=int(joint)*3; int y=int(row);
  vec4 a=texelFetch(motion,ivec2(x,y),0),b=texelFetch(motion,ivec2(x+1,y),0),c=texelFetch(motion,ivec2(x+2,y),0);
  return mat4(a.x,b.x,c.x,0.,a.y,b.y,c.y,0.,a.z,b.z,c.z,0.,a.w,b.w,c.w,1.);
}
mat4 personMatrix(){
  mat4 a=boneAt(joints.x,act.x)*weight+boneAt(joints.y,act.x)*(1.-weight);
  mat4 b=boneAt(joints.x,act.y)*weight+boneAt(joints.y,act.y)*(1.-weight);
  mat4 skin=a*(1.-act.z)+b*act.z;
  if(look.w>0.){
    // look.z holds both rows of the outgoing pose and the step between them, look.w its weight.
    float rows=floor(look.z),r0=floor(rows/512.),r1=rows-r0*512.,t=look.z-rows;
    mat4 o=(boneAt(joints.x,r0)*weight+boneAt(joints.y,r0)*(1.-weight))*(1.-t)
      +(boneAt(joints.x,r1)*weight+boneAt(joints.y,r1)*(1.-weight))*t;
    skin=skin*(1.-look.w)+o*look.w;
  }
  float s=sin(place.w),c=cos(place.w),k=act.w;
  mat4 world=mat4(c*k,0.,-s*k,0., 0.,k,0.,0., s*k,0.,c*k,0., place.xyz,1.);
  return world*skin;
}
`
function patch(
  material: T.Material,
  motion: T.Texture,
  colour: boolean,
  infra: { value: number } = { value: 0 },
  street?: Street,
) {
  material.onBeforeCompile = (s) => {
    s.uniforms.motion = { value: motion }
    s.uniforms.infra = infra
    if (street)
      Object.assign(s.uniforms, { streetMap: street.map, streetPower: street.power, streetSize: street.size })
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + head)
      .replace(
        '#include <beginnormal_vertex>',
        'mat4 personM=personMatrix();\nvec3 objectNormal=normalize(mat3(personM)*normal);',
      )
      .replace(
        '#include <begin_vertex>',
        (colour ? '' : 'mat4 personM=personMatrix();\n') +
          'vBody=position;vLook=look.xy;\nvec3 transformed=(personM*vec4(position,1.)).xyz;vStreet=vec4(transformed,transformed.y-place.y);',
      )
    if (!colour) return
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec2 vLook;varying vec3 vBody;varying vec4 vStreet;uniform float infra,streetPower,streetSize;uniform sampler2D streetMap;
float blot(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
 #define H(o) fract(sin(dot(i+o,vec3(12.98,78.23,37.71)))*43758.54)
 return mix(mix(mix(H(vec3(0,0,0)),H(vec3(1,0,0)),f.x),mix(H(vec3(0,1,0)),H(vec3(1,1,0)),f.x),f.y),
  mix(mix(H(vec3(0,0,1)),H(vec3(1,0,1)),f.x),mix(H(vec3(0,1,1)),H(vec3(1,1,1)),f.x),f.y),f.z);}`,
      )
      .replace(
        '#include <map_fragment>',
        `#include <map_fragment>
float stain=smoothstep(1.02-vLook.x*.62,1.12-vLook.x*.55,blot(vBody*.075)*.7+blot(vBody*.21)*.4);
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.105,.006,.004),stain*step(.01,vLook.x)*.93);`,
      )
      .replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
if(streetPower>.01){
 // Lamps overhead and lit shop fronts: brightness from the city's light map, direction from which way it grows brighter.
 vec2 u=vStreet.xz/streetSize+.5;float e=5./streetSize,m=texture2D(streetMap,u).r;
 vec2 g=vec2(texture2D(streetMap,u+vec2(e,0.)).r-m,texture2D(streetMap,u+vec2(0.,e)).r-m)*2.2;
 vec3 n=inverseTransformDirection(normal,viewMatrix),l=normalize(vec3(g.x,.55,g.y));
 float wrap=clamp(dot(n,l)*.6+.4,0.,1.),rim=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
 reflectedLight.directDiffuse+=diffuseColor.rgb*vec3(1.,.72,.44)*streetPower*((.2+2.*m)*wrap*(.75+.25*smoothstep(0.,1.7,vStreet.w))+rim*.22*(.25+m));
}`,
      )
      .replace(
        '#include <opaque_fragment>',
        'outgoingLight=mix(outgoingLight,vec3(1.9)*vLook.y*(.72+.28*normal.z),infra);\n#include <opaque_fragment>',
      )
      // The city camera reads body heat from a negative alpha.
      .replace(
        '#include <dithering_fragment>',
        '#include <dithering_fragment>\ngl_FragColor.a=mix(1.,-1.,vLook.y);',
      )
  }
  material.customProgramCacheKey = () => 'crowd' + colour
}

export function makeCrowd(pack: Pack, data: ArrayBuffer, atlases: T.Texture[], capacity = 260) {
  const root = new T.Group()
  const infra = { value: 0 },
    view = makeView()
  const dark = new T.DataTexture(new Uint8Array([90, 0, 0, 255]), 1, 1)
  dark.needsUpdate = true
  const street: Street = { map: { value: dark }, power: { value: 0 }, size: { value: 1 } }
  /** A scenery group may offer its lamp light as `userData.street`; people then stand in it. */
  const findStreet = (scene: T.Object3D) => {
    let found: Street | undefined
    for (const o of scene.children) if (o.userData.street) found = o.userData.street
    street.map.value = found?.map.value ?? dark
    street.size.value = found?.size.value ?? 1
    street.power.value = found?.power.value ?? 0
  }
  const width = pack.bones.length * 3
  const sets = pack.people.map((p, index) => {
    const motion = new T.DataTexture(
      new Uint16Array(data, p.motion, width * 4 * p.frames),
      width,
      p.frames,
      T.RGBAFormat,
      T.HalfFloatType,
    )
    motion.needsUpdate = true
    const map = atlases[index]
    map.colorSpace = T.SRGBColorSpace
    map.flipY = false
    map.anisotropy = 4
    const material = new T.MeshStandardMaterial({ map, roughness: 0.86, alphaTest: 0.45, side: T.DoubleSide })
    patch(material, motion, true, infra, street)
    const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking })
    patch(depth, motion, false)
    const shared = {
      position: new T.BufferAttribute(new Float32Array(data, p.position, p.vertices * 3), 3),
      normal: new T.BufferAttribute(new Int8Array(data, p.normal, p.vertices * 3), 3, true),
      uv: new T.BufferAttribute(new Uint16Array(data, p.uv, p.vertices * 2), 2, true),
      joints: new T.BufferAttribute(new Uint8Array(data, p.joints, p.vertices * 2), 2),
      weight: new T.BufferAttribute(new Uint8Array(data, p.weight, p.vertices), 1, true),
    }
    const levels = (
      [
        ['near', p.nearCount],
        ['far', p.farCount],
      ] as const
    ).map(([level, count]) => {
      const geometry = new T.InstancedBufferGeometry()
      for (const [k, a] of Object.entries(shared)) geometry.setAttribute(k, a)
      geometry.setIndex(new T.BufferAttribute(new Uint16Array(data, p[level], count), 1))
      const buffers = ['place', 'act', 'look'].map((name) => {
        const a = new T.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
        a.setUsage(T.DynamicDrawUsage)
        geometry.setAttribute(name, a)
        return a
      })
      geometry.instanceCount = 0
      const mesh = new T.Mesh(geometry, material)
      mesh.customDepthMaterial = depth
      mesh.frustumCulled = false
      mesh.onBeforeRender = (r, scene, camera) => (findStreet(scene), view.learn(r, camera))
      mesh.castShadow = true
      mesh.receiveShadow = true
      root.add(mesh)
      return { mesh, geometry, buffers }
    })
    return { person: p, levels, own: [motion, material, depth] }
  })

  // Rows of a clip at a time, and the step between them
  let row0 = 0,
    row1 = 0,
    between = 0
  function rows(c: Clip, clip: ClipName, phase: number) {
    const once = clip === 'fallBack' || clip === 'fallFront'
    const at = (phase / c.seconds) * (once ? c.steps - 1 : c.steps)
    const f = once ? Math.min(c.steps - 1, at) : ((at % c.steps) + c.steps) % c.steps
    const f0 = Math.min(c.steps - 1, Math.floor(f))
    row0 = c.from + f0
    row1 = c.from + (once ? Math.min(c.steps - 1, f0 + 1) : (f0 + 1) % c.steps)
    between = f - f0
  }

  /** Copy the living scene into the instance buffers. `near` is the detailed-model radius. */
  function update(
    actors: Actor[],
    eye: T.Vector3,
    near = 60,
    limit = 900,
    escort?: Visible | null,
    extras: Actor[] = [],
  ) {
    for (const s of sets) for (const l of s.levels) l.geometry.instanceCount = 0
    view.aim(eye)
    for (let n = 0; n < actors.length + extras.length; n++) {
      const a = n < actors.length ? actors[n] : extras[n - actors.length]
      if (a.hidden) continue
      const d = Math.hypot(a.x - eye.x, a.y - eye.y, a.z - eye.z)
      // The margin keeps the long evening shadow of someone just outside the picture.
      const primary = d <= limit && view.sees(a.x, a.y + 1, a.z, 14)
      if (!primary && !escort?.(a.x, a.y + 1, a.z, 4)) continue
      const { person, levels } = sets[a.model]
      // Leaving takes a little more distance than entering, so nobody flickers between the two models.
      a.close = primary && d < near * (a.close ? 1.06 : 0.97)
      const level = levels[a.close ? 0 : 1]
      const i = level.geometry.instanceCount
      if (i >= capacity) continue
      level.geometry.instanceCount = i + 1
      const clip = a.shown ?? a.clip,
        c = person.clips[clip]
      const [place, act, look] = level.buffers
      // Every clip already faces +Z. The pack's own `heading` is drift in clips that stand still, so it is not used.
      place.setXYZW(i, a.x, a.y, a.z, a.heading)
      rows(c, clip, a.at ?? a.phase)
      act.setXYZW(i, row0, row1, between, a.scale)
      let z = 0,
        w = 0
      const mix = a.mix ?? 0
      if (a.old && mix > 0) {
        rows(person.clips[a.old], a.old, a.oldAt ?? 0)
        // Three numbers in one float: 9 bits a row, 6 for the step between them.
        z = row0 * 512 + row1 + Math.floor(between * 63.99) / 64
        w = mix * mix * (3 - 2 * mix)
      }
      look.setXYZW(i, a.wound, a.heat, z, w)
    }
    for (const s of sets)
      for (const l of s.levels) {
        const n = l.geometry.instanceCount
        l.mesh.visible = n > 0
        if (!n) continue
        for (const b of l.buffers) {
          b.clearUpdateRanges()
          b.addUpdateRange(0, n * 4)
          b.needsUpdate = true
        }
      }
  }
  /** Ground speed at which the feet do not slide. */
  const stride = (model: number, clip: ClipName) => {
    const c = pack.people[model].clips[clip]
    return c.metres / c.seconds
  }
  /** The body pictures belong to the loaded assets and stay. */
  function dispose() {
    dark.dispose()
    for (const s of sets) {
      for (const l of s.levels) l.geometry.dispose()
      for (const o of s.own) o.dispose()
    }
  }
  return { root, update, stride, infra, people: pack.people, dispose }
}
export type Crowd = ReturnType<typeof makeCrowd>
