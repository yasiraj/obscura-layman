/** One physically based material for cloth, leather, polymer and metal, read from vertex paint and the shared surfaces. */
import * as T from 'three'
import { makeMarks, makeSurfaces, tile } from './surface'

export type Shared = {
  surfaces: { value: T.DataArrayTexture }
  flash: { value: number }
  flashAt: { value: T.Vector3 }
  torch: { value: number }
  led: { value: number }
}
const vertex = /* glsl */ `
attribute vec4 surf; attribute float shade;
varying vec4 vSurf; varying float vShade; varying vec3 vRest; varying vec3 vRestN; varying mat3 vTurn; varying vec3 vEye;
#ifdef GLOVE
attribute vec4 zone; attribute float kind; varying vec4 vZone; varying float vKind;
#endif
`
const vertexEnd = /* glsl */ `
vSurf=surf; vShade=shade; vRest=position; vRestN=normal; vTurn=normalMatrix; vEye=mvPosition.xyz;
#ifdef USE_SKINNING
vTurn=normalMatrix*mat3(skinMatrix);
#endif
#ifdef GLOVE
vZone=zone; vKind=kind;
#endif
`
const head = /* glsl */ `
precision highp sampler2DArray;
uniform sampler2DArray surfaces; uniform float flash; uniform vec3 flashAt; uniform float torch; uniform float led;
varying vec4 vSurf; varying float vShade; varying vec3 vRest; varying vec3 vRestN; varying mat3 vTurn; varying vec3 vEye;
#ifdef GLOVE
varying vec4 vZone; varying float vKind;
#endif
const float tiles[8]=float[8](${tile.map((t) => t.toFixed(4)).join(',')});
vec3 kitN; float kitRough; float kitMetal; vec3 kitGlow;
// Three-way projection. xyz: bent rest normal, brightness in b, roughness in r.
void coat(int layer,vec3 n,vec3 dx,vec3 dy,float bump,out vec3 bent,out float bright,out float rough){
 float s=1./tiles[layer]; vec3 w=pow(abs(n),vec3(6.)); w/=w.x+w.y+w.z; vec3 p=vRest*s; dx*=s; dy*=s; float l=float(layer);
 vec4 a=vec4(.5),b=vec4(.5),c=vec4(.5);
 if(w.x>.02)a=textureGrad(surfaces,vec3(p.zy,l),dx.zy,dy.zy);
 if(w.y>.02)b=textureGrad(surfaces,vec3(p.xz,l),dx.xz,dy.xz);
 if(w.z>.02)c=textureGrad(surfaces,vec3(p.xy,l),dx.xy,dy.xy);
 vec2 ta=(a.xy*2.-1.)*bump,tb=(b.xy*2.-1.)*bump,tc=(c.xy*2.-1.)*bump;
 bent=normalize(n+vec3(0.,ta.yx)*w.x+vec3(tb.x,0.,tb.y)*w.y+vec3(tc,0.)*w.z);
 bright=2.*(a.z*w.x+b.z*w.y+c.z*w.z); rough=a.w*w.x+b.w*w.y+c.w*w.z-.5;
}
vec4 grime(vec3 n,vec3 dx,vec3 dy){ // broad stain, pattern, dust, scratches
 vec3 a=abs(n); vec2 p=a.x>a.y&&a.x>a.z?vRest.zy:a.y>a.z?vRest.xz:vRest.xy;
 vec2 gx=a.x>a.y&&a.x>a.z?dx.zy:a.y>a.z?dx.xz:dx.xy,gy=a.x>a.y&&a.x>a.z?dy.zy:a.y>a.z?dy.xz:dy.xy;
 float s=1./tiles[7]; return textureGrad(surfaces,vec3(p*s+n.z*.13,7.),gx*s,gy*s);
}
`
const paint = /* glsl */ `
{
 vec3 rn=normalize(vRestN),dx=dFdx(vRest),dy=dFdy(vRest); vec3 base=diffuseColor.rgb; vec4 g=grime(rn,dx,dy);
 int layer=int(vSurf.x+.5); kitRough=vSurf.y; kitMetal=vSurf.z; kitGlow=vec3(0.); float ao=vShade,bump=1.,wear=0.;
#ifdef GLOVE
 if(vKind>.5){
  float soft=max(fwidth(vZone.x),1e-5),hard=smoothstep(soft,-soft,vZone.x-.0008);
  float side=vZone.y,sw=max(fwidth(side),1e-5),under=smoothstep(sw,-sw,side);
  float band=smoothstep(sw,-sw,vZone.w);
  float edge=smoothstep(.0013,.0003,abs(side));
  // Twin stitch rows either side of the join.
  float row=smoothstep(.0005+sw*.5,.0002,abs(abs(side)-.0023))*smoothstep(.25,.4,abs(fract(vZone.z*310.)-.5)*1.7);
  row*=1.-hard; row*=1.-band;
  layer=under>.5?2:0; base=mix(vec3(.036,.040,.039),vec3(.052,.040,.028),under);
  base*=mix(1.,.55,edge*(1.-hard)); kitRough=mix(.92,.74,under); bump=under>.5?.85:1.1;
  base=mix(base,vec3(.20,.18,.13),row*.65);
  if(band>.5&&hard<.5){layer=6;base=vec3(.024,.026,.026);kitRough=.88;}
  if(hard>.5){layer=3;base=vec3(.017,.018,.019);kitRough=.56;bump=.35;wear=smoothstep(.002,.0,abs(vZone.x+.0008))*.0;}
  float dust=smoothstep(.46,.74,g.z*.55+g.x*.55); base=mix(base,vec3(.115,.10,.078),dust*(hard>.5?.16:.2));
  ao*=mix(1.,.72,edge*(1.-hard));
  float ring=smoothstep(.0022,.0002,abs(vZone.x-.0012))*(1.-hard); ao*=1.-ring*.45;
 } else
#endif
 {
  if(layer==1){ // sleeve pattern: broken tonal shapes
   float a=smoothstep(.49,.515,g.x),b=smoothstep(.53,.555,g.y);
   base=mix(base,base*vec3(1.75,1.62,1.32),a); base=mix(base,base*.52,b); kitRough=.93;
  }
  float raw=vSurf.w; wear=smoothstep(.42,.80,raw*(.55+g.x*.45+g.z*.35))*step(.02,raw);
  float rub=g.w*.35*step(.02,raw)*smoothstep(.4,.62,g.x);
  vec3 bare=layer==4?vec3(.30,.295,.285):base*2.6+.035;
  base=mix(base,bare,clamp(wear*.8+rub*.5,0.,1.)); kitRough=mix(kitRough,layer==4?.34:kitRough-.12,wear);
  kitRough+=(g.x-.5)*.22; base*=.82+g.x*.36;
  float dust=smoothstep(.5,.85,g.z*.5+g.x*.4+(1.-ao)*.35)*(layer==1?.35:.22); base=mix(base,vec3(.10,.09,.072),dust*(1.-wear)); kitRough+=dust*.25; kitMetal*=1.-dust;
 }
 if(layer>7){
  kitN=rn; float rim=pow(1.-abs(dot(rn,vec3(0.,0.,1.))),2.);
  kitGlow=layer==8?base*(.01+torch*(14.+rim)):base*led*3.; base*=.35;
 }else{
  float bright,r; coat(layer,rn,dx,dy,bump,kitN,bright,r); base*=bright; kitRough+=r;
 }
 kitRough=clamp(kitRough,.18,1.);
 diffuseColor.rgb=base*mix(.45,1.,ao); vec3 burst=flashAt-vEye; float fall=1./(1.+dot(burst,burst)*26.);
 vec3 fn=normalize(vTurn*kitN); kitGlow+=diffuseColor.rgb*vec3(1.,.62,.28)*flash*9.*fall*(.25+.75*max(dot(fn,normalize(burst)),0.))*ao;
}
`
/** Fresh uniforms and textures for one view model. */
export function makePaints() {
  const shared: Shared = {
      surfaces: { value: makeSurfaces() },
      flash: { value: 0 },
      flashAt: { value: new T.Vector3(0, 0, -0.8) },
      torch: { value: 0 },
      led: { value: 1 },
    },
    marks = makeMarks()
  const cover = (glove: boolean) => {
    const m = new T.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, fog: false })
    if (glove) m.defines = { ...m.defines, GLOVE: '' }
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, shared)
      s.vertexShader =
        vertex + s.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\n' + vertexEnd)
      s.fragmentShader =
        head +
        s.fragmentShader
          .replace('#include <color_fragment>', '#include <color_fragment>\n' + paint)
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=kitRough;')
          .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=kitMetal;')
          .replace('#include <normal_fragment_maps>', 'normal=normalize(vTurn*kitN);')
          .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=kitGlow;')
          .replace(
            '#include <aomap_fragment>',
            'reflectedLight.indirectDiffuse*=vShade; reflectedLight.indirectSpecular*=vShade*vShade; reflectedLight.directSpecular*=mix(.35,1.,vShade);',
          )
    }
    m.customProgramCacheKey = () => (glove ? 'raid-glove' : 'raid-kit')
    return m
  }
  const label = new T.MeshStandardMaterial({
    map: marks,
    fog: false,
    transparent: true,
    roughness: 0.8,
    metalness: 0,
    side: T.DoubleSide,
    forceSinglePass: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  })
  // The watch dial is lit from within; every other marking is plain ink or thread.
  label.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace(
      '#include <emissivemap_fragment>',
      'if(vMapUv.x>.5&&vMapUv.y>.25&&vMapUv.y<.75)totalEmissiveRadiance+=diffuseColor.rgb*.38;',
    )
  }
  label.customProgramCacheKey = () => 'raid-label'
  // Collimated sight: the reticle belongs to a direction, not a place on the glass.
  const glass = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { night: { value: 0 }, power: { value: 1 }, style: { value: 0 } },
    vertexShader: `varying vec3 vP; varying vec2 vUv; void main(){vUv=uv; vec4 p=modelViewMatrix*vec4(position,1.); mat3 k=mat3(modelViewMatrix); vP=vec3(dot(p.xyz,normalize(k[0])),dot(p.xyz,normalize(k[1])),dot(p.xyz,normalize(k[2]))); gl_Position=projectionMatrix*p;}`,
    fragmentShader: `varying vec3 vP; varying vec2 vUv; uniform float night,power,style;
float line(float d,float w,float aa){return smoothstep(w+aa,w-aa,d);}
void main(){ vec2 a=vP.xy/max(-vP.z,1e-4); float r=length(a),aa=max(fwidth(r),1e-5)*.9;
 float dot_=line(r,.0026,aa),ring=line(abs(r-.0215),.00105,aa);
 float sector=step(.32,abs(abs(atan(abs(a.y),abs(a.x))-.7854)));
 float tick=line(min(abs(a.x),abs(a.y)),.0010,aa)*step(.0215,r)*step(r,.0295);
 float m=dot_; if(style<.5)m=max(m,max(ring*sector,tick)); if(style>1.5)m=line(r,.0034,aa);
 float halo=exp(-r*r*9000.)*.10+(style<.5?exp(-pow(abs(r-.0215)*420.,2.))*.05:0.);
 if(vP.z>0.)m=halo=0.;
 vec2 e=abs(vUv*2.-1.); float edge=smoothstep(.80,1.,max(e.x,e.y));
 float sheen=smoothstep(.0,.9,vUv.y+vUv.x*.35-.55)*.045;
 vec3 tint=mix(vec3(.10,.30,.32),vec3(.34,.20,.42),vUv.y)*(.05+edge*.16)+vec3(.55,.75,.8)*sheen*.35;
 vec3 glow=mix(vec3(1.,.07,.025),vec3(.55,.09,.03),night)*power*(m*1.5+halo);
 float alpha=clamp(.055+edge*.22+sheen+m*.94+halo,0.,1.);
 gl_FragColor=vec4((tint+glow)/max(alpha,.05),alpha);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`,
  })
  const burst = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: T.AdditiveBlending,
    side: T.DoubleSide,
    forceSinglePass: true,
    uniforms: { flash: shared.flash, seed: { value: 0 } },
    vertexShader: `attribute float side; varying vec2 vUv; varying float vSide; void main(){vUv=uv*2.-1.; vSide=side; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 vUv; varying float vSide; uniform float flash,seed;
void main(){ float r=length(vUv),a=atan(vUv.y,vUv.x)+seed; float f;
 if(vSide<.5){ float s=.5+.5*sin(a*5.+sin(a*3.+seed*3.)*1.3); float t=.5+.5*sin(a*11.+seed*7.);
  f=exp(-r*(3.1+4.8*(1.-s)-t*.8))*smoothstep(1.,.55,r); f+=exp(-r*r*46.)*1.8; }
 else { float x=vUv.x*.5+.5; float w=.10+.30*sin(min(x*1.25,1.)*3.1416)*(.8+.2*sin(x*21.+seed*9.)); f=exp(-abs(vUv.y)/w*2.1)*smoothstep(1.,.35,x)*smoothstep(0.,.05,x)*.8; }
 vec3 c=mix(vec3(1.,.33,.07),vec3(1.,.86,.60),clamp(f*1.25,0.,1.)); gl_FragColor=vec4(c*f*flash*5.,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`,
  })
  return {
    shared,
    glove: cover(true),
    kit: cover(false),
    label,
    glass,
    burst,
    dispose() {
      shared.surfaces.value.dispose()
      marks.dispose()
      for (const m of [this.glove, this.kit, this.label, this.glass, this.burst]) m.dispose()
    },
  }
}
