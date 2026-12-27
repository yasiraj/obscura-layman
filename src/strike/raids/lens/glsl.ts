/** Shaders of the first-person lens. Written out in full (RawShaderMaterial), so each compiles once and quickly. */
const head = `precision highp float;precision highp int;precision highp sampler2D;in vec2 uv;out vec4 o;
#define texel(t,p) texelFetch(t,clamp(p,ivec2(0),textureSize(t,0)-1),0)
// Light too strong for the format arrives as infinity and stays bright; anything undefined turns black.
float sane(float x,float most){uint b=floatBitsToUint(x);return b==0x7f800000u?most:(b&0x7f800000u)==0x7f800000u?0.:clamp(x,0.,most);}
vec3 sane(vec3 c,float most){return vec3(sane(c.r,most),sane(c.g,most),sane(c.b,most));}
`
/** One triangle over the whole target. */
export const cover = `precision highp float;in vec3 position;out vec2 uv;void main(){uv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);}`

/** The same triangle for the last colour pass, which also reads how bright the whole picture is. */
export const coverLit = `precision highp float;precision highp sampler2D;in vec3 position;out vec2 uv;flat out float level;uniform sampler2D tiny;
float at(float x,float y){return log(dot(min(textureLod(tiny,vec2(x,y),0.).rgb,vec3(20.)),vec3(.3,.5,.2))+1e-4);}
void main(){uv=position.xy*.5+.5;gl_Position=vec4(position.xy,0.,1.);
level=exp(at(.5,.5)*.1+(at(.2,.3)+at(.8,.3)+at(.2,.7)+at(.8,.7))*.175+(at(.5,.2)+at(.5,.8))*.1);}`

/**
 * Contact shade at half size: the open part of the sky seen from each point, found along a few directions
 * across the depth picture. Red holds the open part, green the distance in metres.
 */
export const shade = `${head}uniform sampler2D depth;uniform vec4 lens;uniform vec2 range;uniform float focal,reach;uniform ivec2 rays;
const float PI=3.14159265;
float far(ivec2 p){return range.x*range.y/(range.y-texel(depth,p).r*(range.y-range.x));}
vec3 at(ivec2 p,vec2 size){float d=far(p);return vec3(((vec2(p)+.5)/size*2.-1.+lens.zw)/lens.xy,-1.)*d;}
float arc(float h,float n,float c){return .25*(c+2.*h*sin(n)-cos(2.*h-n));}
void main(){
 ivec2 s=textureSize(depth,0),h=ivec2(gl_FragCoord.xy),p=min(h*2,s-1);vec2 size=vec2(s);
 vec3 P=at(p,size);float d=-P.z,px=min(reach*focal/d,size.y*.1);
 if(px<2.5||d>range.y*.98){o=vec4(1.,d,0.,1.);return;}
 float R=px*d/focal;
 // The nearer neighbour on each side, so an edge keeps the surface it belongs to.
 vec3 l=P-at(p-ivec2(1,0),size),r=at(p+ivec2(1,0),size)-P,b=P-at(p-ivec2(0,1),size),t=at(p+ivec2(0,1),size)-P;
 vec3 N=normalize(cross(abs(l.z)<abs(r.z)?l:r,abs(b.z)<abs(t.z)?b:t)),V=normalize(-P);
 // Sixteen turns in a 4 by 4 tile, which the next pass averages away exactly.
 float turn=float(((h.x+h.y&3)<<2)+(h.x&3))/16.,start=.25*float(h.y-h.x&3)+.125,sum=0.;
 for(int i=0;i<rays.x;i++){
  float a=PI*(float(i)+turn)/float(rays.x);vec2 w=vec2(cos(a),sin(a));
  vec3 D=vec3(w,0.),T=D-dot(D,V)*V,A=normalize(cross(D,V)),M=N-A*dot(N,A);
  float len=length(M)+1e-5,c=clamp(dot(M,V)/len,-1.,1.),n=sign(dot(T,M))*acos(c);
  float lowA=cos(n+PI*.5),lowB=cos(n-PI*.5),up=lowA,down=lowB;
  for(int j=0;j<rays.y;j++){
   float f=(float(j)+start)/float(rays.y);vec2 go=w*(1.4+px*f*f);
   vec3 q=at(p+ivec2(round(go)),size)-P;float e=length(q);
   up=max(up,mix(lowA,dot(q,V)/e-.02,clamp(2.-2.*e/R,0.,1.)));
   q=at(p-ivec2(round(go)),size)-P;e=length(q);
   down=max(down,mix(lowB,dot(q,V)/e-.02,clamp(2.-2.*e/R,0.,1.)));
  }
  sum+=len*(arc(n+max(-acos(clamp(down,-1.,1.))-n,-PI*.5),n,c)+arc(n+min(acos(clamp(up,-1.,1.))-n,PI*.5),n,c));
 }
 o=vec4(mix(1.,clamp(sum/float(rays.x),.03,1.),smoothstep(2.5,7.,px)),d,0.,1.);
}`

