/**
 * The walls of a Meridian city, painted per pixel: windows and their joinery, shopfronts with something in
 * them, street doors, and what years of living leave on a house. None of it costs a vertex.
 *
 * These are pieces of the body of the facade material's fragment shader (see facades.ts), which declares
 * the values they read and write (alb, glow, rough, bump, uv, y, L, top, seed, vt, st …). `side` is 1 on a
 * wall that faces the street, 2 on the back and 0 on the flanks.
 */

/** A sign painter's alphabet, five strokes square, top row first. */
const LETTERS = [
  '.###. #...# ##### #...# #...#',
  '####. #...# ####. #...# ####.',
  '.#### #.... #.... #.... .####',
  '####. #...# #...# #...# ####.',
  '##### #.... ####. #.... #####',
  '##### #.... ####. #.... #....',
  '.#### #.... #..## #...# .####',
  '#...# #...# ##### #...# #...#',
  '##### ..#.. ..#.. ..#.. #####',
  '..### ...#. ...#. #..#. .##..',
  '#...# #..#. ###.. #..#. #...#',
  '#.... #.... #.... #.... #####',
  '#...# ##.## #.#.# #...# #...#',
  '#...# ##..# #.#.# #..## #...#',
  '.###. #...# #...# #...# .###.',
  '####. #...# ####. #.... #....',
  '.###. #...# #.#.# #..#. .##.#',
  '####. #...# ####. #..#. #...#',
  '.#### #.... .###. ....# ####.',
  '##### ..#.. ..#.. ..#.. ..#..',
  '#...# #...# #...# #...# .###.',
  '#...# #...# #...# .#.#. ..#..',
  '#...# #...# #.#.# ##.## #...#',
  '#...# .#.#. ..#.. .#.#. #...#',
  '#...# .#.#. ..#.. ..#.. ..#..',
  '##### ...#. ..#.. .#... #####',
]
/** Three to a trade: grocers, cafes, outfitters, stationers and the like, workshops; last the empty ones. */
const WORDS = [
  ['MARKET', 'GROCER', 'FRUIT'],
  ['CAFE', 'BAKERY', 'BISTRO'],
  ['TAILOR', 'LINEN', 'SHOES'],
  ['BOOKS', 'PHARMACY', 'PAPER'],
  ['BIKES', 'TOOLS', 'REPAIRS'],
].flat()
WORDS.push('TO LET')

const glyphBits = LETTERS.map((g) => {
  const rows = g.split(' ').reverse()
  return rows.reduce(
    (n, row, y) => n + [...row].reduce((m, c, x) => m + (c === '#' ? 2 ** (y * 5 + x) : 0), 0),
    0,
  )
})
const packed = (word: string, from: number) =>
  [...word.slice(from, from + 6)].reduce((n, c, i) => n + (c === ' ' ? 0 : c.charCodeAt(0) - 64) * 32 ** i, 0)

/** Declarations the shopfronts need ahead of the shader's main(). */
export const signHead = /* glsl */ `
const int FONT[26]=int[26](${glyphBits.join()});
const int WORDS_[${WORDS.length * 2}]=int[${WORDS.length * 2}](${WORDS.flatMap((w) => [packed(w, 0), packed(w, 6)]).join()});
const int LENGTHS[${WORDS.length}]=int[${WORDS.length}](${WORDS.map((w) => w.length).join()});
float dot_(int c,ivec2 p){return p.x<0||p.x>4||p.y<0||p.y>4?0.:float((FONT[c]>>(p.y*5+p.x))&1);}
/** Coverage of letter c at g (in its own 5 by 5 grid), a pixel being w across. */
float glyph(int c,vec2 g,vec2 w){
  vec2 at=g-.5,f=clamp((fract(at)-.5)/clamp(w,.001,1.)+.5,0.,1.);
  ivec2 i=ivec2(floor(at));
  return mix(mix(dot_(c,i),dot_(c,i+ivec2(1,0)),f.x),mix(dot_(c,i+ivec2(0,1)),dot_(c,i+ivec2(1,1)),f.x),f.y);
}
`

