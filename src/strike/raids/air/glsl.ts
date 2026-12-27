/** Shaders for the air. All colours are linear scene light; every result is premultiplied, so glow is alpha 0. */

const shared = /* glsl */ `
uniform float uTime, uHeight;
uniform highp sampler3D uField;
uniform sampler2D uMask;
uniform vec3 uSpan, uFlashAt, uFlash, uTorchAt, uTorchDir;
uniform float uTorch;
uniform vec3 uBox, uCentre;
/** Light arriving at a point: baked lamps and sky, and the player's torch. */
vec3 lamp(vec3 p){
  vec3 c=texture(uField,vec3(p.x/uSpan.x,p.z/uSpan.z,p.y/uSpan.y)).rgb;
  vec3 t=p-uTorchAt; float r2=dot(t,t);
  if(uTorch>.0){float k=dot(t,uTorchDir)/sqrt(r2+1e-4); c+=vec3(1.,.95,.86)*uTorch*smoothstep(.86,.985,k)*7./(1.+r2);}
  return c;
}
/** The same with any flash. Only for things in the air: the walls do not see it, so solid things must not either. */
vec3 lit(vec3 p){vec3 f=p-uFlashAt;return lamp(p)+uFlash/(1.+dot(f,f)*1.6);}
/** Size of one pixel at this distance, metres. */
float pixel(float d){return 2.*d/(projectionMatrix[1][1]*uHeight);}
float hash(float n){return fract(sin(n*91.3458)*47453.5453);}
vec3 hash3(float n){return vec3(hash(n),hash(n+17.13),hash(n+41.71));}
mat3 turn(vec3 a,float r){float s=sin(r),c=cos(r),o=1.-c;return mat3(o*a.x*a.x+c,o*a.x*a.y+a.z*s,o*a.z*a.x-a.y*s,o*a.x*a.y-a.z*s,o*a.y*a.y+c,o*a.y*a.z+a.x*s,o*a.z*a.x+a.y*s,o*a.y*a.z-a.x*s,o*a.z*a.z+c);}
/** 0 nothing, .25 under a prop, .5 open ground, 1 under a roof. */
float coverAt(vec2 p){vec2 u=p/uSpan.xz;return u.x<0.||u.y<0.||u.x>1.||u.y>1.?0.:texture(uMask,u).r;}
/** Fades out towards the edge of the box of weather, which lies mostly ahead of the eye. */
float rim(vec3 p){vec2 e=abs(p.xz-uCentre.xz)/uBox.xz;return 1.-smoothstep(.36,.5,max(e.x,e.y));}
#define GONE {gl_Position=vec4(0.,0.,-2.,1.);return;}
varying vec4 vTint; varying vec2 vUv;
#include <fog_pars_vertex>
void put(vec3 p){vec4 mvPosition=viewMatrix*vec4(p,1.);gl_Position=projectionMatrix*mvPosition;
  #include <fog_vertex>
}
/** A ribbon from a to b that never gets thinner than a pixel. Returns how much of that pixel it fills. */
float ribbon(vec3 a,vec3 b,float wide,vec2 q){
  vec4 va=viewMatrix*vec4(a,1.),vb=viewMatrix*vec4(b,1.);
  vec2 d=vb.xy/min(-.05,vb.z)-va.xy/min(-.05,va.z);
  d=length(d)<1e-6?vec2(0.,1.):normalize(d);
  vec4 v=mix(va,vb,q.y); float px=pixel(max(.05,-v.z))*1.25, w=max(wide,px);
  v.xy+=vec2(-d.y,d.x)*q.x*w;
  gl_Position=projectionMatrix*v; vec4 mvPosition=v;
  #include <fog_vertex>
  return clamp(wide/px,.12,1.);
}
`
const pixels = /* glsl */ `
varying vec4 vTint; varying vec2 vUv;
#include <fog_pars_fragment>
/** What the scene's own fog leaves of this fragment. */
float clearness(){
  #ifdef USE_FOG
    #ifdef FOG_EXP2
      return exp(-fogDensity*fogDensity*vFogDepth*vFogDepth);
    #else
      return 1.-smoothstep(fogNear,fogFar,vFogDepth);
    #endif
  #else
    return 1.;
  #endif
}
/** Premultiplied paint seen through the fog. */
void give(vec3 c,float a){
  #ifdef USE_FOG
    c=mix(fogColor,c,clearness());
  #endif
  gl_FragColor=vec4(c*a,a);
}
void glow(vec3 c){gl_FragColor=vec4(c*clearness(),0.);}
#define FINISH gl_FragColor=max(gl_FragColor,vec4(0.));
`
const end = `
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`
type Pair = [vertex: string, fragment: string]
const pair = (v: string, f: string): Pair => [shared + v, pixels + f + end]
const born = /* glsl */ `
attribute vec4 aAt, aSpeed, aShape, aTint, aMore;
`