/** Averages the 4 by 4 tile, leaving out what lies on another surface. */
export const soften = `${head}uniform sampler2D map;
void main(){ivec2 p=ivec2(gl_FragCoord.xy);vec2 m=texel(map,p).rg;float s=m.r*.001,w=.001;
for(int y=-2;y<2;y++)for(int x=-2;x<2;x++){vec2 q=texel(map,p+ivec2(x,y)).rg;float k=max(0.,1.-abs(q.g-m.g)/(m.g*.035+.006));s+=q.r*k;w+=k;}
o=vec4(s/w,m.g,0.,1.);}`

/** Near blur at half size while aiming: what is held against the eye softens, everything in range stays sharp. */
export const near = `${head}uniform sampler2D map,shadeMap;uniform float focus,most,aim,aspect;uniform int taps;
float blur(vec2 u,float d){vec2 c=(u-.5)*vec2(aspect,1.);
 return clamp((1./max(d,.05)-focus-.7)*1.3,0.,7.)*aim*most*smoothstep(.1,.3,length(c));}
void main(){vec2 px=1./vec2(textureSize(shadeMap,0));float mine=blur(uv,textureLod(shadeMap,uv,0.).g);
 vec3 c=sane(textureLod(map,uv,0.).rgb,40.);float w=1./(1.+max(c.r,max(c.g,c.b)));vec3 sum=c*w;float all=w,over=0.,span=7.*aim*most;
 if(span<.5){o=vec4(c,0.);return;}
 float turn=6.2831853*fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
 for(int i=0;i<taps;i++){float f=sqrt((float(i)+.5)/float(taps)),a=turn+float(i)*2.3999632,r=f*span;
  vec2 u=uv+vec2(cos(a),sin(a))*r*px;float theirs=blur(u,textureLod(shadeMap,u,0.).g),k=smoothstep(r-1.,r+1.,theirs);
  c=sane(textureLod(map,u,0.).rgb,40.);w=k/(1.+max(c.r,max(c.g,c.b)));sum+=c*w;all+=w;over+=k;}
 o=vec4(sum/all,clamp(max(smoothstep(.4,1.4,mine),over/float(taps)*1.6),0.,1.));}`

/**
 * Glow, one step down. The first step also guards against broken pixels, holds back single bright sparks and
 * keeps in alpha only what is bright enough to scatter inside the film.
 */
export const down = `${head}uniform sampler2D map;uniform vec2 px;uniform float exposure;uniform bool first,quick;
vec4 get(float x,float y){vec4 c=textureLod(map,uv+vec2(x,y)*px,0.);if(!first)return c;
 c.rgb=sane(c.rgb,120./exposure);float l=max(c.r,max(c.g,c.b))*exposure;return vec4(c.rgb,l*smoothstep(1.4,5.,l));}
vec4 box(vec4 a,vec4 b,vec4 c,vec4 d){if(!first)return(a+b+c+d)*.25;
 vec4 w=1./(1.+exposure*vec4(max(a.r,max(a.g,a.b)),max(b.r,max(b.g,b.b)),max(c.r,max(c.g,c.b)),max(d.r,max(d.g,d.b))));
 return(a*w.x+b*w.y+c*w.z+d*w.w)/dot(w,vec4(1.));}
void main(){vec4 e=get(-.5,-.5),f=get(.5,-.5),g=get(-.5,.5),h=get(.5,.5);if(quick){o=box(e,f,g,h);return;}
 vec4 a=get(-1.,-1.),b=get(0.,-1.),c=get(1.,-1.),i=get(-1.,0.),j=get(0.,0.),k=get(1.,0.),l=get(-1.,1.),m=get(0.,1.),n=get(1.,1.);
 o=box(e,f,g,h)*.5+(box(a,b,i,j)+box(b,c,j,k)+box(i,j,l,m)+box(j,k,m,n))*.125;}`

