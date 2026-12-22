/** Instanced buildings. All facade detail is computed per pixel, with real recess depth. */
import * as T from 'three'
import type { Context } from '../contract'
import { canvasTexture, random } from '../util'
import { Style, type Body, type Plan } from './plan'
import { common, patch, type Shared } from './shared'

/** Unit block: walls, parapet or eaves, and a roof that can be flat, hipped or gabled. shape = (x sign, z sign, level, inset) */
function unit() {
  const shape: number[] = [],
    normal: number[] = [],
    face: number[] = []
  const quad = (f: number, n: number[], ...v: number[][]) => {
    for (const k of [0, 1, 2, 0, 2, 3]) (shape.push(...v[k]), normal.push(...n), face.push(f))
  }
  // Corners in order seen from outside, left to right
  const sides: [number, number[], number[], number[]][] = [
    [0, [0, 0, -1], [1, -1], [-1, -1]],
    [1, [0, 0, 1], [-1, 1], [1, 1]],
    [2, [1, 0, 0], [1, 1], [1, -1]],
    [3, [-1, 0, 0], [-1, -1], [-1, 1]],
  ]
  for (const [f, n, a, b] of sides) {
    const v = (c: number[], level: number, inset: number) => [c[0], c[1], level, inset]
    quad(f, n, v(a, 0, 0), v(b, 0, 0), v(b, 1, 0), v(a, 1, 0))
    quad(4, [0, 1, 0], v(a, 1, 0), v(b, 1, 0), v(b, 1, 1), v(a, 1, 1))
    quad(
      5,
      n.map((x) => -x),
      v(b, 2, 1),
      v(a, 2, 1),
      v(a, 1, 1),
      v(b, 1, 1),
    )
    quad(6, [n[0] * 0.4, 0.9, n[2] * 0.4], v(a, 2, 1), v(b, 2, 1), v(b, 2, 2), v(a, 2, 2))
  }
  return { shape, normal, face }
}
const vertexHead = /* glsl */ `
attribute vec4 shape,a0,a1,a2,a3;attribute float face;
flat varying vec4 vA,vB,vC;flat varying float vFace;flat varying vec2 vTurn;varying vec3 vL,vW;
#ifdef TARGETS
attribute vec4 a4,a5;flat varying vec4 vD;
#endif
vec3 bodyLocal(){
 float W=a1.x,H=a1.y,D=a1.z,pitch=a1.w,rise=abs(pitch),st=a3.x;vec3 p;
 #ifdef TARGETS
 if(st>8.5){float on=step(.05,a4.x);p=vec3(shape.x*W*.5,shape.z>.5?1.:0.,shape.y*D*.5);if(shape.w>1.5)p.xz=vec2(0.);
  if(st<9.5)p.y=a3.y+p.y*.28;else{p.y*=H-.3;if(a3.y<.5)p.x=shape.x*.12+a3.z;else p.z=shape.y*.12+a3.z;}
  return p*on;}
 #endif
 float over=rise>0.?.45:-.26;vec2 e=vec2(W,D)*.5;
 vec2 q=shape.xy*(e+(shape.w>.5?over:0.));float y=shape.z<.5?-3.:H;
 if(rise==0.&&shape.z>.5&&shape.z<1.5)y=H+(st==3.?.25:.8);
 if(shape.w>1.5){float r=pitch<0.?0.:min(W,D)*.5;vec2 k=W>=D?vec2(max(0.,e.x-r)+(pitch<0.?over:0.),0.):vec2(0.,max(0.,e.y-r)+(pitch<0.?over:0.));if(rise>0.){q=shape.xy*k;y=H+rise;}else q=vec2(0.);}
 return vec3(q.x,y,q.y);
}
vec3 bodyWorld(vec3 p){
 float c=cos(a0.w),s=sin(a0.w);
 #ifdef TARGETS
 float k=a5.x;if(k>=.999)return vec3(a0.x,-60.,a0.z);p.xz+=a5.yz*k*max(p.y,0.);p.y-=k*k*(a1.y+4.)*(a3.x>8.5?1.05:1.);
 #endif
 return a0.xyz+vec3(p.x*c-p.z*s,p.y,p.x*s+p.z*c);
}
`
const holes = /* glsl */ `
#ifdef TARGETS
flat varying vec4 vD;
float jag(vec3 p){return (nz(vec2(p.x+p.z*.7,p.y-p.z*.4)*.021+vB.w).g-.5)*3.4+(nz(vec2(p.x-p.z*.6,p.y*.8+p.z)*.11+vB.w).r-.5)*2.2+(h1(floor(vec2(p.x+p.z*.9,p.y*1.6+p.z*.3)*1.3)+vB.w*40.)-.5)*1.1;}
float miss(vec3 p){
 float a=smoothstep(.24,.92,vD.x);if(a<=0.)return -9.;
 float S=max(vA.x,vA.z),dh=length(p.xz-vD.yw)/S,j=jag(p);
 float top=vA.y+2.8-a*(vA.y*.78+2.8)*smoothstep(1.,.2,dh/(.3+.95*a))+j*(.35+.9*a);
 float R=a*min(6.5,2.+vA.y*.4);
 return max(p.y-top,min(R-length((p-vD.yzw)*vec3(1.,.75,1.))+j*.6,p.y-.2));
}
#endif
`
const fragmentHead = /* glsl */ `
${common}
uniform sampler2D plasterMap,concreteMap,ironMap,signMap;
flat varying vec4 vA,vB,vC;flat varying float vFace;flat varying vec2 vTurn;varying vec3 vL,vW;
${holes}
vec2 px;float glassy;
float cover(vec2 p,vec2 lo,vec2 hi){vec2 a=clamp((p-lo)/px+.5,0.,1.)*clamp((hi-p)/px+.5,0.,1.);return a.x*a.y;}
float band(float x,float a,float b,float w){return clamp((x-a)/w+.5,0.,1.)*clamp((b-x)/w+.5,0.,1.);}
/** Look into a recess: where the view ray lands, and whether it lands on a side of the opening */
vec4 dig(vec2 p,vec3 t,vec2 lo,vec2 hi,float depth){
 vec2 m=t.xy/t.z,lim=mix(lo,hi,step(vec2(0.),m)),k=(lim-p)/mix(m,vec2(1e-3),step(abs(m),vec2(1e-3)));k=max(k,0.);
 float s=min(k.x,k.y);if(s<depth)return vec4(p+m*s,k.x<k.y?1.:2.,s/depth);return vec4(p+m*depth,0.,1.);
}
vec3 render(vec3 paint,vec2 uv,float seed){vec3 t=texture2D(plasterMap,uv/5.3+seed*7.).rgb;float l=dot(t,vec3(.4,.4,.2));return paint*mix(.72,1.1,smoothstep(.12,.36,l));}
/** The same window when it is only a few pixels tall: its average colour, so it neither sparkles nor costs much. */
vec3 speck(vec2 s,vec3 t,float depth,vec4 h,vec3 frame,vec3 wall,inout vec3 glow,vec3 warm,float litChance){
 float curtain=h.y>.5?max(0.,.72-.72*h.x):h.y>.32?.65-.4*h.x:0.,f=1.-(s.x-.14)*(s.y-.14)/(s.x*s.y)+.05;
 vec3 col=mix(vec3(.034),mix(vec3(.19,.176,.154),vec3(.23,.2,.15),h.z)*.8,curtain);
 vec2 side=clamp(depth*abs(t.xy)/t.z/s,0.,1.);side.x*=1.-side.y;
 float lit=step(1.-litChance*cityLamps,fract(h.w*7.31+h.x)),seen=(1.-side.x-side.y)*(1.-f);
 glow+=lit*seen*warm*mix(.55,1.2,h.z)*mix(.72,.45,curtain);glassy=seen*(1.-curtain*.25);
 return mix(col,frame,f)*(1.-side.x-side.y)+wall*(side.y*(t.y>0.?.33:.84)+side.x*.58);
}
/** One pane with frame; returns colour, sets glassy and glow */
vec3 pane(vec2 q,vec2 lo,vec2 hi,vec4 h,vec3 frame,inout vec3 glow,vec3 warm,float litChance){
 vec2 s=hi-lo,c=(q-lo)/s;float f=1.-cover(q,lo+.07,hi-.07);float mid=band(q.x,(lo.x+hi.x)*.5-.035,(lo.x+hi.x)*.5+.035,px.x);
 f=max(f,mid*step(.75,s.x));if(h.z>.55)f=max(f,band(q.y,lo.y+s.y*.68-.03,lo.y+s.y*.68+.03,px.y));
 vec3 room=mix(vec3(.018,.02,.022),vec3(.05,.048,.043),h.x);
 float curtain=h.y>.5?step(abs(c.x-.5),.5)*smoothstep(.12+.36*h.x,.16+.36*h.x,abs(c.x-.5)):h.y>.32?step(.35+.4*h.x,c.y):0.;
 vec3 cloth=mix(vec3(.34,.32,.28),vec3(.42,.36,.27),h.z)*(.8+.2*sin(q.x*46.)*step(px.x,.05));
 vec3 col=mix(room,cloth*.55,curtain);
 float lit=step(1.-litChance*cityLamps,fract(h.w*7.31+h.x));
 glow+=lit*(1.-f)*warm*mix(.55,1.2,h.z)*(curtain>.0?mix(1.,.45,curtain):.35+.75*c.y)*(.85+.3*nz(q*.31+h.xy).g);
 glassy=(1.-f)*(1.-curtain*.25);
 return mix(col,frame,f);
}
`
const surface = /* glsl */ `
float W=vA.x,H=vA.y,D=vA.z,seed=vB.w,st=vC.x,floors=vC.y,ground=mod(vC.w,100.),bayW=vC.w/100.;bayW=floor(bayW)/20.;
int flags=int(vC.z+.5),fc=int(vFace+.5);
vec3 V=normalize(vW-cameraPosition),lv=vec3(V.x*vTurn.x+V.z*vTurn.y,V.y,-V.x*vTurn.y+V.z*vTurn.x);
vec3 paint=vB.rgb,alb=paint,glow=vec3(0.),bump=vec3(0.);float rough=.88,metal=0.,ao=1.;glassy=0.;
float reach=length(vW-cameraPosition);vec4 broad=nz(vW.xz*.004+vW.y*.013+seed);
vec3 lightAt=vec3(0.);
#ifdef TARGETS
float gone=miss(vL)-(st>8.5?(st<9.5?1.7:-3.):0.);if(gone>0.&&!(st>8.5&&vL.y<.5))discard;
bool inner=!gl_FrontFacing||st>8.5;
#else
const bool inner=false;
#endif
if(inner){
 // broken-open rooms: dark plaster, floor lines, soot
 px=max(fwidth(vec2(vL.x+vL.z,vL.y)),1e-4);
 alb=mix(paint,vec3(.45),.4)*.62*(.6+.6*nz(vL.xy*.09+vL.z*.07).r);if(st>8.5)alb=vec3(.235,.225,.205)*(.5+.75*nz(st<9.5?vL.xz*.13:vec2(vL.x+vL.z,vL.y)*.09).g);
 ao=.7;
}else if(fc<=3&&(st<8.5)){
 vec3 n0=fc==0?vec3(0.,0.,-1.):fc==1?vec3(0.,0.,1.):fc==2?vec3(1.,0.,0.):vec3(-1.,0.,0.);
 vec3 ud=fc==0?vec3(-1.,0.,0.):fc==1?vec3(1.,0.,0.):fc==2?vec3(0.,0.,-1.):vec3(0.,0.,1.);
 float L=fc<2?W:D,u=dot(vL,ud)+L*.5,y=vL.y;vec2 uv=vec2(u,y);px=max(fwidth(uv),vec2(1e-4));
 vec3 t=vec3(dot(lv,ud),lv.y,max(-dot(lv,n0),.03));
 bool open=fc<2||(fc==2&&(flags&2)!=0)||(fc==3&&(flags&4)!=0);
 bool shop=(flags&1)!=0&&fc==0||((flags&8)!=0&&fc>1&&open);
 float bays=max(1.,floor(L/bayW+.5)),cw=L/bays,ci=clamp(floor(u/cw),0.,bays-1.),lx=u-ci*cw;
 float fh=floors>1.5?(H-ground)/(floors-1.):H-.3,fi=y<ground?0.:min(floor((y-ground)/fh)+1.,floors),ly=fi<.5?y:y-ground-(fi-1.)*fh,room=fi<.5?ground:fh;
 vec2 key=vec2(ci+float(fc)*31.,fi+floor(seed*997.));vec4 h=vec4(h2(key),h2(key+71.7));
 float b1=fract(seed*17.3),b2=fract(seed*53.9),b3=fract(seed*131.7);
 vec4 grime=nz(vec2(u*.013+seed*3.,y*.011+b2));vec4 streak=nz(vec2(u*.115+seed,y*.006+b1));
 // plaster: sun-faded paint, runs below the roof line, splash at the foot, patched repairs
 alb=render(paint,uv,seed);alb*=mix(.8,1.08,grime.r);
 float runs=smoothstep(.5,.86,streak.r)*smoothstep(H-7.,H,y)+smoothstep(.62,.9,streak.g)*.4;
 alb=mix(alb,alb*vec3(.4,.38,.35),clamp(runs*mix(.25,.95,b1),0.,.8));
 alb=mix(alb,alb*vec3(.46,.43,.38),smoothstep(1.6,0.,y+grime.g*1.4-.7)*.75);
 if(b2>.45)alb=mix(alb,vec3(.42,.41,.39),smoothstep(.71,.74,nz(uv*.021+b3).a)*.55);
 vec3 trim=b1>.5?vec3(.78,.77,.73):mix(paint*.55,vec3(.3),.3);
 vec3 frame=b3>.55?vec3(.72,.72,.7):b3>.25?vec3(.09,.085,.08):vec3(.2,.13,.08);vec3 warm=mix(vec3(1.,.6,.27),vec3(.95,.86,.7),step(.68,h.z))*mix(1.,1.6,h.y);
 vec2 lo=vec2(0.),hi=vec2(0.);float depth=.24,chance=.3;
 float isWin=0.;bool tiny=px.y>.42;vec3 surround=trim;float edge=.0;
 if(st==3.){
  // corrugated shed
  vec3 iron=texture2D(ironMap,uv/3.2).rgb;alb=paint*(.45+2.1*iron.g)*mix(.75,1.05,grime.r);
  float rust=smoothstep(.56,.8,nz(uv*vec2(.05,.012)+seed).r+.18*smoothstep(1.4,0.,y)+.16*smoothstep(H-1.6,H,y));alb=mix(alb,vec3(.23,.105,.05)*(.6+grime.g),rust*.8);
  rough=.55;metal=.25*(1.-rust);bump.x=cos(u*6.2832*5.)*.35*smoothstep(.12,.03,px.x);
  float cx=abs(lx-cw*.5);
  if(fc<2&&mod(ci+floor(b1*2.),2.)<.5){lo=vec2(cw*.5-2.3,-.1);hi=vec2(cw*.5+2.3,4.4);float c=cover(vec2(lx,y),lo,hi);vec4 g=dig(vec2(lx,y),t,lo,hi,.35);
   vec3 door=mix(vec3(.5,.52,.52),paint*vec3(.7,.8,1.1),h.x)*(.75+.25*smoothstep(.0,.35,abs(fract(g.y*3.2)-.5)))*mix(.7,1.,grime.g);if(h.y>.72)door=vec3(.012);if(g.z>.5)door*=.45;door*=.6+.4*smoothstep(4.4,3.6,g.y);alb=mix(alb,door,c);metal*=1.-c;bump*=1.-c;}
  float strip=cover(vec2(mod(u,2.4),y),vec2(.12,H-1.9),vec2(2.28,H-1.1));alb=mix(alb,vec3(.1,.13,.14),strip);glassy=strip;rough=mix(rough,.12,strip);glow+=strip*cityLamps*step(.6,b2)*vec3(.9,.8,.6)*.5;
  alb=mix(alb,vec3(.33,.32,.3)*(.6+.5*grime.g),1.-smoothstep(.85,.9,y));
 }else if(fi<.5&&shop){
  // shopfronts, two bays each
  float unit=floor(ci/2.),uw=cw*(unit*2.+1.<bays-.5?2.:1.),sx=u-unit*2.*cw;vec4 s=vec4(h2(vec2(unit+float(fc)*7.,floor(seed*777.))),h2(vec2(unit,floor(seed*333.)+9.)));
  lo=vec2(.28,.32);hi=vec2(uw-.28,3.);float c=cover(vec2(sx,y),lo,hi);vec4 g=dig(vec2(sx,y),t,lo,hi,.45);vec2 q=g.xy;vec3 f;
  alb=mix(alb,mix(paint*.6,vec3(.28,.27,.26),s.x)*(.7+.4*grime.g),.75);
  if(g.z>.5)f=vec3(.28)*(.5+.5*(1.-g.w));
  else if(s.y<.24){f=mix(vec3(.38,.39,.38),vec3(.2,.27,.3),s.z)*(.72+.28*smoothstep(0.,.4,abs(fract(q.y*7.)-.5)*smoothstep(.14,.04,px.y)));f*=.7+.5*nz(q*.05+s.xy).r;}
  else{
   vec4 deep=dig(q,t,lo,hi,2.6);float back=deep.z<.5?1.:.6;vec2 cell=floor(deep.xy*vec2(2.4,2.1));float r=h1(cell+s.xy*99.);
   vec3 goods=mix(vec3(.2,.17,.13),.5+.5*cos(6.28*(r+vec3(0.,.33,.6))),.13)*(.2+.8*r*nz(deep.xy*.21+s.xy).b)*step(.2,fract(deep.y*1.7))*step(.3,h1(floor(deep.xy*vec2(.9,1.7))+s.zw*50.));goods=mix(vec3(.05,.047,.042),goods,.6)*mix(.5,1.,deep.y/3.);goods*=.5*back;
   float bars=1.-(1.-band(mod(q.x-lo.x,(hi.x-lo.x)/3.),-.04,.04,px.x))*(1.-band(q.y,2.34,2.42,px.y))*cover(q,lo+.06,hi-.06);
   f=mix(goods*.5,frame,bars);glassy=(1.-bars)*.8;glow+=(1.-bars)*(goods*2.6+vec3(.16,.12,.07))*mix(vec3(1.,.75,.45),vec3(.85,.95,1.),step(.6,s.w))*cityLamps*step(.25,s.w)*1.7;}
  f*=mix(1.,.5,smoothstep(2.1,3.,q.y));alb=mix(alb,f,c);rough=mix(rough,mix(.5,.07,glassy),c);
  vec2 sp=vec2((sx-uw*.5)/min(uw*.85,4.2)+.5,(y-3.14)/.82);
  if(sp.x>0.&&sp.x<1.&&sp.y>0.&&sp.y<1.){float cellI=floor(s.z*63.99);vec3 sign=texture2D(signMap,vec2((mod(cellI,4.)+sp.x)/4.,(floor(cellI/4.)+sp.y)/16.)).rgb;alb=sign*.75;rough=.5;glow+=sign*cityLamps*step(.35,s.x)*.75;}
 }else if(!open){
  // party wall: blank, stained, the odd small window
  alb*=mix(.86,1.,b1);alb=mix(alb,vec3(.36,.35,.33)*(.7+.5*grime.g),step(.55,b3)*.7);
  float line=1.-band(ly,-.05,.12,px.y)*.18;alb*=line;
  if(h.x>.86&&fi>.5){lo=vec2(cw*.5-.35,1.3);hi=lo+vec2(.7,.8);isWin=1.;surround=alb;}
 }else if(st==2.){
  // curtain wall
  float m=max(band(mod(u,cw*.5),-.05,.05,px.x),band(mod(u-cw*.25,cw*.5),cw*.25-.05,cw*.25+.05,px.x));float slab=band(ly,-.05,.62,px.y);
  vec3 tint=mix(vec3(.05,.09,.11),vec3(.045,.075,.07),b1);vec4 k=vec4(h2(vec2(floor(u/cw*2.),fi)+seed*77.),h2(vec2(floor(u/cw*2.),fi)+seed*7.));
  alb=mix(tint*(.5+k.x),tint*1.9,slab);alb=mix(alb,vec3(.42,.43,.43),m);glassy=1.-m;rough=mix(.05+.05*k.y,.4,m);bump=vec3((k.xy-.5)*.03,0.);
  glow+=(1.-m)*(1.-slab)*step(1.-.34*cityLamps,k.z)*mix(vec3(1.,.8,.55),vec3(.8,.92,1.),k.w)*.6;
 }else if(st==1.){
  // ribbon windows with slim piers
  lo=vec2(.09,.95);hi=vec2(cw-.09,room-.55);isWin=2.;depth=.3;frame=vec3(.16);chance=.36;alb=mix(alb,alb*.9,band(ly,room-.12,room,px.y));warm=vec3(.9,.95,1.)*.95;
 }else if(st==5.){
  // deep loggias behind solid balustrades
  lo=vec2(.2,1.02);hi=vec2(cw-.2,room-.28);isWin=3.;depth=1.35;alb*=1.-.35*band(ly,-.04,.04,px.y);if(mod(ci+floor(b1*3.),3.)<.5){lo=vec2(cw*.5-.75,.95);hi=vec2(cw*.5+.75,room-.6);isWin=1.;depth=.22;}
 }else{
  float ww=min(cw-.7,mix(1.05,1.7,b1)),tall=st==4.?1.:step(.72,b2);
  lo=vec2(cw*.5-ww*.5,tall>.5?.28:.92);hi=vec2(cw*.5+ww*.5,min(room-.42,st==4.?2.75:2.38));if(fi<.5)lo.y=.95;isWin=1.;edge=st==4.?.16:step(.5,b3)*.1;chance=.33;
  if(fi<.5&&mod(ci+2.,max(3.,bays))<.5){lo=vec2(cw*.5-.6,.1);hi=vec2(cw*.5+.6,2.35);}
  // string courses and quoins
  float course=band(ly,room-.17,room-.0,px.y);if(st==4.||b2>.45)alb=mix(alb,trim*(.85+.2*grime.r),course*.8);alb*=1.-.35*band(ly,room-.24,room-.17,px.y)*step(.45,b2);
  if(st==4.){float q=min(u,L-u);alb=mix(alb,trim*.95,band(q,-1.,.34+.14*step(.5,fract(y*1.1)),px.x));alb=mix(alb,trim,band(y,H-.7,H+.1,px.y));alb*=1.-.45*band(y,H-.92,H-.7,px.y);}
 }
 if(isWin>.5){
  vec2 p=vec2(lx,ly);float c=cover(p,lo,hi);
  // runs under the sill, moulded surround, sill
  if(!tiny){float below=smoothstep(lo.y-1.5,lo.y,ly)*step(ly,lo.y)*band(lx,lo.x-.12,hi.x+.12,.18);alb*=1.-below*.32*smoothstep(.35,.75,nz(vec2(u*.4,y*.03)+seed).g);}
  if(edge>0.)alb=mix(alb,trim*(.85+.15*grime.g),cover(p,lo-vec2(edge),hi+vec2(edge)));
  float sill=cover(p,vec2(lo.x-.12,lo.y-.11),vec2(hi.x+.12,lo.y));if(isWin<1.5)alb=mix(alb,trim,sill);alb*=1.-.4*cover(p,vec2(lo.x-.1,lo.y-.2),vec2(hi.x+.1,lo.y-.11));
  float shut=isWin<1.5&&open?step(.5,b3)*step(st==4.?0.:.68,b2):0.;
  vec3 leaf=mix(vec3(.05,.15,.13),mix(vec3(.08,.14,.22),vec3(.27,.13,.07),step(.66,b1)),step(.33,b1));
  if(shut>.5){float half_=(hi.x-lo.x)*.5;float sh=max(cover(p,vec2(lo.x-half_-.04,lo.y),vec2(lo.x-.04,hi.y)),cover(p,vec2(hi.x+.04,lo.y),vec2(hi.x+half_+.04,hi.y)))*step(h.y,.9);
   alb=mix(alb,leaf*(.75+.5*step(.5,fract(ly*11.))*smoothstep(.06,.02,px.y))*(.8+.4*grime.g),sh);}
  if(c>0.){
   vec4 g=vec4(0.);vec2 q=p;vec3 f;vec3 gl=vec3(0.);
   if(tiny){f=speck(hi-lo,t,depth,h,isWin>2.5?mix(frame,alb,.5):frame,alb,gl,warm,chance);if(isWin>2.5){f=mix(f,alb*.5,.25);glassy*=.5;}}
   else{g=dig(p,t,lo,hi,depth);q=g.xy;}
   if(tiny){}
   else if(isWin>2.5&&g.z<.5){vec4 k=vec4(h.yzwx);vec2 wl=vec2(lo.x+.45,-.2),wh=vec2(hi.x-(h.x>.5?.45:1.2),hi.y-.25);float in_=cover(q,wl,wh);f=mix(alb*.72,pane(q,wl,wh,k,frame,gl,warm,chance),in_);glassy*=in_;gl*=in_;f*=.62;}
   else if(g.z>.5){f=(g.z>1.5?(t.y>0.?alb*.4:alb*1.02):alb*.7)*(1.-.35*g.w);}
   else{f=pane(q,lo,hi,h,frame,gl,warm,chance);if(shut>.5&&h.y>.9){f=leaf*(.7+.4*step(.5,fract(q.y*11.)));glassy=0.;gl*=0.;}
    // head and jamb shade on the pane
    float sh=smoothstep(hi.y-.42,hi.y,q.y)*.55;f*=1.-sh;}
   #ifdef TARGETS
   float hit=smoothstep(.04,.3,vD.x)*step(h1(key+3.3)*.45+.75*length(vL-vD.yzw)/(4.+vD.x*20.),.3+vD.x*.75);if(hit>.5&&g.z<.5){f=vec3(.008);glassy*=.0;gl*=0.;}
   #endif
   alb=mix(alb,f,c);glow+=gl*c*1.5;glassy*=c;rough=mix(rough,mix(.55,tiny?.2:.06,glassy),c);bump=vec3((h.xy-.5)*(tiny?0.:.018)*glassy,0.);
  }
 }
 if(st!=3.&&st!=2.)alb=mix(alb,trim*.8,band(y,H+.02,H+.2,px.y)*.7);
 // night: lamps wash the lower walls
 vec2 o=vW.xz+(n0.x*vec2(vTurn.x,vTurn.y)+n0.z*vec2(-vTurn.y,vTurn.x))*2.6;vec4 m=area(o);lightAt=LAMP*m.r*exp(-max(0.,y-3.2)*.27)*1.1;ao=mix(.55,1.,clamp(m.g+y/18.,0.,1.));
 vec3 bl=ud*bump.x+vec3(0.,bump.y,0.);bump=vec3(bl.x*vTurn.x-bl.z*vTurn.y,bl.y,bl.x*vTurn.y+bl.z*vTurn.x);
}else if(vA.w!=0.&&fc==6){
 // pitched roof: tiles or sheet metal along the fall
 vec3 fall=normalize(vNormal);vec2 q=vL.xz;bool longX=W>=D;float a=longX?q.x:q.y,b=longX?q.y:q.x;if(longX&&abs(q.x)>W*.5-D*.5&&vA.w>0.&&abs(q.x)-(W-D)*.5>abs(q.y)){a=q.y;b=q.x;}if(!longX&&abs(q.y)-(D-W)*.5>abs(q.x)&&vA.w>0.){a=q.x;b=q.y;}
 vec4 w=nz(vW.xz*.017+seed);float f=max(fwidth(a),fwidth(b));
 if(st==3.||fract(seed*41.)>.78){alb=mix(vec3(.4,.42,.42),paint*.8,.35)*(.72+.5*w.r);float rust=smoothstep(.55,.78,nz(vec2(a*.06,b*.012)+seed).r);alb=mix(alb,vec3(.24,.11,.055)*(.7+.6*w.g),rust*.85);float rib=sin(a*6.2832*2.2);alb*=1.+rib*.09*smoothstep(.3,.08,f);alb*=1.-.25*band(mod(b,2.6),-.03,.05,f);rough=.5;metal=.3*(1.-rust);if(st==3.&&mod(floor(a/3.2),4.)<.5&&abs(abs(b)-min(W,D)*.24)<1.6&&fract(a/3.2)<.55){alb=vec3(.42,.47,.46);rough=.4;glow+=cityLamps*.22*vec3(1.,.9,.7);}}
 else{vec3 clay=mix(vec3(.4,.17,.095),vec3(.5,.27,.17),fract(seed*7.));vec2 c=floor(vec2(a*4.2,b*3.));alb=clay*(.72+.5*h1(c+seed*50.));alb*=mix(.62,1.15,w.r);float near=smoothstep(.3,.06,f);alb*=1.-near*.42*smoothstep(.3,.5,abs(fract(a*4.2)-.5));alb*=1.-near*.35*smoothstep(.75,1.,fract(b*3.));alb=mix(alb,vec3(.13,.135,.1),smoothstep(.62,.85,w.g)*.55);rough=.85;}
 vec3 nn=vec3(0.);
 if(vA.w<0.&&abs(normalize(cross(dFdx(vW),dFdy(vW))).y)<.3){alb=render(paint,vec2(vL.x+vL.z,vL.y),seed)*.9;metal=0.;}
}else{
 // flat roofs: membrane, screed, painted waterproofing, all stained and patched
 vec2 q=vL.xz;float r=fract(seed*29.7);vec4 w=nz(vW.xz*.021+seed),w2=nz(vW.xz*.0071-seed);
 vec3 a=r<.34?vec3(.4,.39,.365):r<.56?vec3(.62,.61,.58):r<.7?vec3(.36,.2,.15):r<.8?vec3(.24,.33,.3):r<.9?vec3(.2,.2,.2):vec3(.47,.44,.38);
 float t=dot(texture2D(concreteMap,vW.xz/6.1+seed).rgb,vec3(.33));alb=a*(.42+2.5*t);alb*=mix(.62,1.12,w.r)*mix(.84,1.12,nz(vW.xz*.17+seed).g);
 vec2 e=vec2(W,D)*.5-abs(q);float rim=min(e.x,e.y);
 if(fc==6){alb=mix(alb,alb*.5,smoothstep(1.7,.2,rim+w.g*1.6-.6)*.75);alb=mix(alb,alb*vec3(.55,.54,.52),smoothstep(.52,.7,w2.g)*.6);alb=mix(alb,vec3(.5,.49,.46),step(.9,h1(floor(q/2.7)+seed*9.))*.35);
  float seam=band(mod(q.x+40.,3.1),-.04,.05,max(fwidth(q.x),1e-4));alb*=1.-.2*seam;float pond=smoothstep(.58,.72,w2.r);rough=mix(.9,.5,pond*.6);alb*=1.-.25*pond;rough=mix(rough,.08,pond*cityWet);ao=smoothstep(-.2,.9,rim)*.35+.65;}
 else{alb=mix(render(paint,vec2(q.x+q.y,vL.y),seed),vec3(.55,.54,.51),fc==4?.45:.1)*(.75+.35*w.r);}
 alb=mix(alb,alb*.62,cityWet);
}
if(fc<4)alb=mix(alb,alb*.8,cityWet);
#ifdef TARGETS
if(vD.x>.001){
 vec3 dv=vL-vD.yzw;dv.y*=inner?.4:dv.y>0.?.42:1.25;float far_=length(dv),j=nz(vec2(vL.x+vL.z,vL.y)*.03+seed).r;
 float soot=clamp((1.-smoothstep(.5,3.+vD.x*17.,far_+(j-.5)*4.))*smoothstep(0.,.2,vD.x)*1.2*(.35+.95*nz(vec2((vL.x+vL.z)*.145,vL.y*.017)+seed).g)*(.8+.4*nz(vec2(vL.x+vL.z,vL.y)*.013-seed).r),0.,.93);
 if(!inner)alb=mix(alb,vec3(.02,.019,.018)*(.6+j),soot);else alb*=mix(st==3.?.5:1.,.4,soot);
 glassy*=1.-soot;rough=mix(rough,.95,soot);metal*=1.-soot;glow*=1.-smoothstep(.05,.4,vD.x);
 if(!inner){float lip=smoothstep(-.34,-.24,gone);float brick=step(.12,fract(vL.y*4.))*(.75+.5*h1(floor(vec2(vL.x+vL.z,vL.y*2.)*2.)));if(st==3.)alb=mix(alb,vec3(.13,.075,.05),lip*.8);else alb=mix(alb,mix(vec3(.3,.29,.265),vec3(.26,.12,.075),step(.5,fract(seed*61.)))*brick*(.6+.7*j),lip);}
}
#endif
diffuseColor.rgb=alb;
`
type Slot = { mesh: T.Mesh<T.InstancedBufferGeometry>; write(b: Body, i: number): void }

