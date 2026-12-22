/** Streets, pavements, quays and the island itself. One mesh for built ground, one for natural ground. */
import * as T from 'three'
import type { Context } from '../contract'
import { Ground, QUAY, beach, breakwater, coast, terrain, warp, type Patch, type Plan } from './plan'
import { common, patch, type Shared } from './shared'

const head = /* glsl */ `${common}
varying vec3 vW;
vec3 two(sampler2D t,vec2 p,float s){vec4 n=nz(p*.011);return mix(texture2D(t,p/s).rgb,texture2D(t,mat2(.8,.6,-.6,.8)*p/(s*2.7)+.37).rgb,smoothstep(.35,.65,n.r));}
float band(float x,float a,float b,float w){return clamp((x-a)/w+.5,0.,1.)*clamp((b-x)/w+.5,0.,1.);}
vec2 bumpOf(sampler2D t,vec2 p){return texture2D(t,p).xy*2.-1.;}
`
const light = {
  roughnessmap_fragment: 'float roughnessFactor=rough;',
  metalnessmap_fragment: 'float metalnessFactor=0.;',
  normal_fragment_maps:
    'normal=normalize(normal+(viewMatrix*vec4(bump.x,0.,-bump.y,0.)).xyz*step(.5,abs(vUp)));',
  lights_fragment_end: '@\nreflectedLight.indirectDiffuse*=ao;reflectedLight.indirectSpecular*=ao*ao;',
}
const night =
  'vec4 m=area(vW.xz);ao*=mix(.42,1.,m.g);vec3 lampGlow=LAMP*m.r*1.15*cityLamps*alb*exp(-max(0.,-vW.y+1.));'

