/**
 * City palettes and the one material every metro building shares. Windows, frames, shutters, shopfronts,
 * roof tiles and lamps are painted per pixel; damage and collapse come from a small state texture, so a
 * falling building never touches its vertex buffers.
 */
import * as T from 'three'
import { random } from '../util'
import type { CityId } from './atlas'

/** Surface kinds, stored per vertex. */
export const Face = {
  plain: 0,
  punched: 1,
  ribbon: 2,
  glass: 3,
  works: 4,
  arched: 5,
  tiles: 6,
  lamp: 7,
  metal: 8,
  leaf: 9,
  /** flat roof covering; its uv runs across the roof, so parapets can shade it */
  deck: 10,
  /** top of an air-conditioning unit */
  unit: 11,
  /** solar panels and skylights */
  solar: 12,
} as const

export type RoofKind = 'flat' | 'hip' | 'gable' | 'mansard' | 'barrel' | 'dome'
export type TowerShape = 'setback' | 'taper' | 'round' | 'oct' | 'slab' | 'twist' | 'terrace'
export type Crown = 'spire' | 'dome' | 'pyramid' | 'flat' | 'gable' | 'wind' | 'garden' | 'led'
export type Theme = {
  walls: string[]
  glass: string[]
  roofs: string[]
  trim: string
  accent: string
  /** window width, bay spacing, floor height in metres */
  window: [number, number, number]
  shutter: string
  lit: string
  /** 0 render/stone, 1 horizontal boards, 2 brick, 3 ashlar blocks */
  wall: 0 | 1 | 2 | 3
  snow: number
  /** face used by houses and old buildings */
  old: number
  homeRoofs: RoofKind[]
  oldRoofs: RoofKind[]
  rise: number
  towers: TowerShape[]
  crowns: Crown[]
  stilts?: boolean
}

export const themes: Record<CityId, Theme> = {
  caldera: {
    walls: ['#cfb08c', '#b98263', '#d6c6ab', '#ac6e59', '#c99f78', '#d9cfbd'],
    glass: ['#3b5557', '#5f4a3b'],
    roofs: ['#96503a', '#a5634a', '#7d4535', '#9a5a41'],
    trim: '#f7ead6',
    accent: '#ffb45a',
    window: [1.3, 3.1, 3.2],
    shutter: '#2d6a68',
    lit: '#ffb86a',
    wall: 0,
    snow: 0,
    old: Face.arched,
    homeRoofs: ['hip', 'hip', 'flat'],
    oldRoofs: ['hip', 'flat'],
    rise: 0.24,
    towers: ['terrace', 'round', 'setback'],
    crowns: ['garden', 'flat', 'dome'],
  },
  narrows: {
    walls: ['#7d4a43', '#b29660', '#5f7280', '#cfcdc5', '#4e5e52', '#87898a'],
    glass: ['#3c5058', '#4b5a63'],
    roofs: ['#3a4044', '#454a50', '#4f403b', '#343b42'],
    trim: '#f2f0e8',
    accent: '#ffd08a',
    window: [1.05, 2.5, 3.1],
    shutter: '#e8e6de',
    lit: '#ffc26e',
    wall: 1,
    snow: 0,
    old: Face.punched,
    homeRoofs: ['gable'],
    oldRoofs: ['gable', 'gable', 'hip'],
    rise: 0.55,
    towers: ['setback', 'slab', 'oct'],
    crowns: ['gable', 'pyramid', 'flat'],
  },
  saffron: {
    walls: ['#bd9c6e', '#ad8660', '#cdb58c', '#9f7650', '#d3c29c', '#b3916a'],
    glass: ['#44605e', '#665239'],
    roofs: ['#b59a72', '#c2ab82', '#a18560'],
    trim: '#f3dfb4',
    accent: '#ffa63d',
    window: [0.8, 2.7, 3.4],
    shutter: '#1f6f73',
    lit: '#ffad4f',
    wall: 3,
    snow: 0,
    old: Face.arched,
    homeRoofs: ['flat', 'flat', 'dome'],
    oldRoofs: ['flat', 'dome', 'flat'],
    rise: 0.3,
    towers: ['setback', 'taper', 'oct'],
    crowns: ['wind', 'dome', 'flat'],
  },
  lumen: {
    walls: ['#8a9aa8', '#bfc5ca', '#535d6b', '#9ea8b1', '#3d4553'],
    glass: ['#2b4a62', '#285560', '#34405c', '#48687a', '#1b2638'],
    roofs: ['#454c56', '#62676d', '#343a44'],
    trim: '#d8e4ef',
    accent: '#37d9ff',
    window: [2.1, 2.5, 3.6],
    shutter: '#1b2634',
    lit: '#cfe6ff',
    wall: 0,
    snow: 0,
    old: Face.ribbon,
    homeRoofs: ['flat'],
    oldRoofs: ['flat'],
    rise: 0.2,
    towers: ['taper', 'twist', 'round', 'setback', 'oct', 'slab'],
    crowns: ['led', 'spire', 'led', 'flat'],
  },
  delta: {
    walls: ['#8ba493', '#d0cbb8', '#648a84', '#bfa474', '#a9b6a3', '#a9765f'],
    glass: ['#3a5850', '#47636c'],
    roofs: ['#87563f', '#5a7364', '#8f948e', '#9d6448'],
    trim: '#f1eedb',
    accent: '#8dffcf',
    window: [1.6, 2.8, 3],
    shutter: '#35634c',
    lit: '#ffd58a',
    wall: 1,
    snow: 0,
    old: Face.punched,
    homeRoofs: ['gable', 'hip'],
    oldRoofs: ['gable', 'barrel', 'hip'],
    rise: 0.28,
    towers: ['slab', 'round', 'terrace'],
    crowns: ['garden', 'flat'],
    stilts: true,
  },
  vesta: {
    walls: ['#d4d1c9', '#685040', '#bfb9ac', '#7c5d48', '#a5a29b', '#cbc0ab'],
    glass: ['#4c626e', '#586c79'],
    roofs: ['#4a3a31', '#5d6064', '#6f443a', '#414b49'],
    trim: '#4e3423',
    accent: '#ffc46a',
    window: [1.1, 2.4, 3],
    shutter: '#8a2f2a',
    lit: '#ffba62',
    wall: 1,
    snow: 0.88,
    old: Face.punched,
    homeRoofs: ['gable'],
    oldRoofs: ['gable', 'hip', 'gable'],
    rise: 0.46,
    towers: ['setback', 'oct', 'slab'],
    crowns: ['pyramid', 'gable', 'spire'],
  },
  ferrum: {
    walls: ['#855244', '#8f5c46', '#6b473c', '#76797b', '#8b7058', '#56585b'],
    glass: ['#4a5254', '#5f5245'],
    roofs: ['#484a4c', '#665044', '#777b7c', '#3a3c3f'],
    trim: '#b7aea0',
    accent: '#ff6a2a',
    window: [1.7, 2.6, 3.7],
    shutter: '#2b2d2f',
    lit: '#ff9a48',
    wall: 2,
    snow: 0,
    old: Face.arched,
    homeRoofs: ['gable', 'flat'],
    oldRoofs: ['flat', 'gable'],
    rise: 0.34,
    towers: ['slab', 'oct', 'setback'],
    crowns: ['flat', 'spire'],
  },
  selene: {
    walls: ['#d9d6cc', '#d3d5d2', '#dbd5c4', '#c8cfd0', '#d8cfc2'],
    glass: ['#3a6673', '#48747f'],
    roofs: ['#3f6689', '#3d6f80', '#cbc8bf', '#b9bebc'],
    trim: '#ffffff',
    accent: '#5ff0e0',
    window: [0.95, 2.8, 3.1],
    shutter: '#1f66a8',
    lit: '#ffd9a0',
    wall: 0,
    snow: 0,
    old: Face.arched,
    homeRoofs: ['flat', 'dome', 'barrel', 'flat'],
    oldRoofs: ['flat', 'barrel', 'dome'],
    rise: 0.3,
    towers: ['round', 'terrace', 'taper'],
    crowns: ['dome', 'flat', 'garden'],
  },
  cedar: {
    walls: ['#8f7153', '#88917b', '#bdb6a2', '#6b5747', '#9d8265', '#7f8a83'],
    glass: ['#3b554a', '#4c625a'],
    roofs: ['#566a46', '#647650', '#584335', '#495e3e'],
    trim: '#e8dcc0',
    accent: '#c8ff7a',
    window: [1.7, 2.9, 3.2],
    shutter: '#44552f',
    lit: '#ffcb7a',
    wall: 1,
    snow: 0,
    old: Face.punched,
    homeRoofs: ['gable', 'flat', 'hip'],
    oldRoofs: ['gable', 'flat'],
    rise: 0.36,
    towers: ['terrace', 'round', 'terrace'],
    crowns: ['garden', 'garden', 'flat'],
  },
  axis: {
    walls: ['#c8c2b4', '#b9b2a3', '#d2cdc1', '#a8a194', '#ada08b'],
    glass: ['#313850', '#453f55', '#252f44'],
    roofs: ['#505a63', '#66827a', '#41474f', '#70897f'],
    trim: '#f4efe0',
    accent: '#d9b8ff',
    window: [1.35, 3, 3.8],
    shutter: '#3a4252',
    lit: '#ffcf8a',
    wall: 3,
    snow: 0,
    old: Face.arched,
    homeRoofs: ['mansard', 'hip'],
    oldRoofs: ['mansard', 'mansard', 'flat', 'dome'],
    rise: 0.26,
    towers: ['setback', 'oct', 'taper', 'slab'],
    crowns: ['spire', 'pyramid', 'dome', 'led'],
  },
}

