/**
 * City palettes and the one material every metro building shares. Windows, frames, shutters, shopfronts,
 * roof tiles and lamps are painted per pixel; damage and collapse come from a small state texture, so a
 * falling building never touches its vertex buffers.
 */
import * as T from 'three'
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
    walls: ['#e8c49a', '#d98e63', '#f1dcc0', '#c96f55', '#e9b47c', '#f4e7d4'],
    glass: ['#2f6f73', '#8a5a3c'],
    roofs: ['#a9472b', '#c0603a', '#8c3a26', '#b5542f'],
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
    walls: ['#9b3b32', '#d3a13f', '#56758a', '#e8e6de', '#3f5a4c', '#8c8f92'],
    glass: ['#35606e', '#4b6676'],
    roofs: ['#2c333a', '#3a4048', '#4a3430', '#27303a'],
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
    walls: ['#d8a860', '#c98d4b', '#e6c58c', '#b9773f', '#efd9ab', '#cf9a5d'],
    glass: ['#3f6d6a', '#7d5b32'],
    roofs: ['#caa06a', '#d9b47c', '#b98a55'],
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
    walls: ['#8fa6bd', '#cfd8e2', '#4a5a72', '#aab9c9', '#2f3c52'],
    glass: ['#1d4f7c', '#14657a', '#2b3f6e', '#38728f', '#101f3c'],
    roofs: ['#3b4554', '#59636f', '#2a3240'],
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
    walls: ['#7fb99b', '#e9e2c8', '#5d9c94', '#d9b56c', '#b7cdb0', '#c9775a'],
    glass: ['#2f6a5c', '#3f7280'],
    roofs: ['#8d4f36', '#4f7a63', '#9aa49c', '#b4663c'],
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
    walls: ['#f0ece2', '#6b4630', '#d9d2c3', '#85583a', '#b9b6ae', '#e7dcc6'],
    glass: ['#4a6b7c', '#5a7486'],
    roofs: ['#4b3428', '#5d6166', '#7a3b2e', '#3c4a48'],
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
    walls: ['#8f4b36', '#a35a3c', '#6e3f33', '#7b7f82', '#9a7254', '#55585c'],
    glass: ['#4a5458', '#6b5340'],
    roofs: ['#45484b', '#6c4a39', '#7d8284', '#35383b'],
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
    walls: ['#f7f5ee', '#eef1f0', '#fbf6e9', '#e4ecee', '#f6ede2'],
    glass: ['#2b7f93', '#3a93a6'],
    roofs: ['#2469b3', '#1f86a8', '#e9e6dd', '#d6dedf'],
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
    walls: ['#a57446', '#8a9b7a', '#d8cfb8', '#6f5138', '#b98f62', '#7d8f86'],
    glass: ['#2e5c4a', '#46695e'],
    roofs: ['#4f7a3a', '#5d8a43', '#5b3d2c', '#3f6a34'],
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
    walls: ['#e4ddcc', '#d4cbb8', '#efe9dc', '#bfb6a6', '#c9b9a0'],
    glass: ['#2c3550', '#453a5e', '#1f2b44'],
    roofs: ['#4e5a66', '#5e8c7c', '#3d4450', '#6a9a88'],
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
flat varying vec4 vHurt;flat varying vec2 vBody;flat varying float vSeed;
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

const fragmentHead = /* glsl */ `
uniform float cityLamps,cityWet,citySeconds,citySnow,cityWall;
uniform vec3 cityWin,cityTrim,cityShutter,cityLit,cityBase;
varying vec2 vUV;flat varying vec2 vDim;varying vec4 vPaint;flat varying float vSeed;
${holes}
float h21(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
/** Antialiased box: 1 inside [lo,hi] */
float box(vec2 p,vec2 lo,vec2 hi,vec2 px){vec2 a=clamp((p-lo)/px+.5,0.,1.)*clamp((hi-p)/px+.5,0.,1.);return a.x*a.y;}
float line(float x,float at,float half_,float px){return clamp((half_-abs(x-at))/px+.5,0.,1.);}
`