export const rain = pair(
  /* glsl */ `
attribute vec4 aSeed, aEave;
uniform vec3 uDrift, uFall, uMove;
void main(){
  vUv=position.xy; vec3 p,v; float k=.86+.28*aSeed.w, wide=.0011+.001*aSeed.w, a=1.;
  if(aEave.w>.5){
    float T=.95+.5*aSeed.x, f=fract(uTime/T+aSeed.y);
    v=vec3(0.,-9.8*f*T,0.); p=vec3(aEave.x,aEave.z-4.9*f*f*T*T,aEave.y);
    if(p.y<0.)GONE
    wide*=1.7; a=1.25;
  }else{
    vec3 q=aSeed.xyz*uBox; q.y-=uDrift.y*k; q.xz+=uDrift.xz;
    p=uCentre+mod(q-uCentre+uBox*.5,uBox)-uBox*.5; v=vec3(uFall.x,uFall.y*k,uFall.z);
    float c=coverAt(p.xz);
    if(c>.75&&p.y<uSpan.y+.6||p.y<-.1)GONE
  }
  float d=length(p-cameraPosition);
  vec3 tail=p-(v-uMove)*(.026+.016*aSeed.x);
  float fill=ribbon(p,tail,wide,position.xy);
  a*=smoothstep(.5,1.7,d)*rim(p)*mix(.45,1.,fill);
  vTint=vec4(lit(p)*1.1+.004,a*(.2+.24*aSeed.w*aSeed.w));
}`,
  /* glsl */ `
void main(){float e=vUv.x*2.;float a=vTint.a*(1.-e*e)*smoothstep(0.,.12,vUv.y)*(1.-smoothstep(.35,1.,vUv.y)*.8);
  give(vTint.rgb,a);FINISH`,
)
export const snow = pair(
  /* glsl */ `
attribute vec4 aSeed, aEave;
uniform vec3 uDrift, uFall, uMove;
void main(){
  vUv=vec2(position.x*2.,position.y*2.-1.); float k=.7+.6*aSeed.w;
  vec3 q=aSeed.xyz*uBox; q.y-=uDrift.y*k; q.xz+=uDrift.xz*mix(.85,1.,floor(aEave.x*2.)*.5+.5);
  q+=vec3(sin(uTime*1.3*k+aSeed.y*40.),sin(uTime*.9+aSeed.x*31.)*.4,cos(uTime*1.1*k+aSeed.z*37.))*.17;
  vec3 p=uCentre+mod(q-uCentre+uBox*.5,uBox)-uBox*.5;
  float c=coverAt(p.xz);
  if(c>.75&&p.y<uSpan.y+.6||p.y<-.05)GONE
  float d=length(p-cameraPosition), size=.0042+.0085*aSeed.w*aSeed.w;
  // The flake is a soft oval, stretched along the way it crosses the picture.
  vec3 v=vec3(uFall.x,uFall.y*k,uFall.z)-uMove;
  vec3 t=normalize(v)*max(size,length(v)*.0052);
  float fill=ribbon(p-t,p+t,size*2.,position.xy);
  float a=smoothstep(.45,1.6,d)*rim(p)*mix(.5,1.,fill);
  vTint=vec4(lit(p)*1.25,a*.72);
}`,
  /* glsl */ `
void main(){float r=dot(vUv,vUv);float a=vTint.a*(1.-smoothstep(.15,1.,r));give(vTint.rgb,a);FINISH`,
)
/** A few leaves let go of the trees. */
export const leaves = pair(
  /* glsl */ `
attribute vec4 aSeed, aEave;
uniform vec3 uDrift, uFall, uMove;
varying float vFace;
void main(){
  vUv=vec2(position.x*2.,position.y*2.-1.);
  vec3 q=aSeed.xyz*uBox; float sway=uTime*(1.3+aSeed.w)+aSeed.x*50.;
  q.y-=uDrift.y*(.7+.5*aSeed.w); q.xz+=uDrift.xz; q.xz+=vec2(sin(sway),cos(sway*.83))*.35;
  vec3 p=uCentre+mod(q-uCentre+uBox*.5,uBox)-uBox*.5;
  if(coverAt(p.xz)>.75||p.y<.02)GONE
  mat3 m=turn(normalize(hash3(aSeed.w*77.)-.5),sway*1.7)*turn(vec3(1.,0.,0.),sin(sway)*1.1);
  vec3 n=m*vec3(0.,0.,1.); float d=length(p-cameraPosition);
  put(p+m*vec3(vUv*vec2(.017,.028)*(.8+.6*aSeed.w),0.));
  vFace=abs(n.y);
  vTint=vec4(mix(vec3(.30,.13,.035),vec3(.36,.25,.06),aEave.x)*lit(p)*(.55+.6*vFace),smoothstep(.7,1.6,d)*rim(p));
}`,
  /* glsl */ `
void main(){float w=(1.-vUv.y*vUv.y)*(.72+.28*vUv.y);float e=abs(vUv.x)-w*.8;float a=1.-smoothstep(-.12,.06,e);
  float rib=1.-.3*(1.-smoothstep(0.,.12,abs(vUv.x)));give(vTint.rgb*rib,vTint.a*a);FINISH`,
)
export const splash = pair(
  /* glsl */ `
attribute vec4 aSeed;
varying float vAge, vKind;
void main(){
  float T=.24+.2*aSeed.w, n=uTime/T+aSeed.z*9., f=fract(n); n=floor(n);
  vec2 box=vec2(15.), q=vec2(hash(n*1.37+aSeed.x*311.),hash(n*2.11+aSeed.y*173.))*box;
  vec2 g=uCentre.xz+mod(q-uCentre.xz+box*.5,box)-box*.5;
  float c=coverAt(g); if(c<.4||c>.6)GONE
  vec3 p=vec3(g.x,.011,g.y); float d=length(p-cameraPosition);
  vKind=step(.55,aSeed.x); vAge=f; vUv=vec2(position.x*2.,position.y*2.-1.);
  float size=.6+.8*aSeed.y;
  if(vKind<.5)p.xz+=vUv*(.006+.034*sqrt(f))*size;
  else{vec3 side=normalize(vec3(viewMatrix[0][0],0.,viewMatrix[2][0]));p+=side*vUv.x*.022*size*(.5+f);p.y+=position.y*.036*size;}
  put(p);
  vTint=vec4(lit(vec3(g.x,.4,g.y))*1.3,(1.-f)*(1.-smoothstep(4.5,7.5,d))*smoothstep(.4,1.,d)*(vKind<.5?.26:.3));
}`,
  /* glsl */ `
varying float vAge, vKind;
void main(){
  float a;
  if(vKind<.5){float r=length(vUv);a=smoothstep(.5,.84,r)*(1.-smoothstep(.86,1.,r));}
  else{
    // A puff of fine spray with three beads thrown out of it.
    vec2 q=vec2(vUv.x,vUv.y*.5+.5); float f=vAge; a=(1.-smoothstep(.1,.85,length(q*vec2(1.,1.35))))*.6*(1.-f);
    for(float i=-1.;i<2.;i++){vec2 b=vec2(i*(.25+.6*f),(.35+.3*abs(i-.4))*4.*f*(1.-f)+.05);a=max(a,1.-smoothstep(.03,.12,length((q-b)*vec2(.62,1.))));}
  }
  give(vTint.rgb,vTint.a*a);FINISH`,
)
export const motes = pair(
  /* glsl */ `
attribute vec4 aSeed, aHome;
uniform vec3 uDrift, uSun;
uniform float uOutside, uDust, uCalm;
void main(){
  vUv=vec2(0.); vec3 p; vec3 light; float t=uTime*uCalm, a=1.;
  vec3 stir=vec3(sin(t*.31+aSeed.x*60.)+sin(t*.83+aSeed.z*40.)*.4,sin(t*.23+aSeed.y*50.)*.8,cos(t*.27+aSeed.z*70.)+cos(t*.71+aSeed.x*30.)*.4);
  if(aHome.w<0.)GONE
  if(aHome.w>.0){p=aHome.xyz+stir*.16;light=uSun*aHome.w*2.2+lit(p);a=1.5;}
  else{
    vec3 box=vec3(9.,3.6,9.), q=aSeed.xyz*box+stir*.22; q.y-=t*.012;
    p=uCentre+mod(q-uCentre+box*.5,box)-box*.5;
    float c=coverAt(p.xz); a=c>.75&&p.y<uSpan.y-.6?1.:uOutside;
    if(p.y<.02||a<=0.)GONE
    light=lit(p);
  }
  float d=length(p-cameraPosition), size=.0016+.0034*aSeed.w*aSeed.w, px=pixel(d);
  put(p);
  gl_PointSize=clamp(size/px,1.7,7.);
  // Flat specks catch the light as they turn.
  float wink=.45+.55*pow(abs(sin(t*(.5+aSeed.y)+aSeed.w*90.)),3.);
  a*=smoothstep(.3,.9,d)*(1.-smoothstep(aHome.w>0.?9.:3.2,aHome.w>0.?14.:4.6,d))*clamp(size/px/1.7,.4,1.)*wink*uDust;
  vTint=vec4(light,min(1.,a)*.62);
}`,
  /* glsl */ `
void main(){float r=length(gl_PointCoord*2.-1.);glow(vTint.rgb*vTint.a*(1.-smoothstep(.2,1.,r)));FINISH`,
)
export const mist = pair(
  /* glsl */ `
attribute vec4 aCell;
varying vec3 vWorld;
void main(){vWorld=vec3(aCell.x+position.x*8.,.05+aCell.z*aCell.z*.7,aCell.y+(position.y-.5)*8.);vUv=vec2(aCell.zw);vTint=vec4(1.);put(vWorld);}`,
  /* glsl */ `
varying vec3 vWorld;
uniform float uTime, uMist, uStreak;
uniform highp sampler3D uField; uniform sampler2D uNoise, uClear; uniform vec3 uSpan, uDrift, uTorchAt, uTorchDir; uniform float uTorch;
void main(){
  vec3 to=vWorld-cameraPosition; float d=length(to), down=abs(to.y)/d;
  vec2 g=vWorld.xz;
  float n=texture2D(uNoise,g*.047-uDrift.xz*.047+vUv.x*.31).r;
  float m=texture2D(uNoise,g*.13-uDrift.xz*.075-vUv.x*.57).g;
  float w=n*.72+m*.4;
  if(uStreak>.5){vec2 k=vec2(dot(g-uDrift.xz*1.1,vec2(.31,-.95)),dot(g-uDrift.xz*1.1,vec2(.95,.31)));w=mix(w,texture2D(uNoise,k*vec2(.19,.028)).b*1.25,.75);}
  float body=smoothstep(.34,.92,w)*(1.-vUv.x*.72);
  // Seen edge on, a thin layer is deep. Fade it as the eye passes through.
  float a=1.-exp(-uMist*vUv.y*body/max(.05,down));
  vec2 at=g/uSpan.xz; if(at.x>0.&&at.y>0.&&at.x<1.&&at.y<1.)a*=texture2D(uClear,at).r;
  a*=smoothstep(.02,.22,abs(to.y))*smoothstep(.8,4.5,d);
  vec3 c=texture(uField,vec3(g.x/uSpan.x,g.y/uSpan.z,.13)).rgb;
  vec3 t=vWorld-uTorchAt; float r2=dot(t,t); c+=vec3(1.,.95,.86)*uTorch*smoothstep(.84,.99,dot(t,uTorchDir)/sqrt(r2+1e-4))*4./(1.+r2);
  give(c*.95,min(a,.5));FINISH`,
)
/**
 * Beams. Each box is drawn from the inside, and the way the eye passes through it is worked out exactly:
 * clipped to the beam, the floor and the room. The far end of that way is written as depth, so people and
 * furniture hide only the parts behind them, and standing inside a beam works too.
 */
