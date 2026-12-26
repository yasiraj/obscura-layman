/**
 * Everything that lies on a street, in one shader and one mesh per tile: carriageways and junctions with their
 * paint and wear, kerb stones, pavements and the pits round the street trees. Also the lamps' shine on a wet road.
 *
 * `ends.z` says what a corner belongs to: 0 carriageway, 1 junction, 2 pavement, 3 pavement corner,
 * 4 kerb stone, 5 tree pit. What the four numbers in `road` mean depends on it.
 */
import * as T from 'three'
import type { Context } from '../contract'
import { CELL, FINE, Occ, PAVING, ZEBRA, roadLift, junctions, meet, type Arm, type Layout } from './plan'
import { GROUND_GLSL, lamplight, LAMPS, layers, lean, tones } from './ground'
import { Grow } from './grow'

/** A kerb stone is this wide, and stands this high above the ground the street is laid on. */
export const KERB_WIDTH = 0.2
export const KERB_TOP = 0.2
/** A kerb dropped for a crossing lies level with the highest of the road surfaces. */
export const KERB_DROPPED = 0.142
/** Corners carry their numbers as small integers, two centimetres to one, to halve what the card holds. */
export const UNIT = 0.02
const SEED = 30000
/** Tree pits are squares of this half side, this far beyond the kerb. */
const PIT = 0.68
const TREE_LINE = 2.9

const ROAD_HEAD = `
uniform vec3 tone[12],town;varying vec4 vRoad;varying vec4 vEnds;varying vec4 vZebra;varying vec3 vW;
float line(float d,float h,float w){return clamp((h-abs(d))/w+.5,0.,1.)*min(1.,2.*h/w);}
// From the middle of the nearest lane, and where its two wheels run
float lane(float x,float h){float s=abs(x);return s-(h>8.?(s<4.53?2.3:6.6):h*.5);}
float wheels(float off){return smoothstep(.55,.12,abs(abs(off)-.8));}
// A cast iron cover in its ring of mortar
vec3 manhole(vec3 c,vec2 d,float pw,float crisp){
 float r=length(d);if(r>.6+pw)return c;
 float iron=clamp((.36-r)/pw+.5,0.,1.),collar=clamp((.53-r)/pw+.5,0.,1.)-iron,fade=min(1.,.7/pw);
 float raised=step(.5,fract(d.x*8.))*step(.5,fract(d.y*8.))*step(r,.23)+step(.62,fract(r*14.))*step(.23,r);
 c=mix(c,c*1.3+.008,collar*.75*fade);
 c=mix(c,vec3(.04,.035,.031)*(1.+raised*1.1*crisp),iron*fade);
 return c*(1.-.5*max(line(r-.36,.012,pw),line(r-.53,.012,pw)));
}
`