const surface = /* glsl */ `
vec3 alb=vPaint.rgb*vPaint.rgb,glow=vec3(0.);
float rough=.86,metal=0.,glassy=0.,ao=1.;
int kind=int(vPaint.a*255.+.5);
float g=gone();
if(g>0.)discard;
vec2 uv=vUV,px=max(fwidth(uv),vec2(1e-3));
float L=vDim.x,top=vDim.y,y=uv.y,seed=vSeed;
bool inside=!gl_FrontFacing;
float grime=vn(uv*vec2(.21,.09)+seed*57.);
float far_=clamp((max(px.x,px.y)-.22)*2.6,0.,1.);
float floorH=cityWin.z;
if(inside){
  alb=mix(vec3(.16,.15,.14),alb*.45,.35)*(.55+.7*vn(uv*.6+seed*9.));
  alb*=1.-.55*line(mod(y,floorH),0.,.2,px.y);
  ao=.55;
}else if(kind==${Face.punched}||kind==${Face.arched}){
  // render, boards, brick or ashlar, fading out before it can shimmer
  float near=1.-clamp(px.y*5.,0.,1.);
  alb*=.86+.24*grime;
  if(cityWall>2.5){vec2 c=vec2(uv.x*.8+step(.5,fract(y*.9))*.5,y*1.8);alb*=1.-near*.22*max(step(fract(c.x),.05),step(fract(c.y),.09));alb*=1.+near*(h21(floor(c))-.5)*.16;}
  else if(cityWall>1.5){vec2 c=vec2(uv.x*4.+step(.5,fract(y*6.))*.5,y*12.);float n2=1.-clamp(px.y*14.,0.,1.);alb*=1.-n2*.3*max(step(fract(c.x),.08),step(fract(c.y),.14));alb*=1.+near*(h21(floor(c))-.5)*.3;}
  else if(cityWall>.5){alb*=1.-near*.25*step(fract(y*4.),.12);}
  float bays=max(1.,floor(L/cityWin.y+.5)),cw=L/bays,ci=floor(uv.x/cw),lx=uv.x-ci*cw;
  float fi=floor(y/floorH),ly=y-fi*floorH;
  float fits=step((fi+1.)*floorH,top+.75)*step(1.7,L)*step(0.,y);
  vec2 key=vec2(ci+floor(seed*811.),fi+floor(seed*97.));
  float r=h21(key),r2=h21(key+19.7);
  float ww=min(cityWin.x,cw-.5)*.5;
  vec2 lo=vec2(cw*.5-ww,floorH*.27),hi=vec2(cw*.5+ww,floorH*.82);
  bool shop=fi<.5&&fract(seed*7.3)>.45;
  if(shop){lo=vec2(.3,.25);hi=vec2(cw-.3,floorH*.74);}
  vec2 p=vec2(lx,ly),q=px;
  float win=box(p,lo,hi,q),frame=box(p,lo-.13,hi+.13,q);
  if(kind==${Face.arched}&&!shop){
    float rad=ww,cy=hi.y-rad;
    float arc=clamp((rad-length(vec2(lx-cw*.5,max(ly-cy,0.))))/q.x+.5,0.,1.),out_=clamp((rad+.16-length(vec2(lx-cw*.5,max(ly-cy,0.))))/q.x+.5,0.,1.);
    win*=arc;frame*=out_;
  }
  float mull=max(line(lx,cw*.5,.04,px.x),line(ly,mix(lo.y,hi.y,.62),.035,px.y));
  vec3 trim=cityTrim;
  alb=mix(alb,trim*(.85+.2*grime),max(0.,frame-win)*fits);
  alb=mix(alb,trim*.95,box(p,vec2(lo.x-.2,lo.y-.2),vec2(hi.x+.2,lo.y-.08),q)*fits);
  alb*=1.-.45*box(p,vec2(lo.x-.15,lo.y-.42),vec2(hi.x+.15,lo.y-.2),q)*fits*(1.-far_);
  if(!shop&&fract(seed*3.7)>.45){
    float sh=max(box(p,vec2(lo.x-ww-.06,lo.y),vec2(lo.x-.06,hi.y-.1),q),box(p,vec2(hi.x+.06,lo.y),vec2(hi.x+ww+.06,hi.y-.1),q));
    alb=mix(alb,cityShutter*(.75+.4*step(.5,fract(ly*9.))*near),sh*fits*step(.2,r2));
  }
  float lit=step(1.-.3*cityLamps,fract(r*7.31+r2));
  if(shop)lit=step(.35,r)*step(.05,cityLamps);
  float shade=smoothstep(hi.y-.5,hi.y,ly);
  vec3 pane=mix(vec3(.018,.028,.038),vec3(.09,.12,.15),r2)*(1.-.5*shade);
  if(r>.62&&!shop)pane=mix(pane,vec3(.33,.29,.22),.7*step(mix(lo.y,hi.y,r2),ly));
  if(shop){pane=mix(vec3(.05,.045,.04),vec3(.3,.22,.16),vn(vec2(uv.x*2.4,y*3.))*.7);
    float awn=box(p,vec2(.15,floorH*.76),vec2(cw-.15,floorH*.95),q);
    alb=mix(alb,mix(cityShutter,cityTrim,step(.5,fract(uv.x*1.4))*step(fract(seed*11.),.5)),awn*step(y,floorH));}
  float cover_=win*fits*(1.-mull*(1.-far_));
  alb=mix(alb,trim*.55,win*mull*fits*(1.-far_));
  alb=mix(alb,pane,cover_);
  glassy=cover_*(shop?.7:1.);
  glow+=cover_*lit*cityLit*(.25+.75*r2*r2)*(shop?1.7:1.)*cityLamps*.95*(.6+.4*(1.-shade));
  // cornice and floor course
  alb=mix(alb,trim*.9,line(y,top-.16,.16,px.y)*.85);
  alb*=1.-.22*line(y,top-.5,.14,px.y);
  if(fract(seed*13.1)>.5)alb=mix(alb,trim*.8,line(ly,0.,.07,px.y)*step(floorH,y));
}else if(kind==${Face.ribbon}){
  alb*=.9+.18*grime;
  float ly=mod(y,floorH),fi=floor(y/floorH);
  float win=box(vec2(uv.x,ly),vec2(.35,floorH*.3),vec2(L-.35,floorH*.86),px)*step((fi+1.)*floorH,top+.9)*step(0.,y);
  float cell=floor(uv.x/cityWin.y),r=h21(vec2(cell+seed*311.,fi)),run=h21(vec2(floor(cell/3.),fi+seed*53.));
  float mull=line(mod(uv.x,cityWin.y),cityWin.y*.5,.06,px.x)*(1.-far_);
  alb=mix(alb,mix(vec3(.02,.04,.06),vec3(.1,.16,.22),r*.6),win);
  alb=mix(alb,cityTrim*.4,mull*win);
  glassy=win*(1.-mull);
  glow+=win*(1.-mull)*step(1.-.34*cityLamps,mix(r,run,.7))*mix(cityLit,vec3(1.,.72,.42),step(.55,h21(vec2(seed*71.,fi))))*cityLamps*(.2+.55*r);
  alb=mix(alb,cityTrim,line(ly,floorH*.3,.09,px.y)*.7);
  rough=mix(rough,.12,win);
}else if(kind==${Face.glass}){
  float fi=floor(y/floorH),ly=y-fi*floorH,cell=floor(uv.x/cityWin.y);
  float r=h21(vec2(cell+seed*719.,fi)),run=h21(vec2(floor(cell/4.),fi+seed*131.));
  float mull=max(line(mod(uv.x,cityWin.y),0.,.07,px.x),line(mod(uv.x+cityWin.y,cityWin.y),cityWin.y,.07,px.x))*(1.-far_*.7);
  float slab=box(vec2(.5,ly),vec2(0.,0.),vec2(1.,.55),vec2(1.,px.y));
  vec3 tint=alb*(.6+.55*r*(1.-far_)+.25*vn(uv*.03+seed*9.));
  tint*=.8+.45*smoothstep(0.,max(top,1.),y);
  alb=mix(tint,alb*1.7+.03,slab*.8);
  alb=mix(alb,cityTrim*.55,mull*.75);
  glassy=(1.-slab)*(1.-mull);
  rough=mix(.3,.06+.05*r,glassy);metal=.35*glassy;
  float on=step(1.-.27*cityLamps,mix(r,run,.72));
  glow+=glassy*on*mix(cityLit,vec3(1.,.68,.36),step(.45,h21(vec2(seed*71.,floor(fi/3.)))))*cityLamps*(.12+.5*r*r)*(.6+.4*smoothstep(0.,floorH,ly));
  alb=mix(alb,cityTrim*.8,line(y,top-.3,.3,px.y));
}else if(kind==${Face.works}){
  float rib=sin(uv.x*11.);
  alb*=(.78+.35*grime)*(1.+rib*.12*(1.-clamp(px.x*6.,0.,1.)));
  float rust=smoothstep(.55,.85,vn(uv*vec2(.5,.08)+seed*31.));
  alb=mix(alb,vec3(.23,.09,.035),rust*.55);
  float ly=top-y;
  float strip=box(vec2(uv.x,ly),vec2(.8,1.1),vec2(L-.8,2.6),px)*step(3.5,top);
  float mull=line(mod(uv.x,1.6),.8,.07,px.x);
  alb=mix(alb,vec3(.05,.07,.075),strip*(1.-mull));
  glassy=strip*(1.-mull);
  glow+=glassy*step(1.-.6*cityLamps,h21(vec2(floor(uv.x/4.8),seed*99.)))*cityLit*cityLamps*.9;
  float bay=floor(uv.x/7.),door=box(vec2(uv.x-bay*7.,y),vec2(1.6,-1.),vec2(5.4,min(4.2,top-1.)),px)*step((bay+1.)*7.,L+.1);
  alb=mix(alb,mix(cityShutter,vec3(.18,.19,.2),h21(vec2(bay,seed)))*(.8+.3*step(.5,fract(y*3.))),door);
  rough=.6;metal=.2*(1.-rust);
}else if(kind==${Face.tiles}){
  float row=y*3.2,col=uv.x*3.+mod(floor(row),2.)*.5,near=1.-clamp(px.x*4.,0.,1.);
  alb*=(.78+.4*grime)*(1.+near*(h21(floor(vec2(col,row)))-.5)*.35);
  alb*=1.-near*.35*step(.78,fract(row));
  alb*=1.-.18*line(mod(uv.x,2.6),1.3,.06,px.x);
  float snow=citySnow*smoothstep(.2,.42,vn(vRest.xz*.07+seed*17.)*.85+vn(vRest.xz*.63)*.15);
  alb=mix(alb,vec3(.72,.76,.82),snow);
  rough=.75;
}else if(kind==${Face.lamp}){
  float pulse=.94+.06*sin(citySeconds*1.3+seed*40.+vRest.y*.15);
  glow+=alb*(.06+cityLamps*2.6)*pulse;
  alb*=.45;rough=.4;
}else if(kind==${Face.metal}){
  alb*=.82+.3*grime;
  alb*=1.-.22*line(mod(uv.x,1.9),.95,.04,px.x);
  alb*=1.-.18*line(mod(y,2.4),1.2,.04,px.y);
  rough=.38;metal=.55;
}else if(kind==${Face.leaf}){
  float n=vn(vRest.xz*1.7+vRest.y*.9);
  alb*=.55+.9*n;rough=.95;
}else{
  // decks, terraces, stone and trim
  float n=vn(vRest.xz*.35+seed*21.),n2=vn(vRest.xz*2.1+vRest.y);
  alb*=.8+.28*n+.12*(n2-.5);
  if(y>top-.4&&citySnow>0.)alb=mix(alb,vec3(.7,.74,.8),citySnow*smoothstep(.5,.7,n)*.8);
  alb=mix(alb,alb*.65,cityWet);
}
// grounded: darker at the foot, warm spill from street lamps at night
if(!inside){
  ao*=mix(.55,1.,smoothstep(-.5,5.,y));
  alb=mix(alb,alb*vec3(.62,.56,.5),smoothstep(1.4,0.,y+grime*1.1)*.6);
  glow+=cityBase*alb*cityLamps*exp(-max(y,0.)*.3)*.55;
  if(kind!=${Face.lamp}&&y<top-.2&&top-y<.9&&kind!=${Face.tiles})ao*=.82;
}
alb*=mix(1.,.82,cityWet);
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
`