function signs() {
  const names = [
    'Tavi Fish',
    'Kopi Lane',
    'Oro Bakes',
    'Mirra',
    'Reef Mart',
    'Salt & Lime',
    'Yara Cloth',
    'Dodo Bread',
    'Pesk Bros',
    'Luma Cafe',
    'Banto Tools',
    'Palu Shoes',
    'Ondo Tailor',
    'Nima Books',
    'Bibo Phones',
    'Tide Bar',
    'Zeb Barber',
    'Coco Yard',
    'Marlo Dental',
    'Fenn & Daughter',
    'Sefa Noodles',
    'Port Radio',
    'Kito Repairs',
    'Amara Post',
    'Velo Tubo',
    'Lanta Gold',
    'Rumi Sweets',
    'Harbour Ices',
    'Pico Pharm',
    'Osei Law',
    'Juno Hair',
    'Mako Dive',
  ]
  const rnd = random(5),
    bg = [
      '#e8e2d2',
      '#17404a',
      '#7c2119',
      '#20232a',
      '#d8a02c',
      '#2c5a3c',
      '#ddd',
      '#143058',
      '#a3441f',
      '#5b2a4a',
    ],
    fg = [
      '#7a1f16',
      '#f2ead6',
      '#f6e7c0',
      '#f1c04e',
      '#1d1a16',
      '#f3efe2',
      '#1c2a3a',
      '#fff',
      '#fff3dc',
      '#f4d9a8',
    ]
  return canvasTexture(1024, 1024, (c) => {
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    for (let i = 0; i < 64; i++) {
      const x = (i % 4) * 256,
        y = Math.floor(i / 4) * 64,
        k = Math.floor(rnd() * bg.length)
      c.fillStyle = bg[k]
      c.fillRect(x, y, 256, 64)
      c.fillStyle = fg[k]
      c.font = `${rnd() > 0.5 ? 'bold' : 'normal'} ${30 + rnd() * 9}px ${['Georgia', 'Arial', 'Verdana', 'Trebuchet MS'][Math.floor(rnd() * 4)]}, sans-serif`
      c.fillText(names[(i * 7) % 32], x + 128, y + 34, 236)
      c.globalAlpha = 0.12
      c.fillStyle = '#000'
      for (let n = 0; n < 12; n++) c.fillRect(x + rnd() * 256, y, 1 + rnd() * 5, 64)
      c.globalAlpha = 1
    }
  })
}
export function makeBuildings(ctx: Context, plan: Plan, shared: Shared) {
  const m = ctx.assets.material,
    base = unit(),
    signMap = signs()
  const extra = {
    plasterMap: { value: m.grey_plaster_col },
    concreteMap: { value: m.concrete_floor_worn_001_col },
    ironMap: { value: m.corrugated_iron_02_col },
    signMap: { value: signMap },
  }
  const make = (targets: boolean) => {
    const defines: Record<string, string> = targets ? { TARGETS: '' } : {}
    const material = new T.MeshStandardMaterial({ side: T.DoubleSide })
    material.defines = { STANDARD: '', ...defines }
    material.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, shared.uniforms, extra)
      patch(s, 'vertexShader', {
        common: '@\n' + vertexHead,
        beginnormal_vertex: `vec3 objectNormal=vec3(normal.x*cos(a0.w)-normal.z*sin(a0.w),normal.y,normal.x*sin(a0.w)+normal.z*cos(a0.w));`,
        begin_vertex: `vL=bodyLocal();vA=a1;vB=a2;vC=a3;vFace=face;vTurn=vec2(cos(a0.w),sin(a0.w));vec3 transformed=bodyWorld(vL);vW=transformed;
#ifdef TARGETS
vD=a4;
#endif`,
      })
      patch(s, 'fragmentShader', {
        common: '@\n' + fragmentHead,
        map_fragment: surface,
        roughnessmap_fragment: 'float roughnessFactor=rough;',
        metalnessmap_fragment: 'float metalnessFactor=metal;',
        normal_fragment_maps: `{vec3 g=normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));if(fc>3||inner)normal=g;normal=normalize(normal+(viewMatrix*vec4(bump,0.)).xyz);}`,
        emissivemap_fragment: 'totalEmissiveRadiance+=glow+lightAt*cityLamps*alb*1.25;',
        lights_physical_fragment:
          '@\nmaterial.specularColorBlended=mix(material.specularColorBlended,vec3(.2,.22,.235),glassy);',
        lights_fragment_end:
          '@\nreflectedLight.indirectDiffuse*=ao;reflectedLight.indirectDiffuse+=(inner?.7:1.)*bounce(inverseTransformDirection(normal,viewMatrix),ao)*BRDF_Lambert(material.diffuseContribution);reflectedLight.indirectSpecular*=mix(.35+.65*ao,1.,glassy)*(inner?.4:1.);',
      })
    }
    material.customProgramCacheKey = () => 'city-body' + targets
    const depth = new T.MeshDepthMaterial({ depthPacking: T.RGBADepthPacking, side: T.DoubleSide })
    depth.defines = defines
    depth.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, shared.uniforms)
      patch(s, 'vertexShader', {
        common: '@\n' + vertexHead,
        begin_vertex: 'vL=bodyLocal();vA=a1;vB=a2;vec3 transformed=bodyWorld(vL);' + (targets ? 'vD=a4;' : ''),
      })
      if (targets)
        patch(s, 'fragmentShader', {
          common: `@\n${common}\nflat varying vec4 vA,vB;varying vec3 vL;\n${holes}`,
          map_fragment: 'if(miss(vL)>0.)discard;',
        })
    }
    depth.customProgramCacheKey = () => 'city-body-depth' + targets
    return { material, depth }
  }
  const root = new T.Group()
  const build = (list: Body[], targets: boolean, room = list.length): Slot => {
    const g = new T.InstancedBufferGeometry()
    g.setAttribute('position', new T.Float32BufferAttribute(new Float32Array((base.shape.length / 4) * 3), 3))
    g.setAttribute('shape', new T.Float32BufferAttribute(base.shape, 4))
    g.setAttribute('normal', new T.Float32BufferAttribute(base.normal, 3))
    g.setAttribute('face', new T.Float32BufferAttribute(base.face, 1))
    const data = [0, 1, 2, 3].map(() => new Float32Array(room * 4))
    const write = (b: Body, i: number) => {
      data[0].set([b.x, b.y, b.z, b.heading], i * 4)
      data[1].set([b.w, b.h, b.d, b.pitch], i * 4)
      data[2].set([...b.colour, b.seed], i * 4)
      data[3].set(
        [b.style, b.floors, b.flags, b.style >= Style.slab ? 0 : Math.round(b.bay * 20) * 100 + b.ground],
        i * 4,
      )
    }
    list.forEach(write)
    data.forEach((d, i) => g.setAttribute('a' + i, new T.InstancedBufferAttribute(d, 4)))
    if (targets)
      for (const n of ['a4', 'a5'])
        g.setAttribute(
          n,
          new T.InstancedBufferAttribute(new Float32Array(room * 4), 4).setUsage(T.DynamicDrawUsage),
        )
    g.instanceCount = list.length
    const { material, depth } = make(targets),
      mesh = new T.Mesh(g, material)
    mesh.customDepthMaterial = depth
    mesh.frustumCulled = false
    mesh.castShadow = mesh.receiveShadow = true
    root.add(mesh)
    return { mesh, write }
  }
  const plain = plan.bodies.filter((b) => b.target < 0),
    whole = build(plain, false).mesh.geometry,
    place = new Map(plain.map((b, i) => [b, i]))
  // Destructible ones carry hidden floors and cross walls that show once they are torn open.
  const list: Body[] = [],
    parts: number[][] = []
  const split = (b: Body) => {
    const own: number[] = [],
      push = (o: Partial<Body>) => own.push(list.push({ ...b, ...o }) - 1)
    parts.push(own)
    push({})
    const fh = b.floors > 1 ? (b.h - b.ground) / (b.floors - 1) : b.h
    push({ style: Style.slab, floors: 0.1, w: b.w - 0.12, d: b.d - 0.12, pitch: 0 })
    if (b.style !== Style.shed) {
      for (let f = 0; f < b.floors; f++)
        push({
          style: Style.slab,
          floors: f === 0 ? b.ground - 0.3 : b.ground + f * fh - 0.45,
          w: b.w - 0.12,
          d: b.d - 0.12,
          pitch: 0,
        })
      push({ style: Style.wall, floors: 0, flags: -b.w * 0.17, w: b.w, d: b.d - 0.2, pitch: 0 })
      push({ style: Style.wall, floors: 0, flags: b.w * 0.2, w: b.w, d: b.d - 0.2, pitch: 0 })
      push({ style: Style.wall, floors: 1, flags: b.d * 0.06, w: b.w - 0.2, d: b.d, pitch: 0 })
    }
    return own
  }
  for (const t of plan.targets) split(plan.bodies[t.body])
  const room = plan.bodies.reduce((n, b) => n + 5 + b.floors, 0),
    broken = build(list, true, room),
    live = broken.mesh.geometry,
    damage = live.getAttribute('a4') as T.InstancedBufferAttribute,
    fall = live.getAttribute('a5') as T.InstancedBufferAttribute
  /** Send only the changed instances to the graphics card. */
  const touch = (g: T.BufferGeometry, names: string[], first: number, n = 1) => {
    for (const name of names) {
      const a = g.getAttribute(name) as T.InstancedBufferAttribute
      a.addUpdateRange(first * 4, n * 4)
      a.needsUpdate = true
    }
  }
  const hide = (b: Body) => {
    const i = place.get(b)
    if (i === undefined) return
    whole.getAttribute('a0').setY(i, -500)
    whole.getAttribute('a1').setXYZW(i, 0, 0, 0, 0)
    touch(whole, ['a0', 'a1'], i)
  }
  return {
    root,
    hide,
    /** Swap a plain building for one that can be torn open. Returns its number for set(). */
    adopt(b: Body) {
      const own = split(b)
      for (const i of own) broken.write(list[i], i)
      live.instanceCount = list.length
      touch(live, ['a0', 'a1', 'a2', 'a3'], own[0], own.length)
      hide(b)
      return parts.length - 1
    },
    /** Local hit point, damage 0..1, collapse 0..1 and lean */
    set(
      k: number,
      amount: number,
      hx: number,
      hy: number,
      hz: number,
      collapse: number,
      lx: number,
      lz: number,
    ) {
      for (const i of parts[k]) {
        damage.setXYZW(i, amount, hx, hy, hz)
        fall.setXYZW(i, collapse, lx, lz, 0)
      }
      touch(live, ['a4', 'a5'], parts[k][0], parts[k].length)
    },
    dispose() {
      signMap.dispose()
      root.traverse((o) => {
        if (o instanceof T.Mesh)
          (o.geometry.dispose(), (o.material as T.Material).dispose(), o.customDepthMaterial?.dispose())
      })
    },
  }
}
