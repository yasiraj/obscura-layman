/** Final image: glow, lens, film response and the three drone sensors. */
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
  let main: T.WebGLRenderTarget | null = null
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
  const final = pass(
    `uniform sampler2D map,bloom;uniform float exposure,glow,sensor,seconds,damage,g,noise,drops;uniform vec2 size;varying vec2 vUv;
float hash(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
vec3 film(vec3 x){x*=exposure*1.55;mat3 a=mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777),b=mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602);
x=a*x;x=(x*(x+.0245786)-.000090537)/(x*(.983729*x+.4329510)+.238081);return clamp(b*x,0.,1.);}
vec3 enc(vec3 c){return mix(c*12.92,1.055*pow(max(c,1e-5),vec3(1./2.4))-.055,step(.0031308,c));}
void main(){vec2 uv=vUv;vec2 c=uv-.5;float r2=dot(c,c);
if(drops>.01){vec2 q=uv*vec2(size.x/size.y,1.)*14.;q.y+=seconds*.35;vec2 i=floor(q),f=fract(q)-.5;float h=hash(i);vec2 o=(vec2(hash(i+3.),hash(i+7.))-.5)*.6;float d=length(f-o);float m=smoothstep(.16*h+.02,.0,d)*step(.62,h)*drops;uv-=(f-o)*m*.05;}
vec3 x=vec3(texture2D(map,uv+c*r2*.0035).r,texture2D(map,uv).g,texture2D(map,uv-c*r2*.0035).b);
x+=texture2D(bloom,uv).rgb*glow;
float n=hash(uv*size+fract(seconds)*61.)-.5;
vec3 o;
if(sensor<.5){o=film(x);o=mix(vec3(dot(o,vec3(.2126,.7152,.0722))),o,1.07);o=mix(o,o*o*(3.-2.*o),.17);}
else{float l=dot(x,vec3(.25,.6,.15))*exposure;
 if(sensor<1.5){l=clamp((1.-exp(-l*.62))*1.42-.03,0.,1.);l=mix(l,l*l*(3.-2.*l),.5);o=vec3(l)*vec3(.96,1.,.98);n*=1.8;}
 else{l=1.-exp(-l*7.);o=vec3(.12,.95,.55)*l+vec3(.0,.03,.015);n*=4.5;}
 o*=.965+.035*sin(vUv.y*size.y*1.6);}
o*=1.-r2*.72;
o=mix(o,o*vec3(.35,.05,.04),clamp(damage*r2*2.7,0.,.8));
o*=1.-smoothstep(.02,.32,r2)*clamp((g-5.5)*.24,0.,.85);
o=enc(o)+n*(.012+noise);gl_FragColor=vec4(o,1.);}`,
    {
      map: { value: null },
      bloom: { value: null },
      exposure: { value: 1 },
      glow: { value: 0.12 },
      sensor: { value: 0 },
      seconds: { value: 0 },
      damage: { value: 0 },
      g: { value: 1 },
      noise: { value: 0 },
      drops: { value: 0 },
      size: { value: new T.Vector2() },
    },
  )
  function draw(material: T.ShaderMaterial, target: T.WebGLRenderTarget | null) {
    mesh.material = material
    renderer.setRenderTarget(target)
    renderer.render(scene, camera)
  }
  function resize(width: number, height: number, q: Quality) {
    quality = q
    main?.dispose()
    for (const x of glow) x.dispose()
    main = new T.WebGLRenderTarget(width, height, {
      type: T.HalfFloatType,
      samples: q === 'high' ? 4 : q === 'medium' ? 2 : 0,
    })
    glow = []
    let w = width,
      h = height
    for (let i = 0; i < (q === 'low' ? 4 : 5); i++) {
      w = Math.max(2, w >> 1)
      h = Math.max(2, h >> 1)
      glow.push(new T.WebGLRenderTarget(w, h, half))
    }
    final.uniforms.size.value.set(width, height)
  }
  type Look = {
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
    if (!main) return
    const tone = renderer.toneMapping
    renderer.toneMapping = T.NoToneMapping
    renderer.setRenderTarget(main)
    renderer.clear()
    renderer.render(world, eye)
    const auto = renderer.autoClear
    renderer.autoClear = false
    overlay?.(eye)
    let from = main
    glow.forEach((to, i) => {
      down.uniforms.map.value = from.texture
      down.uniforms.px.value.set(0.5 / from.width, 0.5 / from.height)
      down.uniforms.cut.value = i ? 0 : 1.15 / look.exposure
      draw(down, to)
      from = to
    })
    for (let i = glow.length - 1; i > 0; i--) {
      up.uniforms.map.value = glow[i].texture
      up.uniforms.px.value.set(1 / glow[i].width, 1 / glow[i].height)
      draw(up, glow[i - 1])
    }
    const u = final.uniforms
    u.map.value = main.texture
    u.bloom.value = glow[0].texture
    u.sensor.value = look.sensor === 'colour' ? 0 : look.sensor === 'infrared' ? 1 : 2
    for (const k of ['exposure', 'seconds', 'damage', 'g', 'noise', 'drops'] as const) u[k].value = look[k]
    draw(final, null)
    renderer.autoClear = auto
    renderer.toneMapping = tone
  }
  function dispose() {
    main?.dispose()
    for (const x of glow) x.dispose()
    for (const x of [down, up, final]) x.dispose()
    mesh.geometry.dispose()
  }
  return {
    resize,
    render,
    dispose,
    get quality() {
      return quality
    },
    /** Draws near things, such as the player's own aircraft, over the finished world. */
    set overlay(f: typeof overlay) {
      overlay = f
    },
  }
}
export type Post = ReturnType<typeof makePost>