export const shaft = pair(
  /* glsl */ `
attribute vec4 aAt, aU, aV, aS, aRoom, aCut;
varying vec3 vWorld, vIn;
flat varying vec3 vEye; flat varying vec4 vRoom, vCut;
flat varying float vSoft;
void main(){
  mat3 m=mat3(aU.xyz,aV.xyz,aS.xyz), back=inverse(m);
  vec3 q=vec3(position.xy*1.3,mix(aCut.x,aCut.y,position.z));
  vWorld=aAt.xyz+m*q; vIn=q; vEye=back*(cameraPosition-aAt.xyz); vRoom=aRoom; vCut=aCut; vSoft=aU.w;
  vTint=vec4(1.,1.,1.,aAt.w); vUv=vec2(0.); put(vWorld);
}`,
  /* glsl */ `
varying vec3 vWorld, vIn;
flat varying vec3 vEye; flat varying vec4 vRoom, vCut; flat varying float vSoft;
uniform mat4 projectionMatrix; uniform sampler2D uNoise; uniform vec3 uBeam, uSunDir; uniform float uTime, uSteps, uStorm;
void cut(float e,float d,float lo,float hi,inout float a,inout float b){d=abs(d)<1e-6?1e-6:d;float x=(lo-e)/d,y=(hi-e)/d;a=max(a,min(x,y));b=min(b,max(x,y));}
void main(){
  vec3 q=vIn-vEye, w=vWorld-cameraPosition; float a=0.,b=1e6;
  cut(vEye.x,q.x,-1.3,1.3,a,b);cut(vEye.y,q.y,-1.3,1.3,a,b);cut(vEye.z,q.z,vCut.x,vCut.y,a,b);
  cut(cameraPosition.y,w.y,.012,9.,a,b);cut(cameraPosition.x,w.x,vRoom.x,vRoom.z,a,b);cut(cameraPosition.z,w.z,vRoom.y,vRoom.w,a,b);
  if(b<=a)discard;
  vec4 far=projectionMatrix*viewMatrix*vec4(cameraPosition+w*(b-.0008),1.);
  gl_FragDepth=clamp(far.z/far.w*.5+.5,0.,1.);
  float grain=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float sum=0.;
  for(float i=0.;i<6.;i++){
    if(i>=uSteps)break;
    vec3 p=vEye+q*mix(a,b,(i+grain)/uSteps);
    float soft=.05+vSoft*max(0.,p.z);
    vec2 e=1.-smoothstep(vec2(max(0.,1.-soft)),vec2(1.+soft*.35),abs(p.xy));
    sum+=e.x*e.y*(1.-.62*p.z)*smoothstep(0.,.03,p.z)*mix(1.,pow(max(0.,1.-p.z),1.5),uStorm);
  }
  sum/=uSteps;
  vec3 mid=cameraPosition+w*(a+b)*.5;
  float dust=.55+.9*texture2D(uNoise,mid.xz*.11+vec2(mid.y*.13-uTime*.006,uTime*.009)).r*texture2D(uNoise,mid.zy*.21-uTime*.011).g*1.6;
  float k=dot(normalize(w),uSunDir), g=.52, phase=mix((1.-g*g)/pow(1.+g*g-2.*g*k,1.5),1.,uStorm);
  float d=(b-a)*length(w);
  glow(uBeam*vTint.a*sum*dust*(.3+.7*min(phase,2.2))*(1.-exp(-d*.15))*.62);FINISH`,
)
export const smoke = pair(
  born +
    /* glsl */ `
varying vec3 vWorld; varying vec4 vLook; flat varying vec4 vPlane;
uniform vec3 uFall;
void main(){
  float t=uTime-aAt.w, life=aSpeed.w; if(t<0.||t>=life)GONE
  float k=aShape.z, f=t/life;
  vec3 p=aAt.xyz+aSpeed.xyz*(1.-exp(-k*t))/k+vec3(0.,aShape.w*t,0.);
  if(coverAt(p.xz)<.75)p.xz+=uFall.xz*t*.16;
  float size=aShape.x*(1.+aMore.w*(1.-exp(-3.2*f))), r=aShape.y*6.283+t*(aShape.y-.5)*.9;
  vec2 q=vec2(position.x*2.,position.y*2.-1.); vUv=q;
  q=mat2(cos(r),sin(r),-sin(r),cos(r))*q;
  vec3 X=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),Y=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
  vWorld=p+(X*q.x+Y*q.y)*size; put(vWorld);
  float d=length(p-cameraPosition);
  vLook=vec4(f,aShape.y*7.,q.y,aMore.z); vPlane=vec4(aMore.xy,size,0.);
  vTint=vec4(aTint.rgb*lit(p),aTint.a*smoothstep(0.,.05,f)*pow(1.-f,1.4)*smoothstep(.12,.55+size*.6,d));
}`,
  /* glsl */ `
varying vec3 vWorld; varying vec4 vLook; flat varying vec4 vPlane; uniform sampler2D uNoise;
void main(){
  float r=dot(vUv,vUv); if(r>1.)discard;
  vec2 u=vUv*.27+vLook.y; float n=texture2D(uNoise,u+vLook.x*.05).r*.62+texture2D(uNoise,u*2.3-vLook.x*.09).g*.45;
  float a=(1.-r)*smoothstep(.3+.25*vLook.x+.2*r,.74+.18*vLook.x,n*(1.25-.3*r));
  // Soft where it meets the surface it came from, and the floor.
  float s=abs(vPlane.x);
  if(s>.5){float h=(s<1.5?vWorld.x:s<2.5?vWorld.y:vWorld.z)-vPlane.y;a*=smoothstep(-.005,min(.08,vPlane.z*.3),h*sign(vPlane.x));}
  a*=smoothstep(0.,min(.2,vPlane.z*.5),vWorld.y);
  give(vTint.rgb*(.82+.3*vLook.z*(1.-r)+.25*(n-.5)),vTint.a*min(1.,a*1.5));FINISH`,
)
const falling = /* glsl */ `
/** Thrown, bounced twice, then still. w is how settled it is. reach stops it at the nearest wall. */
vec4 fly(vec3 p,vec3 v,float t,float floor_,float spring,float reach){
  float g=9.81, h=max(0.,p.y-floor_), hit=sqrt(v.y*v.y+2.*g*h), t1=(v.y+hit)/g; vec3 o; float still=0.;
  if(t<t1){o=vec3(v.x*t,p.y+v.y*t-.5*g*t*t,v.z*t);}
  else{
    float u=t-t1, a=hit*spring, ta=2.*a/g, b=a*spring, tb=2.*b/g; vec2 w=v.xz*t1;
    if(u<ta)o=vec3(0.,floor_+a*u-.5*g*u*u,0.),w+=v.xz*.42*u;
    else if(u<ta+tb){float s=u-ta;o=vec3(0.,floor_+b*s-.5*g*s*s,0.);w+=v.xz*(.42*ta+.2*s);}
    else{o=vec3(0.,floor_,0.);w+=v.xz*(.42*ta+.2*tb);}
    still=clamp((u-ta*.6)/max(.03,ta*.4+tb),0.,1.); o.xz=w;
  }
  float l=length(o.xz); o.xz*=l>reach?reach/l:1.;
  return vec4(p.x+o.x,o.y,p.z+o.z,still);
}
`
/** Chips, splinters and cases. shape: width, length, seed, bounce. more: reach, sheen, spin, 0. */
export const debris = pair(
  born +
    falling +
    /* glsl */ `
varying vec3 vNormal, vEyeDir; varying float vSheen;
void main(){
  float t=uTime-aAt.w, life=aSpeed.w; if(t<0.||t>=life)GONE
  float s=aShape.z; vec4 f=fly(aAt.xyz,aSpeed.xyz,t,aShape.x*.42,aShape.w,aMore.x);
  float air=min(t,1.6);
  mat3 m=turn(normalize(hash3(s*13.)-.5+1e-3),s*40.+air*aMore.z);
  // Long pieces end up lying down.
  vec3 y=m*vec3(0.,1.,0.); y=normalize(vec3(y.x+1e-3,mix(y.y,0.,f.w),y.z)); vec3 z=normalize(cross(vec3(y.z,.13,-y.x),y)), x=cross(y,z); m=mat3(x,y,z);
  float d=length(f.xyz-cameraPosition), size=max(aShape.x,pixel(d)*.8)*(1.-smoothstep(.86,1.,t/life));
  vec3 jag=aMore.y>.5?vec3(1.):.65+.7*hash3(s*31.);
  put(f.xyz+m*(position*vec3(size,aShape.y,size)*jag));
  vNormal=m*normal; vEyeDir=cameraPosition-f.xyz; vSheen=aMore.y; vUv=vec2(position.y,0.);
  vTint=vec4(lamp(f.xyz+vec3(0.,.06,0.)),1.); vTint.rgb*=aTint.rgb;
}`,
  /* glsl */ `
varying vec3 vNormal, vEyeDir; varying float vSheen;
void main(){
  vec3 n=normalize(vNormal), e=normalize(vEyeDir); float up=.5+.5*n.y; vec3 c=vTint.rgb*(.42+.72*up);
  if(vSheen>.5){vec3 r=reflect(-e,n);float band=smoothstep(-.1,.75,r.y)*1.5+.16+pow(max(0.,r.y),14.)*3.2;c=vTint.rgb*band;}
  give(c,1.);FINISH`,
)
/** Broken panes. shape: width, height, seed, bounce. more: reach, normal axis, stuck in the frame, roll. */
export const shards = pair(
  born +
    falling +
    /* glsl */ `
varying vec3 vNormal, vEyeDir;
uniform vec3 uSun, uSunDir;
void main(){
  float t=uTime-aAt.w, life=aSpeed.w; if(t>=life)GONE
  bool stuck=aMore.z>.5; float s=aShape.z, wait=max(0.,t);
  vec4 f=stuck?vec4(aAt.xyz,0.):t<0.?vec4(aAt.xyz,0.):fly(aAt.xyz,aSpeed.xyz,t,.006,aShape.w,aMore.x);
  mat3 face=abs(aMore.y)<2.?mat3(0.,0.,1.,0.,1.,0.,1.,0.,0.):mat3(1.,0.,0.,0.,1.,0.,0.,0.,1.);
  mat3 m=face*turn(vec3(0.,0.,1.),aMore.w);
  if(!stuck){m=turn(normalize(hash3(s*13.)-.5+vec3(.4,0.,.4)),min(wait,1.8)*(hash(s*7.)-.5)*9.)*m;
    vec3 n=m[2]; n=normalize(mix(n,vec3(n.x*.03,n.y<0.?-1.:1.,n.z*.03),f.w)); vec3 x=normalize(cross(m[1]+vec3(.01,0.,.02),n)); m=mat3(x,cross(n,x),n);}
  int id=gl_VertexID%4; vec2 q=vec2(position.x*2.,position.y*2.-1.);
  vec2 bend=vec2(hash(s*53.+float(id)*3.1),hash(s*29.+float(id)*7.7));
  // In the frame it is a tooth with its point inwards. Loose, any four corners. The big ones break when they land.
  vec2 c=stuck?vec2(q.x*(position.y>.5?.08+.3*hash(s*11.):1.)+(bend.x-.5)*(position.y>.5?1.5:.3),position.y*(.35+bend.y*1.3)*2.):q*(.25+.95*bend);
  c*=aShape.xy*.5*(stuck?1.:mix(1.,.55,smoothstep(0.,.25,f.w)));
  vec3 p=f.xyz+m*vec3(c,0.); if(!stuck&&f.w>.9)p.y=.006+hash(s*3.)*.006;
  put(p); vUv=q; vNormal=m[2]; vEyeDir=cameraPosition-p;
  vec3 n=vNormal*sign(dot(vNormal,vEyeDir)+1e-5), h=normalize(normalize(vEyeDir)+uSunDir);
  vTint=vec4(lamp(f.xyz)+uSun*pow(max(0.,dot(n,h)),90.)*5.,aTint.a*(1.-smoothstep(.9,1.,t/life)));
}`,
  /* glsl */ `
varying vec3 vNormal, vEyeDir;
void main(){
  float f=pow(1.-abs(dot(normalize(vNormal),normalize(vEyeDir))),3.);
  vec2 d=(1.-abs(vUv))/max(fwidth(vUv),1e-4); float edge=1.-smoothstep(.2,1.3,min(d.x,d.y));
  // Only some edges face the light. A bevel, not an outline.
  edge*=smoothstep(-.5,1.,sin(vUv.x*2.1+vUv.y*3.3+vNormal.x*9.+vNormal.y*7.));
  give(vTint.rgb*mix(vec3(.72,.86,.82),vec3(.62,.95,.84),edge),vTint.a*clamp(.03+.34*f+.2*edge,0.,1.));FINISH`,
)
/** Sparks and soft bursts of light. shape: width, kind, drag, trail seconds. */
export const sparks = pair(
  born +
    /* glsl */ `
varying float vKind, vHigh;
vec3 way(float t){float k=aShape.z;return aAt.xyz+aSpeed.xyz*(1.-exp(-k*t))/k-vec3(0.,4.6*t*t,0.);}
void main(){
  float t=uTime-aAt.w, life=aSpeed.w; if(t<0.||t>=life)GONE
  float f=t/life; vKind=aShape.y; vUv=position.xy;
  if(vKind>.5){
    vec2 q=vec2(position.x*2.,position.y*2.-1.); vUv=q;
    vec3 X=vec3(viewMatrix[0][0],viewMatrix[1][0],viewMatrix[2][0]),Y=vec3(viewMatrix[0][1],viewMatrix[1][1],viewMatrix[2][1]);
    vec3 w=aAt.xyz+(X*q.x+Y*q.y)*aShape.x*(.75+.5*f); vHigh=w.y; put(w); vTint=vec4(aTint.rgb,aTint.a*(1.-f)*(1.-f));
  }else{
    vec3 a=way(t), b=way(max(0.,t-aShape.w)); if(a.y<.004)GONE
    vHigh=1.; float fill=ribbon(a,b,aShape.x,position.xy);
    vTint=vec4(mix(aTint.rgb,vec3(1.,.16,.02),f*f)*(1.-f),aTint.a*mix(.4,1.,fill));
  }
}`,
  /* glsl */ `
varying float vKind, vHigh;
void main(){
  if(vKind>.5){float r=dot(vUv,vUv);float a=max(0.,1.-r);glow(vTint.rgb*vTint.a*(pow(a,6.)*.05+pow(a,36.))*smoothstep(-.02,.3,vHigh));}
  else{float e=vUv.x*2.;glow(vTint.rgb*vTint.a*(1.-e*e)*(1.-vUv.y*.85));}FINISH`,
)
/** Marks on surfaces. shape: size, picture, roll, 0. more: signed axis, metal, 0, 0. */
export const scars = pair(
  born +
    /* glsl */ `
varying vec3 vX, vY, vN, vWorld; flat varying float vMetal, vTile;
void main(){
  float t=uTime-aAt.w, life=aSpeed.w; if(t<0.||t>=life)GONE
  float s=abs(aMore.x), g=sign(aMore.x);
  vN=s<1.5?vec3(g,0.,0.):s<2.5?vec3(0.,g,0.):vec3(0.,0.,g);
  vec3 up=s>1.5&&s<2.5?vec3(0.,0.,1.):vec3(0.,1.,0.), side=cross(up,vN);
  float r=aShape.z; vX=side*cos(r)+up*sin(r); vY=up*cos(r)-side*sin(r);
  vec2 q=vec2(position.x*2.,position.y*2.-1.);
  vWorld=aAt.xyz+(vX*q.x+vY*q.y)*aShape.x+vN*.0025; put(vWorld);
  vTile=aShape.y; vUv=q*.5+.5; vMetal=aMore.y;
  vTint=vec4(aTint.rgb*lamp(aAt.xyz+vN*.25),aTint.a);
}`,
  /* glsl */ `
varying vec3 vX, vY, vN, vWorld; flat varying float vMetal, vTile; uniform sampler2D uMarks;
void main(){
  vec4 m=texture2D(uMarks,vec2((vTile+clamp(vUv.x,.01,.99))/8.,vUv.y));
  vec2 k=(m.rg-.5)*2.; vec3 n=normalize(vN+vX*k.x*1.3+vY*k.y*1.3);
  vec3 L=normalize(vec3(.25,1.,.18)+vN*.9), e=normalize(cameraPosition-vWorld);
  float shade=.35+.65*max(0.,dot(n,L)), shine=vMetal*pow(max(0.,dot(n,normalize(L+e))),18.)*1.4*smoothstep(.4,.9,m.b);
  give(vTint.rgb*(m.b*1.9*shade+shine),m.a*vTint.a);FINISH`,
)
