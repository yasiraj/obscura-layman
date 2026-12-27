/** The one solid material, the leaves, the lamp halos, and the stack of pictures they read. */
import * as T from 'three'
import { random } from '../../util'
import { layerNames, layerPicture, type LayerName } from './kit'

const S = 512
type Pictures = Record<string, T.Texture>
const array = (data: Uint8Array<ArrayBuffer>, side: number, count: number, colour: boolean) => {
  const t = new T.DataArrayTexture(data, side, side, count)
  t.wrapS = t.wrapT = T.RepeatWrapping
  t.magFilter = T.LinearFilter
  t.minFilter = side > 1 ? T.LinearMipmapLinearFilter : T.LinearFilter
  t.generateMipmaps = side > 1
  t.anisotropy = 6
  if (colour) t.colorSpace = T.SRGBColorSpace
  t.needsUpdate = true
  return t
}
const linear = (v: number) => (v / 255) ** 2.2

/** Tiling cloud noise, two kinds, kept in the spare channels of the first normal picture. */
function clouds(out: Uint8Array) {
  const n = 128
  for (const channel of [2, 3]) {
    const rnd = random(channel * 91),
      sum = new Float32Array(n * n)
    let gain = 0.5
    for (const cells of [4, 8, 16, 32, 64]) {
      const g = Float32Array.from({ length: cells * cells }, rnd)
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          const u = (x * cells) / n,
            v = (y * cells) / n,
            i = u | 0,
            j = v | 0,
            a = u - i,
            b = v - j,
            i1 = (i + 1) % cells,
            j1 = (j + 1) % cells
          const e = a * a * (3 - 2 * a),
            f = b * b * (3 - 2 * b)
          sum[y * n + x] +=
            gain *
            ((g[j * cells + i] * (1 - e) + g[j * cells + i1] * e) * (1 - f) +
              (g[j1 * cells + i] * (1 - e) + g[j1 * cells + i1] * e) * f)
        }
      gain *= 0.55
    }
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const u = (x * n) / S,
          v = (y * n) / S,
          i = u | 0,
          j = v | 0,
          a = u - i,
          b = v - j,
          i1 = (i + 1) % n,
          j1 = (j + 1) % n
        const w =
          (sum[j * n + i] * (1 - a) + sum[j * n + i1] * a) * (1 - b) +
          (sum[j1 * n + i] * (1 - a) + sum[j1 * n + i1] * a) * b
        out[(y * S + x) * 4 + channel] = Math.max(0, Math.min(255, (w - 0.18) * 340))
      }
  }
}

