import * as T from 'three'
import type { Frame } from './simulation'
import { metres } from './simulation'
import { initialTime } from '../geo'

// A projected grid follows the camera frustum. Wave samples use world metres,
// while the bow sheet, turbulent propeller wash and Kelvin pattern use hull axes.
const common = `
#include <common>
uniform sampler2D spectrum;
uniform vec2 origin;
uniform float seconds;
uniform float vesselHeading;
uniform float shipLength;
uniform float beam;
uniform float knotsMs;
uniform vec3 sun;
uniform float groundPixel;
varying vec3 oceanPoint;
mat2 turn(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
vec2 local(vec2 p){return turn(-vesselHeading)*p;}
float beamWidth(float q){
 float a=clamp((-q-.56)/.44,0.,1.);
 float b=max(0.,(q-.74)/.269);
 return beam*.5*pow(max(.00001,1.-pow(a,1.85)),.83)*sqrt(max(.03,1.-b*b*.7));
}
`
const vert =
  common +
  `
#include <shadowmap_pars_vertex>
uniform vec2 slopes;
void main(){
 vec2 corner=position.xy;
 vec3 ray=vec3(corner*slopes,-1.0)*mat3(viewMatrix);
 float d=cameraPosition.y/max(.00001,-ray.y);
 vec2 p=cameraPosition.xz+min(d,990000.)*ray.xz;
 vec2 uv=(p+origin);
 float t=seconds;
 float h=(texture2D(spectrum,(uv+vec2(1.3,-2.3)*t)/384.).b-.5)*1.78;
 h+=(texture2D(spectrum,(uv+vec2(-1.1,-.74)*t)/98.).b-.5)*.62;
 vec2 q=local(p);
 float bow=q.y+shipLength*.47;
 float b=abs(q.x)-beamWidth(2.*q.y/shipLength);
 h+=exp(-abs(b-.85)*.42)*smoothstep(-4.,5.,bow)*(1.-smoothstep(0.,beam*2.8,bow))*knotsMs*.122;
 h*=1.-smoothstep(1.,9.,groundPixel);
 oceanPoint=vec3(p.x,h,p.y);
 vec4 worldPosition=vec4(oceanPoint,1.);
 vec3 transformedNormal=mat3(viewMatrix)*vec3(0.,1.,0.);
 vec4 mvPosition=viewMatrix*worldPosition;
 gl_Position=projectionMatrix*mvPosition;
 #include <shadowmap_vertex>
}`