/** Glow, one step up, added to what is there. */
export const up = `${head}uniform sampler2D map;uniform vec2 px;uniform vec4 keep;
#define get(x,y) textureLod(map,uv+vec2(x,y)*px,0.)
void main(){o=keep*(get(0.,0.)*4.+(get(1.,0.)+get(-1.,0.)+get(0.,1.)+get(0.,-1.))*2.+get(1.,1.)+get(-1.,1.)+get(1.,-1.)+get(-1.,-1.))/16.;}`

/** Water on the glass at low size, as it is out of focus: how far each bead bends the view, and how much it covers. */
export const water = `${head}uniform float time,rain,aim,aspect;
vec3 hash(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
void bead(inout vec3 w,vec2 q,float r,float k){float d=length(q)/r;if(d>=1.)return;
 float c=smoothstep(1.,.5,d)*k;w=mix(w,vec3(-q*(1.1+1.2*d),1.),c);}
void main(){vec2 q=vec2(uv.x*aspect,uv.y);vec3 w=vec3(0.);
 for(int n=0;n<2;n++){float g=n==0?6.:11.;vec2 u=q*g+float(n)*17.3,i=floor(u);
  vec3 h=hash(vec3(i,float(n)*7.+1.));float life=time/(7.+9.*h.x)+h.y*11.,age=fract(life);
  vec3 v=hash(vec3(i,floor(life)+3.));if(v.z>rain*(n==0?.4:.5))continue;
  vec2 at=.28+.44*v.xy,e=u-i-at;e+=.022*sin(e.yx*8.+v.xy*40.);float r=(.1+.17*v.y*v.y)*smoothstep(0.,.02,age)*(1.-.75*smoothstep(.5,1.,age));
  e.y*=.86;vec3 z=w;bead(z,e,max(r,.001),smoothstep(1.,.86,age));w=z.z>w.z?vec3(z.xy/g,z.z):w;}
 // A few run down the glass, stopping and starting, and leave a narrow wet line behind.
 {float g=5.,x=q.x*g,i=floor(x);vec3 h=hash(vec3(i,5.,2.));float life=time/(5.+6.*h.x)+h.y*9.,age=fract(life);vec3 v=hash(vec3(i,floor(life),9.));
  if(v.z<rain*.55){float t=age*1.35,y=1.12-(t+.045*sin(t*21.+v.x*6.)),c=.3+.4*v.x+.05*sin(uv.y*17.+v.y*9.);vec2 e=vec2(x-i-c,(uv.y-y)*g);
   float r=.1+.06*v.y,tail=smoothstep(r*.5,0.,abs(e.x))*step(0.,e.y)*exp(-e.y*.75)*.5;
   if(tail>w.z)w=vec3(-e.x*.9/g,0.,tail);vec3 z=w;e.y*=.72;bead(z,e,r,1.);if(z.z>w.z)w=vec3(z.xy/g,z.z);}}
 vec2 c=(uv-.5)*vec2(aspect,1.);float clear=smoothstep(mix(.1,.3,aim),mix(.42,.62,aim),length(c));
 o=vec4(w.xy*clear*vec2(1./aspect,1.),w.z*clear,1.);}`