const ROAD = `
#define ZEBRA_HALF ${(ZEBRA / 2).toFixed(2)}
// road: offset across, metres along, edge length, half width. ends: trim at each end, kind, seed
float across=vRoad.x,along=vRoad.y,len=vRoad.z,half_=vRoad.w,side=abs(across),kind=vEnds.z,seed=vEnds.w;
float wa=max(fwidth(across),.002)*.8,wl=max(fwidth(along),.002)*.8;
vec2 p=vW.xz;float pw=max(length(fwidth(p))*.7,.003),close=1.-smoothstep(.12,.7,pw),crisp=1.-smoothstep(.025,.1,pw);
float big=gn(p/17.),blot=gn(p/3.1),fine=gn(p*1.9);
// Whatever changes slowly comes from the place, not from the piece of street, so that no join shows.
float age=smoothstep(.25,.75,gn(p/143.+7.)*.65+gn(p/47.)*.35);
float worn=smoothstep(.22,.72,gn(p*1.3)*.45+gn(p/4.3)*.55);
// paint flakes off in small pieces, and fades whole stretches at a time
float flake=1.-crisp*.6*smoothstep(.68,.84,gn(p*15.)*.6+gn(p*5.3)*.4+(1.-worn)*.1);
float kept=.3+.7*smoothstep(.2,.45,gn(p/37.+3.));
float paint=(.32+.62*worn)*kept*flake;
float noStop=step(.6,gn(p/190.+23.));
vec3 white=vec3(.45,.44,.4),yellow=vec3(.47,.28,.03);
vec3 c;float rough=.88;
if(kind<1.5){
 vec3 base=mix(vec3(.064,.066,.072),vec3(.142,.133,.119),age);
 base=mix(base,town*(dot(base,vec3(.3,.6,.1))/max(.01,dot(town,vec3(.3,.6,.1)))),.45);
 c=surf(base,one(4,p,6.),.15);
 // stains from a photograph, at two sizes so that no repeat shows from the air (Low makes do with one, faintly)
 vec3 old=ratio(5,p,13.).rgb;c*=mix(1.,clamp(dot(old,vec3(.3,.6,.1)),.55,1.45),(.2+.45*age)*(1.-.5*lean));
 c*=.87+.26*big;
 // the stones in the asphalt, from close up
 if(crisp>0.){c*=1.+(gn(p*13.)-.5)*.24*crisp;c+=.028*smoothstep(.76,.92,gn(p*21.+5.))*crisp;}
 // tar seams along old cracks
 vec2 q=kind<.5?vec2(across,along):p;
 float n=gn(vec2(q.x*1.5,q.y*.075)+seed*53.);
 float seam=(1.-smoothstep(0.,.014+pw*.05,abs(n-.5)))*smoothstep(.56,.72,gn(p/21.+3.))*close*(kind<.5?1.:.4);
 c=mix(c,vec3(.022),seam*.65);rough=mix(rough,.55,seam);
 float track=0.,off=9.;
 if(kind<.5){
  float wide=step(8.,half_);
  off=lane(across,half_);track=wheels(off);
  // two dark, polished wheel paths in each lane, and drips between them
  c*=1.-.17*track*(.65+.7*gn(vec2(along/11.,across*.4)))-.13*smoothstep(.5,0.,abs(off))*smoothstep(.3,.8,gn(vec2(along/4.,across*1.3)));
  rough-=.14*track;
  // cut-and-fill patches
  float cell=floor(along/9.+seed*5.),h=gh(vec2(cell,floor(across/3.3)+seed*91.));
  if(h>.86){
   vec2 l=vec2(mod(across,3.3)-1.65,mod(along+seed*45.,9.)-4.5);vec2 r=vec2(.6+1.*fract(h*37.),.9+3.*fract(h*71.));
   float d=max(abs(l.x)-r.x,abs(l.y)-r.y);
   c=mix(c,c*(fract(h*13.)<.6?.72:1.24),clamp(.5-d/pw,0.,1.));
   c*=1.-.4*line(d,.04,pw)*close;
  }
  // long narrow trenches where pipes were laid
  float th=gh(vec2(floor(along/29.+seed*3.),seed*43.));
  if(th>.76){
   float x=across-(fract(th*29.)-.5)*half_*1.5,m=mod(along+seed*87.,29.)-14.5;
   float d=max(abs(x)-.4-.3*fract(th*61.),abs(m)-6.-7.*fract(th*17.));
   c=mix(c,c*(fract(th*7.)<.5?.72:1.22),clamp(.5-d/pw,0.,1.));
   c*=1.-.45*line(d,.03,pw)*close;
  }
  // a crack straight across now and then
  float cy=mod(along+gn(vec2(across*.9,seed*9.))*1.3+seed*71.,23.)-11.;
  c*=1.-.4*line(cy,.02,wl)*step(.4,gh(vec2(floor(along/23.),seed)))*close;
  // a concrete gutter against the kerb
  float gutter=band(side,half_-.42,half_+.1,wa);
  c=mix(c,surf(tone[11]*.5,ratio(11,p,3.).rgb,.2),gutter*.6);
  c*=1.-.35*line(mod(along,1.5)-.75,.012,wl)*gutter*close;
  // covers, small valve lids and gully grates
  float mc=floor(along/31.),mh=gh(vec2(mc,seed*17.));
  c=manhole(c,vec2(across-(mh-.5)*half_*1.2,along-(mc*31.+8.+mh*15.)),pw,crisp);
  float vc=floor(along/13.),vh=gh(vec2(vc,seed*29.));
  vec2 vd=abs(vec2(across-(vh-.5)*half_*1.6,along-(vc*13.+2.+fract(vh*7.)*9.)));
  if(vh>.55){float lid=max(vd.x,vd.y);c=mix(c,vec3(.035,.033,.032),clamp((.11-lid)/pw+.5,0.,1.)*crisp);c=mix(c,c*1.7,line(lid-.14,.025,pw)*crisp);}
  float gm=mod(along+seed*30.,24.);
  float gully=band(side,half_-.46,half_-.07,wa)*band(gm,0.,.75,wl);
  c=mix(c,vec3(.012)+vec3(.06)*step(.55,fract(gm/.1))*crisp,gully);
  float start=along-vEnds.x,stop=len-along-vEnds.y;
  bool ja=vEnds.x>.5,jb=vEnds.y>.5;
  // Cars wait just short of the crossing nearest each end (plan.stopLines, driving.ts): the line is painted
 // there, and the other lines end at it. Where there is none, they end short of the junction.
 vec4 has=step(0.,vZebra),za_=mix(vec4(999.),vZebra,has),zb_=mix(vec4(999.),len-vZebra,has);
 float za=min(min(za_.x,za_.y),min(za_.z,za_.w)),zb=min(min(zb_.x,zb_.y),min(zb_.z,zb_.w));
 bool pa=ja&&za<min(len*.5,33.),pb=jb&&zb<min(len*.5,33.);
 float qa=za+ZEBRA_HALF+.22,qb=zb+ZEBRA_HALF+.22;
 float inner=step(pa?qa:ja?vEnds.x+6.2:-99.,along)*step(pb?qb:jb?vEnds.y+6.2:-99.,len-along);
  // oil where engines idle before the lights
  float idle=max(ja?1.-smoothstep(5.,18.,start):0.,jb?1.-smoothstep(5.,18.,stop):0.);
  c*=1.-.3*idle*smoothstep(.45,.8,gn(vec2(across*1.4,along*.35)))*smoothstep(1.,0.,abs(off));
  // grit washed into the gutter, and the shade at the foot of the kerb
  c=mix(c,tone[3]*(.4+.4*fine),smoothstep(half_-.9,half_-.15,side)*smoothstep(.45,.8,gn(p/5.+seed))*.5);
  c*=1.-.2*smoothstep(half_-.5,half_,side)-.3*band(side,half_-.08,half_+.1,wa);
  // ---- paint, rubbed thin where the wheels cross it
  float alpha=paint*(1.-.28*track);
  float dash=band(mod(along,8.),0.,3.,wl);
  float centre=wide>.5?line(side-.18,.06,wa):line(across,.065,wa)*dash;
  float mark=centre*inner;
  vec3 ink=wide>.5&&gn(p/620.+11.)>.42?yellow:white;
  c=mix(c,ink,mark*alpha);
  float lanes=wide>.5?line(side-4.53,.065,wa)*dash:0.;
  float edge=line(side-(half_-.55),.055,wa)*max(wide,step(.55,gn(p/230.+5.))*(1.-noStop));
  // two yellow lines along narrow streets where nobody may stop
  float held=(1.-wide)*noStop*max(line(side-(half_-.66),.045,wa),line(side-(half_-.5),.045,wa));
  c=mix(c,white,max(lanes,edge)*inner*alpha);
  c=mix(c,yellow,held*inner*alpha);
  mark=max(mark,max(max(lanes,edge),held)*inner);
  // lane arrows on the way up to a stop line: the tip 7.5 m before the junction
  if(len-vEnds.x-vEnds.y>22.&&pw<.45){
   float v=(across<0.?(ja?start:-9.):(jb?stop:-9.))-7.5,u=off;
   if(v>-.3&&v<3.8&&abs(u)<1.4){
    float tip=clamp((v*.4-abs(u))/wa+.5,0.,1.)*band(v,0.,1.15,wl);
    float arrow=max(tip,line(u,.085,wa)*band(v,1.1,3.5,wl));
    // the lane nearer the middle may also turn left, the outer one right
    float turn=wide>.5?(side<4.53?-1.:1.):(fract(seed*13.)<.5?(fract(seed*29.)<.5?-1.:1.):0.);
    if(turn!=0.){
     float s=u*turn;
     arrow=max(arrow,band(s,0.,.6,wa)*line(v-2.3,.085,wl));
     arrow=max(arrow,clamp(((1.02-s)*.66-abs(v-2.3))/wl+.5,0.,1.)*band(s,.56,1.02,wa));
    }
    c=mix(c,white,arrow*alpha);mark=max(mark,arrow);
   }
  }
  // zebras where the plan says people cross, painted over the lane lines and kept fresher than them
  vec4 off_=abs(vec4(along)-vZebra);float zc=min(min(off_.x,off_.y),min(off_.z,off_.w));
  float bars=band(mod(across+40.,1.1),0.,.52,wa);bars=mix(bars,.47,smoothstep(.35,.8,wa));
  float zebra=clamp((ZEBRA_HALF-zc)/wl+.5,0.,1.)*bars*step(side,half_-.5);
  float stopline=max(pa?line(along-qa,.15,wl)*step(across,-.1):0.,pb?line(len-along-qb,.15,wl)*step(.1,across):0.)*step(side,half_-.4);
  float fresh=max(alpha,.74*(1.-.22*track)*(.7+.3*flake));
  c=mix(c,white,max(zebra*fresh,stopline*alpha));
  rough=mix(rough,.62,max(mark*alpha,max(zebra,stopline)*.8));
 }else{
  // a junction: road holds the place in it and the half widths of the two streets that meet here
  float lx=across,lz=along,hm=len,hc=half_;
  track=wheels(lane(lx,hm))*step(abs(lx),hm);
  if(hc>0.){
   track=max(track,wheels(lane(lz,hc))*step(abs(lz),hc))*.8;
   // wheel paths bending round each corner
   vec2 r=vec2(hm,hc)+2.-abs(vec2(lx,lz));
   if(r.x>0.&&r.y>0.)track=max(track,wheels(length(r)-min(hm,hc)*.55-2.));
  }
  // kept faint: all the ways across lie over one another here, and dark they would weave a pattern
  c*=1.-.12*track*(.5+.8*smoothstep(.25,.7,gn(p/7.)));rough-=.12*track;
  // squares of newer or older asphalt let in over the years
  vec2 cells=vec2(lx,lz)/vec2(6.6,5.2)+seed*17.;
  float h=gh(floor(cells)+seed*31.);
  if(h>.74){
   vec2 l=(fract(cells)-.5)*vec2(6.6,5.2),r=vec2(.8+2.*fract(h*37.),.6+1.6*fract(h*71.));
   float d=max(abs(l.x)-r.x,abs(l.y)-r.y);
   c=mix(c,c*(fract(h*13.)<.55?.74:1.22),clamp(.5-d/pw,0.,1.));
   c*=1.-.3*line(d+(fine-.5)*.06,.035,pw)*close;
  }
  // drips where engines wait, and scuffs
  c*=1.-.2*smoothstep(.5,.85,gn(p/2.6))*smoothstep(.3,.7,gn(p/9.));
  // tyre scuffs: part of a ring here and there, each with its own middle and size
  vec2 id=floor(p/17.);float arc=abs(length(mod(p,17.)-8.5-(vec2(gh(id),gh(id+7.))-.5)*3.)-3.5-3.*gh(id+3.)+gn(p/6.)-.5);
  c*=1.-.1*smoothstep(.8,0.,arc)*step(.45,gh(id+9.))*smoothstep(.45,.7,gn(p/5.));
  // near the middle, so that the junction's edge never cuts a cover in half
  c=manhole(c,vec2(lx,lz)-(fract(seed*vec2(7.,11.))-.5)*min(hm,8.),pw,crisp);
  // where a side street joins a main one, the main street's lines carry on, broken
  if(hm>8.&&hc>0.&&hc<8.){
   float give=line(abs(lx)-(hm-.55),.08,pw)*band(mod(lz+.6,2.4),0.,1.2,pw);
   float middle=line(abs(lx)-.18,.055,pw)*band(mod(lz+1.,6.),0.,2.,pw);
   c=mix(c,white,max(give,middle)*step(abs(lz),hc+.4)*paint*(1.-.35*track));
  }
  // a yellow box on some of the big crossroads: keep it clear
  if(hm>8.&&hc>8.&&fract(seed*19.)<.4){
   vec2 d=abs(vec2(lx,lz))-vec2(hm,hc)+1.1;float e=max(d.x,d.y);
   float mesh=max(line(mod(lx+lz,3.)-1.5,.06,pw),line(mod(lx-lz,3.)-1.5,.06,pw));
   c=mix(c,yellow,max(line(e,.1,pw),mesh*step(e,0.))*paint*.8*(1.-.35*track));
  }
 }
 // rain: darker, glossy, and water standing in the ruts and gutters
 if(wet>0.){
  float low=gn(p/4.6)*.6+gn(p/1.4)*.28+.14*track+(kind<.5?.22*smoothstep(half_-1.5,half_-.3,side):0.);
  float puddle=wet*smoothstep(.66,.82,low);
  float film=kind<.5?gn(vec2(across*1.7,along*.11)):gn(p*.45);
  c*=1.-wet*.42-puddle*.2;rough=mix(mix(rough,.17+.34*film,wet),.07,puddle);
 }
}else if(kind<3.5){
 float out_=side-half_;
 vec2 q=vec2(along,out_);
 // whole blocks are laid alike
 float laid=gn(p/170.+11.);
 int l=laid<.47?6:laid<.66?7:11;
 float size=l==6?3.:l==7?1.7:5.;
 c=surf(tone[6]*(1.1+.26*gn(p/59.+3.)),ratio(l,q,size).rgb,.35);
 // slabs faded, replaced or cracked one by one
 vec2 unit=l==6?vec2(.5):l==7?vec2(.85):vec2(2.4,1.8);
 float t=gh(floor(q/unit)+seed*31.);
 c*=1.+(t-.5)*.12*close;
 c*=1.+(step(.955,t)*.18-step(t,.04)*.2)*close;
 vec2 f=fract(q/unit)-.5;
 if(l==11){vec2 j=(.5-abs(f))*unit;c*=1.-.38*line(min(j.x,j.y),.012,pw)*close;}
 c*=1.-.35*step(.92,t)*line(f.x*(t-.96)*22.+f.y+(gn(q*3.)-.5)*.2,.02/unit.x,pw/unit.x)*close;
 // small setts behind the kerb, where the posts stand
 float setts=band(out_,.3,.9,wa);
 if(setts>0.)c=mix(c,surf(tone[6]*.84,ratio(7,q,1.15).rgb,.4),setts*.85);
 c*=1.-.3*line(out_-.92,.014,wa)*close;
 // an edging course at the back, and the grime of the building line
 float back=band(out_,3.22,3.8,wa);
 c=mix(c,surf(tone[11]*1.02,vec3(1.),0.),back*.75);
 c*=1.-.3*line(mod(along,.6)-.3,.008,wl)*back*close;
 c*=1.-.22*smoothstep(2.95,3.65,out_);
 // stains and dropped gum
 c*=1.-.2*smoothstep(.55,.85,blot)*smoothstep(.4,.7,gn(p/11.))-.08*fine*close;
 c*=1.-.45*step(.8,gn(p*6.3))*smoothstep(.45,.75,gn(p/2.7))*crisp;
 if(kind<2.5){
  if(half_<8.5&&fract(seed*3.3)<.34){
   float verge=band(out_,.45,1.75,wa);
   c=mix(c,surf(mix(tone[0],tone[1],smoothstep(.35,.75,gn(p/6.))),ratio(0,p,4.).rgb,.8),verge);
   c*=1.-.3*line(abs(out_-1.1)-.65,.05,wa);
  }
  // blistered paving where a crossing meets the kerb, to be felt underfoot
  vec4 o=abs(vec4(along)-vZebra);float zc=min(min(o.x,o.y),min(o.z,o.w));
  float tactile=clamp((ZEBRA_HALF-.3-zc)/wl+.5,0.,1.)*band(out_,.26,.9,wa);
  if(tactile>0.){
   float dome=1.-smoothstep(.22,.36,length(fract(q/.11)-.5));
   c=mix(c,vec3(.22,.155,.072)*(.75+.35*worn)*(1.+(dome-.35)*.6*crisp),tactile*.85);
  }
 }
 // the edge stones and the dirt behind them
 float kerb=band(out_,-.02,.22,wa);
 c=mix(c,surf(tone[11]*1.25,ratio(11,p,2.).rgb,.2)*(1.-.25*line(mod(along,1.)-.5,.012,wl)*close),kerb);
 c*=1.-.2*band(out_,.21,.33,wa);
 if(wet>0.){float pool=smoothstep(.66,.8,gn(p/2.3)*.7+gn(p*1.1)*.3);c*=1.-wet*(.3+.12*pool);rough=mix(rough,mix(.34,.08,pool),wet);}
}else if(kind<4.5){
 // a kerb stone: road.x is 0 at its foot and 1 on top
 c=surf(tone[11]*1.3,ratio(11,vec2(along,across*.3),2.2).rgb,.2);
 c*=1.-.35*line(mod(along,1.)-.5,.012,wl)*close;
 c*=mix(.45,1.,smoothstep(0.,.75,across))*(.9+.2*blot);
 if(half_<8.)c=mix(c,yellow*.9,noStop*band(across,.3,.97,fwidth(across)+.001)*paint*.85);
 c*=1.-wet*.3;rough=mix(.82,.3,wet);
}else{
 // the square of soil round a street tree, road.xy metres from the trunk
 float e=max(abs(across),abs(along));
 c=surf(tone[2]*.62,ratio(2,p,1.6).rgb,.6)*(.75+.5*gn(p*7.));
 c*=mix(.5,1.,smoothstep(.08,.55,length(vec2(across,along))));
 c=mix(c,surf(tone[11]*1.08,vec3(1.),0.)*(.85+.3*blot),band(e,.54,.72,wa));
 c*=1.-wet*.35;rough=mix(.95,.35,wet);
}
diffuseColor.rgb=c;
`

