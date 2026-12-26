/** One shared program for every painted part: moving parts, lamps, dirt and burn damage. */
import * as T from 'three'
import type { Skin } from './sheet'

export const PARTS = 14
const noise = `
float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float vn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
`
export type Uniforms = {
  uPart: { value: T.Matrix4[] }
  uHurt: { value: number }
  uSize: { value: number }
  uTint: { value: T.Color }
  uDirt: { value: T.Vector4 }
  uLamp: { value: Float32Array }
}
const blank = new T.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1)
blank.needsUpdate = true

/** dirt: strength, height below which road dust gathers, noise frequency, wreck rust */
export function surface(skin: Skin, size: number, dirt: [number, number, number, number], bump = 1) {
  const uniforms: Uniforms = {
    uPart: { value: Array.from({ length: PARTS }, () => new T.Matrix4()) },
    uHurt: { value: 0 },
    uSize: { value: size },
    uTint: { value: new T.Color('#ffffff') },
    uDirt: { value: new T.Vector4(...dirt) },
    uLamp: { value: new Float32Array(6) },
  }
  // Clear coat carries the sky's reflection over the paint; it is masked off rubber, dust and burns below.
  const material = new T.MeshPhysicalMaterial({
    clearcoat: 1,
    clearcoatRoughness: 0.07,
    map: skin.map,
    bumpMap: skin.data,
    bumpScale: bump,
    emissiveMap: skin.glow ?? blank,
    emissive: '#ffffff',
    vertexColors: true,
    side: T.DoubleSide,
    shadowSide: T.DoubleSide,
  })
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 surf;attribute float part;uniform mat4 uPart[${PARTS}];uniform float uHurt,uSize;varying vec4 vSurf;varying vec3 vObj,vFace;${noise}`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>\nmat4 rig=uPart[int(part+.5)];vFace=objectNormal;objectNormal=mat3(rig)*objectNormal;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
vSurf=surf;vObj=position;transformed=(rig*vec4(transformed,1.)).xyz;
if(uHurt>.5){float k=smoothstep(.5,1.,uHurt);vec3 q=position*5./uSize;
transformed+=(vec3(vn(q),vn(q+17.3),vn(q+31.7))-.5)*uSize*.05*k+(vec3(vn(q*4.),vn(q*4.+7.),vn(q*4.+3.))-.5)*uSize*.014*k;}`,
      )
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform float uHurt,uSize;uniform vec3 uTint;uniform vec4 uDirt;uniform float uLamp[6];varying vec4 vSurf;varying vec3 vObj,vFace;${noise}`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
vec3 dt=texture2D(bumpMap,vBumpMapUv).rgb;
diffuseColor.rgb*=mix(vec3(1.),uTint,dt.b*vSurf.w);
// Real paint is greyer than a colour picker, and even white only returns about two thirds of the light.
float lum=dot(diffuseColor.rgb,vec3(.3,.6,.1));
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(lum),.16)*min(1.,.6/max(lum,.001));
float rough=vSurf.x*dt.g,metal=vSurf.y;
vec3 np=vObj*uDirt.z;
// Dirt finer than a pixel is left out.
float px=length(fwidth(np)),grime=vn(np)*.5+(px<.5?vn(np*3.1)*.3:.15)+(px<.12?vn(np*vec3(11.,7.,11.))*.2:.1);
diffuseColor.rgb*=1.+(grime-.5)*uDirt.x;
rough=clamp(rough+(grime-.5)*uDirt.x*.45*smoothstep(.02,.3,rough),.03,1.);
float glassy=1.-smoothstep(.1,.16,vSurf.x*dt.g);
float dirty=0.;
if(uDirt.y>0.){
// Road film thickens towards the sills, mud is thrown in blots behind that, and dust settles on flat tops.
float wide=vn(vObj*vec3(2.3,4.,1.1)),dust=smoothstep(uDirt.y*1.8,uDirt.y*.2,vObj.y+(wide-.5)*.45)*(.45+.55*grime);
float mud=px<.3?smoothstep(.62,.8,vn(vObj*vec3(13.,17.,7.))*.6+wide*.4)*smoothstep(uDirt.y*1.4,uDirt.y*.3,vObj.y):0.;
float side=1.-abs(vFace.y);
float run=vn(vec3(vObj.x*11.,vObj.y*.7,vObj.z*11.));
diffuseColor.rgb*=1.-side*smoothstep(.45,.9,run)*.13*step(px,.4)*(1.-glassy);
float top=smoothstep(.75,.98,vFace.y)*(.04+.2*wide)*(1.-glassy);
dirty=clamp(dust*.8+mud*.6+top,0.,.88)*(1.-glassy*.6);
diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(.19,.16,.12),vec3(.075,.058,.042),mud),dirty);rough=mix(rough,.93,dirty);}
// Where a panel turns sharply the paint chips to primer and the corner catches more light.
float bend=length(fwidth(normalize(vFace)))/max(length(fwidth(vObj)),1e-4);
float worn=smoothstep(5.,18.,bend)*step(vSurf.x,.6)*(1.-glassy)*step(px,.25);
diffuseColor.rgb*=1.+worn*.16;
diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.13,.12,.11),worn*smoothstep(.66,.74,vn(vObj*37.)));
if(glassy>.5){diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.09,.14,.17),.45);rough=.035;metal=max(metal,.34);}
float burn=0.;
if(uHurt>.02){vec3 q=vObj*7./uSize;
// Fire spreads outward from one seat of damage, broken up by noise at three scales.
float seat=1.-clamp(length(vObj-vec3(.05,.1,-.12)*uSize)/(uSize*.62),0.,1.);
float n=seat*.52+(vn(q*.8)*.5+vn(q*3.3)*.3+vn(vObj*2.3)*.2)*.48;
if(uHurt>.7&&glassy>.5&&vn(q*2.6)<.35+uHurt*.45)discard;
burn=smoothstep(-.06,.3,n-(.82-uHurt*.98));
float ash=smoothstep(.4,.8,vn(q*2.1+5.)*.5+vn(q*11.)*.25+vn(q*29.)*.25);
vec3 soot=mix(vec3(.012,.011,.01),vec3(.045,.042,.04),vn(q*17.));
float late=smoothstep(.75,1.,uHurt);
vec3 rust=mix(vec3(.085,.041,.022),vec3(.035,.022,.016),vn(q*6.)*.6+vn(q*31.)*.4);
soot=mix(soot,rust,late*uDirt.w*smoothstep(.15,.85,vn(q*1.7+9.)*.6+vn(q*14.)*.4));
soot=mix(soot,vec3(.15,.143,.13),ash*late*.5);
float rim=smoothstep(0.,.35,burn)*(1.-smoothstep(.35,.95,burn));
diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.3,.268,.24),rim);
diffuseColor.rgb=mix(diffuseColor.rgb,soot,smoothstep(.2,1.,burn)*.97);
rough=mix(rough,.94,burn);metal*=1.-burn*.8;}
if(!gl_FrontFacing&&vSurf.x*dt.g>.1)diffuseColor.rgb*=.45;`,
      )
      .replace(
        '#include <clearcoat_normal_fragment_maps>',
        `#include <clearcoat_normal_fragment_maps>
// Orange peel: the faint ripple of sprayed paint, only where it is bigger than a pixel.
{vec3 p=vObj*34.;if(length(fwidth(p))<.7)clearcoatNormal=normalize(clearcoatNormal+(vec3(vn(p),vn(p+5.),vn(p+9.))-.5)*.05);}`,
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
material.clearcoat*=step(vSurf.x,.6)*(1.-burn)*(1.-dirty);
material.clearcoatRoughness=clamp(material.clearcoatRoughness+(grime-.5)*.09,.03,.3);`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=rough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=metal;')
      .replace(
        '#include <emissivemap_fragment>',
        `vec4 glowTexel=texture2D(emissiveMap,vEmissiveMapUv);
float alive=(1.-burn)*step(uHurt,.7);
totalEmissiveRadiance=glowTexel.rgb*glowTexel.rgb*uLamp[1]*alive;
int kind=int(vSurf.z+.5);
if(kind>0){float g=uLamp[kind];
if(kind==4)totalEmissiveRadiance+=vec3(1.,.2,.035)*g*g*(.12+.5*pow(abs(dot(normal,normalize(vViewPosition))),2.))*(.6+.8*vn(vObj*9.));
else totalEmissiveRadiance+=vColor.rgb*vColor.rgb*g*alive;}`,
      )
      // Heat for the infrared camera travels as a negative alpha: engines and brakes low down, fire hottest.
      .replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
gl_FragColor.a=-(.3+.45*smoothstep(1.3,.25,vObj.y)+.25*vn(vObj*1.7)-.2*glassy+burn*.6);`,
      )
  }
  material.customProgramCacheKey = () => 'strike-craft-coat'
  return { material, uniforms }
}