const frag =
  common +
  `
#include <packing>
#include <shadowmap_pars_fragment>
uniform bool receiveShadow;
#include <shadowmask_pars_fragment>
float bell(float y){return exp(-y*y);}
vec3 noiseAt(vec2 p,float d,vec2 delta){
 return (texture2D(spectrum,(p+delta*seconds)/d).rgb-.5)*7.1;
}
void main(){
 vec2 p=oceanPoint.xz;
 vec2 w=p+origin;
 vec3 V=normalize(cameraPosition-oceanPoint);
 vec3 n1=noiseAt(w,384.,vec2(1.3,-2.3));
 vec3 n2=noiseAt(w,98.,vec2(-1.1,-.74));
 vec3 n3=noiseAt(w,37.4,vec2(.72,-.55));
 vec3 n4=noiseAt(w,14.2,vec2(.37,.42));
 vec3 n5=noiseAt(w,5.2,vec2(-.32,.17));
 vec3 n6=noiseAt(w,1200.,vec2(2.1,-2.5));
 vec2 norm=n1.rg*.049+n2.rg*.065+n3.rg*.053+n4.rg*.041+n5.rg*.034+n6.rg*.021;
 norm+=vec2(.004,.013)*n2.b*n3.b;
 vec2 q=local(p);
 float a=abs(q.x);
 float z=q.y;
 float L=shipLength,B=beam;
 float scale=clamp(B/29.,.36,1.3);
 float v=knotsMs;
 float flow=smoothstep(.05,3.1,v);
 float bow=z+.48*L;
 float stern=z-.49*L;
 float side=a-beamWidth(2.*z/L);
 float aft=max(0.,stern);
 float t=seconds;
 // The ship-fixed wash is transported aft through the map's moving water.
 vec2 washUV=vec2(q.x,(z-t*v*.81)*.76);
 vec3 foam1=noiseAt(washUV,75.*scale,vec2(-.15,.19));
 vec3 foam2=noiseAt(washUV,24.*scale,vec2(.39,-.32));
 vec3 foam3=noiseAt(washUV,9.*scale,vec2(.34,-.18));
 float wobble=foam1.b*1.35+foam2.b*.68+n3.b*.52+foam3.r*.49;
 float ribbon=side/scale+wobble;
 float afterBow=smoothstep(-4.*scale,4.*scale,bow);
 float shoulder=afterBow*(1.-smoothstep(.75*B,2.48*B,bow));
 float sides=afterBow*(1.-smoothstep(-.11*L,.016*L,stern));
 float bowWash=shoulder*(.87*bell((ribbon-1.5)/3.8)+.56*bell((ribbon-4.8)/3.1));
 float spray=afterBow*(1.-smoothstep(0.,2.51*B,bow))*bell((ribbon-.057*bow-1.)/3.8);
 float slip=sides*(.64*bell((ribbon-1.7)/3.2)+.22*bell((ribbon-9.)/5.66));
 float ud=max(0.,bow-.07*L);
 float washLength=clamp(v*98.,88.,1200.);
 float fade=exp(-aft/washLength*1.47);
 float sternTaper=smoothstep(-B*.51,B*.08,stern);
 float trailSpan=(B*.43+aft*.068);
 float inTrail=(a+wobble*(1.37+aft*.005))/trailSpan;
 float eddy=bell(inTrail*.85)*sternTaper*fade;
 float prop=bell(q.x/(B*.224+aft*.041))*exp(-aft/(B*2.42))*sternTaper;
 float churn=eddy*(.47+.19*cos(inTrail*6.2+.58*foam1.r))+.73*prop;
 float trace=a-.455*B-.124*aft+wobble*1.62;
 float secondary=bell(trace/(2.33*scale+aft*.018))*sternTaper*fade;
 float bowWave=a-.39*B-.214*ud+wobble*1.1;
 float wakeLine=bell(bowWave/(1.64*scale+ud*.012))*smoothstep(0.,B,ud)*exp(-ud/(B*7.1));
 float fanCoord=a-.341*ud;
 float fan=bell((fanCoord+.37*B)/(5.*scale+ud*.079))*smoothstep(.18*B,B*2.,ud)*exp(-ud/(B*10.));
 float recur=cos(.78*sqrt(fanCoord*fanCoord+ud*ud)*6.1/max(4.,v)+.61*n2.b+1.11*n1.b+foam1.g);
 norm+=(.044*recur*fan+.067*wakeLine+.057*secondary)*vec2(sign(q.x),-.42);
 norm*=1.-flow*clamp(.21*eddy+.31*prop,0.,.59);
 vec3 N=normalize(vec3(norm.x,1.,norm.y));
 vec3 R=reflect(-V,N);
 float mu=clamp(dot(N,V),0.,1.);
 float fresnel=.022+.913*pow(1.-mu,4.7);
 float cloud=clamp(.53+noiseAt(w,3000.,vec2(.2,.11)).r*.16+n6.b*.08,0.,1.);
 float paleAir=pow(1.-clamp(R.y,0.,1.),3.);
 vec3 sky=mix(vec3(.261,.423,.625),vec3(.64,.75,.817),paleAir);
 sky=mix(sky,vec3(.51,.625,.75),.3*cloud);
 float shade=getShadowMask();
 float lit=clamp(dot(N,sun),0.,1.);
 float scatter=clamp((.65+oceanPoint.y*.33+.08*n2.b+.24*n3.b)*lit,0.,1.55);
 vec3 water=vec3(.006,.029,.052)+vec3(.008,.031,.037)*scatter + vec3(.004,.011,.018)*cloud;
 water*=.95+.05*noiseAt(w,7460.,vec2(.2,.37)).b;
 float viewAcross=abs(local(V.xz).x);
 float occlusion=sides*(1.-smoothstep(-2.,4.+B*viewAcross,side+wobble*2.));
 sky*=1.-.84*occlusion;
 vec3 col=mix(water,sky,fresnel);
 float sunFacing=max(0.,dot(R,sun));
 float sparkle=pow(sunFacing,340.)*1.21+pow(sunFacing,51.)*.17;
 col+=vec3(1.03,.879,.72)*sparkle*shade;
 col*=.54+.46*shade;
 float lift=flow*(.74*eddy+.62*spray+.56*slip+.197*fan+.46*wakeLine+.54*secondary);
 col=mix(col,vec3(.096,.269,.317),clamp(lift*(.79+.19*wobble),0.,1.));
 float foamy=.88*bowWash+.61*spray+.83*slip+churn+.47*secondary+.408*wakeLine+.105*fan*(1.+recur);
 float mottled=.20*foam2.b+.144*foam3.b+.12*n4.b+.113*n3.g+.13*foam1.r;
 float foam=smoothstep(.09,.91,foamy*(1.14+mottled)-.024)*flow;
 float fleck=smoothstep(2.15,3.65,n1.b*.46+n2.b*.53+n3.b*.53+n4.b*.41);
 foam=max(foam,fleck*.36);
 vec3 milk=vec3(.793,.87,.872)*(.799+lit*.198+.063*n4.b+.029*n3.g)*(.62+.38*shade);
 col=mix(col,milk,clamp(foam,0.,1.));
 float haze=smoothstep(1100.,29000.,length(p));
 col=mix(col,vec3(.43,.552,.69),haze*.56*(1.-smoothstep(2000.,290000.,cameraPosition.y)));
 col+=vec3(.001,.003,.008)*smoothstep(2000.,385000.,cameraPosition.y);
 vec3 belt=noiseAt(w,174000.,vec2(0.,1.25));
 vec3 drift=noiseAt(w,64100.,vec2(0.,1.3));
 col*=1.+(.051*belt.b+.04*drift.b)*smoothstep(5.,93.,groundPixel);
 gl_FragColor=vec4(col,1.);
 #include <colorspace_fragment>
}`

