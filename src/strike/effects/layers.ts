/** The six instanced draw calls used by effects.ts, and their shaders. */
import * as T from 'three'

/** Light shared by every layer; effects.ts refreshes it from the sky preset. */
export const light = () => ({
  sunDir: { value: new T.Vector3(0, 1, 0) },
  sunCol: { value: new T.Color() },
  skyCol: { value: new T.Color() },
  bounce: { value: new T.Color() },
  /** xyz position, w strength of the two blast lights */
  lamps: { value: [new T.Vector4(), new T.Vector4()] },
})
export type Light = ReturnType<typeof light>
const fog = () => ({
  fogColor: { value: new T.Color() },
  fogDensity: { value: 0 },
  fogNear: { value: 1 },
  fogFar: { value: 2 },
})
const FOG = `uniform vec3 fogColor;uniform float fogDensity;float haze(float d){return 1.-exp(-fogDensity*fogDensity*d*d);}`
// Tone mapping chunks act on gl_FragColor, so colour is finished first and alpha premultiplied last.
const FINISH = `
#include <tonemapping_fragment>
#include <colorspace_fragment>
`
const premultiplied = {
  transparent: true,
  depthWrite: false,
  blending: T.CustomBlending,
  blendSrc: T.OneFactor,
  blendDst: T.OneMinusSrcAlphaFactor,
} as const

function quads(capacity: number, stride: number, names: string[]) {
  const g = new T.InstancedBufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  const data = new Float32Array(capacity * stride)
  const buffer = new T.InstancedInterleavedBuffer(data, stride)
  buffer.setUsage(T.DynamicDrawUsage)
  names.forEach((n, i) => g.setAttribute(n, new T.InterleavedBufferAttribute(buffer, 4, i * 4)))
  g.instanceCount = 0
  return { g, data, buffer }
}
const mesh = (g: T.BufferGeometry, m: T.Material, order: number) => {
  const o = new T.Mesh(g, m)
  o.frustumCulled = false
  o.renderOrder = order
  return o
}