/** Clear glass whose reflections stay opaque while the body of the pane is see-through. */
export function glass(colour = '#0d1512', opacity = 0.3) {
  const m = new T.MeshStandardMaterial({
    color: colour,
    roughness: 0.035,
    metalness: 0,
    transparent: true,
    opacity,
    depthWrite: false,
    side: T.FrontSide,
    envMapIntensity: 1.25,
  })
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <opaque_fragment>',
      `vec3 shine=reflectedLight.directSpecular+reflectedLight.indirectSpecular;
float f=pow(1.-abs(dot(normal,normalize(vViewPosition))),3.);
diffuseColor.a=clamp(diffuseColor.a+f*.45+max(shine.r,max(shine.g,shine.b))*.9,0.,1.);
#include <opaque_fragment>`,
    )
  }
  m.customProgramCacheKey = () => 'strike-glass'
  return m
}

/** Exhaust flame cone. uv.x around, uv.y along; throttle drives length and shock diamonds. */
export function flame() {
  return new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.CustomBlending,
    blendSrc: T.OneFactor,
    blendDst: T.OneMinusSrcAlphaFactor,
    side: T.DoubleSide,
    uniforms: { power: { value: 0 }, time: { value: 0 } },
    vertexShader: `varying vec2 vUv;varying float vEdge;uniform float power,time;
void main(){vUv=uv;vec3 p=position;float l=power*(.93+.07*sin(time*61.+p.x*9.));p.z=position.z+uv.y*l*(uv.x>1.5?.55:1.)*5.2;
vec4 v=modelViewMatrix*vec4(p,1.);vec3 n=normalize(normalMatrix*normal);vEdge=abs(dot(n,normalize(-v.xyz)));gl_Position=projectionMatrix*v;}`,
    // Hot blue close to the nozzle, orange where the gas has cooled. Partly opaque, so a bright sky behind cannot wash it out.
    fragmentShader: `varying vec2 vUv;varying float vEdge;uniform float power,time;
void main(){float y=vUv.y,core=step(1.5,vUv.x),x=y*(core>.5?.55:1.);
float ring=.5+.5*cos(x*46.-1.2);float diamonds=ring*ring*ring*exp(-x*3.4);
vec3 body=mix(vec3(.045,.13,.95),vec3(.42,.16,.42),smoothstep(.02,.3,x));body=mix(body,vec3(1.,.30,.045),smoothstep(.16,.55,x));
vec3 c=mix(body*.75,body*.45+vec3(.30,.34,.75)*exp(-x*9.)*.45+mix(vec3(.40,.50,1.),vec3(1.,.5,.17),smoothstep(0.,.3,x))*diamonds*1.05,core);
float a=pow(1.-y,1.6)*smoothstep(0.,mix(.85,.45,core),vEdge)*(.9+.1*sin(time*90.+y*31.))*smoothstep(.02,.35,power);
gl_FragColor=vec4(c*(.55+.75*power),1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
gl_FragColor=vec4(gl_FragColor.rgb*a,a*.42);
}`,
  })
}
export function blur() {
  return new T.MeshBasicMaterial({
    color: '#16181a',
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    side: T.DoubleSide,
  })
}

