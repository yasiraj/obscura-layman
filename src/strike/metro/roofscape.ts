/**
 * What the drone sees: tiled and sheeted pitched roofs, flat coverings, domes, awnings, snow, and the
 * contact shadows that sit the rooftop plant down. Pieces of the facade material's fragment shader (see
 * facades.ts). For tiled faces a negative `L` carries the height of the eave, as -(eave+1).
 */

/** Clay, slate and profiled sheet on pitched roofs. */
export const pitched = /* glsl */ `
  // age: each roof faded its own way, moss on the shaded slopes, streaks and replaced patches
  float near=1.-clamp(px.x*4.,0.,1.),fade=1.-clamp(mpx*.9,0.,1.);
  float eave=L<0.?-L-1.:-1e4,fr=.5;
  alb*=.72+.34*vn(su*.33+seed*57.)+(CLOSE&&mpx<.4?.22*(vn(su*1.3+seed*13.)-.5):0.);
  alb*=1.-.13*smoothstep(.45,.85,vn(vec2(su.x*1.1,su.y*.3)+seed*23.));
  if(mat==7){
    float rust=smoothstep(.6,.85,vn(vec2(su.x*.9,su.y*.25)+seed*5.));
    alb=mix(alb,vec3(.16,.09,.055),rust*.45);metal=.35*(1.-rust);
    bump.x+=sin(su.x*13.)*.3*near;
    // standing seams
    float seam=line(mod(su.x,.62),.31,.028,max(mpx,1e-3))*(1.-smoothstep(.06,.2,mpx));
    alb*=1.+.3*seam-.34*line(mod(su.x+.05,.62),.31,.022,max(mpx,1e-3))*(1.-smoothstep(.06,.2,mpx));
  }else{
    bool slate=mat==6;
    float rowH=slate?.27:.36,colW=slate?.31:.24,k=1.-smoothstep(.075,.19,mpx);
    if(CLOSE&&k>0.&&!flat_){
      // courses: each tile fired its own shade, each row shading the one below it
      float row=floor(su.y/rowH);fr=fract(su.y/rowH);
      float at_=su.x/colW+mod(row,2.)*.5,fx=fract(at_),t=h21(vec2(floor(at_),row)+seed*19.);
      float fine=1.-smoothstep(.035,.09,mpx);
      float shade=(.78+.44*t)*(1.-.38*smoothstep(.7,.98,fr))*(1.+.16*(1.-smoothstep(0.,.22,fr)));
      if(slate)shade*=1.-.35*(1.-smoothstep(0.,.09,min(fx,1.-fx)))*fine;
      else{shade*=1.-.26*(1.-smoothstep(.02,.2,min(fx,1.-fx)))*fine;bump.x+=sin(fx*6.2832)*.55*fine;}
      alb*=mix(vec3(1.),vec3(shade),k);
      bump.y-=(smoothstep(.68,1.,fr)-.16)*.7*k;
      // some tiles fired paler, some nearly black
      alb*=mix(vec3(1.),t>.86?vec3(1.22,1.1,.95):t<.1?vec3(.64,.62,.66):vec3(1.),k*(slate?.5:1.));
    }
    // broad bands of relaying and weather that still read from the drone
    alb*=1.+.14*(h21(floor(vec2(su.x/4.7+seed*9.,su.y/1.45)))-.5)*(1.-far_*.3);
    float moss=smoothstep(.55,.8,vn(su*.55+seed*3.)*.75+(CLOSE?vn(su*3.)*.25:.12))*step(fract(seed*7.9),vN.z<0.?.7:.3);
    // it takes in cushions, course by course, rather than as one green stain
    moss*=CLOSE&&mpx<.2?smoothstep(.34,.72,vn(su*vec2(5.5,8.)+seed*11.)):.45;
    alb=mix(alb,vec3(.058,.072,.03),moss*.55);
    // pale lichen in blooms
    if(CLOSE&&mpx<.2)alb=mix(alb,vec3(.22,.23,.17),smoothstep(.73,.84,vn(su*3.3+seed*71.)*.66+vn(su*9.)*.34)*.28*step(.45,fract(seed*3.1)));
    vec2 cell=floor(su/vec2(1.4,1.1)+seed*13.);
    alb*=1.+(step(.95,h21(cell))*.45-step(h21(cell+7.),.04)*.4)*fade;
  }
  // bleached on the ridge, a damp course and a dark drip edge along the eave
  alb=mix(alb,vec3(luma(alb))*1.45,.35*line(y,top,.22,px.y));
  if(eave>-1e3){
    alb*=1.-.3*(1.-smoothstep(eave,eave+.55,y))*(.6+.8*vn(vec2(su.x*3.,su.y)+seed));
    alb=mix(alb,vec3(.022,.022,.026),line(y,eave+.035,.05,px.y)*.85);
  }
  // late snow: thinned on the sunny side and at the eaves, the courses showing through its edge
  if(citySnow>0.){
    float hold=citySnow*(vN.z<-.05?1.1:vN.z>.3?.76:.92);
    float n=vn(su*vec2(.62,.4)+seed*17.)*.62+vn(su*2.3+seed*3.)*.16+vn(vRest.xz*.09)*.22;
    float above=eave>-1e3?y-eave:2.;
    float cover=smoothstep(-.035,.035,hold-.22-n+.32*smoothstep(0.,1.2,above)+.07*(fr-.5));
    alb=mix(alb,vec3(.66,.7,.77)*(.9+.2*vn(su*.45+seed*31.)),cover);
    bump*=1.-cover*.85;rough=mix(rough,.58,cover);metal*=1.-cover;
  }
`

