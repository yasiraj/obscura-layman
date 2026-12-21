import * as T from 'three'
import type { ColorMode } from './simulation'

// Lens falloff, a small fixed-pixel contrast adjustment and sensor read noise.
// The monochrome and white-hot looks are synthetic display palettes.
export function makeEncoder(texture: T.Texture) {
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const scene = new T.Scene()
  const uniforms = {
    feed: { value: texture },
    stepPx: { value: new T.Vector2() },
    seed: { value: 0 },
    palette: { value: 0 },
    orbital: { value: 0 },
  }
  const material = new T.ShaderMaterial({
    uniforms,
    depthTest: false,
    depthWrite: false,
    vertexShader: `varying vec2 vUV;
   void main(){vUV=uv;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `
  uniform sampler2D feed;
  uniform vec2 stepPx;
  uniform float seed;
  uniform float orbital;
  uniform float palette;
  varying vec2 vUV;
  float grain(vec2 p){
   vec3 p3=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
   p3+=dot(p3,p3.yzx+33.33);
   return fract((p3.x+p3.y)*p3.z);
  }
  void main(){
   vec2 p=vUV;
   vec3 c=texture2D(feed,p).rgb;
   vec2 dx=vec2(stepPx.x*1.35,0.);
   vec2 dy=vec2(0.,stepPx.y*1.35);
   vec3 soft=(texture2D(feed,p+dx).rgb+texture2D(feed,p-dx).rgb+texture2D(feed,p+dy).rgb+texture2D(feed,p-dy).rgb)*.25;
   float luma=dot(c,vec3(.24,.64,.12));
   c+=clamp(c-soft,vec3(-.045),vec3(.13))*(.14-orbital*.21);
   float fog=orbital*.047;
   c=mix(c,vec3(luma),.107+.24*orbital);
   c=mix(c,vec3(.345,.411,.514),fog);
   float vignette=dot(p-.5,p-.5);
   c*=vec3(1.03,1.,.996)*(1.-vignette*.275);
   c=c*.962+vec3(.002,.003,.005);
   if(palette>.5){
    float luminance=dot(c,vec3(.265,.66,.075));
    if(palette>1.5){
     float warmth=clamp(.64+(c.r-c.b)*3.7+1.27*luminance-.44*orbital,0.,1.);
     float v=pow(warmth,.9)*.77+luminance*.33;
     c=vec3(v*v);
    }else c=vec3(luminance);
   }
   gl_FragColor=vec4(max(vec3(0.),c),1.);
   #include <colorspace_fragment>
   gl_FragColor.rgb+=vec3((grain(gl_FragCoord.xy+seed)-.5)*(.019+.006*orbital));
  }`,
  })
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), material)
  scene.add(quad)
  function update(w: number, h: number, t: number, mode: ColorMode, orbital: boolean) {
    uniforms.stepPx.value.set(1 / w, 1 / h)
    uniforms.palette.value = mode === 'mono' ? 1 : mode === 'thermal' ? 2 : 0
    uniforms.orbital.value = orbital ? 1 : 0
    uniforms.seed.value = Math.floor(t * 30) % 307
  }
  return { scene, camera, update }
}