/** Only the pictures a site uses, so each site keeps ten or so. The game's own textures are read, never changed. */
export function makeStack(used: Set<LayerName>, pictures: Pictures) {
  const names = layerNames.filter((n) => used.has(n))
  const slot = new Map(names.map((n, i) => [n, i]))
  const plain = typeof document === 'undefined'
  const side = plain ? 1 : S
  const col = new Uint8Array(side * side * 4 * names.length).fill(188),
    nor = new Uint8Array(side * side * 4 * names.length).fill(128)
  if (!plain) {
    clouds(nor)
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = S
    const g = canvas.getContext('2d', { willReadFrequently: true })!
    const read = (key: string, part: number) => {
      const image = pictures[key]?.image as HTMLImageElement | undefined
      if (!image?.width) return null
      const w = image.width
      if (part >= 0) g.drawImage(image, 0, part * w, w, w, 0, 0, S, S)
      else g.drawImage(image, 0, 0, S, S)
      return g.getImageData(0, 0, S, S).data
    }
    names.forEach((name, n) => {
      const { file, neutral } = layerPicture(name)
      if (!file) return
      const [key, part] = file.split('#')
      const at = n * S * S * 4
      const c = read(key + '_col', part ? +part : -1)
      if (!c) return
      const mean = [0, 0, 0]
      for (let i = 0; i < c.length; i += 64)
        for (let q = 0; q < 3; q++) mean[q] += linear(c[i + q]) / ((S * S) / 16)
      const grey = mean[0] * 0.25 + mean[1] * 0.65 + mean[2] * 0.1
      // Tintable pictures keep their light and shade only, centred on mid grey.
      const even = Uint8Array.from({ length: 256 }, (_, i) =>
        Math.min(255, ((linear(i) * 0.5) / Math.max(grey, 1e-3)) ** (1 / 2.2) * 255),
      )
      const high = new Uint8Array(S * S)
      for (let i = 0; i < S * S; i++) {
        high[i] = (c[i * 4] * 3 + c[i * 4 + 1] * 6 + c[i * 4 + 2]) / 10
        for (let q = 0; q < 3; q++) col[at + i * 4 + q] = neutral ? even[high[i]] : c[i * 4 + q]
        col[at + i * 4 + 3] = high[i]
      }
      const b = read(key + '_nor', part ? +part : -1)
      for (let y = 0; y < S; y++)
        for (let x = 0; x < S; x++) {
          const i = y * S + x
          if (b) {
            nor[at + i * 4] = b[i * 4]
            nor[at + i * 4 + 1] = b[i * 4 + 1]
          } else {
            // No relief picture: read light parts as high.
            const l = high[y * S + ((x + S - 1) % S)] - high[y * S + ((x + 1) % S)],
              d = high[((y + 1) % S) * S + x] - high[((y + S - 1) % S) * S + x]
            nor[at + i * 4] = Math.max(0, Math.min(255, 128 + l * 1.5))
            nor[at + i * 4 + 1] = Math.max(0, Math.min(255, 128 + d * 1.5))
          }
        }
    })
    canvas.width = canvas.height = 0
  }
  return { col: array(col, side, names.length, true), nor: array(nor, side, names.length, false), slot }
}

export type Shared = {
  uTime: { value: number }
  /** Street lamps, 0 by day */
  uLamps: { value: number }
  /** Daylight inside rooms seen through a window */
  uSky: { value: number }
  uWet: { value: number }
  uSnow: { value: number }
}

const swap = (code: string, name: string, by: string) => {
  const key = `#include <${name}>`
  if (!code.includes(key)) throw new Error(`Shader chunk ${name} not found`)
  return code.replace(key, by.replaceAll('@', key))
}