/** Flat roofs: rolled bitumen, gravel ballast, poured screed or, by the warm sea, square tiles. */
export const flatRoof = /* glsl */ `
  float l=luma(paint_);
  bool ours=vDim.y>0.&&L>0.,clay=paint_.r>paint_.b*1.7&&l>.07&&l<.5;
  // measured along the longer side of the roof
  vec2 g2=!ours?su:L<top?uv.yx:uv;
  // big soft blotches, patch repairs, seams and the rings old puddles leave
  float n=vn(su*.19+seed*21.),n2=vn(su*.8+seed*5.),n3=CLOSE&&mpx<.17?vn(su*3.1):.5;
  alb*=.78+.3*n+.22*(n2-.5)+.14*(n3-.5);
  float fine=1.-smoothstep(.035,.11,mpx),mid=1.-smoothstep(.09,.34,mpx),aa=max(mpx,1e-3);
  if(clay){
    vec2 t=g2/.55,f=fract(t);
    float tv=h21(floor(t)+seed*7.);
    alb*=mix(1.,.78+.42*tv,mid*.85);
    float joint=1.-smoothstep(.02,.02+aa*2.,min(min(f.x,1.-f.x),min(f.y,1.-f.y)));
    alb=mix(alb,vec3(.33,.28,.22),joint*.55*(1.-smoothstep(.05,.2,mpx)));
  }else if(l<.075){
    // rolls a metre wide, each lap a shade of its own
    float roll=floor(g2.y/1.05);
    alb*=.8+.42*h21(vec2(roll,seed*3.));
    float lap=line(fract(g2.y/1.05),.5,.04,aa/1.05)*(1.-smoothstep(.12,.34,mpx));
    alb=mix(alb,alb*1.9+.016,lap*.7);
    if(CLOSE&&fine>0.)alb*=1.+(h21(floor(su*21.))-.5)*.55*fine;
  }else if(l<.24){
    // washed gravel, thin where the wind has swept it
    if(CLOSE&&fine>0.){float s=h21(floor(su*11.));alb*=1.+(s-.5)*.8*fine;alb=mix(alb,alb*vec3(1.35,1.22,1.05),step(.85,s)*fine);}
    alb*=1.+(vn(su*4.7+seed)-.5)*.36*mid;
    alb*=1.-.2*smoothstep(.45,.85,vn(su*.34+seed*11.)+.2*(n3-.5));
  }else{
    // screed or membrane, laid in bays with sealed joints
    vec2 t=g2/vec2(3.4,2.3),f=fract(t);
    float joint=max(line(f.x,.5,.014,aa/3.4),line(f.y,.5,.02,aa/2.3))*(1.-smoothstep(.12,.34,mpx));
    alb*=1.-.3*joint;alb*=.9+.2*h21(floor(t)+seed*5.);
  }
  // what tells one roof from the next at eight hundred metres: some are coated pale, some black, some sown
  if(ours&&min(L,top)>4.){
    float finish=fract(seed*97.31);
    if(finish<cityRoof.x){
      float margin=min(min(uv.x,L-uv.x),min(uv.y,top-uv.y));
      float sown=smoothstep(.55,.68,margin+.25*vn(su*1.7));
      float m=vn(su*.55+seed*7.),m2=CLOSE?vn(su*2.6):.5;
      vec3 sedum=mix(vec3(.05,.078,.032),vec3(.12,.112,.052),smoothstep(.38,.72,m));
      sedum=mix(sedum,vec3(.095,.058,.038),.8*smoothstep(.72,.82,vn(su*.33+seed*19.)))*(.7+.6*m2);
      alb=mix(vec3(.2,.19,.17)*(.7+.6*h21(floor(su*9.))*fine+.3*(1.-fine)),sedum,sown);
    }else if(finish<cityRoof.x+cityRoof.y){
      alb=vec3(.52,.53,.51)*(.86+.2*n+.1*(n2-.5))*(1.-.12*line(fract(g2.y/1.9),.5,.02,aa/1.9));
      alb*=1.-.14*smoothstep(.45,.78,vn(su*.6+seed*29.))-.07*(n3-.5);
    }else if(finish>.86){
      alb*=.42;
      alb=mix(alb,vec3(.24,.25,.27),.3*smoothstep(.5,.9,vn(su*.5+seed*43.)+.5*(n3-.5)));
    }
  }
  vec2 cell=floor(su/vec2(3.4,2.3)+seed*31.);
  float patch_=h21(cell);
  if(patch_>.9)alb=mix(alb,vec3(h21(cell+3.)>.5?.05:.26),.34*box(fract(su/vec2(3.4,2.3)+seed*31.),vec2(.08),vec2(.9),(abs(dx)+abs(dy))/2.8+1e-3));
  float pud=CLOSE?vn(su*.27+seed*63.)+.18*vn(su*1.1)+.12*vn(su*3.7+seed):n+.14;
  float wet=smoothstep(.84,1.,pud),ring=line(pud,.83,.03,.04);
  alb*=1.-(.08+.1*cityWet)*wet;alb=mix(alb,vec3(.22,.18,.12),ring*.16);
  // the rain sharpens everything again further on, so standing water stops well short of a mirror
  rough=mix(rough,.74,wet*cityWet);bump*=1.-wet*cityWet;
  float e=ours?min(min(uv.x,L-uv.x),min(uv.y,top-uv.y)):9.;
  if(ours&&min(L,top)>4.){
    // a drain in two corners, each with the stain the last storm left round it
    float dd=min(length(uv-vec2(.85)),length(uv-vec2(L,top)+vec2(.85)));
    alb=mix(alb,vec3(.06,.048,.032),clamp(exp(-dd*1.7)*(.4+vn(su*2.3+seed)),0.,1.)*.62);
    alb=mix(alb,vec3(.012),1.-smoothstep(.1,.13+aa,dd));
    // a path of paving slabs across the roof on some
    if(min(L,top)>6.5&&fract(seed*5.9)>.5){
      float lane=min(L,top)*(.28+.44*fract(seed*17.3));
      float on=line(g2.y,lane,.34,aa)*step(1.1,g2.x)*step(g2.x,max(L,top)-1.1);
      float gap=smoothstep(.06,.06+aa/.68,fract(g2.x/.68));
      alb=mix(alb,vec3(.25,.235,.205)*(.8+.34*h21(vec2(floor(g2.x/.68),seed*9.)))*(.85+.3*n2),on*gap*.9);
    }
  }
  if(vDim.y>0.){
    // the covering turns up at the parapet, dirt drifts to the corners and the wall shades a side or two
    if(ours&&L>3.5&&top>3.5)alb=mix(alb,fract(seed*8.7)>.5?vec3(.035,.036,.04)+alb*.3:alb*1.3+.02,(1.-smoothstep(.24,.26+aa,e))*.75);
    alb*=1.-.45*exp(-max(e,0.)*2.2)*(.6+.8*n2);
    float det=wx.x*wy.y-wx.y*wy.x;
    if(CLOSE&&abs(det)>1e-9){
      vec2 s=vec2(sunW.x*wy.y-sunW.z*wy.x,sunW.z*wx.x-sunW.x*wx.y)/det;
      vec2 reach=(ux*s.x+uy*s.y)*.8/max(sunW.y,.2);
      float in_=box(uv+reach,vec2(0.),vec2(L,top),px+.08);
      ao*=mix(.5,1.,in_);alb*=mix(.78,1.,in_);
    }
  }
  if(citySnow>0.){
    // drifted against the parapets, thawed in pools, grey round the drains
    float m=vn(su*.23+seed*3.)*.64+vn(su*.95)*.3+vn(su*4.)*.06;
    float cover=smoothstep(-.035,.035,citySnow*.74-m+.4*exp(-e*1.2));
    alb=mix(alb,vec3(.66,.7,.77)*(.9+.18*vn(su*.55+seed))*(1.-.16*(1.-smoothstep(.02,.16,citySnow*.74-m+.4*exp(-e*1.2)))),cover);
    rough=mix(rough,.6,cover);bump*=1.-cover;
  }
  alb*=mix(1.,.8,cityWet);
`

