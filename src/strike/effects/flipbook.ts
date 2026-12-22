/** Volumetric smoke flipbook, ray-marched once on the GPU at start-up. No image files. */
import * as T from 'three'
import { random } from '../util'

/** Tiling 3D noise: R soft value noise, G/B/A rounded billows at three sizes. */
export function makeNoise(size = 64) {
  const rnd = random(77)
  const out = new Uint8Array(size ** 3 * 4)
  const lattice = [4, 8, 16].map((n) => ({ n, v: Float32Array.from({ length: n ** 3 }, rnd) }))
  const cells = [4, 8, 16].map((n) => ({ n, v: Float32Array.from({ length: n ** 3 * 3 }, rnd) }))
  let o = 0
  for (let z = 0; z < size; z++)
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        let soft = 0,
          gain = 0.57
        for (const { n, v } of lattice) {
          const f = n / size
          const X = x * f,
            Y = y * f,
            Z = z * f
          const i = X | 0,
            j = Y | 0,
            k = Z | 0
          let a = X - i,
            b = Y - j,
            c = Z - k
          a = a * a * (3 - 2 * a)
          b = b * b * (3 - 2 * b)
          c = c * c * (3 - 2 * c)
          const i1 = (i + 1) % n,
            j1 = ((j + 1) % n) * n,
            k1 = ((k + 1) % n) * n * n,
            j0 = j * n,
            k0 = k * n * n
          const lo =
            (v[k0 + j0 + i] * (1 - a) + v[k0 + j0 + i1] * a) * (1 - b) +
            (v[k0 + j1 + i] * (1 - a) + v[k0 + j1 + i1] * a) * b
          const hi =
            (v[k1 + j0 + i] * (1 - a) + v[k1 + j0 + i1] * a) * (1 - b) +
            (v[k1 + j1 + i] * (1 - a) + v[k1 + j1 + i1] * a) * b
          soft += (lo + (hi - lo) * c) * gain
          gain *= 0.5
        }
        out[o++] = soft * 255
        for (const { n, v } of cells) {
          const f = n / size
          const X = x * f,
            Y = y * f,
            Z = z * f
          const i = X | 0,
            j = Y | 0,
            k = Z | 0
          let best = 9
          for (let dk = -1; dk < 2; dk++)
            for (let dj = -1; dj < 2; dj++)
              for (let di = -1; di < 2; di++) {
                const q = ((((k + dk + n) % n) * n + ((j + dj + n) % n)) * n + ((i + di + n) % n)) * 3
                const a = i + di + v[q] - X,
                  b = j + dj + v[q + 1] - Y,
                  c = k + dk + v[q + 2] - Z
                const d = a * a + b * b + c * c
                if (d < best) best = d
              }
          out[o++] = Math.max(0, 1 - Math.sqrt(best)) * 255
        }
      }
  const t = new T.Data3DTexture(out, size, size, size)
  t.format = T.RGBAFormat
  t.wrapS = t.wrapT = t.wrapR = T.RepeatWrapping
  t.minFilter = t.magFilter = T.LinearFilter
  t.unpackAlignment = 1
  t.needsUpdate = true
  return t
}

/**
 * 8 x 8 cells: 4 variants of 16 frames, from a tight billow to a torn wisp.
 * textures[0] = light arriving from right, top and front, plus opacity.
 * textures[1] = light arriving from left, bottom and behind, plus how hot each crevice is.
 */
export function bakeFlipbook(renderer: T.WebGLRenderer, noise: T.Data3DTexture, size = 2048) {
  const target = new T.WebGLRenderTarget(size, size, {
    count: 2,
    depthBuffer: false,
    generateMipmaps: true,
    minFilter: T.LinearMipmapLinearFilter,
    magFilter: T.LinearFilter,
  })
  const material = new T.RawShaderMaterial({
    glslVersion: T.GLSL3,
    depthTest: false,
    depthWrite: false,
    blending: T.NoBlending,
    uniforms: { noise: { value: noise }, cell: { value: 0 } },
    vertexShader: `in vec3 position;out vec2 q;void main(){q=position.xy;gl_Position=vec4(position.xy,0.,1.);}`,
    fragmentShader: `precision highp float;precision highp sampler3D;
in vec2 q;layout(location=0) out vec4 A;layout(location=1) out vec4 B;uniform sampler3D noise;uniform float cell;
float t;vec3 seed;float valley;
float dens(vec3 p){
 float r=length(p);if(r>.97)return 0.;
 vec3 u=p*(.30-.06*t)+seed;vec4 w=texture(noise,u+vec3(0.,0.,t*.10));
 vec4 v=texture(noise,u*2.3+w.r*.12+vec3(.3,t*.16,.1));
 float b=w.g*.62+w.b*.30+v.b*.20+v.a*.13;
 valley=1.-smoothstep(.36,.80,b);
 float body=(.70+.12*t)-r;
 float d=body*1.55+(b-.60)*(1.05+.7*t)-t*t*(.30-.55*(v.r-.35));
 return clamp(d*3.2,0.,1.)*smoothstep(.97,.80,r);
}
float shade(vec3 p,vec3 l){float s=0.,h=.05;for(int i=0;i<5;i++){p+=l*h;s+=dens(p)*h;h*=1.45;}return exp(-s*5.2)*.82+exp(-s*1.1)*.18;}
void main(){
 float v=floor(cell/16.);t=mod(cell,16.)/15.;seed=vec3(v*.37+.11,v*.61+.23,v*.17+.05);
 float T=1.,hot=0.;vec3 a=vec3(0.),b=vec3(0.);const float dz=1.94/38.;
 vec3 p=vec3(q,.97);
 for(int i=0;i<38;i++){p.z-=dz;float d=dens(p);
  if(d>.01){float val=valley;float o=1.-exp(-d*dz*mix(15.,3.2,sqrt(t)));float w=T*o;
   a+=w*vec3(shade(p,vec3(1,0,0)),shade(p,vec3(0,1,0)),shade(p,vec3(0,0,1)));
   b+=w*vec3(shade(p,vec3(-1,0,0)),shade(p,vec3(0,-1,0)),shade(p,vec3(0,0,-1)));
   hot+=w*val;T*=1.-o;if(T<.02)break;}}
 float al=1.-T;float n=1./max(al,.02);A=vec4(a*n,al);B=vec4(b*n,hot*n);
}`,
  })
  const scene = new T.Scene()
  const quad = new T.Mesh(new T.PlaneGeometry(2, 2), material)
  quad.frustumCulled = false
  scene.add(quad)
  const camera = new T.Camera()
  const old = renderer.getRenderTarget(),
    auto = renderer.autoClear
  renderer.autoClear = false
  const s = size / 8
  for (let i = 0; i < 64; i++) {
    material.uniforms.cell.value = i
    target.viewport.set((i % 8) * s, Math.floor(i / 8) * s, s, s)
    target.scissor.copy(target.viewport)
    target.scissorTest = true
    // Mipmaps are only worth building once, after the last cell.
    for (const t of target.textures) t.generateMipmaps = i === 63
    renderer.setRenderTarget(target)
    renderer.render(scene, camera)
  }
  renderer.setRenderTarget(old)
  renderer.autoClear = auto
  quad.geometry.dispose()
  material.dispose()
  return target
}