export function solidMaterial(stack: ReturnType<typeof makeStack>, shared: Shared) {
  const m = new T.MeshStandardMaterial({ side: T.DoubleSide })
  m.name = 'surround'
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared, { uCol: { value: stack.col }, uNor: { value: stack.nor } })
    s.vertexShader = swap(
      s.vertexShader,
      'common',
      `@
attribute vec2 aUv;attribute vec4 aTint,aData,aGlow;varying vec2 vAt;varying vec4 vTint,vGlow;flat varying vec4 vData;varying vec3 vSpot,vFace;`,
    )
    s.vertexShader = swap(
      s.vertexShader,
      'begin_vertex',
      `@
vAt=aUv;vTint=vec4(pow(aTint.rgb,vec3(2.2)),aTint.a);vData=vec4(floor(aData.x*255.+.5),aData.yz,floor(aData.w*255.+.5));vGlow=vec4(aGlow.rgb*aGlow.rgb,aGlow.a);vSpot=position;vFace=normal;`,
    )
    let f = s.fragmentShader
    f = swap(
      f,
      'common',
      `@
precision highp sampler2DArray;
uniform sampler2DArray uCol,uNor;uniform float uTime,uLamps,uSky,uWet,uSnow;
varying vec2 vAt;varying vec4 vTint,vGlow;flat varying vec4 vData;varying vec3 vSpot,vFace;
float h1(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
vec2 fbm(vec2 p){return texture(uNor,vec3(p,0.)).ba;}
/** A furnished box behind the glass, found by following the view ray to its nearest wall. */
vec3 room(vec2 at,vec3 ray,vec3 face,float seed,vec3 paint){
  vec3 side=normalize(cross(vec3(0.,1.,0.),face));
  vec3 d=vec3(dot(ray,side),ray.y,max(.05,-dot(ray,face)));
  vec3 lo=vec3(-1.9-seed,-1.35,0.),hi=vec3(1.6+fract(seed*7.)*1.4,1.45,3.4+fract(seed*13.)*2.);
  vec3 t=(mix(lo,hi,step(0.,d))-vec3(at,0.))/(sign(d)*max(abs(d),vec3(1e-4)));
  float k=min(t.x,min(t.y,t.z));vec3 q=vec3(at,0.)+d*k;
  vec3 c=paint;
  if(k==t.y)c=d.y>0.?paint*1.15:vec3(.16,.11,.075);
  else{
    float u=k==t.x?q.z:q.x;
    // Doorway, pictures and cupboards as plain tones.
    float cell=floor(u/1.1),r=h1(vec2(cell,seed*91.));vec2 e=vec2(fract(u/1.1),q.y);
    if(r>.62&&e.x>.08&&e.x<.92&&q.y<.2)c=mix(vec3(.12,.08,.05),paint*.5,fract(r*9.));
    else if(r<.3&&e.x>.2&&e.x<.8&&q.y>.05&&q.y<.8)c=vec3(.22,.2,.18)*(.5+r*3.);
  }
  return c*(.45+.55*exp(-q.z*.28));
}`,
    )
    f = swap(
      f,
      'map_fragment',
      `
bool blade=vData.w>5.5&&vData.w<6.5;float kind=blade?0.:vData.w,far=length(vViewPosition),snowed=0.,puddle=0.,shut=vTint.a;
vec3 up=normalize(vFace)*(gl_FrontFacing?1.:-1.);
vec4 tex=texture(uCol,vec3(vAt,vData.x));vec2 slope=texture(uNor,vec3(vAt,vData.x)).rg*2.-1.;
vec3 alb=vTint.rgb*tex.rgb*2.,own=vec3(0.);
float rough=vData.y,metal=vData.z,spread=.8;
vec2 n1=fbm(vSpot.xz*.021+vSpot.y*.017),n2=fbm(vSpot.xz*.13+vSpot.y*vec2(.09,.13));
if(kind>6.5){
  // Ground: two pictures that meet where the higher grain wins, broken up over tens of metres.
  float b=floor(vData.z*255.+.5);metal=0.;
  vec4 tb=texture(uCol,vec3(vAt.yx*.83,b));vec2 sb=texture(uNor,vec3(vAt.yx*.83,b)).gr*2.-1.;
  float w=smoothstep(.34,.66,vGlow.a+(tb.a-tex.a)*.55*step(.01,vGlow.a)*step(vGlow.a,.99)+(n2.x-.5)*.75*vGlow.a*(1.-vGlow.a)*4.);
  vec3 ga=tex.rgb*2.,gb=tb.rgb*2.;
  // A second, larger reading of the same picture hides the repeat.
  ga=mix(ga,texture(uCol,vec3(vAt.yx*.23,vData.x)).rgb*2.,.38);gb=mix(gb,texture(uCol,vec3(vAt*.21,b)).rgb*2.,.38);
  alb=vTint.rgb*mix(ga,gb,w);slope=mix(slope,sb,w);
  alb*=.72+.56*n1.x;alb*=.86+.28*n2.y;
  float low=smoothstep(.56,.74,n1.y*.62+n2.x*.38+(1.-mix(tex.a,tb.a,w))*.08);
  puddle=low*uWet*smoothstep(.93,.99,up.y)*(1.-uSnow);
  rough=mix(rough,.52,uWet*.7);alb*=mix(1.,.6,uWet);
}else if(kind<.5){
  // Weather: runs of dirt below ledges, blotches, and grime near the ground.
  float wall=1.-abs(up.y);
  float along=dot(vSpot.xz,vec2(-up.z,up.x));
  float run=fbm(vec2(along*.55,vSpot.y*.035+n1.x*.1)).x;
  float dirt=smoothstep(.45,.9,run)*wall*.42+smoothstep(.5,.85,n2.x)*.18;
  dirt+=exp(-max(vSpot.y,0.)*1.6)*.3*wall;
  alb*=mix(vec3(1.),vec3(.52,.47,.41),dirt*smoothstep(.05,.5,rough));
  alb*=.9+.2*n1.y;
  alb=mix(alb,mix(alb*.55,vec3(.13,.085,.06),.4),smoothstep(.62,.9,n2.y*.7+run*.3)*.6*step(.3,rough)*(1.-metal));
  rough=clamp(rough*(.86+.28*tex.a)+dirt*.12,.06,1.);
  rough=mix(rough,rough*mix(.72,.5,step(.7,up.y)),uWet);alb*=mix(1.,.76,uWet*(1.-metal));
}else if(kind<1.5){
  vec3 ray=normalize(vSpot-cameraPosition);
  vec3 inside=room(vAt,ray,up,vGlow.a,vTint.rgb);
  // Curtains or a blind on some panes.
  float c=fract(vGlow.a*37.7),half_=vData.y*4.,pull=c<.5?smoothstep(.0,.03,abs(vAt.x)/half_-.55-c*.7):c>.88?step(.5,vAt.y):0.;
  vec3 cloth=vec3(.52,.48,.41)*(.86+.14*sin(vAt.x*41.))*(.6+.4*fract(vGlow.a*5.));
  float lit=shut*uLamps;
  own=mix(inside*(uSky*.55+lit*2.4*vec3(1.,.72,.42)),cloth*(uSky*.6+lit*1.05*vec3(1.,.64,.34)),pull);
  alb=vec3(.012,.015,.016);rough=.05+.04*n2.x;metal=0.;slope=(n2-.5)*.02;shut=1.;spread=.0;
}else if(kind<4.5){
  float on=kind<2.5?uLamps:kind<3.5?mix(.35,1.,uLamps):pow(max(0.,sin(uTime*2.1+vGlow.a*6.28)),6.);
  own=vTint.rgb*on*(kind<2.5?7.:kind<3.5?1.5:9.);alb=vTint.rgb*.5;slope=vec2(0.);
}else{
  // A whole block of flats far off: windows, stair cores, balconies and dirt drawn on its face.
  float se=vGlow.a,wall=1.-step(.5,abs(up.y));
  vec2 step_=vec2(2.3+fract(se*7.)*1.5,3.05+fract(se*3.)*.5),g=vAt/step_,id=floor(g),e=fract(g);
  float px=fwidth(vAt.x)+fwidth(vAt.y),soft=clamp(px*.3,.012,.3),w=.17+.2*fract(se*19.);
  float core=step(.84,h1(vec2(id.x,se*41.))),base=1.-step(1.,id.y);
  vec2 lo=vec2(.5-w-.3*base*(1.-w),.26-.2*base),hi=vec2(.5+w+.3*base*(1.-w),.78);
  vec2 q=smoothstep(lo-soft,lo+soft,e)*(1.-smoothstep(hi-soft,hi+soft,e));
  float pane=q.x*q.y*wall*mix(1.,.0,core),r=h1(id+se*77.);
  float bal=step(.55,fract(se*11.))*step(.45,h1(vec2(id.x,se*23.)))*wall*(1.-base)*(1.-core);
  alb*=.72+.4*n1.x;alb*=1.-.4*wall*smoothstep(.55,.95,fbm(vec2(vAt.x*.31+se*9.,vAt.y*.03)).x);
  alb*=1.-.26*(1.-smoothstep(.0,.05+soft,e.y))*wall;
  alb=mix(alb,alb*1.25,bal*(1.-smoothstep(.3,.3+soft,e.y))*smoothstep(.03,.08,e.x)*(1.-smoothstep(.92,.97,e.x)));
  alb*=1.-.45*bal*smoothstep(.3,.34,e.y)*smoothstep(.0,.06,e.x)*(1.-smoothstep(.94,1.,e.x));
  alb=mix(alb,vec3(.03,.036,.045)*(.6+r),pane);rough=mix(.88,.14,pane);slope=vec2(0.);
  own=pane*step(1.-.3*shut,r)*uLamps*mix(vec3(1.,.62,.32),vec3(.72,.82,1.),step(.85,fract(r*31.)))*(.12+.62*fract(r*57.)*fract(r*57.));
  shut=1.;
}
if(uSnow>0.&&kind<.5||kind>6.5&&uSnow>0.){
  float lay=up.y+(n2.x-.5)*.5+(tex.a-.5)*.25;
  snowed=smoothstep(.55,.72,lay)*uSnow;
  alb=mix(alb,vec3(.74,.78,.83)*(.88+.16*n1.x),snowed);rough=mix(rough,.78,snowed);metal*=1.-snowed;slope*=1.-snowed*.75;
}
alb=mix(alb,alb*.5,puddle);rough=mix(rough,.045,puddle);slope*=1.-puddle;
if(kind<.5||kind>4.5)alb=mix(vec3(dot(alb,vec3(.21,.72,.07))),alb,.84);
diffuseColor.rgb=alb;`,
    )
    f = swap(f, 'roughnessmap_fragment', 'float roughnessFactor=rough;')
    f = swap(f, 'metalnessmap_fragment', 'float metalnessFactor=metal;')
    f = swap(
      f,
      'normal_fragment_maps',
      `if(blade)normal*=faceDirection;else{
 vec3 dx=dFdx(-vViewPosition),dy=dFdy(-vViewPosition);vec2 ux=dFdx(vAt),uy=dFdy(vAt);
 vec3 px=cross(dy,normal),py=cross(normal,dx),tu=px*ux.x+py*uy.x,tv=px*ux.y+py*uy.y;
 float big=max(dot(tu,tu),dot(tv,tv));
 float sign_=dot(cross(dx,dy),normal)<0.?-1.:1.;
 if(big>0.)normal=normalize((tu*slope.x+tv*slope.y)*inversesqrt(big)*sign_*spread*(1.-smoothstep(40.,120.,far))+normal);
}`,
    )
    f = swap(
      f,
      'emissivemap_fragment',
      'totalEmissiveRadiance+=own+(kind<.5||kind>4.5?alb*vGlow.rgb*uLamps*2.9:vec3(0.));',
    )
    f = swap(
      f,
      'aomap_fragment',
      'reflectedLight.indirectDiffuse*=shut;reflectedLight.indirectSpecular*=mix(1.,shut,.8);reflectedLight.directDiffuse*=mix(1.,shut,.4);',
    )
    s.fragmentShader = f
  }
  m.customProgramCacheKey = () => 'raid-surround'
  return m
}