/** Scene light to finished colour. */
export const tone = `${head}flat in float level;
uniform sampler2D map,depth,shadeMap,nearMap,bloom,wide,waterMap;
uniform bool shaded,blurred,wet,still;uniform vec2 range,norm;uniform vec4 fog;
uniform float exposure,time,aspect,night,injury,flash,aim,sprint,rain;uniform uint frame;
const vec3 Y=vec3(.2126,.7152,.0722);
float noise(uvec2 p){p=p*1664525u+1013904223u;p.x+=p.y*1664525u;p.y+=p.x*1664525u;p^=p>>16u;p.x+=p.y*1664525u;return float((p.x^p.x>>16u)&0xffffu)/65535.;}
vec3 clean(vec3 c){return sane(c,2000.);}
/** AgX by Troy Sobotka in Benjamin Wrensch's short form (MIT): strong light pales the way it does on film. */
vec3 film(vec3 c){c*=1.32;c=mat3(.842479062,.042328242,.042375655,.0784336,.878468636,.0784336,.079223745,.079166127,.879142974)*c;
 c=clamp((log2(max(c,1e-7))+12.47393)/16.5,0.,1.);vec3 s=c*c,q=s*s;
 c=15.5*q*s-40.14*q*c+31.96*q-6.868*s*c+.4298*s+.1191*c-.00232;
 float l=dot(c,Y);c=pow(max(c,0.),vec3(1.22));c=mix(vec3(dot(c,Y)),c,1.2);
 c=mat3(1.196879005,-.052896852,-.052971636,-.098020881,1.15190313,-.09804345,-.099029744,-.098961177,1.151073673)*c;
 // Cool, slightly green shadows against warm light; greys in the middle stay grey.
 return clamp(c+vec3(-.006,.002,.006)*(1.-smoothstep(0.,.4,l))*smoothstep(0.,.05,l)+vec3(.014,.004,-.014)*smoothstep(.5,.95,l),0.,1.);}
/** Shade from the four nearest half-size points that lie on the same surface. */
float contact(vec2 u,float d){vec2 p=u*vec2(textureSize(map,0))*.5-.25;ivec2 i=ivec2(floor(p));vec2 f=p-vec2(i);float s=0.,w=0.;
 for(int k=0;k<4;k++){ivec2 e=ivec2(k&1,k>>1);vec2 q=texel(shadeMap,i+e).rg;
  float g=(e.x==1?f.x:1.-f.x)*(e.y==1?f.y:1.-f.y)+.01;g*=1./(.004+abs(q.g-d)/d);s+=q.r*g;w+=g;}return s/w;}
void main(){
 vec2 c=uv-.5,q=c*vec2(aspect,1.),u=uv;float r2=dot(q,q);vec3 drop=vec3(0.);
 if(wet){drop=textureLod(waterMap,uv,0.).xyz;u=clamp(uv+drop.xy/max(drop.z,.2)*drop.z,0.,1.);}
 vec3 x=clean(textureLod(map,u,0.).rgb);
 if(drop.z>.01){vec2 e=vec2(.011/aspect,.011)*drop.z;
  x=(x+clean(textureLod(map,u+e,0.).rgb)+clean(textureLod(map,u-e,0.).rgb)+clean(textureLod(map,u+vec2(e.x,-e.y),0.).rgb)+clean(textureLod(map,u+vec2(-e.x,e.y),0.).rgb))*.2;}
 // Only the rim of the view streaks at a run.
 float rush=sprint*smoothstep(.12,.75,r2);
 if(rush>.01){for(int i=1;i<5;i++)x+=clean(textureLod(map,u-c*rush*.011*float(i),0.).rgb);x*=.2;}
 if(blurred){vec4 n=textureLod(nearMap,u,0.);x=mix(x,clean(n.rgb),n.a);}
 vec4 glow=textureLod(bloom,u,0.)*norm.xxxy;glow.rgb*=exposure;x*=exposure;
 if(shaded){float d=range.x*range.y/(range.y-texel(depth,ivec2(u*vec2(textureSize(depth,0)))).r*(range.y-range.x)),s=contact(u,d);
  // Fog hides the shade behind it. Lamps, sky and sunlit surfaces keep their strength; bounced light warms the rest.
  float clear=fog.x>0.?exp(-fog.x*fog.x*d*d):1.-smoothstep(fog.y,fog.z,d);
  s=mix(1.,s*sqrt(sqrt(s)),.95*clear*(1.-.75*smoothstep(.7,3.5,dot(x,Y))));x*=mix(vec3(s),vec3(sqrt(s)),vec3(.16,.1,.07));}
 // Shadows open and glare settles by the light around them, as the eye does it. A wide, weak change that leaves edges alone.
 float around=dot(textureLod(wide,u,0.).rgb,Y)*norm.x*exposure;
 vec3 day=vec3(0.),tube=vec3(0.);
 float stun=flash*flash;
 if(night<1.){
  vec3 y=x*clamp(pow((around+.03)/.2,-.13),.72,1.3);
  y=mix(y,glow.rgb,clamp(.045+.02*rain+.5*stun+.5*drop.z,0.,1.));
  // Light scattered back through the film: a warm rim around lamps and windows.
  y+=glow.a*vec3(.042,.015,.0055);
  float v=1.+r2*(.34+.16*aim+.2*sprint);y/=v*v;
  if(injury>0.){float beat=still?1.:.86+.14*sin(time*6.4),e=injury*smoothstep(.1,.95,r2*1.25+.12)*beat;
   y=mix(y,vec3(dot(y,Y)),injury*.5);y*=mix(vec3(1.),vec3(.34,.035,.028),e);y*=1.-.18*injury;}
  if(flash>0.){vec3 burn=still?vec3(.5):vec3(9.,8.6,7.9);float k=still?smoothstep(0.,.9,flash):stun*stun;
   y=still?mix(y,burn*.36,k*.96):y*(1.-.5*stun)+burn*k+vec3(.1,.13,.09)*stun*exp(-r2*9.);}
  day=film(y);
 }
 if(night>0.){
  // Image tube: near infrared counts, its gain follows the whole scene, and lamps bloom into round halos.
  float s=dot(mix(x,glow.rgb,.05),vec3(.42,.42,.16)),gain=min(.8/(level*exposure+.0006),240.);
  // Bright areas hold themselves back, so a lit sight or screen keeps its markings.
  float lit=around*gain;s=s*gain/(1.+1.9*lit*lit/(1.+lit));s=s/(1.+.05*s)+glow.a*.05*min(gain,3.);
  ivec2 cell=ivec2(gl_FragCoord.xy)>>1;uint tick=still?7u:frame;
  float n=noise(uvec2(cell)+tick*uvec2(7919u,104729u))+noise(uvec2(gl_FragCoord.xy)+tick*uvec2(3571u,611953u))-1.;
  s=max(s+n*sqrt(s+.02)*mix(.04,.12,clamp(gain/160.,0.,1.))*(still?.45:1.),0.);
  if(flash>0.)s+=(still?.6:4.5)*stun;
  s=1.-exp(-1.35*s);s=mix(s,s*s*(3.-2.*s),.35);
  tube=mix(vec3(.012,.03,.028),vec3(.13,.55,.38),smoothstep(0.,.5,s));tube=mix(tube,vec3(.72,.98,.83),smoothstep(.38,1.,s));
  tube*=mix(.72,1.,smoothstep(0.,.16,s));
  // Two round eyepieces seen as one: they meet in the middle and leave only the corners dark.
  float side=min(aspect*.5-.53,.34),R=max(.57,aspect*.5-side)*mix(1.25,1.,night),m=length(vec2(sqrt(q.x*q.x+.006)-side,q.y));
  float edge=smoothstep(R,R-.055,m);tube*=edge*mix(1.,.62,smoothstep(R-.34,R,m));tube+=vec3(.02,.05,.04)*smoothstep(R-.03,R-.008,m)*smoothstep(R+.012,R-.004,m)*s;
  tube*=1.-injury*.55*smoothstep(.15,.8,r2);
  tube*=still?1.:1.+1.4*night*(1.-night);
 }
 vec3 e=night<=0.?day:night>=1.?tube:mix(day,tube,smoothstep(.25,.75,night));
 e+=(noise(uvec2(gl_FragCoord.xy)+91u)-.5)/255.;
 o=vec4(e,dot(e,vec3(.299,.587,.114)));}`