/** a: xyz size | b: angle frame erosion opacity(<0 = glow) | c: albedo heat | d: shade floor stretch variant | e: direction, softness */
export const PUFF = 20
export function puffLayer(capacity: number, book: T.Texture[], noise: T.Texture, l: Light) {
  const { g, data, buffer } = quads(capacity, PUFF, ['a', 'b', 'c', 'd', 'e'])
  const m = new T.ShaderMaterial({
    ...premultiplied,
    fog: true,
    uniforms: { ...l, ...fog(), A: { value: book[0] }, B: { value: book[1] }, noise: { value: noise } },
    vertexShader: `attribute vec4 a,b,c,d,e;uniform vec3 sunDir;uniform vec4 lamps[2];varying float near;
varying vec2 q;varying vec4 vb,vc;varying vec3 sl,ul;varying vec4 vd;varying float dist,high,soft;
void main(){q=position.xy;vb=b;vc=c;vd=d;soft=e.w;vec4 mv=viewMatrix*vec4(a.xyz,1.);float s=sin(b.x),k=cos(b.x);vec2 r=vec2(k,s),u=vec2(-s,k);float len=1.;
if(d.z>1.){vec3 w=mat3(viewMatrix)*e.xyz;float n=length(w.xy);u=n>.001?w.xy/n:vec2(0.,1.);r=vec2(u.y,-u.x);len=mix(1.,d.z,n);}
near=0.;for(int i=0;i<2;i++){vec3 g=lamps[i].xyz-a.xyz;near+=lamps[i].w/(dot(g,g)+60.+a.w*a.w*4.);}near=min(near,3.);
mv.xy+=(r*q.x+u*q.y*len)*a.w;dist=length(mv.xyz);
vec3 S=mat3(viewMatrix)*sunDir,U=mat3(viewMatrix)*vec3(0.,1.,0.);sl=vec3(dot(S.xy,r),dot(S.xy,u),S.z);ul=vec3(dot(U.xy,r),dot(U.xy,u),U.z);
high=a.y+(vec4(mv.xy-(viewMatrix*vec4(a.xyz,1.)).xy,0.,0.)*viewMatrix).y-d.y;
gl_Position=projectionMatrix*mv;}`,
    fragmentShader: `precision highp sampler3D;${FOG}uniform sampler2D A,B;uniform sampler3D noise;uniform vec3 sunCol,skyCol,bounce;
varying vec2 q;varying vec4 vb,vc;varying vec3 sl,ul;varying vec4 vd;varying float dist,high,soft,near;
vec2 at(float f,vec2 w){return (vec2(mod(f,8.),floor(f/8.))+clamp(w*.5+.5,.006,.994))/8.;}
float six(vec3 l,vec3 p,vec3 n){vec3 a=max(l,0.),b=max(-l,0.);return dot(a*a,p)+dot(b*b,n);}
vec3 fire(float t){t=clamp(t,0.,1.3);return vec3(1.,.30,.035)*pow(t,1.7)*4.2+vec3(1.,.52,.14)*pow(max(t-.45,0.),2.)*17.+vec3(.8,.8,.8)*pow(max(t-.86,0.),2.)*50.;}
void main(){
 float fade=smoothstep(0.,max(soft,.01),high);
 float h=haze(dist);
 if(vb.w<0.){float r=length(q);if(r>1.)discard;float g=pow(1.-r,3.)*.35+exp(-r*r*30.);vec3 c=vc.rgb*g*-vb.w*(1.-h);
  gl_FragColor=vec4(c,1.);${FINISH}gl_FragColor=vec4(max(gl_FragColor.rgb-.002,0.)*smoothstep(1.,.75,r),0.);return;}
 float f=clamp(vb.y,0.,14.99),i=floor(f),m=f-i;float o=vd.w*16.;
 // Turbulence drags the silhouette about, so no two puffs read as the same round ball. One fetch, for weak GPUs.
 if(dot(q,q)>1.)discard;
 vec4 n=texture(noise,vec3(q*.85+vd.w*.37,vb.x*.11+vd.w*.21));
 vec2 w=q*1.1+(n.gb-.45)*.44;vec2 u0=at(o+i,w),u1=at(o+i+1.,w);
 vec4 a=mix(texture2D(A,u0),texture2D(A,u1),m);
 if(a.a<.01)discard;
 vec4 b=mix(texture2D(B,u0),texture2D(B,u1),m);
 float e=(1.-vb.z)*.85;float al=smoothstep(e,e+1.,a.a*(1.+(n.a-.45)*.45))*vb.w*fade*smoothstep(1.,.55,length(q));
 if(al<.004)discard;
 vec3 c=vc.rgb*(sunCol*six(sl,a.rgb,b.rgb)*vd.x+skyCol*(.35+.65*six(ul,a.rgb,b.rgb))*(.55+.45*vd.x)+bounce*six(-ul,a.rgb,b.rgb)+vec3(1.,.5,.2)*near*(.3+.7*a.b))*(.68+.64*n.g);
 float t=vc.a>0.?vc.a*(.52+.85*b.a)-.20:0.;
 vec3 f1=fire(t);c=mix(c,fogColor,h)+f1*(1.-h);
 float add=clamp(t*1.3-.35,0.,.75);
 gl_FragColor=vec4(c,1.);${FINISH}
 gl_FragColor=vec4(gl_FragColor.rgb*al,al*(1.-add));
}`,
  })
  return { mesh: mesh(g, m, 6), g, data, buffer }
}