/** Texels per row; each building owns two: (damage, hit xyz) and (collapse, base, height, lean bearing). */
const WIDE = 128
export function makeState(count: number) {
  const height = Math.max(1, Math.ceil((count * 2) / WIDE)),
    data = new Float32Array(WIDE * height * 4),
    texture = new T.DataTexture(data, WIDE, height, T.RGBAFormat, T.FloatType)
  texture.needsUpdate = true
  return {
    data,
    texture,
    set(id: number, damage: number, hx: number, hy: number, hz: number, fall: number) {
      const i = id * 8
      data[i] = damage
      data[i + 1] = hx
      data[i + 2] = hy
      data[i + 3] = hz
      data[i + 4] = fall
      texture.needsUpdate = true
    },
    init(id: number, base: number, height: number, lean: number) {
      data[id * 8 + 5] = base
      data[id * 8 + 6] = height
      data[id * 8 + 7] = lean
    },
  }
}

const vertexHead = /* glsl */ `
attribute vec4 info,paint;attribute float aid;
uniform highp sampler2D cityState;
varying vec2 vUV;flat varying vec2 vDim;varying vec4 vPaint;varying vec3 vRest;
flat varying vec4 vHurt;flat varying vec2 vBody;flat varying float vSeed;flat varying vec3 vN;
vec3 cityFall(vec3 p){
  int i=int(aid+.5)*2;
  ivec2 at=ivec2(i%${WIDE},i/${WIDE});
  vec4 a=texelFetch(cityState,at,0),b=texelFetch(cityState,at+ivec2(1,0),0);
  vRest=p;vHurt=a;vBody=b.yz;vSeed=fract(aid*.6180339);
  float k=b.x;
  if(k>=.999)return vec3(p.x,b.y-40.,p.z);
  if(k>0.){
    float up=max(p.y-b.y,0.);
    p.xz+=vec2(cos(b.w),sin(b.w))*k*up*.22;
    p.y-=k*k*(b.z+3.);
    p.x+=sin(p.y*1.7+k*31.)*.35*k;
  }
  return p;
}
`

const holes = /* glsl */ `
flat varying vec4 vHurt;flat varying vec2 vBody;varying vec3 vRest;
float ch(vec3 p){return fract(sin(dot(floor(p),vec3(12.9898,78.233,37.719)))*43758.5453);}
/** Positive where the building has been blown away. */
float gone(){
  float a=smoothstep(.22,.95,vHurt.x);
  if(a<=0.)return -1.;
  float jag=(ch(vRest*.9)-.5)*1.6+sin(vRest.x*.83+vRest.y*1.31)*sin(vRest.z*.97-vRest.y*.62)*1.5;
  float reach=a*min(9.,3.+vBody.y*.22);
  float hole=reach-length((vRest-vHurt.yzw)*vec3(1.,.8,1.))+jag;
  float top=vBody.x+vBody.y+2.-a*a*vBody.y*.42*smoothstep(26.,3.,length(vRest.xz-vHurt.yw));
  return max(hole,vRest.y-top+jag*.8*a);
}
`