/** Asphalt, paint, kerbs and pavement in one shader. */
function roadMaterial(ctx: Context, plan: Layout, wet: { value: number }) {
  const pictures = layers(ctx.assets.material)
  const material = new T.MeshStandardMaterial({
    roughness: 0.9,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  material.customProgramCacheKey = () => 'strike-road'
  material.onBeforeCompile = (s) => {
    s.uniforms.layers = { value: pictures.texture }
    s.uniforms.grain = { value: pictures.noise }
    s.uniforms.mean = { value: pictures.mean }
    s.uniforms.tone = { value: tones(plan) }
    s.uniforms.town = { value: new T.Color(plan.palette.asphalt) }
    s.uniforms.wet = wet
    s.uniforms.lean = lean
    Object.assign(s.uniforms, lamplight)
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec4 road;attribute vec4 ends;attribute vec4 zebra;varying vec4 vRoad;varying vec4 vEnds;varying vec4 vZebra;varying vec3 vW;',
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\nvRoad=road*${UNIT};vEnds=vec4(ends.xyz*${UNIT},ends.w/${SEED}.);vZebra=zebra*${UNIT};vW=position;`,
      )
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${GROUND_GLSL}${ROAD_HEAD}`)
      .replace('#include <map_fragment>', `float roadRough=.9;{${ROAD}roadRough=rough;}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=roadRough;')
      // Kerb stones have upright faces; their corners all point up, so take the face's own direction.
      .replace(
        '#include <normal_fragment_maps>',
        '#include <normal_fragment_maps>\nif(vEnds.z>3.5&&vEnds.z<4.5)normal=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));',
      )
      .replace('#include <emissivemap_fragment>', LAMPS)
  }
  return material
}

type Point = [number, number]
/** Stands for the length of a bend's carriageway, which no junction comes near enough to mark. */
const BEND = 600
/** One cross-section of a kerb: the road edge, the way to the pavement, metres along and the height of its top. */
export type KerbRow = { x: number; z: number; ox: number; oz: number; s: number; top: number }

/** No crossings: what a corner off the carriageway is told. */
const PLAIN: number[] = []

/** Accumulates the triangles of one tile. */
function paver(plan: Layout) {
  // Places stay exact until the end, for turning the triangles; the rest is packed as it is written.
  const places = new Grow(Float64Array),
    road = new Grow(Int16Array),
    ends = new Grow(Int16Array),
    zebra = new Grow(Int16Array),
    index = new Grow(Uint32Array),
    stones = new Grow(Uint32Array)
  let count = 0,
    lastX = NaN,
    lastZ = NaN,
    lastHeight = 0
  /** `r0`..`r3` are the corner's `road` numbers, `e` its `ends` and `zs` the crossings of its street. */
  const vertex = (
    x: number,
    z: number,
    lift: number,
    r0: number,
    r1: number,
    r2: number,
    r3: number,
    e: number[],
    zs: number[] = PLAIN,
  ) => {
    // A kerb's face stands on one point twice over, so the last height asked is kept.
    if (x !== lastX || z !== lastZ) lastHeight = plan.surface((lastX = x), (lastZ = z))
    let o = places.room(3)
    places.data[o++] = x
    places.data[o++] = lastHeight + lift
    places.data[o] = z
    // the fourth number of `ends` is the seed, a share of one; the rest are metres and the kind
    o = road.room(4)
    road.data[o++] = Math.round(r0 * (1 / UNIT))
    road.data[o++] = Math.round(r1 * (1 / UNIT))
    road.data[o++] = Math.round(r2 * (1 / UNIT))
    road.data[o] = Math.round(r3 * (1 / UNIT))
    o = ends.room(4)
    ends.data[o++] = Math.round(e[0] * (1 / UNIT))
    ends.data[o++] = Math.round(e[1] * (1 / UNIT))
    ends.data[o++] = Math.round(e[2] * (1 / UNIT))
    ends.data[o] = Math.round(e[3] * SEED)
    o = zebra.room(4)
    zebra.data[o++] = Math.round((zs[0] ?? -99) * (1 / UNIT))
    zebra.data[o++] = Math.round((zs[1] ?? -99) * (1 / UNIT))
    zebra.data[o++] = Math.round((zs[2] ?? -99) * (1 / UNIT))
    zebra.data[o] = Math.round((zs[3] ?? -99) * (1 / UNIT))
    return count++
  }
  /** A triangle turned to face (ox, oy, oz), up unless told otherwise. */
  const tri = (a: number, b: number, c: number, ox = 0, oy = 1, oz = 0, into = index) => {
    const pos = places.data,
      ux = pos[b * 3] - pos[a * 3],
      uy = pos[b * 3 + 1] - pos[a * 3 + 1],
      uz = pos[b * 3 + 2] - pos[a * 3 + 2],
      vx = pos[c * 3] - pos[a * 3],
      vy = pos[c * 3 + 1] - pos[a * 3 + 1],
      vz = pos[c * 3 + 2] - pos[a * 3 + 2]
    const facing = (uy * vz - uz * vy) * ox + (uz * vx - ux * vz) * oy + (ux * vy - uy * vx) * oz
    const o = into.room(3)
    into.data[o] = a
    into.data[o + 1] = facing >= 0 ? b : c
    into.data[o + 2] = facing >= 0 ? c : b
  }
  /** Joins rows of `w` corners, the first starting at `first`. */
  const stitch = (first: number, rows: number, w: number) => {
    for (let i = 0; i < rows - 1; i++)
      for (let j = 0; j < w - 1; j++) {
        const a = first + i * w + j
        tri(a, a + 1, a + w)
        tri(a + 1, a + w + 1, a + w)
      }
  }
  return {
    /** A strip along a street from `from` to `to` metres; `offs` are positions across, ascending. */
    strip(
      ax: number,
      az: number,
      bx: number,
      bz: number,
      from: number,
      to: number,
      offs: number[],
      lift: number,
      half: number,
      e: number[],
      zebras?: number[],
    ) {
      const len = Math.hypot(bx - ax, bz - az),
        ux = (bx - ax) / len,
        uz = (bz - az) / len,
        n = Math.max(1, Math.ceil((to - from) / 7)),
        first = count
      for (let i = 0; i <= n; i++) {
        const s = from + ((to - from) * i) / n
        for (const o of offs)
          vertex(ax + ux * s - uz * o, az + uz * s + ux * o, lift, o, s, len, half, e, zebras)
      }
      stitch(first, n + 1, offs.length)
    },
    /**
     * A carriageway round a bend, between the two pavement curves, so that its paint carries on. `right` and
     * `left` run the same way, `right` on the side of negative offsets.
     */
    bend(right: Point[], left: Point[], from: number, lifts: [number, number], half: number, e: number[]) {
      const first = count,
        shares = [-1, -0.5, 0, 0.5, 1]
      let along = from
      right.forEach((r, i) => {
        const l = left[i]
        if (i)
          along += Math.hypot(
            (r[0] + l[0] - right[i - 1][0] - left[i - 1][0]) / 2,
            (r[1] + l[1] - right[i - 1][1] - left[i - 1][1]) / 2,
          )
        const lift = lifts[0] + ((lifts[1] - lifts[0]) * i) / (right.length - 1)
        for (const o of shares) {
          const t = (o + 1) / 2
          vertex(r[0] + (l[0] - r[0]) * t, r[1] + (l[1] - r[1]) * t, lift, o * half, along, BEND, half, e)
        }
      })
      stitch(first, right.length, shares.length)
    },
    /**
     * A junction's outline round (x, z); a big one gets a ring half way out so it follows the ground. Outline
     * points may bring their own height, to meet a street's end exactly. (dx, dz) is the main street.
     */
    fan(
      x: number,
      z: number,
      rim: number[][],
      lift: number,
      dx: number,
      dz: number,
      halves: [number, number],
      e: number[],
    ) {
      const at = ([px, pz, own]: number[]) =>
        vertex(
          px,
          pz,
          own ?? lift,
          (px - x) * -dz + (pz - z) * dx,
          (px - x) * dx + (pz - z) * dz,
          halves[0],
          halves[1],
          e,
        )
      const o = at([x, z]),
        out = rim.map(at),
        wide = rim.some(([px, pz]) => Math.hypot(px - x, pz - z) > 15),
        mid = wide ? rim.map(([px, pz]) => at([(px + x) / 2, (pz + z) / 2])) : null
      for (let i = 0; i < rim.length; i++) {
        const j = (i + 1) % rim.length
        if (!mid) {
          tri(o, out[i], out[j])
          continue
        }
        tri(o, mid[i], mid[j])
        tri(mid[i], out[i], out[j])
        tri(mid[i], out[j], mid[j])
      }
    },
    /** Pavement between two matching lines, the kerb first. */
    ribbon(inner: number[][], outer: number[][], lift: number, half: number, e: number[]) {
      let along = 0
      const first = count
      inner.forEach((a, i) => {
        if (i) along += Math.hypot(a[0] - inner[i - 1][0], a[1] - inner[i - 1][1])
        const b = outer[i]
        vertex(a[0], a[1], lift, half, along, 0, half, e)
        vertex(b[0], b[1], lift, half + Math.hypot(b[0] - a[0], b[1] - a[1]), along, 0, half, e)
      })
      for (let i = 0; i < inner.length - 1; i++) {
        const a = first + i * 2
        tri(a, a + 1, a + 2)
        tri(a + 1, a + 3, a + 2)
      }
    },
    /** A kerb stone along `rows`: its face to the road and its top. The pavement runs on underneath. */
    kerb(rows: KerbRow[], half: number, seed: number) {
      const first = count,
        e = [0, 0, 4, seed]
      for (const r of rows) {
        vertex(r.x, r.z, 0.09, 0, r.s, 0, half, e)
        vertex(r.x, r.z, r.top, 1, r.s, 0, half, e)
        vertex(r.x + r.ox * KERB_WIDTH, r.z + r.oz * KERB_WIDTH, r.top, 1, r.s, 0, half, e)
      }
      for (let i = 0; i < rows.length - 1; i++) {
        const a = first + i * 3,
          { ox, oz } = rows[i]
        for (const [j, x, y, z] of [
          [0, -ox, 0, -oz],
          [1, 0, 1, 0],
        ]) {
          tri(a + j, a + j + 1, a + j + 3, x, y, z, stones)
          tri(a + j + 1, a + j + 4, a + j + 3, x, y, z, stones)
        }
      }
    },
    /** A square of soil round a trunk, square to the street (ux, uz). */
    pit(x: number, z: number, ux: number, uz: number, seed: number) {
      const first = count
      for (const [u, v] of [
        [-PIT, -PIT],
        [PIT, -PIT],
        [-PIT, PIT],
        [PIT, PIT],
      ])
        vertex(x + ux * u - uz * v, z + uz * u + ux * v, 0.084, u, v, 0, 0, [0, 0, 5, seed])
      stitch(first, 2, 2)
    },
    geometry() {
      const g = new T.BufferGeometry()
      g.setAttribute('position', new T.Float32BufferAttribute(places.data.subarray(0, places.length), 3))
      const normal = new Int8Array(count * 4)
      for (let i = 1; i < normal.length; i += 4) normal[i] = 127
      g.setAttribute('normal', new T.InterleavedBufferAttribute(new T.InterleavedBuffer(normal, 4), 3, 0, true))
      g.setAttribute('road', new T.BufferAttribute(road.cut(), 4))
      g.setAttribute('ends', new T.BufferAttribute(ends.cut(), 4))
      g.setAttribute('zebra', new T.BufferAttribute(zebra.cut(), 4))
      // Kerb stones last, so that Low can stop short of them. Two bytes a number where the corners allow, as
      // three.js would choose.
      const flat = index.data.subarray(0, index.length),
        raised = stones.data.subarray(0, stones.length),
        far = (a: number) => a >= 65535,
        wide = count > 65535 && (flat.some(far) || raised.some(far)),
        all = new (wide ? Uint32Array : Uint16Array)(flat.length + raised.length)
      all.set(flat)
      all.set(raised, flat.length)
      g.setIndex(new T.BufferAttribute(all, 1))
      g.userData.flat = flat.length
      g.computeBoundingBox()
      g.computeBoundingSphere()
      return g
    },
  }
}

/** The graphics card keeps its own copy, and nothing reads these again. */
function release(g: T.BufferGeometry) {
  for (const a of [...Object.values(g.attributes), g.index!]) {
    const held = a instanceof T.InterleavedBufferAttribute ? a.data : a
    held.onUpload(() => {
      held.array = new (held.array.constructor as new (n: number) => T.TypedArray)(0)
    })
  }
}

const curve = (a: number[], c: number[], b: number[], steps: number): Point[] =>
  Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps,
      u = 1 - t
    return [u * u * a[0] + 2 * u * t * c[0] + t * t * b[0], u * u * a[1] + 2 * u * t * c[1] + t * t * b[1]]
  })

/** Whether (x, z) is inside some street's carriageway, a hand's width from its edge. */
export function carriageways(plan: Layout) {
  const { roads, edges, turning } = plan
  // Streets and turning circles by 40 m cell; the kerbs ask a million times over.
  const cells = new Map<number, number[]>(),
    circles = new Map<number, [number, number, number][]>()
  const cell = (x: number, z: number) => Math.floor(x / 40) * 4096 + Math.floor(z / 40)
  const file = <V>(into: Map<number, V[]>, v: V, x0: number, z0: number, x1: number, z1: number) => {
    for (let i = Math.floor((x0 - 12) / 40); i <= (x1 + 12) / 40; i++)
      for (let j = Math.floor((z0 - 12) / 40); j <= (z1 + 12) / 40; j++) {
        const list = into.get(i * 4096 + j)
        if (list) list.push(v)
        else into.set(i * 4096 + j, [v])
      }
  }
  edges.forEach((e, k) => {
    const a = roads.nodes[e.a],
      b = roads.nodes[e.b]
    file(cells, k, Math.min(a.x, b.x), Math.min(a.z, b.z), Math.max(a.x, b.x), Math.max(a.z, b.z))
  })
  for (const [n, r] of turning) {
    const { x, z } = roads.nodes[n]
    file(circles, [x, z, r], x - r, z - r, x + r, z + r)
  }
  const none: never[] = []
  const near = (x: number, z: number): number[] => cells.get(cell(x, z)) ?? none
  const within = (dx: number, dz: number, r: number) => dx * dx + dz * dz < r * r
  // Six numbers for each street: where it starts, where it goes, one over its length squared, and half its width.
  const way = new Float64Array(edges.length * 6)
  edges.forEach((e, k) => {
    const a = roads.nodes[e.a],
      dx = roads.nodes[e.b].x - a.x,
      dz = roads.nodes[e.b].z - a.z
    way.set([a.x, a.z, dx, dz, 1 / (dx * dx + dz * dz), e.half], k * 6)
  })
  const on = (x: number, z: number, margin = -0.12) => {
    for (const k of near(x, z)) {
      const i = k * 6,
        px = x - way[i],
        pz = z - way[i + 1],
        t = Math.min(1, Math.max(0, (px * way[i + 2] + pz * way[i + 3]) * way[i + 4]))
      if (within(px - way[i + 2] * t, pz - way[i + 3] * t, way[i + 5] + margin)) return true
    }
    for (const [cx, cz, r] of circles.get(cell(x, z)) ?? none)
      if (within(x - cx, z - cz, r + margin)) return true
    return false
  }
  return { on, near }
}

/** Metres between a crossing's middle and where its kerb is back to full height */
const RAMP = ZEBRA / 2 + 0.6

/** The streets' flat things as meshes, a tile at a time so that only what is in view is drawn. */
export function makeStreetSurfaces(ctx: Context, plan: Layout, wet: { value: number }) {
  const material = roadMaterial(ctx, plan, wet)
  const { roads, edges } = plan
  const tiles = new Map<string, ReturnType<typeof paver>>()
  const tile = (x: number, z: number) => {
    const key = `${Math.floor(x / 900)}:${Math.floor(z / 900)}`
    let t = tiles.get(key)
    if (!t) tiles.set(key, (t = paver(plan)))
    return t
  }
  const way = carriageways(plan)
  /** A kerb only where its stone does not stand in somebody's lane, looked at every metre. */
  const curb = (p: ReturnType<typeof paver>, rows: KerbRow[], half: number, seed: number) => {
    let run: KerbRow[] = []
    const flush = () => {
      if (run.length > 1) p.kerb(run, half, seed)
      run = []
    }
    const between = (a: KerbRow, b: KerbRow, t: number): KerbRow => ({
      x: a.x + (b.x - a.x) * t,
      z: a.z + (b.z - a.z) * t,
      ox: a.ox + (b.ox - a.ox) * t,
      oz: a.oz + (b.oz - a.oz) * t,
      s: a.s + (b.s - a.s) * t,
      top: a.top + (b.top - a.top) * t,
    })
    const lay = (a: KerbRow, b: KerbRow) => {
      const length = Math.hypot(b.x - a.x, b.z - a.z),
        steps = Math.max(1, Math.ceil(length))
      let clear = true
      for (let i = 0; clear && i <= steps; i++) {
        // (as `between`, but only the place, and no row made for every metre of kerb in the city)
        const t = i / steps,
          x = a.x + (b.x - a.x) * t,
          z = a.z + (b.z - a.z) * t,
          ox = a.ox + (b.ox - a.ox) * t,
          oz = a.oz + (b.oz - a.oz) * t
        clear = !way.on(x + ox * KERB_WIDTH * 0.5, z + oz * KERB_WIDTH * 0.5)
      }
      if (clear) {
        if (!run.length) run.push(a)
        run.push(b)
      } else if (length > 1) {
        // cut in halves until the part in the lane is small enough to leave out
        const m = between(a, b, 0.5)
        lay(a, m)
        lay(m, b)
      } else flush()
    }
    for (let i = 1; i < rows.length; i++) lay(rows[i - 1], rows[i])
    flush()
  }
  /** Rows of a kerb following a corner, its pavement towards `outer`. */
  const round = (inner: Point[], outer: Point[]): KerbRow[] => {
    let s = 0
    return inner.map(([x, z], i) => {
      if (i) s += Math.hypot(x - inner[i - 1][0], z - inner[i - 1][1])
      const dx = outer[i][0] - x,
        dz = outer[i][1] - z,
        l = Math.hypot(dx, dz) || 1
      return { x, z, ox: dx / l, oz: dz / l, s, top: KERB_TOP }
    })
  }

  // Every street stops short of its junctions, which are then drawn once, so nothing overlaps.
  const { arms, trims, crowded } = junctions(roads, edges)
  const seedOf = (k: number) => ((k * 0.61803) % 1) + 0.0001
  // Streets that overlap are stacked in a fixed order, so their paint never flickers through.
  const liftOf = roadLift
  edges.forEach((e, k) => {
    const a = roads.nodes[e.a],
      b = roads.nodes[e.b],
      p = tile(a.x, a.z),
      h = e.half,
      len = Math.hypot(b.x - a.x, b.z - a.z),
      [from, end] = trims[k],
      to = len - end
    if (to - from < 0.2) return
    // Only real crossroads get stop lines; the paint is told where each end lies.
    const mark = (n: number, trim: number, tight: boolean) =>
      arms[n].length > 2 && !tight ? Math.max(0.6, trim) : 0
    p.strip(
      a.x,
      a.z,
      b.x,
      b.z,
      from,
      to,
      [-h, -h * 0.5, 0, h * 0.5, h],
      liftOf(k),
      h,
      [mark(e.a, from, crowded[k][0]), mark(e.b, end, crowded[k][1]), 0, seedOf(k)],
      plan.zebras[k],
    )
    const walk = e.bridge >= 0 ? 2.6 : 3.6
    const ux = (b.x - a.x) / len,
      uz = (b.z - a.z) / len
    // Where the kerb changes: where the strips do, and either side of each crossing
    const parts = Math.max(1, Math.ceil((to - from) / 7)),
      cuts = new Set<number>(Array.from({ length: parts + 1 }, (_, i) => from + ((to - from) * i) / parts))
    for (const c of plan.zebras[k])
      for (const s of [c - RAMP, c - ZEBRA / 2, c + ZEBRA / 2, c + RAMP]) if (s > from && s < to) cuts.add(s)
    const at = [...cuts].sort((x, y) => x - y)
    for (const side of [-1, 1]) {
      const offs = [h, h + walk].map((v) => v * side).sort((x, y) => x - y)
      p.strip(a.x, a.z, b.x, b.z, from, to, offs, PAVING, h, [0, 0, 2, seedOf(k)], plan.zebras[k])
      if (e.bridge >= 0) continue
      curb(
        p,
        at.map((s) => {
          const gap = Math.min(...plan.zebras[k].map((c) => Math.abs(s - c)), 99)
          const rise = Math.min(1, Math.max(0, (gap - ZEBRA / 2) / (RAMP - ZEBRA / 2)))
          return {
            x: a.x + ux * s - uz * h * side,
            z: a.z + uz * s + ux * h * side,
            ox: -uz * side,
            oz: ux * side,
            s,
            top: KERB_DROPPED + (KERB_TOP - KERB_DROPPED) * rise,
          }
        }),
        h,
        seedOf(k),
      )
    }
  })

  roads.nodes.forEach((n, index) => {
    const list = arms[index]
    if (!list.length) return
    const p = tile(n.x, n.z),
      seed = seedOf(list[0].edge),
      kerbed = list.every((a) => edges[a.edge].bridge < 0)
    if (list.length === 1) {
      // A dead end widens into a turning circle where there is room, or just rounds off.
      const a = list[0],
        roomy = plan.turning.has(index)
      const r = plan.turning.get(index) ?? a.half,
        out = Math.atan2(-a.dz, -a.dx),
        span = roomy ? Math.PI : Math.PI / 2,
        rim = (radius: number) =>
          Array.from({ length: 17 }, (_, i): Point => {
            const q = out - span + (i / 16) * span * 2
            return [n.x + Math.cos(q) * radius, n.z + Math.sin(q) * radius]
          })
      p.fan(n.x, n.z, rim(r), 0.122, a.dx, a.dz, [r, 0], [1, 0, 1, seed])
      p.ribbon(rim(r), rim(r + a.walk), 0.07, r, [0, 0, 3, seed])
      if (kerbed) curb(p, round(rim(r), rim(r + a.walk)), r, seed)
      return
    }
    const at = (a: Arm, off: number) => [n.x + a.dx * a.trim - a.dz * off, n.z + a.dz * a.trim + a.dx * off]
    const corners = list.map((i, k) => {
      const j = list[(k + 1) % list.length]
      const corner = meet(n.x, n.z, i, j, i.half, j.half),
        outer = meet(n.x, n.z, i, j, i.half + i.walk, j.half + j.walk)
      // Past this the corner of two nearly parallel streets runs off; cut it straight.
      const control = (c: { x: number; z: number }, a: number[], b: number[]) =>
        Math.hypot(c.x - n.x, c.z - n.z) > 45 ? [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] : [c.x, c.z]
      const a = at(i, i.half),
        b = at(j, -j.half),
        // A straight run past a side street needs no rounding.
        steps = i.dx * j.dx + i.dz * j.dz < -0.93 ? 1 : 6,
        inner = curve(a, control(corner, a, b), b, steps)
      const c = at(i, i.half + i.walk),
        d = at(j, -j.half - j.walk)
      const outside = curve(c, control(outer, c, d), d, steps)
      p.ribbon(inner, outside, 0.072, Math.min(i.half, j.half), [0, 0, 3, seed])
      if (kerbed) curb(p, round(inner, outside), Math.min(i.half, j.half), seed)
      return inner
    })
    // Where one street only bends, the carriageway and its paint carry on round the bend.
    const [i, j] = list
    if (list.length === 2 && i.half === j.half && i.dx * j.dx + i.dz * j.dz < -0.5) {
      const left = corners[0],
        right = [...corners[1]].reverse()
      // The two pavement curves must have as many points as each other.
      if (left.length === right.length) {
        p.bend(right, left, 0, [liftOf(i.edge), liftOf(j.edge)], i.half, [0, 0, 0, seed])
        return
      }
    }
    const rim: number[][] = []
    list.forEach((a, k) => {
      // The very corners each street's strip ends in, at its height, so that no crack opens between them.
      for (const share of [-1, -0.5, 0, 0.5]) rim.push([...at(a, a.half * share), liftOf(a.edge)])
      const inner = corners[k]
      rim.push([...inner[0], liftOf(a.edge)], ...inner.slice(1, -1))
      // (the curve's far end is the next arm's first corner)
    })
    // The main street: the widest, and the one that carries straight on
    const opposite = (a: Arm) => list.some((b) => a.dx * b.dx + a.dz * b.dz < -0.9)
    const main = [...list].sort((a, b) => b.half - a.half || +opposite(b) - +opposite(a) || b.len - a.len)[0]
    const cross = Math.max(
      0,
      ...list.filter((a) => Math.abs(a.dx * main.dx + a.dz * main.dz) < 0.7).map((a) => a.half),
    )
    p.fan(n.x, n.z, rim, 0.141, main.dx, main.dz, [main.half, cross], [list.length, 0, 1, seed])
  })

  // ---- a square of soil round every tree that stands in a pavement
  const trees = plan.trees
  for (let t = 0; t < trees.length; t += 6) {
    const x = trees[t],
      z = trees[t + 2]
    if (way.on(x, z, 1.2)) continue
    for (const k of way.near(x, z)) {
      const e = edges[k]
      if (e.bridge >= 0) continue
      const a = roads.nodes[e.a],
        b = roads.nodes[e.b],
        len = Math.hypot(b.x - a.x, b.z - a.z),
        ux = (b.x - a.x) / len,
        uz = (b.z - a.z) / len,
        s = (x - a.x) * ux + (z - a.z) * uz,
        off = (z - a.z) * ux - (x - a.x) * uz
      if (s < trims[k][0] || s > len - trims[k][1] || Math.abs(Math.abs(off) - e.half - TREE_LINE) > 0.2)
        continue
      tile(x, z).pit(x, z, ux, uz, seedOf(k))
      break
    }
  }

  const meshes = [...tiles].map(([key, t]) => {
    const g = t.geometry()
    // each tile's workings are let go as soon as its mesh is made
    tiles.delete(key)
    release(g)
    const mesh = new T.Mesh(g, material)
    mesh.receiveShadow = true
    mesh.name = 'road'
    mesh.renderOrder = -13
    return mesh
  })
  return { meshes, material }
}

/**
 * The lamps seen in a wet road: a streak lying where each lamp would mirror, stretching towards whoever looks
 * and longer the flatter the view. One quad for each lamp, laid on the slope of the ground beside it.
 * `lamps` stand on the pavement and reach over the road against `heading`, as the lamp meshes do. The quads
 * follow the terrain itself, read from the plan's grid, because the mirror point moves with the eye.
 */
export function lampShine(plan: Layout, lamps: { x: number; z: number; heading: number }[]) {
  const { n, y } = plan.grid
  const land = new T.DataTexture(y, n + 1, n + 1, T.RedFormat, T.FloatType)
  land.needsUpdate = true
  // Only streets and their pavements hold a film of water that mirrors; lawns, soil and yards do not.
  const { m, bits } = plan.occ
  // (a plain loop: copying millions of cells through a callback took a tenth of a second)
  const mask = new Uint8Array(bits.length)
  for (let i = 0; i < bits.length; i++) if (bits[i] & Occ.road) mask[i] = 255
  const paved = new T.DataTexture(mask, m, m, T.RedFormat)
  paved.magFilter = paved.minFilter = T.LinearFilter
  paved.unpackAlignment = 1
  paved.needsUpdate = true
  const material = new T.ShaderMaterial({
    uniforms: {
      gain: { value: 0 },
      land: { value: land },
      paved: { value: paved },
      sheet: { value: m * FINE },
      field: { value: new T.Vector2(plan.extent / 2, n) },
    },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    polygonOffset: true,
    polygonOffsetFactor: -5,
    polygonOffsetUnits: -5,
    vertexShader: `attribute vec3 head;uniform float gain;uniform highp sampler2D land;uniform vec2 field;
varying vec2 v;varying vec2 at;varying float power;
// the plan's own ground: two triangles to each cell of its grid. A bridge deck stands over it.
float floorAt(vec2 q){
 vec2 f=clamp((q+field.x)/${CELL.toFixed(1)},0.,field.y-.001);ivec2 i=ivec2(f);vec2 u=f-vec2(i);
 float a=texelFetch(land,i,0).r,b=texelFetch(land,i+ivec2(1,0),0).r,c=texelFetch(land,i+ivec2(0,1),0).r,e=texelFetch(land,i+ivec2(1,1),0).r;
 return max(head.z,u.x+u.y<1.?a+(b-a)*u.x+(c-a)*u.y:e+(c-e)*(1.-u.x)+(b-e)*(1.-u.y));
}
void main(){
 // head: x and z of the lamp's light, then the height of a bridge deck there
 float lamp=floorAt(head.xy)+7.;
 vec2 to=head.xy-cameraPosition.xz;
 // where the mirrored lamp meets the road, corrected once for the ground's height there
 float share=max(cameraPosition.y-lamp+7.,1.);share/=share+7.;
 float floor_=floorAt(cameraPosition.xz+to*share),up=max(cameraPosition.y-floor_,1.);
 vec2 mid=cameraPosition.xz+to*up/(up+max(lamp-floor_,2.));
 float far=length(vec3(mid.x-cameraPosition.x,up,mid.y-cameraPosition.z));
 float flat_=clamp(1.-up/far,0.,1.);
 vec2 ahead=normalize(to+vec2(.001,0.)),right=vec2(-ahead.y,ahead.x);
 v=position.xy*2.;
 at=mid+right*position.x*1.05+ahead*position.y*mix(2.4,15.,flat_*flat_);
 power=gain*(.08+.92*flat_*flat_)*(1.-smoothstep(130.,330.,far));
 gl_Position=projectionMatrix*viewMatrix*vec4(at.x,floorAt(at)+.24,at.y,1.);
}`,
    fragmentShader: `uniform sampler2D paved;uniform vec2 field;uniform float sheet;varying vec2 v;varying vec2 at;varying float power;
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1.,0.)),f.x),mix(h(i+vec2(0.,1.)),h(i+1.),f.x),f.y);}
void main(){
 // broken up by the ripples and the dry patches
 float ripple=.25+1.5*n(at*2.4)*n(at*.7+9.);
 float g=max(0.,1.-v.x*v.x)*max(0.,1.-v.y*v.y);
 float street=smoothstep(.35,.85,texture2D(paved,(at+field.x)/sheet).r);
 gl_FragColor=vec4(vec3(1.,.62,.3)*g*g*ripple*power*street,1.);
}`,
  })
  const quad = new T.PlaneGeometry(1, 1, 1, 3)
  const tiles = new Map<string, typeof lamps>()
  for (const l of lamps) {
    const key = `${Math.floor(l.x / 600)}:${Math.floor(l.z / 600)}`
    const list = tiles.get(key)
    if (list) list.push(l)
    else tiles.set(key, [l])
  }
  const meshes = [...tiles.values()].map((list) => {
    const g = new T.InstancedBufferGeometry()
    g.setAttribute('position', quad.getAttribute('position'))
    g.setIndex(quad.getIndex())
    const head = new Float32Array(list.length * 3),
      box = new T.Box3()
    list.forEach((l, i) => {
      // The lamp head hangs 1.75 m out from its post.
      const x = l.x + Math.sin(l.heading) * 1.75,
        z = l.z - Math.cos(l.heading) * 1.75,
        top = plan.surface(x, z)
      head.set([x, z, top > plan.ground(x, z) + 0.3 ? top : -1e4], i * 3)
      box.expandByPoint(new T.Vector3(x, top, z))
    })
    g.setAttribute('head', new T.InstancedBufferAttribute(head, 3))
    g.instanceCount = list.length
    // A streak lies between its lamp and the eye, so give each tile some room round its lamps.
    g.boundingBox = box.expandByScalar(40)
    g.boundingSphere = box.getBoundingSphere(new T.Sphere())
    const mesh = new T.Mesh(g, material)
    mesh.name = 'lampShine'
    mesh.renderOrder = 921
    return mesh
  })
  return { meshes, material, textures: [land, paved] }
}