export function leafMaterial(pictures: Pictures, shared: Shared) {
  const m = new T.MeshLambertMaterial({ map: pictures.tree_leaves_col ?? null, side: T.DoubleSide })
  m.name = 'surround leaves'
  m.alphaToCoverage = true
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared, { uLeafNor: { value: pictures.tree_leaves_nor ?? null } })
    s.vertexShader = swap(
      s.vertexShader,
      'common',
      `@
attribute vec2 aCard;attribute vec4 aTint,aInfo,aGlow;uniform float uTime;varying vec4 vTint;varying vec3 vGlow;varying float vSnow;`,
    )
    s.vertexShader = swap(
      s.vertexShader,
      'begin_vertex',
      `@
vTint=vec4(pow(aTint.rgb,vec3(2.2)),aInfo.x);vGlow=aGlow.rgb*aGlow.rgb;vSnow=normal.y;
float own=aInfo.z*6.28,gust=.6+.4*sin(uTime*.5+position.x*.05+position.z*.04);
transformed.xz+=aInfo.y*gust*vec2(sin(uTime*1.1+position.x*.14+position.z*.1),cos(uTime*.9+position.z*.13))*.13;
float turn=sin(uTime*(1.4+aInfo.z)+own)*.07*gust;vec2 card=mat2(cos(turn),sin(turn),-sin(turn),cos(turn))*aCard;`,
    )
    s.vertexShader = swap(
      s.vertexShader,
      'project_vertex',
      '@\nmvPosition.xy+=card;gl_Position=projectionMatrix*mvPosition;',
    )
    let f = swap(
      s.fragmentShader,
      'common',
      `@
uniform sampler2D uLeafNor;uniform float uLamps,uSnow,uWet;varying vec4 vTint;varying vec3 vGlow;varying float vSnow;`,
    )
    f = swap(
      f,
      'map_fragment',
      `vec4 leaf=texture2D(map,vMapUv);vec2 sx=dFdx(vMapUv)*vec2(2048.,1024.),sy=dFdy(vMapUv)*vec2(2048.,1024.);
float a=leaf.a*(1.+.22*max(0.,.5*log2(max(dot(sx,sx),dot(sy,sy)))));
a=clamp((a-.42)/max(fwidth(a),.001)+.5,0.,1.);if(a<.3)discard;
vec3 alb=leaf.rgb*vTint.rgb*2.*vTint.a;
float lum=dot(alb,vec3(.21,.72,.07));alb=mix(alb,vec3(lum),.22)*mix(1.,.72,uWet);
alb=mix(alb,vec3(.66,.7,.76)*(.6+.4*vTint.a),uSnow*smoothstep(.25,1.,vSnow*.8+leaf.g*1.3-.1)*.62);
diffuseColor=vec4(alb,a);`,
    )
    f = swap(
      f,
      'normal_fragment_maps',
      `vec3 bump=texture2D(uLeafNor,vMapUv).rgb*2.-1.;normal=normalize(normalize(vNormal)*1.25+vec3(bump.xy,.4)*.7);`,
    )
    f = swap(
      f,
      'lights_fragment_end',
      `@
reflectedLight.indirectDiffuse*=1.6*mix(.45,1.,vTint.a);reflectedLight.directDiffuse+=alb*vGlow*uLamps*2.6;`,
    )
    f = f.replace(
      '#include <lights_lambert_pars_fragment>',
      T.ShaderChunk.lights_lambert_pars_fragment.replace(
        'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );',
        `float dotNL = saturate((dot(geometryNormal,directLight.direction)+.4)/1.4);
dotNL+=pow(saturate(-dot(geometryViewDir,directLight.direction)),3.)*.8*vTint.a;`,
      ),
    )
    s.fragmentShader = f
  }
  m.customProgramCacheKey = () => 'raid-surround-leaves'
  return m
}

/** Soft light in the air round each lamp. */
export function haloMaterial(shared: Shared) {
  return new T.ShaderMaterial({
    name: 'surround halos',
    uniforms: { ...shared },
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    vertexShader: `attribute vec2 aCard;attribute vec3 aTint;varying vec2 q;varying vec3 c;varying float far;
void main(){vec4 p=modelViewMatrix*vec4(position,1.);far=-p.z;p.xy+=aCard;p.z+=.25;q=aCard/max(length(aCard),1e-4)*1.4142;c=aTint*aTint;gl_Position=projectionMatrix*p;}`,
    fragmentShader: `uniform float uLamps;varying vec2 q;varying vec3 c;varying float far;
void main(){float r=length(q);if(r>1.)discard;float a=pow(1.-r,3.)*.38+pow(max(0.,1.-r*4.),2.)*1.2;gl_FragColor=vec4(c*a*uLamps*exp(-far*.009),1.);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`,
  })
}