/** The material strips in assets/mats: ten square tiles stacked top to bottom, in this order. */
const LAYERS = 10
/** plaster, brick, boards, stone, concrete, clay tile, slate, profiled metal, tarred gravel, bitumen */
const METRES = [3.2, 1.7, 2.6, 3.6, 4.5, 2.6, 2.8, 2.4, 3, 4.2]

/**
 * A strip picture as one array texture, so every building can use every material in one draw. Without a
 * picture (tests) it is a single flat grey, which leaves the paint as it is.
 */
function layers(map: T.Texture | undefined, srgb: boolean) {
  const image = map?.image as (CanvasImageSource & { width: number; height: number }) | undefined
  const canvas = image && typeof document !== 'undefined' ? document.createElement('canvas') : null
  let size = 1,
    data: Uint8Array | Uint8ClampedArray
  if (canvas && image) {
    size = image.width
    canvas.width = size
    canvas.height = size * LAYERS
    const g = canvas.getContext('2d', { willReadFrequently: true })!
    g.drawImage(image, 0, 0)
    data = g.getImageData(0, 0, size, size * LAYERS).data
  } else {
    data = new Uint8Array(LAYERS * 4)
    for (let i = 0; i < LAYERS; i++) data.set(srgb ? [128, 128, 128, 255] : [128, 128, 215, 255], i * 4)
  }
  const texture = new T.DataArrayTexture(data as Uint8Array<ArrayBuffer>, size, size, LAYERS)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.magFilter = T.LinearFilter
  texture.minFilter = T.LinearMipmapLinearFilter
  texture.generateMipmaps = true
  texture.anisotropy = 2
  if (srgb) texture.colorSpace = T.SRGBColorSpace
  texture.needsUpdate = true
  const mean = Array.from({ length: LAYERS }, (_, k) => {
    const sum = [0, 0, 0],
      c = new T.Color(),
      n = size * size
    let count = 0
    for (let i = k * n; i < (k + 1) * n; i += size > 1 ? 7 : 1, count++) {
      c.setRGB(data[i * 4] / 255, data[i * 4 + 1] / 255, data[i * 4 + 2] / 255, T.SRGBColorSpace)
      sum[0] += c.r
      sum[1] += c.g
      sum[2] += c.b
    }
    return new T.Vector3(...sum).divideScalar(count)
  })
  return { texture, mean }
}

/** Random bytes on a 256 square, the same every time. */
function noiseTable() {
  const data = new Uint8Array(256 * 256),
    rnd = random(90210)
  for (let i = 0; i < data.length; i++) data[i] = rnd() * 256
  const texture = new T.DataTexture(data, 256, 256, T.RedFormat)
  texture.wrapS = texture.wrapT = T.RepeatWrapping
  texture.magFilter = texture.minFilter = T.LinearFilter
  texture.needsUpdate = true
  return texture
}

const fragmentHead = /* glsl */ `
uniform float cityLamps,cityWet,citySeconds,citySnow,cityWall;
uniform vec3 cityWin,cityTrim,cityShutter,cityLit,cityBase;
uniform highp sampler2DArray bldCol,bldNor;
uniform vec3 bldMean[${LAYERS}];
varying vec2 vUV;flat varying vec2 vDim;varying vec4 vPaint;flat varying float vSeed;flat varying vec3 vN;
${holes}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
// value noise from a table: one fetch where hashing four corners cost several times that
uniform sampler2D cityNoise;
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return textureLod(cityNoise,(i+f+.5)/256.,0.).r;}
/** Antialiased box: 1 inside [lo,hi] */
float box(vec2 p,vec2 lo,vec2 hi,vec2 px){vec2 a=clamp((p-lo)/px+.5,0.,1.)*clamp((hi-p)/px+.5,0.,1.);return a.x*a.y;}
float line(float x,float at,float half_,float px){return clamp((half_-abs(x-at))/px+.5,0.,1.);}
// CITY_FAR is the same building with what no pixel could show left out: a much lighter program
#ifdef CITY_FAR
const bool CLOSE=false;
#else
const bool CLOSE=true;
#endif
float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
/** What shows behind a lit window: a room with a floor, a ceiling lamp, side walls and furniture. */
float room(vec2 at,vec3 v,vec2 size,float r){
  vec3 d=vec3(-v.x,-v.y,max(v.z,.12));
  d.xy+=step(abs(d.xy),vec2(1e-4))*2e-4;
  vec2 far_=(step(0.,d.xy)*size-at)/d.xy;
  float back=3.2/d.z,t=min(back,min(far_.x,far_.y));
  vec3 q=vec3(at,0.)+d*t;
  float c=t==back?.8-.45*step(q.y,1.1)*step(r,fract(q.x*.6+r*7.)):t==far_.y?(d.y<0.?.34:1.15):.6;
  return c*(.55+.75*exp(-length(vec2(q.x-size.x*(.25+.5*r),q.y-size.y*.85))*.6));
}
`