/** A soft dark patch under a parked or driving vehicle. The sun's shadow alone leaves it floating at range. */
let contact: { geometry: T.PlaneGeometry; material: T.MeshBasicMaterial; users: number } | null = null
export function contactShadow() {
  if (!contact) {
    const n = 64,
      data = new Uint8Array(n * n * 4)
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        // Distance outside a rounded rectangle that covers the middle two thirds.
        const u = Math.max(0, Math.abs(((x + 0.5) / n) * 2 - 1) - 0.5),
          v = Math.max(0, Math.abs(((y + 0.5) / n) * 2 - 1) - 0.62)
        const a = Math.max(0, 1 - Math.hypot(u / 0.5, v / 0.38))
        data.set([0, Math.round(255 * a ** 1.6), 0, 255], (y * n + x) * 4)
      }
    const map = new T.DataTexture(data, n, n)
    map.magFilter = T.LinearFilter
    map.minFilter = T.LinearMipmapLinearFilter
    map.generateMipmaps = true
    map.needsUpdate = true
    contact = {
      geometry: new T.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      material: new T.MeshBasicMaterial({
        color: '#000000',
        alphaMap: map,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
      users: 0,
    }
  }
  const held = contact
  held.users++
  return {
    mesh: new T.Mesh(held.geometry, held.material),
    release() {
      if (--held.users > 0) return
      held.geometry.dispose()
      held.material.alphaMap!.dispose()
      held.material.dispose()
      if (contact === held) contact = null
    },
  }
}

/** The thin haze a small piston engine drags behind it, with a sun glint that stays a few pixels wide. */
export function wake(at: [number, number, number], length: number, width: number) {
  const pos: number[] = [],
    uv: number[] = [],
    ix: number[] = []
  // Two crossed ribbons, so it reads from above and from the side.
  for (const [ax, ay] of [
    [1, 0],
    [0, 1],
  ]) {
    const o = pos.length / 3
    for (let i = 0; i <= 8; i++) {
      const t = i / 8,
        w = width * (0.25 + t * 1.6)
      for (const q of [-1, 1]) {
        pos.push(at[0] + ax * w * q, at[1] + ay * w * q, at[2] + t * length)
        uv.push(q, t)
      }
      if (i) ix.push(o + i * 2 - 2, o + i * 2 - 1, o + i * 2, o + i * 2, o + i * 2 - 1, o + i * 2 + 1)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(pos, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.setIndex(ix)
  const time = { value: 0 }
  const smoke = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.DoubleSide,
    uniforms: { time },
    // The haze wanders further from the straight line the longer it has hung there.
    vertexShader: `uniform float time;varying vec2 q;void main(){q=uv;vec3 p=position;
p.x+=sin(uv.y*13.-time*5.)*uv.y*.55;p.y+=sin(uv.y*9.-time*4.+2.)*uv.y*.4;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);}`,
    fragmentShader: `uniform float time;varying vec2 q;void main(){
float puff=.72+.28*sin(q.y*19.-time*23.+q.x*3.)*sin(q.y*7.-time*11.);
float a=(1.-q.x*q.x)*pow(max(0.,1.-q.y),1.3)*smoothstep(0.,.05,q.y)*puff*.66;
gl_FragColor=vec4(vec3(.78,.76,.72),a);
#include <colorspace_fragment>
}`,
  })
  const spark = new T.BufferGeometry()
  spark.setAttribute('position', new T.Float32BufferAttribute(at, 3))
  const glint = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    uniforms: { time },
    vertexShader: `uniform float time;varying float k;void main(){vec4 v=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*v;
k=.55+.45*pow(.5+.5*sin(time*9.+modelMatrix[3].x*.13),6.);gl_PointSize=mix(3.,10.,smoothstep(40.,300.,-v.z));}`,
    fragmentShader: `varying float k;void main(){float r=length(gl_PointCoord*2.-1.);float a=max(0.,1.-r);gl_FragColor=vec4(vec3(1.,.78,.52)*min(1.,a*a*2.4)*k,1.);}`,
  })
  const trail = new T.Mesh(geometry, smoke),
    point = new T.Points(spark, glint)
  trail.name = 'wake'
  trail.add(point)
  return {
    mesh: trail,
    time,
    dispose() {
      geometry.dispose()
      spark.dispose()
      smoke.dispose()
      glint.dispose()
    },
  }
}