/** Grain and colour fringe of the finished picture, at the size of the canvas. */
const print = `uniform float grain,fringe;uniform uint frame;
uint mixed(uvec2 p){p=p*1664525u+1013904223u;p.x+=p.y*1664525u;p.y+=p.x*1664525u;p^=p>>16u;p.x+=p.y*1664525u;return p.x^p.x>>16u;}
vec4 print(vec3 c){if(fringe>0.){vec2 k=uv-.5;k*=dot(k,k)*fringe;c.r+=textureLod(map,uv+k,0.).r-textureLod(map,uv,0.).r;c.b+=textureLod(map,uv-k,0.).b-textureLod(map,uv,0.).b;}
 uint n=mixed(uvec2(gl_FragCoord.xy)+frame*uvec2(7919u,104729u));float g=float(n&0xffffu)/65535.-float(n>>16u)/65535.,l=dot(c,vec3(.299,.587,.114));
 return vec4(c+g*(grain*(.45+2.2*sqrt(clamp(l,0.,1.))*(1.-clamp(l,0.,1.)))+.5/255.),1.);}`

/**
 * Smooths steps along edges, after the idea of FXAA (Timothy Lottes): find the edge, walk to both ends, and shift
 * the sample towards the side it belongs to. On Low this is also the last pass and enlarges to the canvas.
 */