/** Punched and arched windows: every house, townhouse and most offices. */
export const walledFront = /* glsl */ `
  float near=1.-clamp(px.y*5.,0.,1.);
  alb*=.86+.24*grime;
  float bays=max(1.,floor(L/cityWin.y+.5)),cw=L/bays,ci=floor(uv.x/cw),lx=uv.x-ci*cw;
  float fi=floor(y/floorH),ly=y-fi*floorH;
  float fits=step((fi+1.)*floorH,top+.75)*step(1.7,L)*step(0.,y);
  vec2 key=vec2(ci+floor(seed*811.),fi+floor(seed*97.));
  float r=h21(key),r2=h21(key+19.7),r3=h21(key+43.1);
  // every house its own proportions, joinery and stonework
  float s1=fract(seed*29.3),s2=fract(seed*61.7),s3=fract(seed*43.9),jt=fract(seed*43.3);
  vec3 trim=cityTrim*.82;
  vec3 joinery=jt<.6?trim:jt<.76?vec3(.07,.045,.028):jt<.88?cityShutter*.7+.02:vec3(.02,.024,.03);
  bool trader=fract(seed*7.3)>.45&&side!=2&&L>2.6&&top>floorH-.75,shop=fi<.5&&trader;
  // shops are let a pair of bays at a time, and hang their boards above where an awning meets the wall
  float unit_=floor(ci*.5),sk=h21(vec2(unit_+seed*57.,seed*13.+1.)),sk2=h21(vec2(unit_*3.1+seed*7.,1.7));
  int trade=int(sk*5.999);
  float pick_=fract(sk2*7.);
  vec3 board=pick_<.2?vec3(.018,.085,.058):pick_<.38?vec3(.014,.035,.095):pick_<.54?vec3(.15,.018,.024):pick_<.7?vec3(.028,.028,.03):pick_<.86?vec3(.55,.47,.31):cityShutter*.8+.015;
  bool upper=top>3.75;
  float sLo=upper?max(floorH*.755,3.14):floorH*.755,sHi=upper?sLo+.46:floorH*.935,headY=floorH*.72;
  float doorX=L<14.?L*.5:(floor(bays*.5)+.5)*cw;
  bool entry=side==1&&!shop&&L>4.2&&fi<.5&&top>2.6;

  // old render has come away from the brick in places
  if(CLOSE&&cityWall<.5&&mpx<.16&&fract(seed*31.7)>.72){
    float n=vn(uv*.55+seed*17.)*.75+vn(uv*2.3)*.25+.16*smoothstep(3.,0.,y)-.04;
    float peel=smoothstep(.68,.7,n);
    vec2 brick=uv/vec2(.25,.085);brick.x+=mod(floor(brick.y),2.)*.5;vec2 f=fract(brick);
    float joint=(1.-step(.07,f.x)*step(.16,f.y))*(1.-clamp(mpx*22.,0.,1.));
    alb*=1.-.22*(smoothstep(.645,.68,n)-peel);
    alb=mix(alb,mix(vec3(.21,.085,.05)*(.75+.5*h21(floor(brick))),vec3(.27,.23,.19),joint),peel);
  }
  // long-and-short stones up the corners
  if((cityWall>2.5?fract(seed*27.1)>.35:fract(seed*27.1)>.82)&&L>3.&&y<top-.45&&y>0.){
    float edge=min(uv.x,L-uv.x),course=floor(y/.38),reach=mod(course,2.)<.5?.66:.42;
    float stone=box(vec2(edge,y-course*.38),vec2(-1.,.028),vec2(reach,.38),px);
    alb=mix(alb,trim*(.78+.3*h21(vec2(course,seed*5.))),stone*.85);
    alb*=1.-.22*stone*line(y-course*.38,.07,.04,px.y)*near;
  }

  float ww=min(cityWin.x*(.86+.28*s1),cw-.5)*.5,wx_=lx;
  bool arch=kind==F_ARCHED&&!shop;
  // some houses light each bay with a pair of narrow windows
  if(!arch&&fract(seed*19.1)>.8&&cw>2.3){ww=min(ww*.62,cw*.17);wx_=lx-(lx<cw*.5?cw*.29:cw*.71)+cw*.5;}
  vec2 lo=vec2(cw*.5-ww,floorH*(.24+.07*s2)),hi=vec2(cw*.5+ww,floorH*(.79+.05*s3));
  if(entry)fits*=step(ww+.8,abs((ci+.5)*cw-doorX));
  if(shop)fits=0.;
  vec2 p=vec2(wx_,ly),q=px;
  float cover_=0.;
  // stains washed down below each sill
  float drip=!CLOSE?0.:box(p,vec2(lo.x-.05,lo.y-1.5),vec2(hi.x+.05,lo.y-.2),q)*smoothstep(lo.y-1.5,lo.y-.2,ly);
  if(drip*fits>.01)alb*=1.-.26*drip*vn(vec2(uv.x*7.,y*.8+seed*31.))*(1.-far_*.6);
  // Everything else about the window lies within this reach of it. The rest of the wall skips the lot:
  // each term below is scaled by a coverage that is nothing out there.
  if(fits>0.&&p.x>lo.x-ww-.25-q.x&&p.x<hi.x+ww+.25+q.x&&p.y>lo.y-.43-q.y&&p.y<hi.y+.34+q.y){
    float win=box(p,lo,hi,q),frame=box(p,lo-.13,hi+.13,q);
    float arched=arch?1.:0.,cy=hi.y-ww;
    if(arched>0.){
      float d=length(vec2(wx_-cw*.5,max(ly-cy,0.)));
      win*=clamp((ww-d)/q.x+.5,0.,1.);frame*=clamp((ww+.16-d)/q.x+.5,0.,1.);
    }
    alb=mix(alb,trim*(.85+.2*grime),max(0.,frame-win)*fits);
    // a sill that juts, its shadow, and over the window either a shadowed head or a stone lintel
    alb=mix(alb,trim*1.12,box(p,vec2(lo.x-.2,lo.y-.2),vec2(hi.x+.2,lo.y-.06),q)*fits);
    alb*=1.-.55*box(p,vec2(lo.x-.15,lo.y-.42),vec2(hi.x+.15,lo.y-.2),q)*fits*(1.-far_);
    alb*=1.-.3*box(p,vec2(lo.x-.13,hi.y+.13),vec2(hi.x+.13,hi.y+.24),q)*fits*(1.-far_)*(1.-arched);
    if(arched<.5&&fract(seed*3.9)>.56){
      alb=mix(alb,trim*(.98+.14*r),box(p,vec2(lo.x-.24,hi.y+.13),vec2(hi.x+.24,hi.y+.33),q)*fits);
      alb*=1.-.4*box(p,vec2(lo.x-.2,hi.y+.04),vec2(hi.x+.2,hi.y+.13),q)*fits*(1.-far_);
    }
    float shut=0.;
    if(fract(seed*3.7)>.45){
      float swing=h21(key+71.);
      float sh=max(box(p,vec2(lo.x-ww-.06,lo.y),vec2(lo.x-.06,hi.y-.1),q),box(p,vec2(hi.x+.06,lo.y),vec2(hi.x+ww+.06,hi.y-.1),q));
      shut=sh*fits*step(.2,r2);
      alb*=1.-.3*box(p+vec2(-.07,.09),vec2(lo.x-ww-.06,lo.y),vec2(hi.x+ww+.06,hi.y-.1),q)*(1.-sh)*(1.-win)*fits*step(.2,r2)*near;
      // louvres inside a plain frame, weathered more toward the sill
      float louvred=max(box(p,vec2(lo.x-ww+.01,lo.y+.08),vec2(lo.x-.13,hi.y-.18),q),box(p,vec2(hi.x+.13,lo.y+.08),vec2(hi.x+ww-.01,hi.y-.18),q))*(1.-line(p.y,(lo.y+hi.y)*.5,.035,q.y));
      float tilt=fract(ly*9.)-.5;
      vec3 wood=cityShutter*(.48+.42*swing)*(.74+.34*grime)*(.82+.18*smoothstep(lo.y,lo.y+.7,ly));
      alb=mix(alb,wood*(1.+louvred*tilt*.55*near)*(1.-.28*louvred*line(tilt,.4,.09,q.y*9.)*near),shut);
      bump.y+=shut*louvred*tilt*near;
    }
    cover_=win*fits*(1.-shut);
    // what is seen through the glass, only where glass shows
    if(cover_>0.){
      // the glass sits back from the face of the wall, and the sun only partly reaches it
      float deep=cityWall>2.5?.34:.22;
      vec2 p2=CLOSE?p-vt.xy/max(vt.z,.3)*deep:p;
      float seen=CLOSE?box(p2,lo,hi,q):win;
      if(CLOSE&&arched>0.)seen*=clamp((ww-length(vec2(p2.x-cw*.5,max(p2.y-cy,0.))))/q.x+.5,0.,1.);
      float sunIn=st.z>0.?(CLOSE?box(p2+st.xy/max(st.z,.2)*deep,lo,hi,q+.03):.8):0.;
      float mull=0.;
      if(CLOSE){
        float tall=hi.y-lo.y,mid=cw*.5,bar;
        int style=int(fract(seed*11.7)*4.);
        if(style==0)bar=max(line(p2.x,mid,.035,px.x),line(p2.y,lo.y+tall*.64,.03,px.y));
        else if(style==1)bar=max(line(p2.x,mid,.04,px.x),max(line(p2.y,lo.y+tall*.34,.022,px.y),line(p2.y,lo.y+tall*.67,.022,px.y)));
        else if(style==2)bar=max(line(p2.y,lo.y+tall*.5,.05,px.y),line(p2.x,mid,.018,px.x)*step(p2.y,lo.y+tall*.5));
        else bar=line(p2.y,lo.y+tall*.73,.032,px.y);
        mull=max(bar,box(p2,lo,hi,q)-box(p2,lo+.08,hi-.08,q));
      }
      float lit=step(1.-.3*cityLamps,fract(r*7.31+r2));
      // what is behind the glass: a dark room, blinds or curtains
      vec3 pane=mix(vec3(.012,.018,.024),vec3(.05,.065,.08),r2);
      // the sky lies in the upper part of an unlit pane
      pane+=vec3(.045,.066,.095)*smoothstep(lo.y,hi.y,p2.y+(r2-.5)*.9+(p2.x-cw*.5)*.35)*(1.-.85*cityLamps)*(.4+.6*r);
      float cloth=0.;
      if(r3<.32){
        float drop=mix(hi.y,lo.y,.25+.7*h21(key+5.));
        cloth=step(drop,p2.y);
        pane=mix(pane,mix(vec3(.38,.36,.3),vec3(.17,.18,.19),step(.65,r2))*(.8+.2*mix(.5,step(.45,fract(p2.y*11.)),near)),cloth);
      }else if(r3<.62){
        float part=.12+.5*h21(key+9.);
        cloth=step(ww*(1.-part),abs(p2.x-cw*.5))*step(.08,abs(p2.x-cw*.5));
        vec3 fabric=mix(vec3(.42,.38,.3),r2>.5?vec3(.26,.09,.07):vec3(.12,.19,.24),step(.5,h21(key+13.)));
        pane=mix(pane,fabric*(.72+.28*mix(.5,sin(p2.x*38.),near)),cloth);
      }
      // near enough, the room behind shows: its walls, a lamp, a plant on the sill
      if(CLOSE&&mpx<.06&&lit<.5&&fits>0.){
        pane+=vec3(.05,.042,.032)*room(p2,vt,vec2(cw,floorH),r)*(1.-cloth)*(1.-cityLamps*.7);
        if(h21(key+57.)>.72){
          float cx_=(p2.x-cw*.5-ww*(r-.5))*1.;
          float pot=box(vec2(cx_,p2.y),vec2(-.1,lo.y),vec2(.1,lo.y+.17),q);
          float leaves=step(length(vec2(cx_,p2.y-lo.y-.3)*vec2(1.,.9)),.17+.08*vn(p2*23.));
          pane=mix(pane,vec3(.13,.05,.025),pot);pane=mix(pane,vec3(.025,.06,.018),leaves*(1.-pot));
        }
      }
      float shown=seen*(1.-mull*(1.-far_));
      float shade=mix(.5,1.,sunIn)*(1.-.35*smoothstep(hi.y-.5,hi.y,p2.y));
      // the sides of the opening: sill lit from above, lintel in shadow
      vec3 reveal=alb*(p2.y<lo.y?1.15:p2.y>hi.y?.28:.55)*mix(.7,1.,sunIn);
      vec3 opening=mix(reveal,mix(joinery*.78*shade,pane*shade,shown),mix(seen,1.,far_));
      alb=mix(alb,opening,cover_);
      float glassHere=cover_*mix(shown,.8,far_);
      glassy=glassHere*(1.-.7*cloth)*mix(.55,1.,sunIn);
      // no two panes lie quite flat, so the sky breaks up across a wall of them
      bump=mix(bump,(vec2(r2,r3)-.5)*.09,cover_*seen);
      rough=mix(rough,.06,glassy);
      if(cloth>0.)rough=mix(rough,.5,cover_*cloth);
      float inner=.75;
      if(CLOSE&&lit>0.&&mpx<.2)inner=room(p2,vt,vec2(cw,floorH),r);
      inner*=1.-.45*cloth;
      glow+=cover_*mix(seen,.8,far_)*lit*cityLit*(.25+.75*r2*r2)*cityLamps*1.1*inner*(1.-.7*mull*(1.-far_));
    }
  }

  // window boxes, and on other houses the humming machines bolted under the sills
  if(CLOSE&&fits>0.&&mpx<.14){
    if(fract(seed*9.9)<cityLife.x){
      if(h21(key+101.)>.45){
        float trough=box(p,vec2(lo.x-.04,lo.y-.1),vec2(hi.x+.04,lo.y+.1),q);
        // a ragged bed of leaves, deeper green underneath, with single flower heads on top
        float up=clamp((ly-lo.y-.06)/.3,0.,1.),leaf_=vn(uv*11.+seed*9.)*.62+vn(uv*29.)*.38;
        float bloom=box(p,vec2(lo.x-.1,lo.y+.05),vec2(hi.x+.1,lo.y+.38),q)*smoothstep(.44,.52,leaf_+.34*(1.-up)-.1);
        alb*=1.-.35*box(p,vec2(lo.x-.02,lo.y-.28),vec2(hi.x+.02,lo.y-.1),q);
        alb=mix(alb,vec3(.15,.062,.032)*(.55+.6*smoothstep(lo.y-.1,lo.y+.1,ly))*(.85+.3*grime),trough);
        vec2 head_=uv/.085,id_=floor(head_),at_=fract(head_)-.5-(vec2(h21(id_+3.),h21(id_+7.))-.5)*.4;
        float petal_=smoothstep(.34,.22,length(at_))*step(.66,h21(id_+seed*3.))*smoothstep(.15,.5,up)*(mpx<.04?1.:.55);
        vec3 petal=h21(key+5.)>.66?vec3(.5,.03,.05):h21(key+5.)>.33?vec3(.62,.22,.34):vec3(.7,.6,.45);
        vec3 green=mix(vec3(.022,.055,.014),vec3(.07,.15,.032),up)*(.55+1.*vn(uv*37.));
        alb=mix(alb,mix(green,petal*(.75+.5*h21(id_)),petal_),bloom);
        float solid=max(trough,bloom);glassy*=1.-solid;glow*=1.-solid;rough=mix(rough,.8,solid);
      }
    }else if(fi>.5&&h21(key+131.)<cityLife.y){
      vec2 u0=vec2(lo.x+.04,lo.y-.82),u1=u0+vec2(.84,.52);
      float unit_=box(p,u0,u1,q);
      vec3 shell_=vec3(.48,.49,.47)*(.85+.3*r2);
      shell_*=1.-.4*step(.55,fract(ly*17.))*step(p.x,u0.x+.34)*near;
      shell_=mix(shell_,vec3(.045),clamp((.2-length(p-vec2(u1.x-.26,(u0.y+u1.y)*.5)))/q.x+.5,0.,1.)*.88);
      if(st.z>0.)alb*=1.-.42*box(p+st.xy/max(st.z,.25)*.3,u0,u1,q+.04)*(1.-unit_);
      alb*=1.-.45*box(p,vec2(u0.x+.16,u0.y-1.),vec2(u0.x+.3,u0.y),q)*vn(uv*vec2(9.,2.));
      alb=mix(alb,shell_,unit_);rough=mix(rough,.45,unit_);glassy*=1.-unit_;glow*=1.-unit_;
    }
  }

  // ---- shops along the street, each pair of bays let to one trade
  if(trader&&y<(upper?sLo:floorH*.97)){
    float sillY=.46;
    bool way=mod(ci,2.)<.5&&cw>2.;
    vec2 p=vec2(lx,y);
    float glaze=box(p,vec2(.2,sillY),vec2(cw-.2,headY),px);
    float doorway=way?box(p,vec2(cw-1.3,.08),vec2(cw-.24,headY),px):0.;
    float hole=max(glaze,doorway);
    alb=mix(alb,board*(.75+.35*grime),box(p,vec2(.1,-1.),vec2(cw-.1,upper?sLo+.1:floorH*.745),px));
    // tall frontages get a row of lights over the door head
    if(sLo-headY>.55){
      vec2 t0=vec2(.2,headY+.13),t1=vec2(cw-.2,sLo-.13);
      float over=box(p,t0,t1,px),bars=line(mod(lx-.2,.52),.02,.022,px.x)*over;
      alb=mix(alb,vec3(.04,.048,.056),over);alb=mix(alb,board*.5,bars*(1.-far_));
      glassy=max(glassy,over*.6*(1.-bars));rough=mix(rough,.08,over);
      glow+=over*(1.-bars)*cityLit*cityLamps*.35*step(.2,sk2)*step(float(trade),4.5);
    }
    alb*=1.-.35*max(0.,box(p,vec2(.28,.09),vec2(cw-.28,sillY-.09),px)-box(p,vec2(.33,.13),vec2(cw-.33,sillY-.13),px));
    vec3 within=vec3(.085,.068,.05);float lamp_=0.;
    if(CLOSE&&trade<5&&mpx<.13&&hole>0.){
      vec2 v=vt.xy/max(vt.z,.28);
      vec2 a=p-v*.55,b=p-v*2.8;
      // the back wall: plaster, and for those who keep stock, shelves of it with gaps
      vec3 back=pick_>.5?vec3(.2,.165,.125):vec3(.12,.14,.15);
      float rows=b.y/(trade==3?.34:.44),row=floor(rows),cols=b.x*(trade==3?10.:6.5)+h21(vec2(row,seed*9.))*5.+vn(vec2(b.x*2.3,row))*2.;
      vec2 sc=vec2(floor(cols),row)+floor(seed*63.);
      within=b.y<.02?vec3(.09,.06,.038):b.y>floorH*.8?vec3(.36,.34,.3):back;
      if((trade==0||trade==3)&&b.y>.3&&b.y<floorH*.74){
        float tallness=.3+.5*h21(sc+3.);
        // muted packaging in small lots, with bare stretches, each shelf shading the one below
        vec3 goods=mix(vec3(.15,.115,.085),vec3(h21(sc),h21(sc+7.),h21(sc+13.))*.3,.3)*(.75+.5*h21(sc+5.));
        if(h21(sc+21.)>.3&&h21(vec2(floor(cols/4.),row+seed*7.))>.2)within=mix(within,goods,step(.12,fract(cols))*step(fract(rows),tallness));
        within*=1.-.45*smoothstep(.62,.87,fract(rows));
        within=mix(within,vec3(.17,.105,.06),step(.87,fract(rows)));
      }else if(trade==2&&b.y>.9&&b.y<1.95){
        // garments on a rail
        float hung=smoothstep(.06,.02,abs(fract(cols)-.5)-.3*smoothstep(1.9,1.5,b.y));
        within=mix(within,vec3(h21(sc.xx),h21(sc.xx+5.),h21(sc.xx+11.))*.22+.04,hung);
      }else if(trade==1&&b.y<1.15){
        within=vec3(.1,.055,.028)*(.8+.4*step(.14,fract(b.x*2.4)));
      }else if(trade==4&&b.y>.95&&b.y<1.9){
        within=mix(vec3(.19,.15,.1),vec3(.05,.052,.055),step(.66,vn(b*vec2(9.,5.)+seed*5.)));
      }
      float item=0.;vec3 ink=vec3(0.);
      if(trade==0){
        // a grocer's stepped crates
        float tier_=sillY+.2+.24*step(.5,fract(a.x*.8+seed));
        item=step(a.y,tier_)*step(0.,a.y);
        float kindOf=h21(vec2(floor(a.x*1.6),seed*3.));
        vec3 fruit=kindOf<.25?vec3(.55,.07,.025):kindOf<.5?vec3(.66,.3,.02):kindOf<.75?vec3(.17,.34,.035):vec3(.56,.46,.06);
        ink=a.y>tier_-.19?fruit*(.3+.9*(1.-smoothstep(.22,.5,length(fract(a*8.)-.5)))):vec3(.19,.11,.05)*(.65+.55*step(.22,fract(a.y*9.)));
      }else if(trade==1){
        // a cafe: tables, chairs and lamps hung low
        float cx_=mod(a.x+seed*3.,1.5)-.75;
        item=max(box(vec2(cx_,a.y),vec2(-.34,.7),vec2(.34,.78),px+.01),max(box(vec2(abs(cx_),a.y),vec2(.4,0.),vec2(.46,1.05),px+.01),box(vec2(cx_,a.y),vec2(-.04,0.),vec2(.04,.72),px+.01)));
        ink=vec3(.11,.058,.03);
        float hung=mod(b.x+seed*7.,1.6)-.8;
        lamp_=1.-smoothstep(.07,.12,length(vec2(hung,(b.y-floorH*.6)*1.6)));
      }else if(trade==2){
        // an outfitter's dressed figures
        float cx_=mod(a.x+seed*5.,1.45)-.72,who=h21(vec2(floor((a.x+seed*5.)/1.45),seed*9.));
        float torso=box(vec2(cx_,a.y),vec2(-.2+.09*smoothstep(1.3,.75,a.y),.74),vec2(.2-.09*smoothstep(1.3,.75,a.y),1.5),px+.02);
        float legs=box(vec2(abs(cx_),a.y),vec2(.025,.22),vec2(.12,.76),px+.02);
        float head=1.-smoothstep(.09,.115,length(vec2(cx_,(a.y-1.67)*.85)));
        float plinth=step(a.y,sillY+.07);
        item=max(max(torso,legs),max(head,plinth));
        ink=plinth>.5?vec3(.24,.21,.17):head>.5?vec3(.46,.38,.3):a.y<.74?vec3(.04,.045,.06):who<.33?vec3(.03,.06,.17):who<.66?vec3(.36,.035,.035):vec3(.55,.47,.32);
      }else if(trade==3){
        // bottles, books and boxes in rows
        float n_=floor(a.x*10.),tall=sillY+.1+.26*h21(vec2(n_,seed));
        item=step(a.y,tall)*step(.14,fract(a.x*10.))*step(.3,h21(vec2(floor(a.x*1.7),seed*5.)));
        ink=mix(vec3(.2,.15,.1),vec3(h21(vec2(n_,2.)),h21(vec2(n_,3.)),h21(vec2(n_,4.)))*.4,.55);
      }else{
        // a workshop: a bench across the window
        item=step(a.y,sillY+.36)*step(.1,fract(a.x*.7));
        ink=vec3(.13,.1,.07);
      }
      within=mix(within,ink,clamp(item,0.,1.));
      // lit from the ceiling: the floor and the far corners fall away
      within*=(.45+.65*smoothstep(0.,floorH*.8,a.y))*(.75+.25*cos((lx/cw-.5)*2.4));
    }
    if(trade>=5){
      // shut for good: a rolled steel shutter, tagged
      vec3 slat=mix(vec3(.19,.2,.21),board,.35)*(.8+.3*mix(.5,smoothstep(.15,.85,fract(ly*11.)),near))*(.78+.4*grime);
      alb=mix(alb,slat,hole);
      float tag=smoothstep(.04,.015,abs(vn(vec2(lx*1.9,ly*2.7)+seed*19.)-.5))*box(p,vec2(.5,.7),vec2(cw-.5,1.6),px)*step(.72,sk2)*step(.55,vn(vec2(lx,ly)*1.1+seed));
      alb=mix(alb,fract(sk2*13.)>.5?vec3(.42,.05,.2):vec3(.62,.6,.55),tag*(1.-far_)*.8*hole);
      bump.y+=hole*(fract(ly*11.)-.5)*.8*near;rough=mix(rough,.48,hole);metal=mix(metal,.3,hole);
    }else{
      alb=mix(alb,within*.85,hole);
      float open_=step(.2,sk2);
      glow+=hole*(within*mix(vec3(.07),cityLit*1.15*(.2+.8*open_),cityLamps)+lamp_*vec3(1.,.66,.32)*(.45+1.5*cityLamps));
      glassy=hole*.72;rough=mix(rough,.05,glassy);
      bump=mix(bump,(vec2(r2,r3)-.5)*.05,hole);
    }
    // frames, a transom, and the door with its push bar
    float bar=max(line(p.x,(way?cw-1.3:cw)*.5,.03,px.x)*glaze*(1.-doorway),line(p.y,headY-.46,.03,px.y)*hole);
    bar=max(bar,box(p,vec2(.2,sillY),vec2(cw-.2,headY),px)-box(p,vec2(.27,sillY+.07),vec2(cw-.27,headY-.07),px));
    if(way)bar=max(bar,box(p,vec2(cw-1.3,.08),vec2(cw-.24,headY),px)-box(p,vec2(cw-1.22,.2),vec2(cw-.32,headY-.08),px));
    vec3 frameInk=jt<.6?board*.55:joinery;
    alb=mix(alb,frameInk,clamp(bar,0.,1.)*(1.-.7*far_));glassy*=1.-clamp(bar,0.,1.);glow*=1.-.9*clamp(bar,0.,1.);
    if(way&&trade<5){
      float grip=box(p,vec2(cw-1.14,.92),vec2(cw-1.08,1.36),px);
      alb=mix(alb,vec3(.55,.42,.17),grip);metal=mix(metal,.8,grip);rough=mix(rough,.3,grip);glow*=1.-grip;
    }
    // the head of the recess shades the top of the glass, the step catches the light
    alb*=1.-.45*box(p,vec2(.2,headY-.24),vec2(cw-.2,headY),px+.06)*(1.-clamp(bar,0.,1.));
    if(way)alb=mix(alb,vec3(.28,.26,.22)*(.8+.4*vn(uv*3.)),box(p,vec2(cw-1.4,-1.),vec2(cw-.14,.08),px));
  }

  // ---- the way in from the street
  if(entry&&abs(uv.x-doorX)<1.4&&y<floorH){
    float dw=.56,dh=min(2.32,floorH-.5);
    vec2 d=vec2(uv.x-doorX,y),dp=CLOSE?d-vt.xy/max(vt.z,.3)*.15:d;
    float surround=box(d,vec2(-dw-.17,0.),vec2(dw+.17,dh+.56),px);
    float way=box(d,vec2(-dw,.1),vec2(dw,dh),px);
    float light_=box(d,vec2(-dw,dh+.11),vec2(dw,dh+.44),px)*step(dh+.5,floorH);
    float pickD=fract(seed*57.3);
    vec3 paintD=pickD<.25?cityShutter*.9+.02:pickD<.5?vec3(.12,.055,.028):pickD<.66?vec3(.2,.022,.022):pickD<.82?vec3(.016,.045,.1):vec3(.022,.085,.055);
    vec3 leaf_=paintD*(.9+.2*vn(vec2(dp.x*9.,dp.y*1.7)+seed));
    if(CLOSE){
      float panel=box(vec2(abs(dp.x),mod(dp.y-.26,.68)),vec2(.09,.06),vec2(dw-.11,.57),px)*step(.26,dp.y)*step(dp.y,dh-.1);
      float bevel=panel-box(vec2(abs(dp.x),mod(dp.y-.26,.68)),vec2(.13,.1),vec2(dw-.15,.53),px)*step(.26,dp.y)*step(dp.y,dh-.1);
      leaf_*=1.-.18*panel+.55*max(0.,bevel)*step(.3,mod(dp.y-.26,.68));
      leaf_=mix(leaf_,vec3(.02),line(dp.x,0.,.012,px.x)*step(.5,fract(seed*3.3)));
      float knob=clamp((.04-length(dp-vec2(dw*.28,1.08)))/px.x+.5,0.,1.);
      leaf_=mix(leaf_,vec3(.6,.45,.17),knob);
    }
    if(st.z>0.&&CLOSE)leaf_*=1.-.45*(1.-box(dp+st.xy/max(st.z,.2)*.15,vec2(-dw,-1.),vec2(dw,dh),px+.02));
    leaf_*=1.-.3*smoothstep(dh-.3,dh,dp.y);
    alb=mix(alb,trim*(.9+.18*grime),surround);
    alb=mix(alb,leaf_,way);
    alb=mix(alb,vec3(.02,.028,.04),light_);
    float stp=box(d,vec2(-dw-.32,-1.),vec2(dw+.32,.1),px),hood=box(d,vec2(-dw-.3,dh+.58),vec2(dw+.3,dh+.72),px)*step(dh+.75,floorH);
    alb=mix(alb,trim*1.1,hood);alb*=1.-.4*box(d,vec2(-dw-.26,dh+.44),vec2(dw+.26,dh+.58),px)*step(dh+.75,floorH);
    alb=mix(alb,vec3(.27,.25,.22)*(.75+.5*vn(d*4.)),stp);
    float solid=max(way,stp);
    glassy=mix(glassy,0.,max(surround,solid));glassy=max(glassy,light_*.75);
    rough=mix(rough,.5,way);rough=mix(rough,.07,light_);metal*=1.-solid;
    glow*=1.-max(surround,solid);
    glow+=light_*cityLit*cityLamps*.8*step(.3,r2);
    // a lantern by the door
    float lantern=box(d,vec2(dw+.3,dh-.3),vec2(dw+.46,dh-.02),px);
    alb=mix(alb,vec3(.04,.035,.03),lantern);
    float bulb=box(d,vec2(dw+.33,dh-.26),vec2(dw+.43,dh-.08),px);
    glow+=vec3(1.,.64,.3)*cityLamps*(bulb*3.4+.22*exp(-length(d-vec2(dw+.38,dh-.2))*2.6));
  }

  // a downpipe by one corner, with the stain where it spills
  if(CLOSE&&mpx<.15&&fract(seed*8.3)>.38&&L>3.&&y<top-.1){
    float dd=uv.x-(fract(seed*15.7)<.5?.2:L-.2);
    float pipe=clamp((.062-abs(dd))/px.x+.5,0.,1.);
    if(st.z>0.)alb*=1.-.35*clamp((.075-abs(dd+st.x/max(st.z,.25)*.14))/px.x+.5,0.,1.)*(1.-pipe);
    alb*=1.-.3*exp(-abs(dd)*3.5)*smoothstep(1.3,0.,y+(grime-.5))*(1.-pipe);
    vec3 tube_=fract(seed*4.9)<.6?vec3(.055,.06,.066):cityTrim*.5;
    tube_*=1.-.45*step(.94,fract(y/2.1));
    alb=mix(alb,tube_,pipe);bump.x+=pipe*dd*11.;rough=mix(rough,.42,pipe);glassy*=1.-pipe;glow*=1.-pipe;
  }
  // ivy, climbing from one corner
  if(fract(seed*71.3)<cityLife.z&&!shop){
    float from_=fract(seed*13.7)<.5?uv.x:L-uv.x;
    // the three noises can add up to 3.15 at most: further from the corner than that there is no ivy
    float reach=from_*.3+y*.13<3.11?vn(uv*vec2(.45,.4)+seed*41.)*1.9+vn(uv*1.9+seed*7.)*.9+vn(uv*5.+seed*3.)*.35:0.;
    float ivy=smoothstep(0.,.45,reach-.05-from_*.3-y*.13);
    if(ivy>0.){
      float leaf_=CLOSE&&mpx<.11?vn(uv*11.)*.68+vn(uv*27.+5.)*.32:.52;
      float cover=ivy*smoothstep(.3,.5,leaf_+ivy*.22)*(1.-.55*cover_);
      alb=mix(alb,vec3(.055,.12,.024)*(.35+1.5*leaf_),cover);
      rough=mix(rough,.82,cover);glassy*=1.-cover;glow*=1.-cover;
      if(CLOSE&&mpx<.08)bump=mix(bump,(vec2(vn(uv*13.),vn(uv.yx*13.+9.))-.5)*1.7,cover);
    }
  }
  // and where nobody cares, paint
  if(CLOSE&&mpx<.14&&side!=1&&y>.45&&y<2.5&&fract(seed*53.1)<cityLife.w){
    float n_=floor(uv.x/3.4);
    if(h21(vec2(n_,seed*7.))>.5){
      vec2 at_=vec2(uv.x-n_*3.4-1.7,y-1.45);
      float strokes=smoothstep(.075,.03,abs(vn(at_*vec2(2.4,1.9)+n_*7.+seed*31.)-.5))*step(length(at_*vec2(.66,1.3)),1.);
      vec3 ink=h21(vec2(n_,3.+seed))>.66?vec3(.55,.07,.26):h21(vec2(n_,3.+seed))>.33?vec3(.05,.24,.4):vec3(.66,.64,.58);
      alb=mix(alb,ink,strokes*.78*(1.-cover_));
    }
  }
  // cornice and floor course, each with the shadow it throws
  alb=mix(alb,trim*.95,line(y,top-.16,.16,px.y)*.85);
  alb*=1.-.4*line(y,top-.48,.16,px.y);
  if(CLOSE&&mpx<.07&&s2>.5)alb*=1.-.5*step(.55,fract(uv.x*4.2))*line(y,top-.39,.06,px.y);
  if(fract(seed*13.1)>.5){
    alb=mix(alb,trim*.85,line(ly,0.,.07,px.y)*step(floorH,y));
    alb*=1.-.3*line(ly,floorH-.14,.07,px.y);
  }
  if(trader&&y>sLo-.12&&y<sHi+.12){
    // the signboard, lettered in an alphabet of its own
    float sx=lx+mod(ci,2.)*cw,span=ci*cw-mod(ci,2.)*cw+2.*cw<=L+.1?2.*cw:cw;
    if(span<1.5*cw)sx=lx;
    float fascia=box(vec2(sx,y),vec2(.3,sLo),vec2(span-.3,sHi),px);
    alb=mix(alb,board*(.92+.16*grime),fascia);glassy*=1.-fascia;glow*=1.-fascia;rough=mix(rough,.6,fascia);
    alb=mix(alb,trim*1.08,line(y,sHi+.045,.04,px.y));
    alb*=1.-.35*line(y,sLo-.05,.045,px.y);
    int word=trade<5?trade*3+int(fract(sk2*31.)*2.999):15;
    int n_=LENGTHS[word];
    float tall=min((sHi-sLo)*.56,(span-.9)/(float(n_)*1.08)),adv=tall*1.08,at_=(sx-span*.5)/adv+float(n_)*.5;
    int gi=int(floor(at_));
    vec2 gp=vec2(fract(at_)*1.35,(y-(sLo+sHi)*.5)/tall+.5);
    if(gi>=0&&gi<n_&&gp.y>-.1&&gp.y<1.1){
      int c=(WORDS_[word*2+(gi<6?0:1)]>>(5*(gi<6?gi:gi-6)))&31;
      vec3 gold=luma(board)>.2?vec3(.05,.035,.025):pick_>.2&&pick_<.54?vec3(.8,.55,.17):vec3(.76,.73,.66);
      float letter=c>0?glyph(c-1,gp*5.,vec2(px.x*1.35/adv,px.y/tall)*5.):0.;
      float ink_=mix(letter,c>0?.45*step(gp.x,1.)*step(0.,gp.y)*step(gp.y,1.):0.,smoothstep(.04,.09,mpx))*fascia;
      alb=mix(alb,gold,ink_);
      glow+=gold*ink_*cityLamps*step(.5,sk2)*1.2;
    }
  }
`