const surface = /* glsl */ `
vec3 paint_=vPaint.rgb*vPaint.rgb,alb=paint_,glow=vec3(0.);
float rough=.86,metal=0.,glassy=0.,ao=1.;
int kind=int(vPaint.a*255.+.5);
float g=gone();
if(g>0.)discard;
bool inside=!gl_FrontFacing;
bool deck=kind==${Face.deck}||kind==${Face.unit},flat_=abs(vN.y)>.97;
vec2 uv=vUV,px=max(fwidth(uv),vec2(1e-3));
float L=vDim.x,top=vDim.y,y=deck?vRest.y-vBody.x:uv.y,seed=vSeed;
// the surface in metres, and which way it lies in the world
vec3 surfT=flat_?vec3(1.,0.,0.):normalize(cross(vec3(0.,1.,0.),vN)),surfB=cross(vN,surfT);
vec2 su=flat_?vec2(vRest.x,-vRest.z):vec2(uv.x,uv.y/max(length(vN.xz),.2)),bump=vec2(0.);
vec2 dx=dFdx(su),dy=dFdy(su),wx=dFdx(vRest.xz),wy=dFdy(vRest.xz),ux=dFdx(uv),uy=dFdy(uv);
float mpx=max(length(dx),length(dy));
float grime=vn(uv*vec2(.21,.09)+seed*57.);
float far_=clamp((max(px.x,px.y)-.22)*2.6,0.,1.);
float floorH=cityWin.z;
vec3 eyeV=normalize(cameraPosition-vRest),sunW=vec3(0.,1.,0.);
#if NUM_DIR_LIGHTS>0
  sunW=normalize((vec4(directionalLights[0].direction,0.)*viewMatrix).xyz);
#endif
vec3 vt=vec3(dot(eyeV,surfT),dot(eyeV,surfB),dot(eyeV,vN)),st=vec3(dot(sunW,surfT),dot(sunW,surfB),dot(sunW,vN));

// ---- which material, in whatever this face is made of
bool walled=kind==${Face.punched}||kind==${Face.arched};
int wallMat=cityWall<.5?0:cityWall<1.5?2:cityWall<2.5?1:3;
float pickM=fract(seed*17.77);
if(pickM>.78)wallMat=cityWall<.5?4:cityWall<1.5?0:cityWall<2.5?4:0;
int mat=-1;float chroma=.3,relief=.7,base_=.85;
if(walled)mat=wallMat;
else if(kind==${Face.ribbon})mat=pickM>.6?0:4;
else if(kind==${Face.works})mat=7;
else if(kind==${Face.tiles}){
  mat=paint_.r>paint_.b*1.8?5:fract(seed*5.31)<.3?7:6;
  if(mat==7)base_=.5;
}else if(kind==${Face.metal}){mat=7;base_=.42;relief=.3;}
else if(kind==${Face.deck}){float l=luma(paint_);mat=l<.075?9:l<.24?8:4;}
else if(kind==${Face.plain})mat=flat_?4:luma(paint_)>.5?0:wallMat;
if(mat==1){chroma=.75;relief=1.;}
else if(mat==3||mat==2){chroma=.45;relief=.8;}
else if(mat==5){chroma=.6;relief=1.3;base_=.8;}
else if(mat==6){chroma=.35;relief=1.1;base_=.66;}
else if(mat==8){relief=1.2;}

if(!CLOSE){if(mat>=0)rough=base_;}
else if(mat>=0&&!inside){
  float scale=METRES_[mat],k=1.-smoothstep(.16,.3,mpx);
  if(k>0.){
    vec2 shift=vec2(fract(seed*37.1),fract(seed*91.7));
    vec3 at=vec3(vec2(su.x,-su.y)/scale+shift,float(mat)),gx=vec3(dx.x,-dx.y,0.)/scale,gy=vec3(dy.x,-dy.y,0.)/scale;
    vec3 c=textureGrad(bldCol,at,gx.xy,gy.xy).rgb/max(bldMean[mat],vec3(.005));
    vec3 n=textureGrad(bldNor,at,gx.xy,gy.xy).rgb;
    alb*=mix(vec3(1.),clamp(mix(vec3(luma(c)),c,chroma),0.,2.6),k);
    bump=(n.xy*2.-1.)*relief*k;
    rough=clamp(mix(base_,base_*(.45+.65*n.b),k),.2,1.);
  }else rough=base_;
}

if(inside){
  alb=mix(vec3(.16,.15,.14),alb*.45,.35)*(.55+.7*vn(uv*.6+seed*9.));
  alb*=1.-.55*line(mod(y,floorH),0.,.2,px.y);
  ao=.55;
}else if(walled){
  float near=1.-clamp(px.y*5.,0.,1.);
  alb*=.86+.24*grime;
  float bays=max(1.,floor(L/cityWin.y+.5)),cw=L/bays,ci=floor(uv.x/cw),lx=uv.x-ci*cw;
  float fi=floor(y/floorH),ly=y-fi*floorH;
  float fits=step((fi+1.)*floorH,top+.75)*step(1.7,L)*step(0.,y);
  vec2 key=vec2(ci+floor(seed*811.),fi+floor(seed*97.));
  float r=h21(key),r2=h21(key+19.7),r3=h21(key+43.1);
  float ww=min(cityWin.x,cw-.5)*.5;
  vec2 lo=vec2(cw*.5-ww,floorH*.27),hi=vec2(cw*.5+ww,floorH*.82);
  bool shop=fi<.5&&fract(seed*7.3)>.45;
  if(shop){lo=vec2(.3,.25);hi=vec2(cw-.3,floorH*.74);}
  vec2 p=vec2(lx,ly),q=px;
  float win=box(p,lo,hi,q),frame=box(p,lo-.13,hi+.13,q);
  float arched=kind==${Face.arched}&&!shop?1.:0.,cy=hi.y-ww;
  if(arched>0.){
    float d=length(vec2(lx-cw*.5,max(ly-cy,0.)));
    win*=clamp((ww-d)/q.x+.5,0.,1.);frame*=clamp((ww+.16-d)/q.x+.5,0.,1.);
  }
  // the glass sits back from the face of the wall, and the sun only partly reaches it
  float deep=shop?.3:cityWall>2.5?.34:.22;
  vec2 p2=CLOSE?p-vt.xy/max(vt.z,.3)*deep:p;
  float seen=CLOSE?box(p2,lo,hi,q):win;
  if(CLOSE&&arched>0.)seen*=clamp((ww-length(vec2(p2.x-cw*.5,max(p2.y-cy,0.))))/q.x+.5,0.,1.);
  float sunIn=st.z>0.?(CLOSE?box(p2+st.xy/max(st.z,.2)*deep,lo,hi,q+.03):.8):0.;
  float mull=0.;
  if(CLOSE){
    mull=max(line(p2.x,cw*.5,.035,px.x),line(p2.y,mix(lo.y,hi.y,.64),.03,px.y));
    mull=max(mull,(box(p2,lo,hi,q)-box(p2,lo+.08,hi-.08,q)));
  }
  vec3 trim=cityTrim*.82;
  // stains washed down below each sill, and patched render here and there
  float drip=!CLOSE?0.:box(vec2(lx,ly),vec2(lo.x-.05,lo.y-1.5),vec2(hi.x+.05,lo.y-.2),q)*smoothstep(lo.y-1.5,lo.y-.2,ly);
  if(drip*fits>.01)alb*=1.-.26*drip*vn(vec2(uv.x*7.,y*.8+seed*31.))*(1.-far_*.6);
  alb=mix(alb,trim*(.85+.2*grime),max(0.,frame-win)*fits);
  alb=mix(alb,trim*1.12,box(p,vec2(lo.x-.2,lo.y-.2),vec2(hi.x+.2,lo.y-.06),q)*fits);
  alb*=1.-.55*box(p,vec2(lo.x-.15,lo.y-.42),vec2(hi.x+.15,lo.y-.2),q)*fits*(1.-far_);
  alb*=1.-.3*box(p,vec2(lo.x-.13,hi.y+.13),vec2(hi.x+.13,hi.y+.24),q)*fits*(1.-far_)*(1.-arched);
  float shut=0.;
  if(!shop&&fract(seed*3.7)>.45){
    float swing=h21(key+71.);
    float sh=max(box(p,vec2(lo.x-ww-.06,lo.y),vec2(lo.x-.06,hi.y-.1),q),box(p,vec2(hi.x+.06,lo.y),vec2(hi.x+ww+.06,hi.y-.1),q));
    shut=sh*fits*step(.2,r2);
    alb=mix(alb,cityShutter*(.55+.5*swing+.3*step(.5,fract(ly*9.))*near),shut);
    bump.y+=shut*(fract(ly*9.)-.5)*near;
  }
  float lit=step(1.-.3*cityLamps,fract(r*7.31+r2));
  if(shop)lit=step(.35,r)*step(.05,cityLamps);
  // what is behind the glass: a dark room, blinds or curtains
  vec3 pane=mix(vec3(.012,.018,.024),vec3(.05,.065,.08),r2);
  float cloth=0.;
  if(!shop){
    if(r3<.28){
      float drop=mix(hi.y,lo.y,.25+.7*h21(key+5.));
      cloth=step(drop,p2.y);
      pane=mix(pane,mix(vec3(.34,.32,.27),vec3(.16,.17,.18),step(.65,r2))*(.8+.2*mix(.5,step(.45,fract(p2.y*11.)),near)),cloth);
    }else if(r3<.55){
      float open_=.12+.5*h21(key+9.);
      cloth=step(ww*(1.-open_),abs(p2.x-cw*.5))*step(.15,abs(p2.x-cw*.5));
      vec3 fabric=mix(vec3(.3,.26,.2),r2>.5?vec3(.24,.09,.07):vec3(.12,.18,.22),step(.55,h21(key+13.)));
      pane=mix(pane,fabric*(.75+.25*mix(.5,sin(p2.x*38.),near)),cloth);
    }
  }else{
    pane=mix(vec3(.035,.032,.03),vec3(.24,.18,.13),vn(vec2(p2.x*2.4,p2.y*3.))*.7);
  }
  float open_=seen*(1.-mull*(1.-far_));
  float shade=mix(.5,1.,sunIn)*(1.-.35*smoothstep(hi.y-.5,hi.y,p2.y));
  // the sides of the opening: sill lit from above, lintel in shadow
  vec3 reveal=alb*(p2.y<lo.y?1.15:p2.y>hi.y?.28:.55)*mix(.7,1.,sunIn);
  vec3 opening=mix(reveal,mix(trim*.7*shade,pane*shade,open_),mix(seen,1.,far_));
  float cover_=win*fits*(1.-shut);
  alb=mix(alb,opening,cover_);
  float glassHere=cover_*mix(open_,.8,far_);
  glassy=glassHere*(shop?.75:1.)*(1.-.7*cloth)*mix(.55,1.,sunIn);
  // no two panes lie quite flat, so the sky breaks up across a wall of them
  bump=mix(bump,(vec2(r2,r3)-.5)*.09,cover_*seen);
  rough=mix(rough,.06,glassy);
  if(cloth>0.)rough=mix(rough,.5,cover_*cloth);
  float inner=.75;
  if(CLOSE&&lit>0.&&mpx<.2)inner=room(p2,vt,vec2(cw,floorH),r);
  inner*=1.-.45*cloth;
  glow+=cover_*mix(seen,.8,far_)*lit*cityLit*(.25+.75*r2*r2)*(shop?1.7:1.)*cityLamps*1.1*inner*(1.-.7*mull*(1.-far_));
  if(shop){
    float awn=box(p,vec2(.15,floorH*.76),vec2(cw-.15,floorH*.95),q)*step(y,floorH);
    alb=mix(alb,mix(cityShutter*1.3,cityTrim*.7,step(.5,fract(uv.x*1.4))*step(fract(seed*11.),.5))*(.7+.3*(ly-floorH*.76)/(floorH*.19)),awn);
    glassy*=1.-awn;glow*=1.-awn;
  }
  // cornice and floor course, each with the shadow it throws
  alb=mix(alb,trim*.95,line(y,top-.16,.16,px.y)*.85);
  alb*=1.-.4*line(y,top-.48,.16,px.y);
  if(fract(seed*13.1)>.5){
    alb=mix(alb,trim*.85,line(ly,0.,.07,px.y)*step(floorH,y));
    alb*=1.-.3*line(ly,floorH-.14,.07,px.y);
  }
}else if(kind==${Face.ribbon}){
  alb*=.88+.2*grime;
  float ly=mod(y,floorH),fi=floor(y/floorH),has=step((fi+1.)*floorH,top+.9)*step(0.,y);
  float deep=.2;
  vec2 p2=vec2(uv.x,ly)-vt.xy/max(vt.z,.3)*deep,a=vec2(.35,floorH*.3),b=vec2(L-.35,floorH*.86);
  float win=box(vec2(uv.x,ly),a,b,px)*has,seen=box(p2,a,b,px);
  vec2 p3=p2+st.xy/max(st.z,.2)*deep;
  float sunIn=st.z>0.?box(p3,a,b,px+.03):0.;
  float cell=floor(p2.x/cityWin.y),r=h21(vec2(cell+seed*311.,fi)),run=h21(vec2(floor(cell/3.),fi+seed*53.)),r2=h21(vec2(cell,fi*3.+seed*17.));
  float mull=line(mod(p2.x,cityWin.y),cityWin.y*.5,.05,px.x)*(1.-far_);
  vec3 pane=mix(vec3(.012,.025,.04),vec3(.06,.1,.14),r*.7);
  float blind=step(.6,r2)*step(floorH*(.86-.5*fract(r2*7.)),p2.y);
  pane=mix(pane,vec3(.26,.25,.23)*(.85+.15*step(.45,fract(p2.y*9.))),blind);
  pane*=mix(.55,1.,sunIn);
  vec3 reveal=alb*(p2.y<a.y?1.1:.35);
  alb*=1.-.3*vn(vec2(uv.x*4.,y*.5+seed*7.))*box(vec2(uv.x,ly),vec2(0.,floorH*.04),vec2(L,floorH*.3),px)*(1.-far_);
  alb=mix(alb,mix(reveal,mix(pane,cityTrim*.35,mull),mix(seen,1.,far_)),win);
  glassy=win*mix(seen*(1.-mull),.85,far_)*(1.-.7*blind)*mix(.55,1.,sunIn);
  float lit=step(1.-.34*cityLamps,mix(r,run,.7));
  float inner=.75;
  if(CLOSE&&lit>0.&&mpx<.2)inner=room(vec2(mod(p2.x,cityWin.y*2.),p2.y),vt,vec2(cityWin.y*2.,floorH),r);
  glow+=win*mix(seen*(1.-mull),.9,far_)*lit*mix(cityLit,vec3(1.,.72,.42),step(.55,h21(vec2(seed*71.,fi))))*cityLamps*(.2+.55*r)*inner*1.2;
  alb=mix(alb,cityTrim*.85,line(ly,floorH*.3,.09,px.y)*.7);
  bump=mix(bump,(vec2(r,r2)-.5)*.06,win*seen);
  rough=mix(rough,.07,glassy);
}else if(kind==${Face.glass}){
  float fi=floor(y/floorH),ly=y-fi*floorH,cell=floor(uv.x/cityWin.y);
  float r=h21(vec2(cell+seed*719.,fi)),run=h21(vec2(floor(cell/4.),fi+seed*131.)),r2=h21(vec2(cell*3.+seed*47.,fi));
  float mull=max(line(mod(uv.x,cityWin.y),0.,.07,px.x),line(mod(uv.x+cityWin.y,cityWin.y),cityWin.y,.07,px.x))*(1.-far_*.7);
  float slab=box(vec2(.5,ly),vec2(0.,0.),vec2(1.,.55),vec2(1.,px.y));
  vec3 tint=alb*(.6+.55*r*(1.-far_)+.25*vn(uv*.03+seed*9.));
  tint*=.8+.45*smoothstep(0.,max(top,1.),y);
  float blind=step(.78,r2)*step(floorH*(1.-.6*fract(r2*9.)),ly);
  tint=mix(tint,vec3(.2,.2,.19),blind*.8);
  alb=mix(tint,alb*1.5+.03,slab*.8);
  alb=mix(alb,cityTrim*.55,mull*.75);
  glassy=(1.-slab)*(1.-mull)*(1.-.6*blind);
  rough=mix(.3,.04+.05*r,glassy);metal=.4*glassy;
  bump=(vec2(r,r2)-.5)*.05*glassy;
  float on=step(1.-.27*cityLamps,mix(r,run,.72));
  float inner=.8;
  if(CLOSE&&on>0.&&mpx<.2)inner=room(vec2(mod(uv.x,cityWin.y*3.),ly),vt,vec2(cityWin.y*3.,floorH),r);
  glow+=(1.-slab)*(1.-mull)*on*mix(cityLit,vec3(1.,.68,.36),step(.45,h21(vec2(seed*71.,floor(fi/3.)))))*cityLamps*(.12+.5*r*r)*inner*1.2;
  alb=mix(alb,cityTrim*.8,line(y,top-.3,.3,px.y));
}else if(kind==${Face.works}){
  float rib=sin(uv.x*11.);
  alb*=(.78+.35*grime);
  bump.x+=rib*.35*(1.-clamp(px.x*5.,0.,1.));
  float rust=smoothstep(.55,.85,vn(uv*vec2(.5,.08)+seed*31.));
  alb=mix(alb,vec3(.17,.075,.035),rust*.6);
  float ly=top-y;
  float strip=box(vec2(uv.x,ly),vec2(.8,1.1),vec2(L-.8,2.6),px)*step(3.5,top);
  float mull=line(mod(uv.x,1.6),.8,.07,px.x);
  alb=mix(alb,vec3(.035,.05,.055),strip*(1.-mull));
  glassy=strip*(1.-mull);
  glow+=glassy*step(1.-.6*cityLamps,h21(vec2(floor(uv.x/4.8),seed*99.)))*cityLit*cityLamps*.9;
  float bay=floor(uv.x/7.),door=box(vec2(uv.x-bay*7.,y),vec2(1.6,-1.),vec2(5.4,min(4.2,top-1.)),px)*step((bay+1.)*7.,L+.1);
  alb=mix(alb,mix(cityShutter,vec3(.18,.19,.2),h21(vec2(bay,seed)))*(.8+.3*step(.5,fract(y*3.))),door);
  bump*=1.-glassy;
  rough=mix(.55,.08,glassy);metal=.25*(1.-rust);
}else if(kind==${Face.tiles}){
  // age: each roof faded its own way, moss on the shaded slopes, streaks and replaced patches
  float near=1.-clamp(px.x*4.,0.,1.),fade=1.-clamp(mpx*.9,0.,1.);
  alb*=.72+.34*vn(su*.33+seed*57.)+(CLOSE&&mpx<.4?.22*(vn(su*1.3+seed*13.)-.5):0.);
  alb*=1.-.13*smoothstep(.45,.85,vn(vec2(su.x*1.1,su.y*.3)+seed*23.));
  if(mat==7){
    float rust=smoothstep(.6,.85,vn(vec2(su.x*.9,su.y*.25)+seed*5.));
    alb=mix(alb,vec3(.16,.09,.055),rust*.45);metal=.35*(1.-rust);
    bump.x+=sin(su.x*13.)*.3*near;
  }else{
    float moss=smoothstep(.55,.8,vn(su*.55+seed*3.)*.75+(CLOSE?vn(su*3.)*.25:.12))*step(fract(seed*7.9),vN.z<0.?.7:.3);
    alb=mix(alb,vec3(.055,.075,.028),moss*.65);
    vec2 cell=floor(su/vec2(1.4,1.1)+seed*13.);
    alb*=1.+(step(.95,h21(cell))*.45-step(h21(cell+7.),.04)*.4)*fade;
  }
  // bleached on the ridge, grime in the eaves
  alb=mix(alb,vec3(luma(alb))*1.45,.35*line(y,top,.22,px.y));
  // late snow: what the spring sun has not reached yet
  float snow=citySnow*smoothstep(.52,.64,.12*step(vN.z,0.)+vn(vRest.xz*.07+seed*17.)*.85+vn(vRest.xz*.63)*.15);
  alb=mix(alb,vec3(.6,.63,.68),snow);
  bump*=1.-snow*.8;rough=mix(rough,.6,snow);
}else if(kind==${Face.deck}){
  float l=luma(paint_);
  // big soft blotches, patch repairs, seams and the rings old puddles leave
  float n=vn(su*.19+seed*21.),n2=vn(su*.8+seed*5.),n3=CLOSE&&mpx<.17?vn(su*3.1):.5;
  alb*=.78+.3*n+.24*(n2-.5)+.14*(n3-.5);
  vec2 cell=floor(su/vec2(3.4,2.3)+seed*31.);
  float patch_=h21(cell);
  if(patch_>.88)alb=mix(alb,vec3(h21(cell+3.)>.5?.06:.3),.45*box(fract(su/vec2(3.4,2.3)+seed*31.),vec2(.08),vec2(.9),(abs(dx)+abs(dy))/2.8+1e-3));
  float seams=line(mod(su.x+seed*7.,1.9),.95,.035,max(mpx,1e-3))*(1.-clamp(mpx*2.,0.,1.));
  alb*=1.-.3*seams*step(.3,fract(seed*3.3));
  float pud=CLOSE?vn(su*.27+seed*63.)+.18*vn(su*1.1):n+.09;
  float wet=smoothstep(.76,.82,pud),ring=line(pud,.76,.025,.02);
  alb*=1.-.18*wet;alb=mix(alb,vec3(.2,.17,.12),ring*.3);
  rough=mix(rough,.35,wet);bump*=1.-wet;
  if(vDim.y>0.){
    // inside the parapet: dirt drifts to the corners and the wall shades one or two sides
    float e=min(min(uv.x,L-uv.x),min(uv.y,top-uv.y));
    alb*=1.-.42*exp(-max(e,0.)*2.2)*(.6+.8*n2);
    float det=wx.x*wy.y-wx.y*wy.x;
    if(CLOSE&&abs(det)>1e-9){
      vec2 s=vec2(sunW.x*wy.y-sunW.z*wy.x,sunW.z*wx.x-sunW.x*wx.y)/det;
      vec2 reach=(ux*s.x+uy*s.y)*.8/max(sunW.y,.2);
      float in_=box(uv+reach,vec2(0.),vec2(L,top),px+.08);
      ao*=mix(.5,1.,in_);alb*=mix(.8,1.,in_);
    }
  }
  float snow=citySnow*smoothstep(.62,.78,n);
  alb=mix(alb,vec3(.58,.61,.66),snow);
  alb*=mix(1.,.8,cityWet);
}else if(kind==${Face.unit}){
  // two fans under round guards
  float n=L>top*1.45?2.:1.;
  vec2 c=vec2((fract(uv.x/L*n)-.5)*L/n,uv.y-top*.5);
  float d=length(c),R=min(L/n,top)*.38;
  float fan=clamp((R-d)/max(px.x,px.y)+.5,0.,1.);
  alb*=.8+.3*vn(su*2.+seed*9.);
  alb=mix(alb,vec3(.025,.028,.03)*(1.+2.*step(.6,fract(d*14.))*(1.-clamp(mpx*9.,0.,1.))),fan);
  alb*=1.-.3*line(d,R+.04,.04,max(px.x,px.y));
  rough=.55;metal=.3*(1.-fan);
}else if(kind==${Face.solar}){
  vec2 c=su/vec2(1.05,1.7),f=abs(fract(c)-.5);
  float k=1.-clamp(mpx*2.5,0.,1.);
  float frame=max(step(.45,f.x),step(.47,f.y))*k;
  alb*=.8+.4*h21(floor(c)+seed);
  alb=mix(alb,vec3(.25,.27,.29),frame);
  alb=mix(alb,vec3(.16,.14,.1),.3*vn(su*1.3+seed*19.));
  glassy=.55*(1.-frame);rough=mix(.12,.5,frame);metal=.35*(1.-frame);
  bump=(vec2(h21(floor(c)),h21(floor(c)+3.))-.5)*.05;
}else if(kind==${Face.lamp}){
  float pulse=.94+.06*sin(citySeconds*1.3+seed*40.+vRest.y*.15);
  glow+=alb*(.06+cityLamps*2.6)*pulse;
  alb*=.45;rough=.4;
}else if(kind==${Face.metal}){
  alb*=.72+.4*vn(su*.9+vRest.y*.3+seed*9.)+.1*grime;
  alb*=1.-.22*line(mod(uv.x,1.9),.95,.04,px.x);
  alb*=1.-.18*line(mod(y,2.4),1.2,.04,px.y);
  alb=mix(alb,vec3(.13,.075,.045),smoothstep(.66,.85,vn(su*vec2(1.4,.6)+vRest.y*.7+seed*41.))*.55);
  metal=.45;
}else if(kind==${Face.leaf}){
  float n=vn(vRest.xz*1.7+vRest.y*.9);
  // foliage is duller than paint
  alb=mix(vec3(luma(alb)),alb,.55)*(.38+.62*n+.25*vn(vRest.xz*5.+vRest.y*3.));rough=.95;
  bump=(vec2(vn(vRest.xz*3.1),vn(vRest.zy*2.7))-.5)*1.3;
}else{
  // terraces, stone and trim: blotched, streaked, and jointed where the slabs are pale and large
  float n=vn(su*.35+seed*21.),n2=vn(su*2.1+vRest.y);
  alb*=.76+.34*n+.16*(n2-.5);
  if(!flat_){
    alb*=1.-.26*smoothstep(.45,.85,vn(vec2(su.x*1.9,su.y*.2)+seed*13.));
  }
  if(luma(paint_)>.4){
    vec2 c=abs(fract(su/vec2(1.5,.9)+vec2(step(.5,fract(su.y/1.8))*.5,0.))-.5);
    alb*=1.-.2*max(step(.485,c.x),step(.475,c.y))*(1.-clamp(mpx*4.,0.,1.));
  }
  if(y>top-.4&&citySnow>0.)alb=mix(alb,vec3(.7,.74,.8),citySnow*smoothstep(.5,.7,n)*.8);
  alb=mix(alb,alb*.65,cityWet);
}
if(!inside&&!deck&&kind!=${Face.lamp}&&!flat_){
  // weather: sunny sides bleach, shaded sides hold the damp, and no two houses age alike
  float sunny=clamp(vN.z*.5+.5,0.,1.);
  alb=mix(alb,vec3(luma(alb))*1.12+.012,.22*sunny*fract(seed*23.3)*(1.-glassy));
  alb*=mix(vec3(1.),vec3(1.06,1.,.92),(fract(seed*41.7)-.5)*1.6*(1.-glassy));
  if(kind!=${Face.tiles}&&kind!=${Face.glass}&&CLOSE){
    alb*=1.-.2*smoothstep(.5,.9,vn(vec2(uv.x*1.9,y*.16)+seed*67.))*smoothstep(3.2,.2,top-y)*(1.-glassy);
    vec2 cell=floor(su/vec2(2.3,1.7)+seed*19.);
    if(h21(cell)>.93)alb*=1.+(h21(cell+5.)-.45)*.45*(1.-glassy)*(1.-far_);
  }
}
// grounded: a splashed plinth where the wall meets the pavement, warm spill from street lamps at night
if(!inside&&!deck){
  if(!flat_&&kind!=${Face.tiles}&&kind!=${Face.lamp}){
    float plinth=box(vec2(.5,y),vec2(0.,-9.),vec2(1.,.55),vec2(1.,px.y));
    if(CLOSE&&plinth>0.)alb=mix(alb,vec3(.14,.13,.115)*(.7+.6*vn(su*2.3)),plinth*.6);
    if(CLOSE&&y<2.6)alb=mix(alb,vec3(.09,.072,.05),smoothstep(1.7,.3,y+(grime-.5)*1.4+(vn(su*1.7)-.5))*.35);
    alb*=1.-.3*line(y,.06,.1,px.y);
    glassy*=1.-plinth;glow*=1.-plinth;
    ao*=mix(.62,1.,smoothstep(-.3,3.,y));
  }
  glow+=cityBase*alb*cityLamps*exp(-max(y,0.)*.3)*.55;
}
alb*=mix(1.,.82,cityWet);
rough=mix(rough,rough*.55,cityWet);
if(vHurt.x>.001){
  float d=length((vRest-vHurt.yzw)*vec3(1.,.65,1.));
  float soot=clamp((1.-smoothstep(1.,4.+vHurt.x*24.,d+(vn(uv*.45)-.5)*7.))*(.45+.8*vn(uv*vec2(.6,.11))),0.,.94)*smoothstep(0.,.15,vHurt.x);
  alb=mix(alb,vec3(.018,.016,.014),soot);
  alb=mix(alb,vec3(.24,.19,.15),smoothstep(-1.1,-.2,g)*.8);
  glassy*=1.-soot;metal*=1.-soot;rough=mix(rough,.95,soot);
  glow*=1.-smoothstep(.05,.35,vHurt.x);
  glow+=vec3(1.,.25,.03)*smoothstep(-.7,0.,g)*step(.7,vn(vRest.xz*2.+citySeconds))*(1.-smoothstep(.98,1.,vHurt.x))*.7;
}
diffuseColor.rgb=alb;
`.replace('METRES_[mat]', `float[${LAYERS}](${METRES.map((m) => m.toFixed(2))})[mat]`)