/** Sparks and tracers, moved entirely on the GPU. a: origin birth | b: velocity life | c: colour power | d: width drag gravity tail */
export const STREAK = 16
export function streakLayer(capacity: number) {
  const { g, data, buffer } = quads(capacity, STREAK, ['a', 'b', 'c', 'd'])
  const m = new T.ShaderMaterial({
    ...premultiplied,
    fog: true,
    uniforms: { ...fog(), now: { value: 0 }, pixel: { value: 0.001 } },
    vertexShader: `attribute vec4 a,b,c,d;uniform float now,pixel;varying vec2 q;varying vec4 col;varying float dist;
vec3 where(float t){float k=d.y;vec3 p=k>.001?b.xyz*(1.-exp(-k*t))/k:b.xyz*t;p.y-=.5*d.z*t*t/(1.+k*t*.5);return a.xyz+p;}
void main(){float t=now-a.w;q=position.xy;col=vec4(0.);dist=1.;gl_Position=vec4(2.,2.,2.,1.);if(t<0.||t>b.w)return;
vec4 h=viewMatrix*vec4(where(t),1.),l=viewMatrix*vec4(where(max(0.,t-d.w)),1.);if(h.z>-.3&&l.z>-.3)return;
if(l.z>-.3)l=mix(h,l,(h.z+.3)/(h.z-l.z));if(h.z>-.3)h=mix(l,h,(l.z+.3)/(l.z-h.z));
vec2 x=h.xy/-h.z-l.xy/-l.z;x=length(x)>1e-6?normalize(x):vec2(0.,1.);vec4 p=q.y>0.?h:l;dist=-p.z;
float w=max(d.x,pixel*dist);p.xy+=vec2(x.y,-x.x)*q.x*w+x*q.y*w;gl_Position=projectionMatrix*p;
float age=t/b.w;col=vec4(c.rgb,c.a*(d.y>.001?1.-age*age:1.)*min(1.,pow(d.x/w,1.3)*2.));}`,
    fragmentShader: `${FOG}varying vec2 q;varying vec4 col;varying float dist;void main(){
float s=exp(-q.x*q.x*5.)*(q.y*.5+.5);vec3 c=(col.rgb+exp(-q.x*q.x*22.)*.12)*col.a*s*(1.-haze(dist));gl_FragColor=vec4(c,1.);${FINISH}gl_FragColor.a=0.;}`,
  })
  return { mesh: mesh(g, m, 7), g, data, buffer, u: m.uniforms }
}

/** Flat marks. a: centre size | b: slope x z, angle, birth | c: life kind seed strength. kind 0 scorch, 1 stain, 2 foam */
export const MARK = 12
export function markLayer(capacity: number, noise: T.Texture, l: Light) {
  const { g, data, buffer } = quads(capacity, MARK, ['a', 'b', 'c'])
  const m = new T.ShaderMaterial({
    ...premultiplied,
    side: T.DoubleSide,
    fog: true,
    uniforms: { ...l, ...fog(), noise: { value: noise }, now: { value: 0 } },
    vertexShader: `attribute vec4 a,b,c;uniform float now;varying vec2 q;varying vec4 vc;varying float dist,t;
void main(){q=position.xy;vc=c;t=now-b.w;float s=a.w;if(c.y>1.5)s*=.35+.65*(1.-exp(-t*.9));if(c.y>.5&&c.y<1.5)s*=.45+.55*(1.-exp(-t*3.));
vec2 k=vec2(cos(b.z),sin(b.z));vec2 o=vec2(k.x*q.x-k.y*q.y,k.y*q.x+k.x*q.y)*s;vec3 p=a.xyz+vec3(o.x,o.x*b.x+o.y*b.y,o.y);
vec4 mv=viewMatrix*vec4(p,1.);dist=length(mv.xyz);
/* Pulled toward the eye so a flat mark survives small bumps and waves. */
mv.xyz*=1.-min(.35,(.02+a.w*(c.y>1.5?.22:.06))/max(dist,.1));gl_Position=projectionMatrix*mv;if(t<0.||t>c.x)gl_Position=vec4(2.,2.,2.,1.);}`,
    fragmentShader: `precision highp sampler3D;${FOG}uniform sampler3D noise;uniform vec3 sunDir,sunCol,skyCol;varying vec2 q;varying vec4 vc;varying float dist,t;
void main(){float r=length(q);if(r>1.)discard;vec4 n=texture(noise,vec3(q*.42+vc.z,vc.z*3.1)),f=texture(noise,vec3(q*1.7+vc.z*2.,vc.z));
float al,end=smoothstep(vc.x,vc.x*.65,t);vec3 k;
if(vc.y<.5){vec2 z=q/max(r,.001);float ray=texture(noise,vec3(z*.55+vc.z,.3+r*.05)).r;float edge=.42+.55*ray;al=smoothstep(edge+.3,edge-.5,r+(f.r-.45)*.5)*.86;k=mix(vec3(.022,.019,.016),vec3(.12,.10,.08),smoothstep(.1,.7,r+(f.b-.3)*.5));}
else if(vc.y<1.5){float d=r+(n.r-.45)*.9+(f.g-.4)*.45;al=smoothstep(.62,.52,d)*.86;k=vec3(.085,.004,.004)*(.6+.6*smoothstep(.2,.55,d));}
else{
// A ragged front with streaks trailing inward, breaking into lace as it spreads.
vec2 z=q/max(r,.001);float ray=texture(noise,vec3(z*.42+vc.z,.2+r*.12)).g,web=texture(noise,vec3(q*4.3+vc.z*3.,vc.z+t*.03)).g,fine=texture(noise,vec3(q*9.+vc.z,vc.z-t*.02)).g;
float reach=.80+.16*(ray-.42)+.20*(n.g-.4)+.22*(f.g-.4),front=smoothstep(reach,reach-.16,r)*smoothstep(reach-.55,reach-.10,r)*smoothstep(.22,.55,ray*.55+n.r*.5);
float lace=smoothstep(.46,.86,web*.62+fine*.38+front*.34+f.g*.22-t*.022);al=lace*smoothstep(reach+.02,reach-.10,r)*(.30+.62*front+.35*smoothstep(.35,.0,r))*.9;k=vec3(.52,.58,.59)*(.7+.6*fine);end*=smoothstep(vc.x,0.,t);}
al*=end*vc.w;if(al<.004)discard;vec3 c=k*(sunCol*max(sunDir.y,0.)+skyCol);c=mix(c,fogColor,haze(dist));gl_FragColor=vec4(c,1.);${FINISH}gl_FragColor=vec4(gl_FragColor.rgb*al,al);}`,
  })
  return { mesh: mesh(g, m, 1), g, data, buffer, u: m.uniforms }
}