export const edges = `${head}uniform sampler2D map;uniform bool last;uniform float sharp;${print}
#define L(x,y) textureLod(map,uv+vec2(x,y)*px,0.).a
void main(){vec2 px=1./vec2(textureSize(map,0));vec4 M=textureLod(map,uv,0.);float m=M.a,n=L(0.,1.),s=L(0.,-1.),e=L(1.,0.),w=L(-1.,0.);
 float hi=max(m,max(max(n,s),max(e,w))),lo=min(m,min(min(n,s),min(e,w))),span=hi-lo;vec3 c=M.rgb;
 if(span>max(.035,hi*.11)){
  float ne=L(1.,1.),nw=L(-1.,1.),se=L(1.,-1.),sw=L(-1.,-1.);
  float across=abs(nw+sw-2.*w)+2.*abs(n+s-2.*m)+abs(ne+se-2.*e),along=abs(nw+ne-2.*n)+2.*abs(w+e-2.*m)+abs(sw+se-2.*s);
  bool flat_=across>=along;float a=flat_?s:w,b=flat_?n:e,ga=abs(a-m),gb=abs(b-m);
  vec2 step_=flat_?vec2(px.x,0.):vec2(0.,px.y),out_=flat_?vec2(0.,px.y):vec2(px.x,0.);if(ga>=gb)out_=-out_;
  float mean=.5*(m+(ga>=gb?a:b)),slope=.25*max(ga,gb),d1=0.,d2=0.,e1=0.,e2=0.,go=1.;bool h1=false,h2=false;vec2 at=uv+out_*.5;
  for(int i=0;i<7;i++){if(!h1){d1+=go;e1=textureLod(map,at-step_*d1,0.).a-mean;h1=abs(e1)>=slope;}if(!h2){d2+=go;e2=textureLod(map,at+step_*d2,0.).a-mean;h2=abs(e2)>=slope;}
   if(h1&&h2)break;go=i<2?1.:i<4?2.:4.;}
  float shift=((d1<d2?e1:e2)<0.)!=(m<mean)?.5-min(d1,d2)/(d1+d2):0.;
  float dot_=clamp(abs((2.*(n+s+e+w)+ne+nw+se+sw)/12.-m)/span,0.,1.);dot_=smoothstep(0.,1.,dot_);
  c=textureLod(map,uv+out_*max(shift,dot_*dot_*.4),0.).rgb;
 }else if(last&&span>.004){vec3 y=(textureLod(map,uv+px*.7,0.).rgb+textureLod(map,uv-px*.7,0.).rgb+textureLod(map,uv+px*vec2(.7,-.7),0.).rgb+textureLod(map,uv+px*vec2(-.7,.7),0.).rgb)*.25;c=max(c+(c-y)*sharp,0.);}
 o=last?print(c):vec4(c,m);}`

/** Enlarges with a sharp cubic (five samples), then sharpens within the range of the neighbours so nothing rings. */
export const finish = `${head}uniform sampler2D map;uniform float sharp;${print}
#define get(x,y) textureLod(map,vec2(x,y)*px,0.).rgb
void main(){vec2 size=vec2(textureSize(map,0)),px=1./size,p=uv*size,i=floor(p-.5)+.5,f=p-i;vec3 c;
 if(all(lessThan(abs(f-round(f)),vec2(.002))))c=textureLod(map,uv,0.).rgb;
 else{vec2 a=f*(-.5+f*(1.-.5*f)),b=1.+f*f*(-2.5+1.5*f),g=f*(.5+f*(2.-1.5*f)),d=f*f*(-.5+.5*f),m=b+g,t=i+g/m;
  float j=m.x*a.y,k=a.x*m.y,l=m.x*m.y,n=d.x*m.y,q=m.x*d.y;
  c=(get(t.x,i.y-1.)*j+get(i.x-1.,t.y)*k+get(t.x,t.y)*l+get(i.x+2.,t.y)*n+get(t.x,i.y+2.)*q)/(j+k+l+n+q);}
 vec3 n=get(p.x,p.y+1.),s=get(p.x,p.y-1.),e=get(p.x+1.,p.y),w=get(p.x-1.,p.y),m=textureLod(map,uv,0.).rgb,lo=min(m,min(min(n,s),min(e,w))),hi=max(m,max(max(n,s),max(e,w)));
 vec3 room=min(lo,1.-hi)/max(hi,vec3(.02));float k=sharp*sqrt(clamp(min(room.r,min(room.g,room.b)),0.,1.));
 c=clamp(c+(c-(n+s+e+w)*.25)*k,lo-(hi-lo)*.12,hi+(hi-lo)*.12);o=print(clamp(c,0.,1.));}`