type Shader = Parameters<T.Material['onBeforeCompile']>[0]
/** Replace shader chunks by name; fails loudly if Three.js ever renames one. */
function patch(shader: Shader, stage: 'vertexShader' | 'fragmentShader', edits: Record<string, string>) {
  for (const [name, code] of Object.entries(edits)) {
    const key = `#include <${name}>`
    if (!shader[stage].includes(key)) throw new Error(`Shader chunk ${name} not found`)
    shader[stage] = shader[stage].replace(key, code.replaceAll('@', key))
  }
}

export function makeFacades(
  theme: Theme,
  lamps: { value: number },
  state: T.DataTexture,
  maps: Record<string, T.Texture> = {},
) {
  const col = layers(maps.bld_mats_col, true),
    nor = layers(maps.bld_mats_nor, false),
    noise = noiseTable()
  const colour = (c: string) => new T.Color(c)
  const uniforms = {
    cityLamps: lamps,
    cityWet: { value: 0 },
    citySeconds: { value: 0 },
    cityState: { value: state },
    citySnow: { value: theme.snow },
    cityWall: { value: theme.wall },
    cityWin: { value: new T.Vector3(...theme.window) },
    cityTrim: { value: colour(theme.trim) },
    cityShutter: { value: colour(theme.shutter) },
    cityLit: { value: colour(theme.lit) },
    cityBase: { value: colour('#ffae62') },
    cityNoise: { value: noise },
    bldCol: { value: col.texture },
    bldNor: { value: nor.texture },
    bldMean: { value: col.mean },
  }
  const vertex = (shader: Shader) => {
    Object.assign(shader.uniforms, uniforms)
    patch(shader, 'vertexShader', {
      common: '@\n' + vertexHead,
      begin_vertex: 'vec3 transformed=cityFall(position);vUV=info.xy;vDim=info.zw;vPaint=paint;vN=normal;',
    })
  }
  const solid = (s: Shader) => {
    vertex(s)
    patch(s, 'fragmentShader', {
      common: '@\n' + fragmentHead,
      map_fragment: surface,
      roughnessmap_fragment: 'float roughnessFactor=rough;',
      metalnessmap_fragment: 'float metalnessFactor=metal;',
      normal_fragment_maps: '@\nnormal=normalize(normal+(viewMatrix*vec4(surfT*bump.x+surfB*bump.y,0.)).xyz);',
      // Vertex normals are flat already; inside faces must not be flipped or torn rooms light up.
      emissivemap_fragment: 'totalEmissiveRadiance+=glow;',
      lights_physical_fragment:
        '@\nmaterial.specularColorBlended=mix(material.specularColorBlended,vec3(.26,.3,.34),glassy);',
      lights_fragment_end:
        '@\nreflectedLight.indirectDiffuse*=ao;reflectedLight.directDiffuse*=mix(1.,ao,.35);',
    })
  }
  const build = (key: string, defines?: Record<string, string>) => {
    const m = new T.MeshStandardMaterial({ side: T.DoubleSide })
    Object.assign((m.defines ??= {}), defines)
    m.onBeforeCompile = solid
    m.customProgramCacheKey = () => key
    return m
  }
  const material = build('metro-facade'),
    far = build('metro-facade-far', { CITY_FAR: '' })
  const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide })
  depth.onBeforeCompile = (s) => {
    vertex(s)
    patch(s, 'fragmentShader', {
      common:
        '@\nvarying vec2 vUV;flat varying vec2 vDim;varying vec4 vPaint;flat varying float vSeed;\n' + holes,
      map_fragment: 'if(gone()>0.)discard;',
    })
  }
  depth.customProgramCacheKey = () => 'metro-facade-depth'
  return {
    material,
    /** for tiles whose pixels are too big for any of the fine work */
    far,
    depth,
    uniforms,
    dispose() {
      material.dispose()
      far.dispose()
      depth.dispose()
      col.texture.dispose()
      nor.texture.dispose()
      noise.dispose()
    },
  }
}