type Shader = Parameters<T.Material['onBeforeCompile']>[0]
/** Replace shader chunks by name; fails loudly if Three.js ever renames one. */
function patch(shader: Shader, stage: 'vertexShader' | 'fragmentShader', edits: Record<string, string>) {
  for (const [name, code] of Object.entries(edits)) {
    const key = `#include <${name}>`
    if (!shader[stage].includes(key)) throw new Error(`Shader chunk ${name} not found`)
    shader[stage] = shader[stage].replace(key, code.replaceAll('@', key))
  }
}

export function makeFacades(theme: Theme, lamps: { value: number }, state: T.DataTexture) {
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
  }
  const vertex = (shader: Shader) => {
    Object.assign(shader.uniforms, uniforms)
    patch(shader, 'vertexShader', {
      common: '@\n' + vertexHead,
      begin_vertex: 'vec3 transformed=cityFall(position);vUV=info.xy;vDim=info.zw;vPaint=paint;',
    })
  }
  const material = new T.MeshStandardMaterial({ side: T.DoubleSide })
  material.onBeforeCompile = (s) => {
    vertex(s)
    patch(s, 'fragmentShader', {
      common: '@\n' + fragmentHead,
      map_fragment: surface,
      roughnessmap_fragment: 'float roughnessFactor=rough;',
      metalnessmap_fragment: 'float metalnessFactor=metal;',
      // Vertex normals are flat already; inside faces must not be flipped or torn rooms light up.
      emissivemap_fragment: 'totalEmissiveRadiance+=glow;',
      lights_physical_fragment:
        '@\nmaterial.specularColorBlended=mix(material.specularColorBlended,vec3(.2,.23,.26),glassy);',
      lights_fragment_end:
        '@\nreflectedLight.indirectDiffuse*=ao;reflectedLight.directDiffuse*=mix(1.,ao,.35);',
    })
  }
  material.customProgramCacheKey = () => 'metro-facade'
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
    depth,
    uniforms,
    dispose() {
      material.dispose()
      depth.dispose()
    },
  }
}