export function makeOcean(spectrum: T.Texture, sun: T.Vector3) {
  spectrum.wrapS = spectrum.wrapT = T.RepeatWrapping
  spectrum.anisotropy = 4
  const uniforms = {
    ...T.UniformsUtils.clone(T.UniformsLib.lights),
    spectrum: { value: spectrum },
    sun: { value: sun },
    origin: { value: new T.Vector2() },
    seconds: { value: 0 },
    vesselHeading: { value: 0 },
    shipLength: { value: 294 },
    beam: { value: 32 },
    knotsMs: { value: 0 },
    slopes: { value: new T.Vector2() },
    groundPixel: { value: 0.2 },
  }
  const material = new T.ShaderMaterial({
    uniforms,
    lights: true,
    vertexShader: vert,
    fragmentShader: frag,
    side: T.DoubleSide,
  })
  const mesh = new T.Mesh(new T.PlaneGeometry(2.24, 2.24, 216, 138), material)
  mesh.frustumCulled = false
  mesh.receiveShadow = true
  mesh.name = 'Asterian Strait'
  mesh.renderOrder = -8
  function update(f: Frame, slopeX: number, slopeY: number, gsd: number) {
    const u = uniforms
    u.seconds.value = f.time - initialTime
    u.vesselHeading.value = f.course
    u.shipLength.value = f.size.length
    u.beam.value = f.size.beam
    u.knotsMs.value = f.speed
    u.slopes.value.set(slopeX, slopeY)
    u.groundPixel.value = gsd
    u.origin.value.set((f.point[0] - 1138) * metres, (f.point[1] - 884) * metres)
  }
  return { mesh, update }
}