/** Domes (side 3: ribbed by compass bearing) and barrel vaults (seamed along their length). */
export const shell = /* glsl */ `
  vec3 wn=normalize((vec4(vNormal,0.)*viewMatrix).xyz);
  float around=side==3?atan(wn.z,wn.x)*(16./6.2831853):uv.x/.85;
  float aw=clamp(mpx*1.4,.01,.3),seam=1.-smoothstep(.035,.035+aw,abs(fract(around)-.5));
  seam*=1.-smoothstep(.12,.4,mpx);
  if(side==3)seam*=smoothstep(.1,.3,length(wn.xz));
  alb*=.82+.34*vn(su*.4+seed*9.)+.12*(vn(su*2.3)-.5);
  if(luma(paint_)>.33){
    // lime plaster: courses, and the rain's streaks running off the crown
    alb*=1.-.14*line(fract(vRest.y/.55),.5,.05,max(px.y/.55,.01))*(1.-smoothstep(.09,.28,mpx));
    alb*=1.-.3*smoothstep(.45,.85,vn(vec2(around*2.6,vRest.y*.3)+seed*5.))*(1.-wn.y*.55);
    rough=.8;
  }else{
    // sheet metal in gores, verdigris where it is copper
    bool copper=paint_.g>paint_.r*1.08;
    alb*=1.-.45*seam;alb*=1.+.22*(h21(vec2(floor(around+.5),seed*7.))-.5);
    alb*=1.-.3*smoothstep(.45,.8,vn(vec2(around*3.,vRest.y*.28)+seed*3.));
    if(copper)alb=mix(alb,vec3(.09,.21,.17),smoothstep(.45,.75,vn(su*.8+seed*13.))*.5);
    metal=copper?.2:.4;rough=.4+.25*vn(su*1.3);
  }
  if(citySnow>0.){
    float cover=smoothstep(.62,.74,wn.y+.3*(vn(su*1.1+seed)-.5))*citySnow;
    alb=mix(alb,vec3(.66,.7,.77),cover);rough=mix(rough,.6,cover);metal*=1.-cover;
  }
`