/** Long smoke trails. Point: xyz birth | arc length, kind (-1 = gap), seed, strength. Each quad reads four neighbouring points. */
export const POINT = 8
export function ribbonLayer(points: number, noise: T.Texture, l: Light) {
  const g = new T.InstancedBufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3))
  g.setIndex([0, 1, 2, 0, 2, 3])
  const data = new Float32Array(points * POINT)
  for (let i = 0; i < points; i++) data[i * POINT + 5] = -1
  const buffer = new T.InstancedInterleavedBuffer(data, POINT)
  buffer.setUsage(T.DynamicDrawUsage)
  ;['p0', 'p1', 'p2', 'p3'].forEach((n, i) =>
    g.setAttribute(n, new T.InterleavedBufferAttribute(buffer, 4, i * POINT)),
  )
  ;['m1', 'm2'].forEach((n, i) =>
    g.setAttribute(n, new T.InterleavedBufferAttribute(buffer, 4, (i + 1) * POINT + 4)),
  )
  g.instanceCount = points - 3
  const m = new T.ShaderMaterial({
    ...premultiplied,
    side: T.DoubleSide,
    fog: true,
    uniforms: { ...l, ...fog(), noise: { value: noise }, now: { value: 0 }, wind: { value: new T.Vector3() } },
    vertexShader: `precision highp sampler3D;attribute vec4 p0,p1,p2,p3,m1,m2;uniform float now;uniform vec3 wind,sunDir;uniform sampler3D noise;
varying vec2 q;varying float age,arc,kind,seed,power,dist,wide;varying vec3 side,face;
vec3 go(vec4 p,float s){float t=max(now-p.w,0.);vec3 n=textureLod(noise,p.xyz*.0021+s,0.).rgb-vec3(.45,.4,.4);return p.xyz+wind*t*.6+n*min(t,14.)*vec3(2.2,1.6,2.2);}
void main(){gl_Position=vec4(2.,2.,2.,1.);if(m1.y<0.||m2.y<0.||m1.z!=m2.z)return;
vec3 a=go(p1,m1.z),b=go(p2,m1.z);bool E=position.x>.5;vec4 P=E?p2:p1;vec3 w=E?b:a;age=now-P.w;arc=E?m2.x:m1.x;kind=m1.y;seed=m1.z;power=E?m2.w:m1.w;
vec3 z=go(p0,m1.z),y=go(p3,m1.z);if(distance(p0.xyz,p1.xyz)>900.||p0.w>p1.w)z=a;if(distance(p3.xyz,p2.xyz)>900.||p3.w<p2.w)y=b;
vec3 d=E?y-a:b-z;d=length(d)>.001?normalize(d):vec3(0.,1.,0.);
vec3 e=cameraPosition-w;dist=length(e);e/=max(dist,.01);side=cross(d,e);side=length(side)>.001?normalize(side):vec3(1.,0.,0.);face=e;
float g=1.-exp(-age*.55);wide=kind<.5?.45+2.9*g+age*.12:kind<1.5?.9+5.4*g+age*.22:.7+4.*g+age*.2;
q=vec2(arc,position.y);gl_Position=projectionMatrix*viewMatrix*vec4(w+side*position.y*wide,1.);}`,
    fragmentShader: `precision highp sampler3D;${FOG}uniform sampler3D noise;uniform vec3 sunDir,sunCol,skyCol,bounce;
varying vec2 q;varying float age,arc,kind,seed,power,dist,wide;varying vec3 side,face;
void main(){float y=q.y,s=1./(5.+kind*3.);vec3 u=vec3(arc*s*.17,y*.22+seed,seed*7.+age*.012);vec4 n=texture(noise,u),f=texture(noise,u*2.7+n.r*.2);
float b=n.g*.55+f.g*.3+f.b*.25;float grow=smoothstep(0.,6.,age);float e=1.-abs(y)-(.62-b)*(.42+1.2*grow);float life=kind<.5?13.:kind<1.5?19.:9.;
float al=smoothstep(0.,.95,e)*smoothstep(life,life*.15,age)*smoothstep(0.,.04,age)*power;al*=kind<1.5?.78-.35*grow:.85;
al*=smoothstep(1.,8.,dist);if(al<.004)discard;
vec3 N=normalize(side*y+face*sqrt(max(0.,1.-y*y))+(vec3(n.b,f.g,f.b)-.4)*1.1);float li=smoothstep(-.7,1.,dot(N,sunDir));
vec3 k=kind<1.5?vec3(.47,.475,.48):vec3(.075,.07,.067);vec3 c=k*(sunCol*(.25+.75*li)*(.55+.7*b)+skyCol*(.55+.45*N.y)+bounce*.3);
c=mix(c,fogColor,haze(dist));gl_FragColor=vec4(c,1.);${FINISH}gl_FragColor=vec4(gl_FragColor.rgb*al,al);}`,
  })
  return { mesh: mesh(g, m, 5), data, buffer, u: m.uniforms }
}

