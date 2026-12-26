/**
 * Final image: glow, lens, film response and the three drone sensors.
 *
 * The scene may be drawn smaller than the canvas. It is turned into finished colour at its own size, then
 * enlarged along its edges and sharpened at the size of the canvas (after AMD's FSR 1, MIT licence).
 */
import * as T from 'three'
export type Sensor = 'colour' | 'infrared' | 'night'
export type Quality = 'low' | 'medium' | 'high'
const quad = `varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}`
export function makePost(renderer: T.WebGLRenderer) {
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const mesh = new T.Mesh(new T.PlaneGeometry(2, 2))
  mesh.frustumCulled = false
  const scene = new T.Scene()
  scene.add(mesh)
  const pass = (fragmentShader: string, uniforms: Record<string, T.IUniform>) =>
    new T.ShaderMaterial({
      vertexShader: quad,
      fragmentShader,
      uniforms,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    })
  const half = { type: T.HalfFloatType, depthBuffer: false } as const
  /** Finished colour; the grain added last hides its steps. */
  const plain = { type: T.UnsignedByteType, depthBuffer: false } as const
  let main: T.WebGLRenderTarget | null = null
  let toned: T.WebGLRenderTarget | null = null
  /** Between sharpening and enlarging: only when the canvas is larger than the scene, and never on Low. */
  let crisp: T.WebGLRenderTarget | null = null
  let glow: T.WebGLRenderTarget[] = []
  let quality: Quality = 'medium'
  const down = pass(
    `uniform sampler2D map;uniform vec2 px;uniform float cut;varying vec2 vUv;
void main(){vec3 c=vec3(0.);c+=texture2D(map,vUv+px*vec2(-1,-1)).rgb;c+=texture2D(map,vUv+px*vec2(1,-1)).rgb;c+=texture2D(map,vUv+px*vec2(-1,1)).rgb;c+=texture2D(map,vUv+px*vec2(1,1)).rgb;
c=min(c*.25,vec3(24.));float l=max(c.r,max(c.g,c.b));c*=max(0.,l-cut)/max(l,.001);gl_FragColor=vec4(c,1.);}`,
    { map: { value: null }, px: { value: new T.Vector2() }, cut: { value: 1 } },
  )
  const up = pass(
    `uniform sampler2D map;uniform vec2 px;varying vec2 vUv;
void main(){vec3 c=texture2D(map,vUv).rgb*4.;
c+=2.*(texture2D(map,vUv+px*vec2(1,0)).rgb+texture2D(map,vUv-px*vec2(1,0)).rgb+texture2D(map,vUv+px*vec2(0,1)).rgb+texture2D(map,vUv-px*vec2(0,1)).rgb);
c+=texture2D(map,vUv+px).rgb+texture2D(map,vUv-px).rgb+texture2D(map,vUv+px*vec2(1,-1)).rgb+texture2D(map,vUv+px*vec2(-1,1)).rgb;gl_FragColor=vec4(c/16.,1.);}`,
    { map: { value: null }, px: { value: new T.Vector2() } },
  )
  up.blending = T.AdditiveBlending
  up.transparent = true
  /** Soft shade where surfaces meet, from the depth picture alone: once at the scale of rooms, once of streets. */
  const shade = pass(
    `uniform highp sampler2D depth;uniform mat4 back;uniform vec2 size;uniform float focal,near,far;varying vec2 vUv;
float z(vec2 u){return near*far/(far-texture2D(depth,u).r*(far-near));}
vec3 at(vec2 u){float d=z(u);vec4 p=back*vec4(u*2.-1.,1.,1.);return p.xyz/-p.z*d;}
float ign(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
void main(){
 float raw=texture2D(depth,vUv).r;vec3 p=at(vUv);float d=-p.z;
 if(raw>=.99999||d>4200.){gl_FragColor=vec4(1.);return;}
 vec2 px=1./size;
 // The nearer neighbour on each side, so edges keep the surface they belong to.
 vec3 l=p-at(vUv-vec2(px.x,0.)),r=at(vUv+vec2(px.x,0.))-p,b=p-at(vUv-vec2(0.,px.y)),t=at(vUv+vec2(0.,px.y))-p;
 vec3 n=normalize(cross(abs(l.z)<abs(r.z)?l:r,abs(b.z)<abs(t.z)?b:t));
 float turn=ign(gl_FragCoord.xy)*6.2831853,sum=0.;
 for(int k=0;k<2;k++){
  float world=k==0?2.6:11.,reach=min(world*focal/d,size.y*.09);
  if(reach<1.5)continue;
  float hit=0.;
  for(int i=0;i<TAPS;i++){
   float f=(float(i)+.5)/float(TAPS),a=turn+float(i)*2.3999632;
   vec2 u=vUv+vec2(cos(a),sin(a))*max(1.2,sqrt(f)*reach)*px;
   vec3 v=at(u)-p;float q=dot(v,v),c=dot(v,n)/sqrt(q+1e-4)-.06-.0009*d/world;
   hit+=max(c,0.)*clamp(1.6-1.6*q/(world*world),0.,1.);
  }
  sum+=hit/float(TAPS)*(k==0?1.:1.5)*smoothstep(1.5,4.,reach);
 }
 gl_FragColor=vec4(max(1.-sum,.28),clamp(d/4200.,0.,1.),0.,1.);
}`,
    {
      depth: { value: null },
      back: { value: new T.Matrix4() },
      size: { value: new T.Vector2() },
      focal: { value: 1 },
      near: { value: 1 },
      far: { value: 1 },
    },
  )
  /** Smooths the grain of the shade without carrying it across edges. */
  const soften = pass(
    `uniform sampler2D map;uniform vec2 px;varying vec2 vUv;
void main(){vec2 m=texture2D(map,vUv).rg;float s=m.r,w=1.;
for(int j=0;j<4;j++)for(int i=0;i<4;i++){vec2 q=texture2D(map,vUv+(vec2(i,j)-1.5)*px).rg;float k=max(0.,1.-abs(q.g-m.g)*(90./(m.g+.02)));s+=q.r*k;w+=k;}
gl_FragColor=vec4(s/w,m.g,0.,1.);}`,
    { map: { value: null }, px: { value: new T.Vector2() } },
  )
  let shadeRough: T.WebGLRenderTarget | null = null
  let shadeSoft: T.WebGLRenderTarget | null = null
  const tone = pass(
    `uniform sampler2D map,bloom,shadeMap;uniform float shadeOn;uniform float exposure,glow,sensor,seconds,damage,g,drops,aspect,metro;varying vec2 vUv;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec3 film(vec3 x){x*=exposure*1.55;mat3 a=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777),b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
x=a*x;x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081);return clamp(b*x,0.,1.);}
vec3 enc(vec3 c){return mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));}
void main(){vec2 uv=vUv;vec2 c=uv-.5;float r2=dot(c,c);
if(drops>.01){vec2 q=uv*vec2(aspect,1.)*14.;q.y+=seconds*.35;vec2 i=floor(q),f=fract(q)-.5;float h=hash(i);vec2 o=(vec2(hash(i+3.),hash(i+7.))-.5)*.6;float d=length(f-o);float m=smoothstep(.16*h+.02,.0,d)*step(.62,h)*drops;uv-=(f-o)*m*.05;}
vec4 seen=texture2D(map,uv);vec3 x=seen.rgb;
// Shade only what is dim or in the open light: lamps and lit windows keep their full strength.
if(shadeOn>.5){float s=texture2D(shadeMap,uv).r,b=dot(x,vec3(.2126,.7152,.0722))*exposure;s=mix(s,1.,.55*smoothstep(1.,3.,b));x*=mix(vec3(s),vec3(1.),vec3(.03,.0,.0)*(1.-s));}
x+=texture2D(bloom,uv).rgb*glow;
vec3 o;
if(sensor<.5){
 o=film(x);
 float l=dot(o,vec3(.2126,.7152,.0722));
 o=mix(vec3(l),o,mix(1.07,.96,metro));
 o=mix(o,o*o*(3.-2.*o),.17);
 // Reserve amber for the sunlit tops. Cooler low values keep structure in the alleyways.
 if(metro>.5){
   o*=mix(vec3(.93,.99,1.05),vec3(1.02,1.,.975),smoothstep(.045,.55,l));
   o=o*.985+vec3(.0015,.0025,.0035)*(1.-l);
 }
}
else{float l=dot(x,vec3(.25,.6,.15))*exposure;
 if(sensor<1.5&&metro>.5){
  // Everything cold sits in a narrow band of greys; engines, bodies and fire stand clear of it.
  float cold=1.-exp(-l*1.1),heat=clamp(-seen.a,0.,1.2);
  l=.1+.52*pow(cold,.75)+.45*smoothstep(5.,22.,l);l=mix(l,.66+.3*heat+.1*(cold-.4),smoothstep(.0,.35,heat));l=min(l,1.);o=vec3(l*l*(1.55-.55*l))*vec3(.96,1.,.98);}
 else if(sensor<1.5){l=clamp((1.-exp(-l*.62))*1.42-.03,0.,1.);l=mix(l,l*l*(3.-2.*l),.5);o=vec3(l)*vec3(.96,1.,.98);}
 else{l=1.-exp(-l*7.);l=mix(l,smoothstep(.03,.82,l),.75*metro);o=vec3(.12,.95,.55)*l+vec3(.0,.03,.015);}}
o*=1.-r2*mix(.72,.42,metro);
o=mix(o,o*vec3(.35,.05,.04),clamp(damage*r2*2.7,0.,.8));
o*=1.-smoothstep(.02,.32,r2)*clamp((g-5.5)*.24,0.,.85);
gl_FragColor=vec4(enc(o),1.);}`,
    {
      map: { value: null },
      bloom: { value: null },
      shadeMap: { value: null },
      shadeOn: { value: 0 },
      exposure: { value: 1 },
      glow: { value: 0.12 },
      sensor: { value: 0 },
      metro: { value: 0 },
      seconds: { value: 0 },
      damage: { value: 0 },
      g: { value: 1 },
      drops: { value: 0 },
      aspect: { value: 1 },
    },
  )
  // Grain and scan lines belong to the screen, so they are added last, at the size of the canvas.
  const finish = `uniform float seconds,grain,lines;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec4 finish(vec3 c){c*=1.+lines*(sin(gl_FragCoord.y*1.6)-1.);return vec4(c+(hash(gl_FragCoord.xy+fract(seconds)*61.)-.5)*grain,1.);}`
  const finishing = () => ({
    map: { value: null },
    size: { value: new T.Vector2() },
    seconds: { value: 0 },
    grain: { value: 0 },
    lines: { value: 0 },
    sharp: { value: 0 },
  })
  // Twelve samples, stretched along the local edge and kept inside the range of the four nearest.
  const enlarge = pass(
    `uniform sampler2D map;uniform vec2 size;varying vec2 vUv;${finish}
float luma(vec3 c){return c.g+.5*(c.r+c.b);}
float bend(vec4 a,vec4 b,vec4 c,vec4 w,inout float len){vec4 v=c-a,s=min(abs(v)/max(max(abs(c-b),abs(b-a)),1e-5),1.);len+=dot(s*s,w);return dot(v,w);}
#define at(x,y) texture2D(map,(p+vec2(x,y))*px).rgb
void main(){vec2 px=1./size,p=vUv*size-.5,q=fract(p);p=floor(p)+.5;
vec3 f=at(0,0),g=at(1,0),j=at(0,1),k=at(1,1),lo=min(min(f,g),min(j,k)),hi=max(max(f,g),max(j,k));
// Sky, sea and other even places need no more than this.
if(luma(hi-lo)<.08){gl_FragColor=finish(mix(mix(f,g,q.x),mix(j,k,q.x),q.y));return;}
vec3 b=at(0,-1),c=at(1,-1),e=at(-1,0),h=at(2,0),i=at(-1,1),l=at(2,1),n=at(0,2),o=at(1,2);
vec4 mid=vec4(luma(f),luma(g),luma(j),luma(k)),w=vec4((1.-q.x)*(1.-q.y),q.x*(1.-q.y),(1.-q.x)*q.y,q.x*q.y);float len=0.;
vec2 dir=vec2(bend(vec4(luma(e),mid.x,luma(i),mid.z),mid,vec4(mid.y,luma(h),mid.w,luma(l)),w,len),bend(vec4(luma(b),luma(c),mid.xy),mid,vec4(mid.zw,luma(n),luma(o)),w,len));
float d=dot(dir,dir);dir=d<3e-5?vec2(1.,0.):dir*inversesqrt(d);
len*=.5;len*=len;vec2 s=vec2(1.+(1./max(abs(dir.x),abs(dir.y))-1.)*len,1.-.5*len);float lob=.5-.29*len;
vec2 X=vec2(dir.x,-dir.y)*s,Y=vec2(dir.y,dir.x)*s;
#define weigh(name,xs,ys) vec4 name;{vec4 x=xs-q.x,y=ys-q.y,u=x*X.x+y*Y.x,v=x*X.y+y*Y.y,r=min(u*u+v*v,1./lob),m=.4*r-1.,z=lob*r-1.;name=(1.5625*m*m-.5625)*z*z;}
weigh(near,vec4(0,1,0,1),vec4(0,0,1,1))
weigh(side,vec4(-1,2,-1,2),vec4(0,0,1,1))
weigh(ends,vec4(0,1,0,1),vec4(-1,-1,2,2))
vec3 t=f*near.x+g*near.y+j*near.z+k*near.w+e*side.x+h*side.y+i*side.z+l*side.w+b*ends.x+c*ends.y+n*ends.z+o*ends.w;
gl_FragColor=finish(clamp(t/dot(near+side+ends,vec4(1.)),lo,hi));}`,
    finishing(),
  )
  // Sharpens as far as the neighbours allow, so nothing rings or clips, and adds the lens's colour fringe.
  const sharpen = pass(
    `uniform sampler2D map;uniform vec2 size;uniform float sharp;varying vec2 vUv;${finish}
void main(){vec2 px=1./size;vec3 e=texture2D(map,vUv).rgb,b=texture2D(map,vUv-vec2(0.,px.y)).rgb,d=texture2D(map,vUv-vec2(px.x,0.)).rgb,f=texture2D(map,vUv+vec2(px.x,0.)).rgb,h=texture2D(map,vUv+vec2(0.,px.y)).rgb;
vec3 lo=min(min(b,d),min(f,h)),hi=max(max(b,d),max(f,h)),ring=b+d+f+h;
vec3 l=max(-min(lo,e)/(4.*hi+1e-4),(1.-max(hi,e))/(4.*lo-4.-1e-4));
float w=max(-.1875,min(max(l.r,max(l.g,l.b)),0.))*sharp;
const vec3 y=vec3(.5,1.,.5);float span=dot(max(hi,e)-min(lo,e),y);w*=1.-.5*clamp(abs(dot(ring*.25-e,y))/max(span,1e-4),0.,1.);
vec3 o=(e+w*ring)/(1.+4.*w);
vec2 c=vUv-.5;c*=dot(c,c)*.0035;o.r+=texture2D(map,vUv+c).r-e.r;o.b+=texture2D(map,vUv-c).b-e.b;
gl_FragColor=finish(o);}`,
    finishing(),
  )
  // Low: one pass of nine samples smooths steps along edges, sharpens the rest and enlarges.
  const swift = pass(
    `uniform sampler2D map;uniform vec2 size;uniform float sharp;varying vec2 vUv;${finish}
const vec3 y=vec3(.299,.587,.114);
void main(){vec2 px=1./size;vec3 m=texture2D(map,vUv).rgb,A=texture2D(map,vUv-px*.75).rgb,B=texture2D(map,vUv+px*vec2(.75,-.75)).rgb,C=texture2D(map,vUv+px*vec2(-.75,.75)).rgb,D=texture2D(map,vUv+px*.75).rgb;
float a=dot(A,y),b=dot(B,y),c=dot(C,y),d=dot(D,y),e=dot(m,y),lo=min(e,min(min(a,b),min(c,d))),hi=max(e,max(max(a,b),max(c,d)));
vec3 o=clamp(m+(m-(A+B+C+D)*.25)*sharp,min(m,min(min(A,B),min(C,D))),max(m,max(max(A,B),max(C,D))));
vec2 v=vec2(c+d-a-b,a+c-b-d);float edge=length(v)/(2.*(hi-lo)+.02);edge=smoothstep(.5,.9,edge)*smoothstep(.04,.12,hi-lo);
if(edge>0.){v=clamp(v/(min(abs(v.x),abs(v.y))+max((a+b+c+d)*.03,.008)),-6.,6.)*px;
 vec3 n=.5*(texture2D(map,vUv-v/6.).rgb+texture2D(map,vUv+v/6.).rgb),w=.5*n+.25*(texture2D(map,vUv-v*.5).rgb+texture2D(map,vUv+v*.5).rgb);
 float l=dot(w,y);o=mix(o,l<lo||l>hi?n:w,edge);}
gl_FragColor=finish(o);}`,
    finishing(),
  )
  function draw(material: T.ShaderMaterial, target: T.WebGLRenderTarget | null) {
    mesh.material = material
    renderer.setRenderTarget(target)
    renderer.render(scene, camera)
  }
  function clear() {
    main?.depthTexture?.dispose()
    for (const x of [main, toned, crisp, shadeRough, shadeSoft, ...glow]) x?.dispose()
    main = toned = crisp = shadeRough = shadeSoft = null
    glow = []
  }
  /** The scene is drawn at `width` by `height`; the canvas is `outWidth` by `outHeight`. */
  function resize(width: number, height: number, q: Quality, outWidth = width, outHeight = height) {
    quality = q
    clear()
    main = new T.WebGLRenderTarget(width, height, {
      type: T.HalfFloatType,
      samples: q === 'high' ? 4 : q === 'medium' ? 2 : 0,
    })
    if (q !== 'low') {
      main.depthTexture = new T.DepthTexture(width, height, T.UnsignedIntType)
      const w = Math.max(2, width >> 1),
        h = Math.max(2, height >> 1)
      shadeRough = new T.WebGLRenderTarget(w, h, plain)
      shadeSoft = new T.WebGLRenderTarget(w, h, plain)
      shade.uniforms.size.value.set(w, h)
      soften.uniforms.px.value.set(1 / w, 1 / h)
      const taps = q === 'high' ? 10 : 6
      if (shade.defines.TAPS !== taps) ((shade.defines.TAPS = taps), (shade.needsUpdate = true))
    }
    toned = new T.WebGLRenderTarget(width, height, plain)
    const same = width === outWidth && height === outHeight
    if (q !== 'low' && !same) crisp = new T.WebGLRenderTarget(width, height, plain)
    // The glow has the same steps at every resolution, so it always spreads equally far.
    for (let h = 450; h > 20; h >>= 1)
      glow.push(new T.WebGLRenderTarget(Math.max(2, Math.round((h * width) / height)), h, half))
    tone.uniforms.aspect.value = width / height
    for (const x of [sharpen, enlarge, swift]) x.uniforms.size.value.set(width, height)
    swift.uniforms.sharp.value = 1.6
    sharpen.uniforms.sharp.value = same ? 0.5 : 1
  }
  type Look = {
    metro?: boolean
    exposure: number
    sensor: Sensor
    seconds: number
    damage: number
    g: number
    noise: number
    drops: number
  }
  let overlay: ((eye: T.Camera) => void) | null = null
  function render(world: T.Scene, eye: T.Camera, look: Look) {
    if (!main || !toned) return
    const mapping = renderer.toneMapping
    renderer.toneMapping = T.NoToneMapping
    renderer.setRenderTarget(main)
    renderer.clear()
    renderer.render(world, eye)
    const auto = renderer.autoClear
    renderer.autoClear = false
    const shaded = look.metro && shadeRough && shadeSoft && look.sensor === 'colour'
    if (shaded && eye instanceof T.PerspectiveCamera) {
      const v = shade.uniforms
      v.depth.value = main.depthTexture
      v.back.value.copy(eye.projectionMatrixInverse)
      v.focal.value = (shadeRough!.height * eye.projectionMatrix.elements[5]) / 2
      v.near.value = eye.near
      v.far.value = eye.far
      draw(shade, shadeRough)
      soften.uniforms.map.value = shadeRough!.texture
      draw(soften, shadeSoft)
      renderer.setRenderTarget(main)
    }
    tone.uniforms.shadeMap.value = shadeSoft?.texture ?? null
    tone.uniforms.shadeOn.value = shaded ? 1 : 0
    overlay?.(eye)
    let from = main
    glow.forEach((to, i) => {
      down.uniforms.map.value = from.texture
      down.uniforms.px.value.set(0.25 / to.width, 0.25 / to.height)
      down.uniforms.cut.value = i ? 0 : 1.15 / look.exposure
      draw(down, to)
      from = to
    })
    for (let i = glow.length - 1; i > 0; i--) {
      up.uniforms.map.value = glow[i].texture
      up.uniforms.px.value.set(1 / glow[i].width, 1 / glow[i].height)
      draw(up, glow[i - 1])
    }
    const u = tone.uniforms
    u.map.value = main.texture
    u.bloom.value = glow[0].texture
    u.metro.value = look.metro ? 1 : 0
    u.sensor.value = look.sensor === 'colour' ? 0 : look.sensor === 'infrared' ? 1 : 2
    for (const k of ['exposure', 'seconds', 'damage', 'g', 'drops'] as const) u[k].value = look[k]
    draw(tone, toned)
    const last = quality === 'low' ? swift : crisp ? enlarge : sharpen
    let shown = toned
    if (crisp) {
      sharpen.uniforms.map.value = toned.texture
      sharpen.uniforms.grain.value = sharpen.uniforms.lines.value = 0
      draw(sharpen, crisp)
      shown = crisp
    }
    const f = last.uniforms
    f.map.value = shown.texture
    f.seconds.value = look.seconds
    f.grain.value =
      (0.012 + look.noise) * (look.sensor === 'colour' ? 1 : look.sensor === 'infrared' ? 1.8 : 4.5)
    f.lines.value = look.sensor === 'colour' ? 0 : 0.015
    draw(last, null)
    renderer.autoClear = auto
    renderer.toneMapping = mapping
  }
  function dispose() {
    clear()
    for (const x of [down, up, shade, soften, tone, enlarge, sharpen, swift]) x.dispose()
    mesh.geometry.dispose()
  }
  return {
    resize,
    render,
    dispose,
    get quality() {
      return quality
    },
    /** Rows of pixels in the scene, which may be fewer than on the canvas. */
    get height() {
      return main?.height ?? 0
    },
    /** Draws near things, such as the player's own aircraft, over the finished world. */
    set overlay(f: typeof overlay) {
      overlay = f
    },
  }
}
export type Post = ReturnType<typeof makePost>