export function makeStreets(ctx: Context, plan: Plan, shared: Shared) {
  const m = ctx.assets.material,
    root = new T.Group()
  const position: number[] = [],
    normal: number[] = [],
    cell: number[] = [],
    info: number[] = [],
    index: number[] = []
  const flat = new Set<number>([Ground.promenade, Ground.apron, Ground.deck])
  const slope = (x: number, z: number) => [
    terrain(x - 1.5, z) - terrain(x + 1.5, z),
    3,
    terrain(x, z - 1.5) - terrain(x, z + 1.5),
  ]
  let tick = 0
  const lay = (p: Patch) => {
    const level = flat.has(p.kind),
      du = p.u1 - p.u0,
      dv = p.v1 - p.v0,
      nu = level ? 1 : Math.ceil(du / 13),
      nv = level ? 1 : Math.ceil(dv / 13)
    const first = position.length / 3,
      hash = (tick = (tick * 7 + 0.317) % 1)
    const y = (x: number, z: number) => (level ? QUAY : terrain(x, z)) + p.lift
    const vertex = (u: number, v: number, drop: number, kind: number, n?: number[]) => {
      const q = level ? { x: u, z: v } : warp(u, v),
        cu = u - (p.u0 + p.u1) / 2,
        cv = v - (p.v0 + p.v1) / 2
      position.push(q.x, y(q.x, q.z) - drop, q.z)
      normal.push(...(n ?? (level ? [0, 1, 0] : slope(q.x, q.z))))
      p.turn ? cell.push(cv, cu, dv / 2, du / 2) : cell.push(cu, cv, du / 2, dv / 2)
      info.push(kind, p.seed, hash)
    }
    for (let j = 0; j <= nv; j++)
      for (let i = 0; i <= nu; i++) vertex(p.u0 + (du * i) / nu, p.v0 + (dv * j) / nv, 0, p.kind)
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const a = first + j * (nu + 1) + i,
          b = a + 1,
          c = a + nu + 1
        index.push(a, c, b, b, c, c + 1)
      }
    const wall = p.skirt > 1 ? Ground.wall : Ground.kerb
    const side = (n: number, at: (t: number) => [number, number], dir: number[], swap: boolean) => {
      const start = position.length / 3
      for (let i = 0; i <= n; i++) {
        const [u, v] = at(i / n)
        vertex(u, v, 0, wall, dir)
        vertex(u, v, p.skirt, wall, dir)
      }
      for (let i = 0; i < n; i++) {
        const a = start + i * 2
        swap
          ? index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
          : index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
      }
    }
    side(nu, (t) => [p.u0 + du * t, p.v0], [0, 0, -1], true)
    side(nu, (t) => [p.u0 + du * t, p.v1], [0, 0, 1], false)
    side(nv, (t) => [p.u0, p.v0 + dv * t], [-1, 0, 0], false)
    side(nv, (t) => [p.u1, p.v0 + dv * t], [1, 0, 0], true)
  }
  plan.patches.forEach(lay)
  const built = new T.BufferGeometry()
  built.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  built.setAttribute('normal', new T.Float32BufferAttribute(normal, 3))
  built.setAttribute('cell', new T.Float32BufferAttribute(cell, 4))
  built.setAttribute('info', new T.Float32BufferAttribute(info, 3))
  built.setIndex(index)
  built.computeBoundingSphere()
  const maps = {
    asphaltMap: { value: m.asphalt_02_col },
    asphaltBump: { value: m.asphalt_02_nor },
    paverMap: { value: m.concrete_pavers_col },
    paverBump: { value: m.concrete_pavers_nor },
    slabMap: { value: m.concrete_wall_008_col },
    grassMap: { value: m.aerial_grass_rock_col },
    sandMap: { value: m.coast_sand_01_col },
    rockMap: { value: m.aerial_rocks_02_col },
    rockBump: { value: m.aerial_rocks_02_nor },
  }
  const paved = new T.MeshStandardMaterial()
  paved.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared.uniforms, maps)
    patch(s, 'vertexShader', {
      common:
        '@\nattribute vec4 cell;attribute vec3 info;varying vec4 vCell;flat varying vec3 vInfo;varying vec3 vW;varying float vUp;',
      begin_vertex: '@\nvCell=cell;vInfo=info;vW=position;vUp=normal.y;',
    })
    patch(s, 'fragmentShader', {
      ...light,
      common: `@\nuniform sampler2D asphaltMap,asphaltBump,paverMap,paverBump,slabMap,grassMap;varying vec4 vCell;flat varying vec3 vInfo;varying float vUp;\n${head}`,
      map_fragment: /* glsl */ `
int k=int(vInfo.x+.5);vec2 p=vW.xz,l=vCell.xy,hs=vCell.zw;float e=min(hs.x-abs(l.x),hs.y-abs(l.y)),far=length(cameraPosition-vW),w=max(fwidth(l.x)+fwidth(l.y),1e-4)*.7,rough=.93,ao=1.;
vec2 bump=vec2(0.);vec4 n=nz(p*.0083),n2=nz(p*.041),n3=nz(p*.19);vec3 alb;float close=smoothstep(60.,12.,far);
if(k<=1||k==13){
 // From high up the cracks of the repeated picture would draw lines across the town, so they settle into its mean tone.
 vec3 a=two(asphaltMap,p,5.);a=mix(a,textureLod(asphaltMap,p/5.,8.).rgb,smoothstep(.03,.22,w)*.75);alb=a*vec3(1.18,1.16,1.15)*mix(.62,1.24,n.r)*mix(.86,1.1,n2.r);
 bump=bumpOf(asphaltBump,p/5.)*.5*close;
 vec2 c=floor(l/vec2(6.3,2.9)+vInfo.z*40.);vec2 f=fract(l/vec2(6.3,2.9)+vInfo.z*40.);float pick=h1(c+vInfo.z*91.);
 float slabs=step(.88,pick)*step(.12,f.x)*step(f.x,.4+pick*.5)*step(.1,f.y)*step(f.y,.85);alb=mix(alb,alb*mix(.5,1.35,fract(pick*37.)),slabs*.8);
 float wet=0.;
 if(k==0){
  float b=l.y,side=abs(b),end=hs.x-abs(l.x);bool wide=vInfo.y>.5;
  float lane=wide?3.4:2.4,track=min(abs(abs(side-lane*.52)-.75),abs(abs(side-lane*1.52)-.75));alb*=1.+.13*smoothstep(.5,.0,track);
  alb*=1.-.3*smoothstep(.75,0.,abs(side-lane*.5))*smoothstep(.45,.75,n3.r)*.7;
  float wear=smoothstep(.2,.52,n2.g*.55+n3.g*.45+.06);float pm=0.;
  float dash=band(mod(l.x+hs.x,6.),0.,3.,w);
  if(wide){pm=max(band(side,.09,.2,w),band(side,3.55,3.67,w)*dash);}else pm=band(b,-.06,.06,w)*dash*step(.3,vInfo.z);
  pm*=step(5.6,end);bool zebra=wide||vInfo.z>.45;
  if(zebra){pm=max(pm,band(end,1.1,4.1,w)*band(mod(b+20.,1.),.0,.5,w)*step(side,hs.y-.5));pm=max(pm,band(end,4.9,5.3,w)*step(side,hs.y-.4)*step(0.,b*sign(l.x)));}
  pm=max(pm,wide?band(hs.y-side,.42,.53,w):0.);
  alb=mix(alb,(wide&&side<.4&&end>5.6)?vec3(.55,.36,.08):vec3(.56,.55,.52),pm*mix(.25,.92,wear));
  float gutter=smoothstep(.9,.05,hs.y-side);alb=mix(alb,vec3(.15,.13,.1)*(.6+n2.r),gutter*.65);wet=gutter;
  vec2 mc=vec2(mod(l.x+vInfo.z*31.,23.)-11.5,b-lane*.45);alb=mix(alb,vec3(.06,.058,.055),smoothstep(.36,.32,length(mc)));
 }
 if(k==13){float q=band(mod(l.x+hs.x-4.65,2.7),-.05,.06,w)*band(abs(mod(l.y+hs.y-3.4,8.2)-4.1),-1.,2.4,w)*step(5.,e);alb=mix(alb,vec3(.5),q*.6);if(e<.3)alb=vec3(.4,.39,.37);}
 float pud=smoothstep(.6,.7,n2.a*.6+n.a*.4+wet*.1);rough=mix(rough,mix(.72,.14,pud),cityWet);bump*=1.-pud*cityWet;alb*=1.-.6*cityWet;
}else if(k==3){alb=texture2D(slabMap,vec2(p.x+p.y,vW.y)/2.).rgb*1.05*(.6+.6*n2.r);alb*=1.-.4*cityWet;}
else if(k==10){vec2 q=vec2(p.x+p.y,vW.y);alb=texture2D(slabMap,q/5.).rgb*(.55+.6*n2.r);alb*=1.-.35*band(mod(q.x,4.),-.03,.05,.05);alb=mix(alb,vec3(.045,.05,.03)*(.6+n3.r),smoothstep(1.1,.1,vW.y+n2.g*.8));float drip=nz(vec2(q.x*.11,q.y*.01)).r;alb=mix(alb,alb*vec3(.5,.4,.32),smoothstep(.55,.8,drip)*.7);}
else if(k==7||k==8){
 alb=two(grassMap,p,9.)*vec3(.62,.98,.75)*mix(.6,1.15,n.r)*mix(.8,1.1,n3.r);float dirt=smoothstep(.56,.72,n2.g*.5+n.a*.5);alb=mix(alb,vec3(.3,.235,.16)*(.7+.5*n3.r),dirt*.75);
 if(k==7){vec2 q=abs(l);float way=min(min(q.x,q.y),abs(length(l*vec2(1.,hs.x/hs.y))-hs.x*.55));alb=mix(alb,texture2D(paverMap,p/2.6).rgb*1.55,smoothstep(1.55,1.35,way));}
 else{vec2 o=abs(l)-(hs-5.);float d=max(o.x,o.y);float stripe=step(.5,fract(l.x/11.));vec3 g=vec3(.105,.185,.06)*(.86+.2*stripe)*mix(.7,1.2,n2.r);g=mix(g,vec3(.3,.24,.16),smoothstep(.62,.9,n2.g+smoothstep(9.,0.,length(vec2(abs(l.x)-(hs.x-8.),l.y)))*.35)*.7);
  float ln=max(band(d,-.09,.09,w),max(band(l.x,-.07,.07,w)*step(d,0.),band(abs(length(l)-7.),-.08,.08,w)));ln=max(ln,band(max(abs(abs(l.x)-(hs.x-5.))-9.,abs(l.y)-12.),-.08,.08,w)*step(d,0.));alb=mix(d<1.5?g:alb,vec3(.6),ln*.75);}
 if(e<.28)alb=vec3(.4,.39,.36);else if(e<3.2)alb=texture2D(paverMap,p/2.1).rgb*1.5*mix(.7,1.1,n.r);
}else if(k==11){float b=p.y/.19,id=floor(b);alb=mix(vec3(.2,.155,.115),vec3(.33,.29,.24),h1(vec2(id,floor(p.x/3.+h1(vec2(id))*5.))))*(.6+.6*nz(vec2(p.x*.05,p.y*1.3)).g);alb*=1.-.75*band(fract(b),-.02,.12,max(fwidth(b),.001));rough=.8;alb*=1.-.4*cityWet;}
else if(k==5){
 // working concrete: slabs, tyre arcs, oil, painted lanes
 float t=dot(two(slabMap,p,7.),vec3(.33));alb=vec3(1.,.97,.91)*(t*1.12)*mix(.62,1.12,n.r)*mix(.8,1.1,n2.r);vec2 j=abs(mod(p,6.)-3.);alb*=1.-.45*band(max(j.x,j.y),2.96,3.1,w);
 alb*=.86+.26*h1(floor(p/6.));alb=mix(alb,vec3(.05),smoothstep(.62,.8,n2.g*.6+n3.g*.4)*.45);alb=mix(alb,alb*.55,smoothstep(.03,.0,abs(nz(p*.006).r-.5))*.55);
 if(vInfo.y>.5){float g=max(band(abs(p.x-204.),3.6,3.8,w),band(abs(p.x-183.),9.,9.25,w));g=max(g,max(band(abs(p.y-258.),4.,4.2,w),band(abs(p.y-456.),4.,4.2,w)));vec2 c=vec2(mod(p.x-213.,21.5),mod(p.y-268.7,13.1));if(p.x>212.&&p.x<425.&&p.y>268.&&p.y<446.)g=max(g,band(abs(c.x-6.1),6.35,6.5,w)*step(c.y,10.4)+band(mod(c.y,2.56),0.,.12,w)*step(c.y,10.5)*step(c.x,12.5));alb=mix(alb,vec3(.6,.4,.07),clamp(g,0.,1.)*smoothstep(.25,.55,n3.r)*.85);
  alb=mix(alb,vec3(.16,.12,.09),max(band(abs(p.x-174.5),0.,.12,w),band(abs(p.x-191.5),0.,.12,w)));}
 if(e<.5)alb=mix(vec3(.42,.4,.36),vec3(.5,.36,.08),step(.5,fract(max(abs(l.x),abs(l.y))*.0+(p.x+p.y)*.5))*.55)*(.6+.5*n3.r);
 float pud=smoothstep(.55,.65,n2.a);rough=mix(.88,mix(.5,.05,pud),cityWet);alb*=1.-.4*cityWet;
}else{
 // paving
 vec3 pv=two(paverMap,p,1.5);bump=bumpOf(paverBump,p/1.5)*.7*close;vec3 tone=k==2?mix(vec3(1.3,1.36,1.4),vec3(1.7,1.55,1.4),vInfo.y):vec3(1.55,1.52,1.45);alb=pv*tone*mix(.68,1.14,n.r)*mix(.85,1.1,n2.r);
 if(k==4){vec2 g=vec2(p.x,p.y)/3.6;float tri=abs(fract(g.x)-.5)*2.;float z=step(.5,fract(g.y*1.4+tri*.5));alb=mix(alb,alb*vec3(.68,.66,.65),z*.75);if(e<.7)alb=vec3(.46,.44,.4)*(.65+.5*n3.r)*(1.-.3*band(mod(p.x+p.y,1.4),-.02,.03,w));}
 if(k==6){float r=length(l);vec3 st=vec3(.36,.325,.27)*mix(.6,1.14,n.r)*(.72+.45*n3.r);st*=1.-.35*smoothstep(.5,.78,n2.g);vec2 c=floor(p/.9);st*=.86+.24*h1(c);vec2 f=abs(fract(p/.9)-.5);st*=1.-.3*band(max(f.x,f.y),.47,.55,w/.9);float ring=max(band(r,8.6,9.2,w),band(r,13.,13.6,w));vec2 q=abs(mod(l,14.2)-7.1);ring=max(ring,band(max(q.x,q.y),6.6,7.3,w)*step(14.,r));st=mix(st,vec3(.23,.12,.08)*(.7+.5*n3.r),ring*.8);alb=mix(st,alb,step(e,3.2));}
 if(k==9){alb=pv*vec3(1.5,1.32,1.15)*mix(.6,1.1,n.r);alb*=1.-.5*band(abs(l.y),.0,.16,w);alb=mix(alb,alb*.5,smoothstep(.5,.8,n2.g));}
 if(k==2||k==12){
  if(e>3.2){vec3 yard=two(slabMap,p,5.)*mix(.5,.95,n2.r);vec3 soil=vec3(.27,.21,.145)*(.55+.8*n3.r),green=two(grassMap,p,7.)*vec3(.6,1.,.75);float g=n2.g*.55+n.a*.45+(vInfo.y-.5)*.35;alb=k==12?mix(yard*vec3(.95,.9,.8),soil,smoothstep(.5,.72,g)*.45):mix(mix(yard,soil,smoothstep(.4,.52,g)),green,smoothstep(.52,.64,g));bump*=0.;}
  if(k==12&&hs.x>60.&&e>3.2){
   // base: tarmac aprons, painted pad, parade ground
   vec3 tar=two(asphaltMap,p,5.)*1.25*mix(.7,1.15,n.r);vec2 a=abs(l-vec2(-42.,6.))-vec2(25.,24.),c=abs(l-vec2(14.,-4.))-vec2(46.,5.),d2=abs(l-vec2(14.,31.))-vec2(48.,6.5);float t=max(max(step(max(a.x,a.y),0.),step(max(c.x,c.y),0.)),max(step(max(d2.x,d2.y),0.),step(abs(l.x+3.),4.)*step(-6.,l.y)));
   vec3 g=two(grassMap,p,9.)*vec3(.6,.95,.75)*mix(.7,1.1,n3.r);alb=mix(mix(g,alb,smoothstep(.42,.6,n2.g)),tar,t);
   vec2 h=l-vec2(-42.,10.);float r=length(h);float pm=max(band(r,8.6,9.2,w),max(band(abs(h.x),1.7,2.4,w)*step(abs(h.y),3.4),step(abs(h.x),1.8)*step(abs(h.y),.36)));pm=max(pm,band(mod(l.x-14.,4.2),-.06,.06,w)*step(abs(l.y-31.),4.)*step(abs(l.x-14.),46.));alb=mix(alb,vec3(.58,.57,.53),pm*.8);
  }
  if(e<=3.2){alb*=1.-.25*band(e,3.05,3.25,w);{vec2 c=floor(p/vec2(2.9,2.1)),f=fract(p/vec2(2.9,2.1));float r=h1(c+vInfo.y*31.);alb=mix(alb,vec3(.33,.32,.3)*(.7+.5*n3.r),step(.93,r)*step(f.x,.4+.5*fract(r*77.))*.8);}}
 }
 if(k!=4&&e<.3)alb=vec3(.42,.41,.38)*(.62+.55*n3.r)*(1.-.35*band(mod(l.x+l.y,1.),-.012,.02,w));
 float pud=smoothstep(.58,.7,n2.a);rough=mix(.86,mix(.45,.07,pud),cityWet);bump*=1.-.8*pud*cityWet;alb*=1.-.4*cityWet;
}
${night}
diffuseColor.rgb=alb;`,
      emissivemap_fragment: 'totalEmissiveRadiance+=lampGlow;',
    })
  }
  const streets = new T.Mesh(built, paved)
  streets.receiveShadow = true
  root.add(streets)

  // ---- natural ground, tucked under the paved part ----
  const step = 6,
    nx = 270,
    nz = 190,
    x0 = -810,
    z0 = -555
  const ys = new Float32Array((nx + 1) * (nz + 1)),
    tp = new Float32Array(ys.length * 3),
    tn = new Float32Array(ys.length * 3),
    ts = new Float32Array(ys.length * 2),
    under = new Uint8Array(ys.length)
  for (let j = 0, i = 0; j <= nz; j++)
    for (let k = 0; k <= nx; k++, i++) {
      const x = x0 + k * step,
        z = z0 + j * step,
        y = terrain(x, z)
      const l = y > 1 ? plan.lots(x, z) : null
      under[i] = plan.slabs(x, z) || l?.pad || l?.road ? 1 : 0
      ys[i] = under[i] ? Math.min(y, QUAY + 40) - 0.6 : y
      tp.set([x, ys[i], z], i * 3)
      ts.set([coast(x, z), beach(x, z)], i * 2)
    }
  const ti: number[] = []
  for (let j = 0, i = 0; j <= nz; j++)
    for (let k = 0; k <= nx; k++, i++) {
      const h = (a: number, b: number) =>
        ys[Math.min(nz, Math.max(0, j + b)) * (nx + 1) + Math.min(nx, Math.max(0, k + a))]
      const n = new T.Vector3(h(-1, 0) - h(1, 0), step * 2, h(0, -1) - h(0, 1)).normalize()
      tn.set([n.x, n.y, n.z], i * 3)
      if (j === nz || k === nx) continue
      const b = i + 1,
        c = i + nx + 1,
        d = c + 1
      if ((under[i] && under[b] && under[c] && under[d]) || Math.max(ys[i], ys[b], ys[c], ys[d]) < -4) continue
      ti.push(i, c, b, b, c, d)
    }
  const ground = new T.BufferGeometry()
  ground.setAttribute('position', new T.BufferAttribute(tp, 3))
  ground.setAttribute('normal', new T.BufferAttribute(tn, 3))
  ground.setAttribute('strand', new T.BufferAttribute(ts, 2))
  ground.setIndex(ti)
  const wild = new T.MeshStandardMaterial()
  wild.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared.uniforms, maps)
    patch(s, 'vertexShader', {
      common: '@\nattribute vec2 strand;varying vec2 vStrand;varying vec3 vW;varying float vUp;',
      begin_vertex: '@\nvStrand=strand;vW=position;vUp=normal.y;',
    })
    patch(s, 'fragmentShader', {
      ...light,
      common: `@\nuniform sampler2D grassMap,sandMap,rockMap,rockBump;varying vec2 vStrand;varying float vUp;\n${head}`,
      map_fragment: /* glsl */ `
vec2 p=vW.xz;vec4 n=nz(p*.0083),n2=nz(p*.041),n3=nz(p*.19);float d=vStrand.x+(n2.r-.5)*7.,ao=1.,rough=.95;
vec3 grass=two(grassMap,p,11.)*vec3(.6,.95,.8)*mix(.55,1.1,n.r)*mix(.8,1.15,n3.r);grass=mix(grass,vec3(.055,.085,.028)*(.6+n3.g),smoothstep(.5,.66,n2.g)*.75);
vec3 soil=vec3(.31,.245,.165)*(.6+.7*n3.r);grass=mix(grass,soil,smoothstep(.6,.72,n.a*.6+n2.a*.4)*.8);
vec3 sand=two(sandMap,p,6.)*vec3(2.35,2.2,2.)*mix(.82,1.08,n2.r);float wet=smoothstep(9.,2.,vStrand.x+n2.g*5.);sand=mix(sand,sand*vec3(.5,.46,.42),wet);
vec3 rock=two(rockMap,p,13.)*vec3(1.1,1.,1.15)*mix(.6,1.1,n2.r);rock=mix(rock,vec3(.05,.052,.04),smoothstep(1.,-.2,vW.y+n3.r*.8)*.8);
float b=vStrand.y;float toRock=smoothstep(11.,6.,d);vec3 alb=mix(mix(grass,rock,toRock),mix(grass,sand,smoothstep(44.,36.,d)),smoothstep(.3,.7,b));
vec2 bump=(texture2D(rockBump,p/13.).xy*2.-1.)*mix(.25,1.,toRock)*(1.-b);rough=mix(rough,.45,wet*b);alb*=1.-.35*cityWet;
${night}
diffuseColor.rgb=alb;`,
      emissivemap_fragment: 'totalEmissiveRadiance+=lampGlow;',
    })
  }
  const land = new T.Mesh(ground, wild)
  land.receiveShadow = true
  root.add(land)

  // Concrete walkway along the breakwater crest
  const crest = new T.BufferGeometry(),
    cp: number[] = [],
    ci: number[] = []
  breakwater.forEach(([x, z], i) => {
    const a = breakwater[Math.max(0, i - 1)],
      b = breakwater[Math.min(breakwater.length - 1, i + 1)],
      l = Math.hypot(b[0] - a[0], b[1] - a[1]),
      nx = (-(b[1] - a[1]) / l) * 2.1,
      nz = ((b[0] - a[0]) / l) * 2.1
    cp.push(x + nx, 0, z + nz, x + nx, 3.1, z + nz, x - nx, 3.1, z - nz, x - nx, 0, z - nz)
    if (i)
      for (let k = 0; k < 3; k++) {
        const o = (i - 1) * 4 + k
        ci.push(o, o + 1, o + 4, o + 1, o + 5, o + 4)
      }
  })
  crest.setAttribute('position', new T.Float32BufferAttribute(cp, 3))
  crest.setIndex(ci)
  const slab = new T.MeshStandardMaterial({
    color: '#a39d90',
    roughness: 0.92,
    side: T.DoubleSide,
    flatShading: true,
  })
  const mole = new T.Mesh(crest, slab)
  mole.receiveShadow = true
  root.add(mole)
  return { root, dispose: () => [built, ground, crest, paved, wild, slab].forEach((x) => x.dispose()) }
}