/** Rain in a box that wraps around the eye. */
export function rainLayer(capacity: number, rnd: () => number, l: Light) {
  const { g, data } = quads(capacity, 4, ['a'])
  for (let i = 0; i < data.length; i++) data[i] = rnd()
  const m = new T.ShaderMaterial({
    ...premultiplied,
    uniforms: {
      ...l,
      shift: { value: new T.Vector3() },
      streak: { value: new T.Vector3() },
      pixel: { value: 0.001 },
      amount: { value: 0 },
    },
    vertexShader: `attribute vec4 a;uniform vec3 shift,streak;uniform float pixel;varying vec2 q;varying float k;
void main(){q=position.xy;float B=a.w<.55?26.:70.;vec3 p=(fract(a.xyz+shift/B)-.5)*B;vec4 h=vec4(mat3(viewMatrix)*(p+streak*.5),1.),t=vec4(mat3(viewMatrix)*(p-streak*.5),1.);
gl_Position=vec4(2.,2.,2.,1.);k=0.;if(h.z>-.8||t.z>-.8)return;vec2 x=h.xy/-h.z-t.xy/-t.z;x=length(x)>1e-6?normalize(x):vec2(0.,1.);vec4 v=q.y>0.?h:t;
float d=-v.z,w=max(.006,pixel*.8*d);v.xy+=vec2(x.y,-x.x)*q.x*w;gl_Position=projectionMatrix*v;k=smoothstep(.8,3.,d)*smoothstep(B*.5,B*.28,length(p))*min(1.,.012/w+.25);}`,
    fragmentShader: `uniform vec3 sunCol,skyCol;uniform float amount;varying vec2 q;varying float k;void main(){float al=k*(1.-q.x*q.x)*(1.-q.y*q.y)*.46*amount;
gl_FragColor=vec4(skyCol*1.5+sunCol*.35,1.);${FINISH}gl_FragColor=vec4(gl_FragColor.rgb*al,al*.6);}`,
  })
  return { mesh: mesh(g, m, 9), g, u: m.uniforms }
}