/** The canvas of the awnings and umbrellas. */
export const cloth = /* glsl */ `
  float stripe=step(.5,fract(uv.x/.6))*step(fract(seed*6.1),.62);
  alb=mix(alb*1.1,vec3(.62,.57,.47),stripe*.82);
  alb=mix(alb,vec3(luma(alb))*1.15,.3*fract(seed*2.3));
  alb*=.84+.24*vn(vec2(uv.x*1.3,y*5.)+seed*5.)+.08*(vn(vec2(uv.x*7.,y*1.5)+seed)-.5);
  // slack between its ribs
  bump.x+=sin(uv.x*5.236)*.22*(1.-clamp(px.x*2.,0.,1.));
  alb*=1.-.22*line(mod(uv.x,1.2),.6,.02,px.x);
  rough=.93;
`

/**
 * Mounting slabs under rooftop plant, which has no shadow map of its own: the slab, the dark where the
 * unit meets it, and the shadow it throws. uv is in units of the plant's half footprint (L by top metres,
 * L negative for something tall).
 */
export const slab = /* glsl */ `
  vec2 halfSize=vec2(abs(L),top),m=uv*halfSize;
  float tall=L<0.?2.4:.9;
  float gap=length(max(abs(m)-halfSize,vec2(0.))),shade=0.;
  float det=wx.x*wy.y-wx.y*wy.x;
  if(CLOSE&&abs(det)>1e-9&&sunW.y>.04){
    vec2 s=vec2(sunW.x*wy.y-sunW.z*wy.x,sunW.z*wx.x-sunW.x*wx.y)/det;
    vec2 reach=(ux*s.x+uy*s.y)*halfSize*tall/max(sunW.y,.22);
    for(int i=1;i<=4;i++){
      vec2 o=abs(m+reach*(float(i)*.25))-halfSize;
      shade=max(shade,1.-smoothstep(-.02,.1,max(o.x,o.y)));
    }
  }
  float plate=1.-smoothstep(.2,.22,max(abs(m.x)-halfSize.x,abs(m.y)-halfSize.y));
  if(plate<.5&&shade<.3&&gap>.24)discard;
  alb*=.8+.34*vn(su*1.9+seed*3.)+.14*(vn(su*7.)-.5);
  alb*=1.-.4*exp(-gap*7.);
  alb*=1.-.5*shade;
  ao*=mix(.5,1.,smoothstep(0.,.3,gap));
  if(citySnow>0.)alb=mix(alb,vec3(.6,.64,.72),citySnow*smoothstep(.08,.2,gap)*smoothstep(.35,.6,vn(su*.9+seed))*(1.-.5*shade));
  alb*=mix(1.,.8,cityWet);
`

/** The boards and rafters seen from under an eave. */
export const soffit = /* glsl */ `
  float raft=1.-smoothstep(.14,.14+max(px.x,.001),mod(uv.x,.66)),gapB=line(mod(uv.x,.17),.085,.008,px.x);
  alb=vec3(.115,.072,.042)*(.75+.5*vn(vec2(uv.x*6.,y*.8)+seed*9.))*(.8+.4*h21(vec2(floor(uv.x/.17),seed)));
  alb*=1.-.45*gapB;alb=mix(alb,vec3(.055,.036,.024),raft);
  ao=.6;
`
